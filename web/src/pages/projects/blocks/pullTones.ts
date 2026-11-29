// The tone of an open PR's StatusPill by its status (R6, d-135). Pure.
// The Overview's Queue panel tones a PR in review as running.
export const pullTones = { draft: 'idle', ciFailed: 'danger', ciRunning: 'running', inReview: 'running' } as const
// A repository card's Open PRs panel draws Passing (in review: checks passed or none) green, as D02, T02, T02b and
// M02 do (status.done); Failing is danger and Draft idle, as in the Queue.
export const repositoryPullTones = { ...pullTones, inReview: 'done' } as const
