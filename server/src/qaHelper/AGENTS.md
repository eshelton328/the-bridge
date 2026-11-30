# qaHelper

The QA launch helper (f-008 increment three, NCC-202): a separate program
that a launchd job runs, never the served server. It starts and stops a
QA build of a PR, so it is the trust boundary: it takes the server's
values as a request and checks each one again. This folder is built in
parts: the protocol and the command runner, then the start of a
process with its log and the stop by PID and start time (here now), then
the launch steps, then the socket.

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

## Rules

- No shell, no `exec`, no command string: only `runner.ts`.
- No secret, token or environment in a log line, an answer or a record.
- A test starts no launch, no herdr session, no Serve entry and no real
  gh call: use `stubRunner`. `runner.test.ts` starts only `node`, `mkfifo` and `ps`, and
  tries to start one program that does not exist.
