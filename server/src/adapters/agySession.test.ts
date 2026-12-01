import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { agyConversationFromArgv, agyConversationFromOpenFiles, agyTranscriptPath } from './agySession.ts'

describe('agySession', () => {
  const dirs: string[] = []
  const makeDir = () => {
    const dir = mkdtempSync(join(tmpdir(), 'agy-session-'))
    dirs.push(dir)
    return dir
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  })

  it('prefers presence/<id>.lock over conversations/<id>.db and brain/<id>', () => {
    const agyDir = '/home/dev/.gemini/antigravity-cli'
    const files = [
      `${agyDir}/brain/old-conv/.system_generated`,
      `${agyDir}/conversations/mid-conv.db-wal`,
      `${agyDir}/presence/00000000-0000-4000-8000-000000000001.lock`,
    ]
    expect(agyConversationFromOpenFiles(files, agyDir)).toBe('00000000-0000-4000-8000-000000000001')
  })

  it('falls back to conversations/<id>.db and then brain/<id>, and rejects paths outside agyDir or unsafe IDs', () => {
    const agyDir = '/home/dev/.gemini/antigravity-cli'
    expect(agyConversationFromOpenFiles([`${agyDir}/conversations/conv_2.db-shm`], agyDir)).toBe('conv_2')
    expect(agyConversationFromOpenFiles([`${agyDir}/brain/conv-3/scratch`], agyDir)).toBe('conv-3')
    expect(
      agyConversationFromOpenFiles([`${agyDir}/presence/../escape.lock`, '/other/presence/abc.lock'], agyDir),
    ).toBe(undefined)
    expect(agyConversationFromOpenFiles([`${agyDir}/presence/bad.id.lock`], agyDir)).toBe(undefined)
  })

  it('reads --conversation, --resume and -r flags from argv and rejects unsafe IDs', () => {
    expect(agyConversationFromArgv(['agy', '--conversation', 'abc-123'])).toBe('abc-123')
    expect(agyConversationFromArgv(['agy', '--resume=def_456'])).toBe('def_456')
    expect(agyConversationFromArgv(['agy', '-r', 'ghi-789'])).toBe('ghi-789')
    expect(agyConversationFromArgv(['agy', '--conversation', '../secret'])).toBe(undefined)
    expect(agyConversationFromArgv(['agy', '--model', 'gemini-4-neon-high'])).toBe(undefined)
  })

  it('picks transcript_full.jsonl when present, falls back to transcript.jsonl, and defaults to transcript_full.jsonl', () => {
    const agyDir = makeDir()
    const logs = join(agyDir, 'brain', 'conv-1', '.system_generated', 'logs')
    mkdirSync(logs, { recursive: true })
    // Neither exists yet -> defaults to transcript_full.jsonl.
    expect(agyTranscriptPath(agyDir, 'conv-1')).toBe(join(logs, 'transcript_full.jsonl'))
    // Only compact exists -> uses transcript.jsonl.
    writeFileSync(join(logs, 'transcript.jsonl'), '')
    expect(agyTranscriptPath(agyDir, 'conv-1')).toBe(join(logs, 'transcript.jsonl'))
    // Full exists -> prefers transcript_full.jsonl.
    writeFileSync(join(logs, 'transcript_full.jsonl'), '')
    expect(agyTranscriptPath(agyDir, 'conv-1')).toBe(join(logs, 'transcript_full.jsonl'))
    // Unsafe ID is rejected.
    expect(agyTranscriptPath(agyDir, '../evil')).toBe(undefined)
  })
})
