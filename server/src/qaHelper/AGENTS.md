# qaHelper

The QA launch helper (f-008 increment three, NCC-202): a separate program
that a launchd job runs, never the served server. It starts and stops a
QA build of a PR, so it is the trust boundary: it takes the server's
values as a request and checks each one again. This folder is built in
three PRs: the protocol and the command runner (here now), then launch
and stop with the kill by PID and start time, then the socket.

- `protocol.ts`: one command line in, one JSON answer line out. A line is
  parsed strictly (single spaces, a `QaIssueId`, a `RepositoryId`, a
  40-hex head, at most 4096 characters), and an answer is one strict
  object. A fault is a code only; `refused` is the same code for each
  refusal, so the answer does not say which check failed.
- `runner.ts`: the only way the helper runs a program. A command is a
  file and an argument list with `shell: false`, and its environment is
  exactly the one it names, so a token reaches only the install and never
  an argument (R16). Tests use `stubRunner` and never start a launch.

## Rules

- No shell, no `exec`, no command string: only `runner.ts`.
- No secret, token or environment in a log line, an answer or a record.
- A test starts no launch, no herdr session, no Serve entry and no real
  gh call: use `stubRunner`. `runner.test.ts` starts only `node`, and tries to start
  one program that does not exist.
