import { describe, expect, it } from 'vitest'
import { withProjectDetails } from './projectYamlEdit.ts'

describe('withProjectDetails', () => {
  const base = [
    'schema_version: 1',
    'id: "abc"',
    'slug: "demo"',
    'name: "Demo"',
    'purpose: "Old purpose"',
    'icon: "code"',
    'repositories:',
    '  - id: app',
    '    url: https://github.com/example/app',
    '',
  ].join('\n')

  it('updates name, purpose and icon while keeping every other line', () => {
    const res = withProjectDetails(base, { name: 'Demo: v2', purpose: 'New # purpose', icon: 'spark' })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.text).toContain('name: "Demo: v2"')
    expect(res.text).toContain('purpose: "New # purpose"')
    expect(res.text).toContain('icon: "spark"')
    expect(res.text).toContain('repositories:\n  - id: app')
  })

  it('removes icon when set to null and adds it when absent', () => {
    const removed = withProjectDetails(base, { name: 'Demo', purpose: 'Old', icon: null })
    expect(removed.ok).toBe(true)
    if (!removed.ok) return
    expect(removed.text).not.toContain('icon:')
    const added = withProjectDetails(removed.text, { name: 'Demo', purpose: 'Old', icon: 'brain' })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    expect(added.text).toContain('icon: "brain"')
  })

  it('refuses duplicate keys or multi-line block values', () => {
    expect(withProjectDetails('name: "a"\nname: "b"\n', { name: 'x', purpose: '', icon: null })).toEqual({
      ok: false,
      code: 'EBADDATA',
    })
    expect(withProjectDetails('name: "a"\npurpose: |\n  line1\n', { name: 'x', purpose: '', icon: null })).toEqual({
      ok: false,
      code: 'EBADDATA',
    })
  })
})
