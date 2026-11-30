// The QA launch helper's protocol (f-008 increment three, NCC-202): one command line in, one JSON line out. The
// helper is the trust boundary, so a line is parsed strictly: single spaces, an issue ID, a repository ID and a
// 40-hex head only, nothing more. An answer is one strict JSON object, and a fault is a code only, never a message,
// a path or a command's output.
import { QaIssueId, RepositoryId } from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import { z } from 'zod'

/** The longest command line the helper reads; a longer one is a fault. */
export const maxLine = 4096
/** The most issues one `clean` names. */
export const maxClean = 200
/** The most launches that run at once (the spec's "two at most"). */
const maxLaunches = 2

const Head = z.string().regex(/^[0-9a-f]{40}$/)

export type HelperCommand =
  | { kind: 'launch'; issue: string; repo: string; head: string }
  | { kind: 'stop'; issue: string }
  | { kind: 'stopAll' }
  | { kind: 'touch'; issue: string }
  | { kind: 'clean'; issues: readonly string[] }
  | { kind: 'status' }

const isIssue = (s: string | undefined): s is string => QaIssueId.safeParse(s).success

/** The command of `line`, or undefined when any part of it is not exactly what the protocol takes. */
export function parseCommand(line: string): HelperCommand | undefined {
  if (line.length === 0 || line.length > maxLine || !/^[\x21-\x7e]+( [\x21-\x7e]+)*$/.test(line)) return undefined
  const [verb, ...rest] = line.split(' ')
  const [a, b, c] = rest
  if (verb === undefined) return undefined
  switch (verb) {
    case 'launch':
      return rest.length === 3 && isIssue(a) && RepositoryId.safeParse(b).success && Head.safeParse(c).success
        ? { kind: 'launch', issue: a, repo: b ?? '', head: c ?? '' }
        : undefined
    case 'stop':
      if (rest.length === 1 && a === 'all') return { kind: 'stopAll' }
      return rest.length === 1 && isIssue(a) ? { kind: 'stop', issue: a } : undefined
    case 'touch':
      return rest.length === 1 && isIssue(a) ? { kind: 'touch', issue: a } : undefined
    case 'clean':
      return rest.length <= maxClean && rest.every(isIssue) && new Set(rest).size === rest.length
        ? { kind: 'clean', issues: rest }
        : undefined
    case 'status':
      return rest.length === 0 ? { kind: 'status' } : undefined
    default:
      return undefined
  }
}

/**
 * Why the helper refused or failed a command. `refused` covers a missing or wrong secret and a bad line alike, so
 * the answer tells a caller nothing about which check failed.
 */
const HelperFault = z.enum([
  'refused',
  'notOwner',
  'fork',
  'notOpen',
  'headMoved',
  'notListed',
  'noMethod',
  'launchLimit',
  'launching',
  'failed',
])

/** One launch as the helper reports it; the URL is the build's tailnet URL once it serves. */
const HelperLaunch = z.strictObject({
  issue: QaIssueId,
  repo: RepositoryId,
  state: z.enum(['starting', 'running', 'failed']),
  url: z.url({ protocol: /^https$/ }).nullable(),
})

export const HelperAnswer = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), launches: z.array(HelperLaunch).max(maxLaunches) }),
  z.strictObject({ ok: z.literal(false), fault: HelperFault }),
])
export type HelperAnswer = z.infer<typeof HelperAnswer>

/** `answer` as the one line the helper writes. */
export const answerLine = (answer: HelperAnswer): string => `${JSON.stringify(HelperAnswer.parse(answer))}\n`

/** The answer of one line from the helper, or `badReply` when it is not JSON or the schema rejects it. */
export function readAnswer(line: string): Result<HelperAnswer, 'badReply'> {
  let value: unknown
  try {
    value = JSON.parse(line)
  } catch {
    return err('badReply')
  }
  const parsed = HelperAnswer.safeParse(value)
  return parsed.success ? ok(parsed.data) : err('badReply')
}
