import { ArchitectureModel } from '@bridge/contract'
import { describe, expect, it } from 'vitest'
import { layoutOf, layoutSizes } from './architectureLayout.ts'

const part = (id: string, boundary?: string) => ({
  id,
  name: id,
  shape: 'service' as const,
  ours: boundary !== undefined,
  typeLine: 'Service',
  ...(boundary === undefined ? {} : { boundary }),
})
/** The model of `parts` with an arrow for each "from>to" in `arrows`. */
const model = (parts: ReturnType<typeof part>[], arrows: string, boundaries: string[] = [], labels: string[] = []) =>
  ArchitectureModel.parse({
    view: 'component',
    parts,
    boundaries: boundaries.map((id) => ({ id, label: `${id} repository`, kind: 'repository' })),
    arrows: arrows.split(' ').map((a, i) => {
      const [from = '', to = ''] = a.split('>')
      return { from, to, label: labels[i] ?? 'calls' }
    }),
    stack: [],
  })
const rowOf = (layout: ReturnType<typeof layoutOf>, id: string) => {
  const y = layout.parts.find((p) => p.id === id)?.y ?? -1
  return [...new Set(layout.parts.map((p) => p.y))].sort((a, b) => a - b).indexOf(y)
}

describe('layoutOf', () => {
  it('puts each caller a row above the part it calls, on its longest path', () => {
    const layout = layoutOf(model([part('a'), part('b'), part('c')], 'a>b b>c a>c'))
    expect(['a', 'b', 'c'].map((id) => rowOf(layout, id))).toEqual([0, 1, 2])
    expect(new Set(layout.parts.map((p) => `${String(p.width)}×${String(p.height)}`))).toEqual(new Set(['228×62']))
  })

  it('runs an arrow that skips a row in its own lane right of every part, through no box', () => {
    const layout = layoutOf(model([part('a'), part('b'), part('c'), part('d')], 'a>b b>c c>d a>c a>d'))
    const right = Math.max(...layout.parts.map((p) => p.x + p.width))
    const skips = layout.arrows.filter((a) => a.id === 'a c' || a.id === 'a d')
    const lanes = skips.map((a) => a.labelAt.x)
    expect(lanes.every((x) => x > right && x < layout.width) && new Set(lanes).size === 2).toBe(true)
    const inBox = (x: number, y: number) =>
      layout.parts.some((p) => x > p.x && x < p.x + p.width && y > p.y && y < p.y + p.height)
    for (const a of skips)
      for (const [s, e] of a.points.slice(1).map((e, i) => [a.points[i] ?? e, e] as const))
        for (let t = 0; t <= 1; t += 1 / Math.max(1, Math.abs(e.x - s.x) + Math.abs(e.y - s.y)))
          expect(inBox(s.x + (e.x - s.x) * t, s.y + (e.y - s.y) * t)).toBe(false)
  })

  it('ends on a loop of arrows and keeps every part', () => {
    const layout = layoutOf(model([part('a'), part('b')], 'a>b b>a'))
    expect(['a', 'b'].map((id) => rowOf(layout, id))).toEqual([0, 1])
    expect(layout.arrows).toHaveLength(2)
  })

  it("draws a boundary round its parts only, and moves an outside part out of the boundary's rows", () => {
    const layout = layoutOf(
      model([part('web', 'b0'), part('api', 'b0'), part('lib'), part('push')], 'web>api web>lib api>push', ['b0']),
    )
    const [b] = layout.boundaries
    if (b === undefined) throw new Error('no boundary')
    const within = (p: (typeof layout.parts)[number]) =>
      p.x >= b.x && p.y >= b.y && p.x + p.width <= b.x + b.width && p.y + p.height <= b.y + b.height
    expect(layout.parts.filter(within).map((p) => p.id)).toEqual(['web', 'api'])
    expect(['lib', 'push'].map((id) => rowOf(layout, id))).toEqual([2, 2])
    expect(b.y).toBeGreaterThanOrEqual(0)
  })

  it("starts each of a boundary's rows at its inset, at the left edge, so a phone's first view shows them", () => {
    const layout = layoutOf(
      model(
        [part('web', 'b0'), part('api', 'b0'), part('db', 'b0'), part('a'), part('b'), part('c'), part('d')],
        'web>api web>db api>a api>b api>c api>d',
        ['b0'],
      ),
    )
    const { edge, inset, part: size, gap } = layoutSizes
    expect(layout.boundaries[0]?.x).toBe(edge)
    const x = (id: string) => layout.parts.find((p) => p.id === id)?.x
    expect(['web', 'api', 'db'].map(x)).toEqual([edge + inset, edge + inset, edge + inset + size.width + gap])
  })

  it('sets each label right of a vertical line and off every horizontal line, so no line runs through it', () => {
    const layout = layoutOf(model([part('a'), part('b'), part('c'), part('d')], 'a>b a>c b>d a>d'))
    const { labelGap } = layoutSizes
    for (const a of layout.arrows) {
      const { x, y } = a.labelAt
      const lines = layout.arrows.flatMap((o) => o.points.slice(1).map((p, i) => [o.points[i] ?? p, p] as const))
      // A label's text runs right from its point and is about 12 px high, centred on it.
      for (const [p, q] of lines) {
        const flat = p.y === q.y && Math.max(p.x, q.x) > x && Math.min(p.x, q.x) < x + 60
        const upright = p.x === q.x && p.x >= x - labelGap / 2 && p.x < x + 60
        if (flat) expect(Math.abs(p.y - y)).toBeGreaterThanOrEqual(6)
        if (upright) expect([Math.min(p.y, q.y) > y + 6, Math.max(p.y, q.y) < y - 6]).toContain(true)
      }
    }
  })

  it('gives each distinct label of the arrows into one part its own slot in the drop, so no two overlap', () => {
    const layout = layoutOf(
      model([part('a'), part('b'), part('c'), part('d')], 'a>d b>d c>d', [], ['calls', 'reads', 'calls']),
    )
    const at = (id: string) => layout.arrows.find((a) => a.id === id)?.labelAt
    const d = layout.parts.find((p) => p.id === 'd')
    if (d === undefined) throw new Error('missing')
    const drop = layoutSizes.row / 2
    expect([at('a d'), at('b d'), at('c d')]).toEqual([
      { x: d.x + d.width / 2 + layoutSizes.labelGap, y: d.y - drop + drop / 4 },
      { x: d.x + d.width / 2 + layoutSizes.labelGap, y: d.y - drop + (3 * drop) / 4 },
      { x: d.x + d.width / 2 + layoutSizes.labelGap, y: d.y - drop + drop / 4 },
    ])
  })

  it('sets a part that only calls into a boundary above it', () => {
    const layout = layoutOf(
      model([part('phone'), part('proxy', 'b0'), part('web', 'b0')], 'phone>web proxy>web', ['b0']),
    )
    expect(rowOf(layout, 'phone')).toBe(0)
    expect(layout.boundaries[0]?.y).toBeGreaterThan(layout.parts.find((p) => p.id === 'phone')?.y ?? 0)
  })

  it("runs each arrow from its caller's foot to the top of the part it calls, with its label between the rows", () => {
    const layout = layoutOf(model([part('a'), part('b')], 'a>b'))
    const [a, b] = layout.parts
    const [arrow] = layout.arrows
    if (a === undefined || b === undefined || arrow === undefined) throw new Error('missing')
    expect(arrow.points[0]).toEqual({ x: a.x + a.width / 2, y: a.y + a.height })
    expect(arrow.points.at(-1)).toEqual({ x: b.x + b.width / 2, y: b.y })
    // Right of the drop into b, half-way between the row's midline (where the line turns) and b's top.
    expect(arrow.labelAt).toEqual({
      x: b.x + b.width / 2 + layoutSizes.labelGap,
      y: a.y + a.height + (3 * layoutSizes.row) / 4,
    })
  })

  it('centres each row and fits the drawing round the widest one', () => {
    const layout = layoutOf(model([part('a'), part('b'), part('c')], 'a>b a>c'))
    const { part: size, gap, edge } = layoutSizes
    expect(layout.width).toBe(2 * size.width + gap + 2 * edge)
    expect(layout.parts.find((p) => p.id === 'a')?.x).toBe((layout.width - size.width) / 2)
    expect(layout.parts.filter((p) => p.id !== 'a').map((p) => p.x)).toEqual([edge, edge + size.width + gap])
  })

  it('gives the same layout for the same model', () => {
    const m = model([part('a'), part('b', 'b0'), part('c', 'b0')], 'a>b b>c', ['b0'])
    expect(layoutOf(m)).toEqual(layoutOf(structuredClone(m)))
  })
})
