# qaHelper

The QA launch helper (f-008 increment three, NCC-202): a separate program
that a launchd job runs, never the served server. It starts and stops a
QA build of a PR, so it is the trust boundary: it takes the server's
values as a request and checks each one again. This folder is built in
parts: the protocol and the command runner, then the start of a
process with its log and the stop by PID and start time, then the launch
steps, then the socket, then the command handler, then the facts part and the
CLI (here now).

- `protocol.ts`: one command line in, one JSON answer line out. A line is
  parsed strictly (single spaces, a `QaIssueId`, a `RepositoryId`, a
  40-hex head, at most 4096 characters), and an answer is one strict
  object. A fault is a code only; `refused` is the same code for each
  refusal, so the answer does not say which check failed.
- `runner.ts`: the only way the helper runs a program. A command is a
  file and an argument list with `shell: false`, and its environment is
  exactly the one it names, so a token reaches only the install and never
  an argument (R16). `start` opens its log with `O_NOFOLLOW` and refuses
  one that is not a regular 0600 file of the owner. Tests use
  `stubRunner` and never start a launch.
- `processes.ts`: a stop signals a process group only when the PID's
  start time is the one recorded at the start (R18). The check runs
  before the SIGTERM, so a PID reused between the check and the signal
  is not covered. After SIGTERM, a SIGKILL goes to the group while its
  leader or a process that was in it at the SIGTERM still runs
  (`processes.test.ts`).
- `prCheck.ts`: the helper's own R15 check before a launch. It reads the
  PRs of the head commit with a read-only `gh api` call, with only PATH
  and HOME, and takes only the one open PR of the owner from the base
  repository at that head; a fork, another author, a moved head or a gh
  fault is a refusal.
- `launch.ts`: the launch steps, in order: the PR check, the fetch of
  `pull/<n>/head` (the fetched head must be the asked one), the detached
  worktree `<repo>-worktrees/qa/<issue>`, the install with the npm token
  in its environment only, a git clone of the brain in the launch folder
  (no step may name the real brain path, because the PR's own server
  code runs), the herdr session `qa-<issue>`, the server and
  the web dev server on a pair of ports (web 5190 to 5199, server 5290 to
  5299), then `tailscale serve`. A fault after the first start stops what
  started. `stopLaunch` stops the groups, the Serve entry and the session, and
  removes the brain clone.
- `socket.ts`: the helper's 0600 socket in a 0700 folder of its own user.
  Node cannot read a peer's uid, so each start writes a new secret (32
  random bytes, 0600 and `O_EXCL`, then renamed). A client sends the
  secret's line and one command line; any fault is `refused`, and no
  command runs. The secret is never in an argument, a log or an answer.
- `helper.ts`: the command handler. It keeps the launches in memory and
  runs launch, stop, stop all and clean one at a time (a serial queue);
  status and touch do not wait. A launch while another starts is
  `launching`, a repository with no method is `noMethod`, and a stop or
  touch of an issue with no launch is `notListed`.
- `facts.ts`: which repositories have a launch, from the facts `qa` file
  (`facts/qa.json` in the brain). Any chat can edit a brain file, so the
  file names only each repository's method and owner. The commands, their
  environment (the launch's own herdr session, a read-only brain) and
  their 127.0.0.1 binds are fixed in `facts.ts`.
- `disk.ts`: what is at a path (a symlink is never a folder), a real
  path, and the launch folder, which must be a real 0700 folder of the
  helper's user. `pnpm qa-helper` refuses a `QA_HELPER_STATE` in the
  brain's parent folder or a project folder, so `ncc check` never sees
  a brain clone.

## Rules

- No shell, no `exec`, no command string: only `runner.ts`.
- No secret, token or environment in a log line, an answer or a record.
- A test starts no launch, no herdr session, no Serve entry and no real
  gh call: use `stubRunner`. `runner.test.ts` starts only `node`, `mkfifo` and `ps`, and
  tries to start one program that does not exist. `socket.test.ts` opens
  a socket in a temporary folder only, and `disk.test.ts` uses a
  temporary folder only.
