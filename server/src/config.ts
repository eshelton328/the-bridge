// The server's settings, every one from an environment variable (d-111), so
// a test or a later ephemeral environment points it anywhere. The server
// does not start when one is missing or wrong.
import { dirname, join } from 'node:path'
import { MachineId } from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import { z } from 'zod'
import { type LogLevel, logLevels } from './logger.ts'

const path = z.string().startsWith('/', 'must be an absolute path')

const Env = z.object({
  BRIDGE_PORT: z.coerce.number().int().min(1).max(65535),
  BRIDGE_MACHINE_ID: MachineId,
  BRIDGE_OWNER_LOGIN: z.string().min(1),
  BRIDGE_HERDR_SOCKET: path,
  BRIDGE_BRAIN_DIR: path,
  BRIDGE_DB_FILE: path,
  BRIDGE_CLAUDE_PROJECTS: path,
  BRIDGE_CLAUDE_SETTINGS: path.optional(),
  BRIDGE_CHAT_ROOT: path.optional(),
  BRIDGE_LOG_DIR: path,
  BRIDGE_LOG_LEVEL: z.enum(logLevels).default('info'),
  BRIDGE_LINEAR_KEY_FILE: path.optional(),
  BRIDGE_QA_HELPER_DIR: path.optional(),
  BRIDGE_BRAIN_READ_ONLY: z.literal('1', 'must be unset or 1').optional(),
  BRIDGE_STT_URL: z
    .string()
    .regex(/^wss?:\/\/127\.0\.0\.1:\d+\/\S*$/, 'must be a loopback ws:// or wss:// URL')
    .optional(),
  BRIDGE_STT_PYTHON: path.optional(),
  BRIDGE_STT_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  BRIDGE_STT_MODEL: z.string().min(1).max(200).optional(),
  BRIDGE_PUSH_SUBJECT: z
    .string()
    .regex(/^(mailto:|https:\/\/)\S+$/, 'must be a mailto: or https:// URL')
    .optional(),
})

export type Config = {
  readonly port: number
  readonly machine: MachineId
  readonly owner: string
  /** herdr's socket API, such as ~/.config/herdr/herdr.sock. */
  readonly herdrSocket: string
  /** The brain folder; read from slice 3 on. */
  readonly brainDir: string
  /** The SQLite file of machine state; slice 6 adds its first table. */
  readonly dbFile: string
  /** Where Claude Code keeps its session files, such as ~/.claude/projects. */
  readonly claudeProjects: string
  /** Claude Code's settings file, read only; the settings.json beside the projects folder when not set. */
  readonly claudeSettings: string
  /** The folder under which the app may start a chat (slice W3); the brain folder's parent when not set. */
  readonly chatRoot: string
  /** The folder of the log files, one for each day (d-115). */
  readonly logDir: string
  readonly logLevel: LogLevel
  /** The contact that the VAPID key names to the push services (d-118); the public repository when not set, never a personal address. */
  readonly pushSubject: string
  /** The 0600 file of the Linear API key (f-008 increment three); null when not set, so each QA read is 503. */
  readonly linearKeyFile: string | null
  /** Run folder of `com.ncc.qa-helper` (`helper.sock` & `secret`); defaults to `~/.local/share/ncc/qa/run`. */
  readonly qaHelperDir: string | null
  /**
   * True when BRIDGE_BRAIN_READ_ONLY is 1, as for a QA build (NCC-202): main.ts must then give a BrainWrites whose
   * each write fails, and no other port may write in the brain folder.
   */
  readonly brainReadOnly: boolean
  /** Optional external loopback WebSocket URL for the local STT worker. */
  readonly sttUrl: string | null
  /** Python interpreter for spawning the local STT worker; defaults to <brainDir>/_local/venvs/stt/bin/python. */
  readonly sttPython: string
  /** Loopback port for the managed STT worker when spawned on demand (defaults to port + 1). */
  readonly sttPort: number
  /** MLX model ID for the local STT worker. */
  readonly sttModel: string
}

/** The config from the environment, or one line for each variable that is missing or wrong. */
export function readConfig(env: Readonly<Record<string, string | undefined>>): Result<Config, string[]> {
  const parsed = Env.safeParse(env)
  if (!parsed.success) return err(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`))
  const e = parsed.data
  return ok({
    port: e.BRIDGE_PORT,
    machine: e.BRIDGE_MACHINE_ID,
    owner: e.BRIDGE_OWNER_LOGIN,
    herdrSocket: e.BRIDGE_HERDR_SOCKET,
    brainDir: e.BRIDGE_BRAIN_DIR,
    dbFile: e.BRIDGE_DB_FILE,
    claudeProjects: e.BRIDGE_CLAUDE_PROJECTS,
    claudeSettings: e.BRIDGE_CLAUDE_SETTINGS ?? join(dirname(e.BRIDGE_CLAUDE_PROJECTS), 'settings.json'),
    chatRoot: e.BRIDGE_CHAT_ROOT ?? dirname(e.BRIDGE_BRAIN_DIR),
    logDir: e.BRIDGE_LOG_DIR,
    logLevel: e.BRIDGE_LOG_LEVEL,
    pushSubject: e.BRIDGE_PUSH_SUBJECT ?? 'https://github.com/eshelton328/the-bridge',
    linearKeyFile: e.BRIDGE_LINEAR_KEY_FILE ?? null,
    qaHelperDir: e.BRIDGE_QA_HELPER_DIR ?? null,
    brainReadOnly: e.BRIDGE_BRAIN_READ_ONLY === '1',
    sttUrl: e.BRIDGE_STT_URL ?? null,
    sttPython: e.BRIDGE_STT_PYTHON ?? join(e.BRIDGE_BRAIN_DIR, '_local', 'venvs', 'stt', 'bin', 'python'),
    sttPort: e.BRIDGE_STT_PORT ?? (e.BRIDGE_PORT < 65535 ? e.BRIDGE_PORT + 1 : 5182),
    sttModel: e.BRIDGE_STT_MODEL ?? 'mlx-community/Voxtral-Mini-4B-Realtime-2602-4bit',
  })
}
