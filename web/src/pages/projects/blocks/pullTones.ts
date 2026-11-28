// The tone of an open PR's StatusPill by its status, as the Overview's Queue
// panel and a repository card's Open PRs panel draw it (R6, d-135). Pure.
export const pullTones = { draft: 'idle', ciFailed: 'danger', ciRunning: 'running', inReview: 'running' } as const
