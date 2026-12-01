import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { attachedLine } from '../services/uploads.ts'
import { readAgyTranscript, readAgyTranscriptPage, unwrapUserRequest } from './agyTranscript.ts'

describe('agyTranscript', () => {
  const dirs: string[] = []
  const makeFile = (lines: readonly (Record<string, unknown> | string)[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'agy-transcript-'))
    dirs.push(dir)
    const path = join(dir, 'transcript_full.jsonl')
    writeFileSync(path, `${lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n')}\n`)
    return path
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  })

  const ctx = { working: false, cwd: '/home/dev/ncc-1701', home: '/home/dev', uploads: '/var/bridge/uploads' }

  it('unwraps USER_REQUEST and strips ADDITIONAL_METADATA and USER_SETTINGS_CHANGE', () => {
    expect(
      unwrapUserRequest(
        '<USER_REQUEST>\nHello\nworld\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe current local time is: 2026-11-30\n</ADDITIONAL_METADATA>\n<USER_SETTINGS_CHANGE>\nModel changed\n</USER_SETTINGS_CHANGE>',
      ),
    ).toBe('Hello\nworld')
    expect(unwrapUserRequest('plain prompt')).toBe('plain prompt')
  })

  it('reads prompts, assistant replies, tool calls, attachments and peer prompts while omitting thinking and tool outputs', async () => {
    const secret = 'super-secret-token-999'
    const path = makeFile([
      {
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        status: 'DONE',
        content: `<USER_REQUEST>\nCheck the file\n\n${attachedLine}\n- /var/bridge/uploads/shot.png\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\ntime\n</ADDITIONAL_METADATA>`,
      },
      {
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        thinking: `private reasoning ${secret}`,
        tool_calls: [
          { name: 'read_file', args: { Path: JSON.stringify('/home/dev/ncc-1701/web/src/app.ts') } },
          {
            name: 'run_command',
            args: {
              CommandLine: JSON.stringify(`TOKEN=${secret} git status | head`),
              toolSummary: JSON.stringify('Check git status'),
            },
          },
        ],
      },
      {
        step_index: 2,
        source: 'MODEL',
        type: 'GENERIC',
        status: 'DONE',
        content: `tool output ${secret}`,
      },
      {
        step_index: 3,
        source: 'MODEL',
        type: 'GENERIC',
        status: 'DONE',
        content: `more tool output ${secret}`,
      },
      {
        step_index: 4,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        thinking: `more private reasoning ${secret}`,
        content: 'All clean!',
      },
      {
        step_index: 5,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        status: 'DONE',
        content: '<USER_REQUEST>\n<agent-prompt from="bridge-coord">\nPlease review\n</agent-prompt>\n</USER_REQUEST>',
      },
      // Non-explicit user input and partial/invalid JSON line are skipped.
      {
        step_index: 6,
        source: 'SYSTEM',
        type: 'USER_INPUT',
        status: 'DONE',
        content: 'system injection',
      },
      '{"step_index": 7, "type": "PLANNER_RESPONSE", truncated',
    ])

    const read = await readAgyTranscript(path, ctx)
    expect(read.earlier).toBe(false)
    expect(read.entries).toEqual([
      { type: 'user', id: 'agy:0', text: 'Check the file', cut: false, files: ['shot.png'] },
      {
        type: 'tool',
        id: 'agy:1:tool:0',
        name: 'read_file',
        target: 'web/src/app.ts',
        running: false,
        kind: 'read',
        title: 'Read a file',
        label: '',
      },
      {
        type: 'tool',
        id: 'agy:1:tool:1',
        name: 'run_command',
        target: 'git | head',
        running: false,
        kind: 'shell',
        title: 'Ran a command',
        label: 'Check git status',
      },
      { type: 'assistant', id: 'agy:4:text', text: 'All clean!', cut: false },
      {
        type: 'note',
        id: 'agy:5',
        kind: 'peer',
        text: 'Message from bridge-coord',
        message: { from: 'bridge-coord', via: 'prompt', text: 'Please review', cut: false },
      },
    ])
    expect(JSON.stringify(read.entries)).not.toContain(secret)
  })

  it('tracks running tool calls only on the latest turn while working', async () => {
    const path = makeFile([
      {
        step_index: 0,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        tool_calls: [{ name: 'read_file', args: { Path: JSON.stringify('/home/dev/ncc-1701/a.ts') } }],
      },
      { step_index: 1, source: 'MODEL', type: 'GENERIC', status: 'DONE', content: 'ok' },
      {
        step_index: 2,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        tool_calls: [
          { name: 'read_file', args: { Path: JSON.stringify('/home/dev/ncc-1701/b.ts') } },
          { name: 'run_command', args: { CommandLine: JSON.stringify('pnpm test') } },
        ],
      },
      // One of the two tool calls finished; the second is still running.
      { step_index: 3, source: 'MODEL', type: 'GENERIC', status: 'DONE', content: 'done b' },
    ])

    const whileWorking = await readAgyTranscript(path, { ...ctx, working: true })
    expect(whileWorking.entries.map((e) => (e.type === 'tool' ? [e.id, e.running] : e.id))).toEqual([
      ['agy:0:tool:0', false],
      ['agy:2:tool:0', false],
      ['agy:2:tool:1', true],
    ])

    const whileIdle = await readAgyTranscript(path, { ...ctx, working: false })
    expect(whileIdle.entries.map((e) => (e.type === 'tool' ? [e.id, e.running] : e.id))).toEqual([
      ['agy:0:tool:0', false],
      ['agy:2:tool:0', false],
      ['agy:2:tool:1', false],
    ])
  })

  it('paginates with limit and before, and returns entryNotFound for unknown before IDs', async () => {
    const path = makeFile([
      { step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE', content: 'one' },
      { step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: 'two' },
      { step_index: 2, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE', content: 'three' },
      { step_index: 3, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: 'four' },
    ])
    const page1 = await readAgyTranscriptPage(path, ctx, { limit: 2 })
    expect(page1).toEqual({
      entries: [
        { type: 'user', id: 'agy:2', text: 'three', cut: false },
        { type: 'assistant', id: 'agy:3:text', text: 'four', cut: false },
      ],
      earlier: true,
    })
    const page2 = await readAgyTranscriptPage(path, ctx, { limit: 2, before: 'agy:2' })
    expect(page2).toEqual({
      entries: [
        { type: 'user', id: 'agy:0', text: 'one', cut: false },
        { type: 'assistant', id: 'agy:1:text', text: 'two', cut: false },
      ],
      earlier: false,
    })
    expect(await readAgyTranscriptPage(path, ctx, { limit: 2, before: 'agy:999' })).toBe('entryNotFound')
  })
})
