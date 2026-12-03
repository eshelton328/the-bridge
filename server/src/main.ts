// Starts the-bridge server on 127.0.0.1 with the herdr adapter. Every
// setting comes from the environment (config.ts). The log goes to a file
// for each day in BRIDGE_LOG_DIR and to the terminal: JSON lines, or
// readable lines when the terminal is a TTY (d-115).
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import { createClaudeArtifactFinder } from './adapters/claudeArtifacts.ts'
import { claudeSideRunner, claudeVersion } from './adapters/claudeSide.ts'
import { createDiskArtifactStore } from './adapters/diskArtifacts.ts'
import { createDiskBrainWrites } from './adapters/diskBrainWrites.ts'
import { createDiskFiles } from './adapters/diskFiles.ts'
import { createBrainRequests, createDiskInboxMarks, watchBrainInbox } from './adapters/diskInbox.ts'
import { createDiskPushStore } from './adapters/diskPush.ts'
import {
  createBrainProjects,
  createDiskArchitectureStore,
  createDiskCiStore,
  createDiskDriftStore,
  createDiskPins,
  createDiskQaStore,
  createDiskQueueStore,
  createDiskRepositoryDriftStore,
} from './adapters/diskProjects.ts'
import { createDiskQaMethods, createGhPrInfo } from './adapters/ghPrHead.ts'
import { createQaHelperClient } from './adapters/qaHelperClient.ts'
import { createAgentsMdCheck } from './adapters/agentsMdCheck.ts'
import { createGitSnapshots } from './adapters/gitSnapshots.ts'
import { createDiskWorktrees } from './adapters/diskWorktrees.ts'
import { createGhCi } from './adapters/ghCi.ts'
import { createGhPulls } from './adapters/ghPulls.ts'
import { createGhRepositoryFacts } from './adapters/ghRepos.ts'
import { createNccCheck } from './adapters/projectDrift.ts'
import { createDiskUploads } from './adapters/diskUploads.ts'
import { createWebPushSender } from './adapters/webPushSender.ts'
import { createHerdrAgents } from './adapters/herdrAgents.ts'
import { createHerdrBranchOwners } from './adapters/herdrBranchOwners.ts'
import { createLocalStt } from './adapters/localStt.ts'
import { processAncestors } from './adapters/processAncestors.ts'
import { sipsConvert } from './adapters/sipsConvert.ts'
import { createApp } from './app.ts'
import { readConfig } from './config.ts'
import { createLogger, dailyFiles, type LogSink, teeSinks } from './logger.ts'
import { formatEntry, parseLine } from './logs.ts'
import { handleProcessErrors } from './processErrors.ts'
import { createSnapshotReader } from './adapters/snapshotReader.ts'
import { createDiskSystemFacts } from './adapters/diskSystemFacts.ts'
import { createArchitecture } from './services/architecture.ts'
import { createSnapshotRunner } from './services/architectureRunner.ts'
import { createArtifacts } from './services/artifacts.ts'
import { createFiles } from './services/files.ts'
import { readOnlyBrainWrites } from './services/brainWrites.ts'
import { createInbox } from './services/inbox.ts'
import { createProjects } from './services/projects.ts'
import { createSnapshotLock } from './services/snapshotLock.ts'
import { createQa } from './services/qa.ts'
import { createQueue } from './services/queue.ts'
import { createLinearIssues } from './adapters/linearGraphql.ts'
import { createPushSeen } from './services/push.ts'
import { createPushNotifier } from './services/pushNotifier.ts'
import { attachSttWebSocket } from './routes/stt.ts'

const config = readConfig(process.env)
if (!config.ok) {
  process.stderr.write(`the-bridge server: set these environment variables:\n${config.error.join('\n')}\n`)
  process.exit(1)
}
const { port, machine, owner, herdrSocket, claudeProjects, claudeSettings, logDir, logLevel, dbFile, pushSubject } =
  config.value
const terminal: LogSink = {
  write: (line) => {
    const entry = process.stdout.isTTY ? parseLine(line) : undefined
    process.stdout.write(entry ? `${formatEntry(entry)}\n` : line)
  },
}
const log = createLogger(teeSinks(dailyFiles(logDir), terminal), logLevel).child({ machine })
handleProcessErrors(process, log)
// Uploads go beside the database, in a folder only the owner reads (slice W1b).
const uploadsRoot = join(dirname(dbFile), 'uploads')
const agents = createHerdrAgents({
  socket: herdrSocket,
  machine,
  log,
  claudeProjects,
  claudeSettings,
  home: homedir(),
  uploads: uploadsRoot,
  chatRoot: config.value.chatRoot,
  serverPids: () => processAncestors(process.pid),
  // The coordinator's chat runs the served server and Vite; its workspace never closes from the page.
  guardedAgents: ['bridge-coord'],
  // A side question runs `claude -p` on a fork of the chat's session that is not saved, with the read tools only.
  runSide: claudeSideRunner({ model: 'sonnet', env: process.env, log }),
})
const uploads = createDiskUploads({ root: uploadsRoot, convert: sipsConvert })
// The VAPID keys and push subscriptions go beside the database too, 0700 and 0600 (d-118). The notifier
// watches the chats only while a subscription is stored.
const push = createDiskPushStore(join(dirname(dbFile), 'push'))
const seen = createPushSeen()
const notifier = createPushNotifier({ agents, store: push, sender: createWebPushSender(pushSubject), seen, log })
void notifier.refresh()
const pushChanged = () => void notifier.refresh()
// The Artifacts library goes beside the database too (0700 and 0600); each list reads the session files only from
// where the last list stopped (R26, R27).
const artifactsRoot = join(dirname(dbFile), 'artifacts')
const artifacts = createArtifacts({
  store: createDiskArtifactStore(artifactsRoot),
  finder: createClaudeArtifactFinder(claudeProjects, config.value.chatRoot, {
    cursorFile: join(artifactsRoot, 'scan.json'),
  }),
  machine,
})
// The Inbox reads the brain's attention requests only, and keeps the owner's marks beside the database (R20). A
// chat item names its pane's tagged project when the brain's project folders have it (d-120).
const brainProjects = createBrainProjects(config.value.brainDir, log)
const inbox = createInbox({
  agents,
  brain: createBrainRequests(config.value.brainDir),
  marks: createDiskInboxMarks(join(dirname(dbFile), 'inbox')),
  projects: brainProjects,
})
// The Projects app reads the brain's project folders and idea records, the open PRs with gh and the layout with
// `ncc check` on the chat tree, and a project's chats by their herdr tags; the pins and the last drift runs go beside
// the database too (f-008).
const projectsRoot = join(dirname(dbFile), 'projects')
// One lock and one sync for each snapshot, which the drift check and the Architecture runner share.
const snapshotLock = createSnapshotLock()
const snapshots = createGitSnapshots({ command: 'git', root: join(dirname(dbFile), 'snapshots'), env: process.env })
const linear = config.value.linearKeyFile === null ? null : createLinearIssues({ keyFile: config.value.linearKeyFile })
const projects = createProjects({
  brain: brainProjects,
  pins: createDiskPins(projectsRoot),
  pulls: createGhPulls({ command: 'gh', env: process.env }),
  check: createNccCheck({ command: 'ncc', root: config.value.chatRoot, env: process.env }),
  drift: createDiskDriftStore(projectsRoot),
  facts: createGhRepositoryFacts({ command: 'gh', env: process.env }),
  ci: createGhCi({ command: 'gh', env: process.env }),
  ciStore: createDiskCiStore(projectsRoot),
  // A GitHub fault is a null the page shows: its code goes to the log, and each part's time at debug.
  ciLog: (event) => {
    if (event.kind === 'failed') log.warn('ci read failed', { code: event.code })
    else log.debug('ci read timed', { part: event.part, ms: event.ms })
  },
  repositoryDrift: {
    snapshots,
    check: createAgentsMdCheck({ python: 'python3', brainDir: config.value.brainDir, env: process.env }),
    store: createDiskRepositoryDriftStore(projectsRoot),
  },
  worktrees: createDiskWorktrees(config.value.chatRoot),
  branchOwners: createHerdrBranchOwners({
    socket: herdrSocket,
    machine,
    agents,
    chatRoot: config.value.chatRoot,
    env: process.env,
  }),
  agents,
  snapshotLock,
  // Brain writes: read-only when BRIDGE_BRAIN_READ_ONLY=1 (QA launches, NCC-202); otherwise project-setup / direct idea edits.
  writes: config.value.brainReadOnly
    ? readOnlyBrainWrites
    : createDiskBrainWrites({
        brainDir: config.value.brainDir,
        chatRoot: config.value.chatRoot,
        python: join(config.value.brainDir, '_local', 'venvs', 'project-setup', 'bin', 'python'),
        helper: join(config.value.brainDir, 'toolkit', 'skills', 'project-setup', 'scripts', 'project_setup.py'),
        env: process.env,
      }),
})
// The Architecture tab keeps each scope's diagram beside the database; a run reads the repository's snapshot (and
// @system each one, with the brain's facts/system.json), and a failed run's code goes to the log.
const architecture = createArchitecture({
  brain: brainProjects,
  store: createDiskArchitectureStore(projectsRoot),
  runner: createSnapshotRunner({
    snapshots,
    lock: snapshotLock,
    reader: createSnapshotReader({ command: 'git', env: process.env }),
    facts: createDiskSystemFacts(config.value.brainDir),
    machineId: config.value.machine,
  }),
  log: (fault) => {
    log.warn('architecture run failed', { code: fault.code })
  },
})
const stt = createLocalStt({
  url: config.value.sttUrl,
  python: config.value.sttPython,
  script: join(dirname(fileURLToPath(import.meta.url)), '..', 'stt', 'worker.py'),
  port: config.value.sttPort,
  model: config.value.sttModel,
  env: process.env,
  log,
})
const server = serve(
  {
    fetch: createApp({
      agents,
      owner,
      log,
      uploads,
      push,
      seen,
      pushChanged,
      artifacts,
      inbox,
      watchInbox: watchBrainInbox(config.value.brainDir),
      watchProjects: (onChange) => projects.watch(onChange),
      files: createFiles(createDiskFiles({ brainDir: config.value.brainDir, env: process.env })),
      projects,
      // With no BRIDGE_LINEAR_KEY_FILE, each QA read of a project with a Linear team is 503, and the Queue's `notRead`.
      qa: createQa({
        brain: brainProjects,
        linear,
        helper: createQaHelperClient(
          config.value.qaHelperDir ?? join(homedir(), '.local', 'share', 'ncc', 'qa', 'run'),
        ),
        methods: createDiskQaMethods(config.value.brainDir),
        prInfo: createGhPrInfo({ command: 'gh', env: process.env }),
        store: createDiskQaStore(projectsRoot),
        uploads,
        agents,
      }),
      queue: createQueue({ brain: brainProjects, projects, linear, localStore: createDiskQueueStore(projectsRoot) }),
      architecture,
      stt,
    }).fetch,
    port,
    hostname: '127.0.0.1',
  },
  (info) => {
    log.info('server started', { port: info.port })
    // Claude Code updates itself, and a new version can change what a side run may do (d-123).
    void claudeVersion().then((version) => {
      log.info('claude version', { version })
    })
  },
)
attachSttWebSocket(server, { stt, owner, log })
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    stt.shutdown?.()
    server.close()
  })
}
server.on('error', (err) => {
  log.fatal('server error', { err })
  process.exitCode = 1
  process.exit(1)
})
