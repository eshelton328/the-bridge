// /api/projects/:slug/qa (f-008 increment three): the QA list, item detail,
// Launch/Stop/Stop all via `com.ncc.qa-helper`, persistent drafts, and Submit review.
// A slug, issue key or draft ID that the contract does not take, or that names no
// project or listed issue, is 404. Faults log their code only, never keys, titles or text.
import {
  ProjectSlug,
  QaActionRequest,
  QaDraftId,
  QaDraftRequest,
  QaDraftResponse,
  QaIssueId,
  QaItemDetailResponse,
  QaItemResponse,
  QaListResponse,
  QaReviewRequest,
  QaReviewResponse,
} from '@bridge/contract'
import { type Context, Hono } from 'hono'
import { type AppEnv, errorJson, internalMessage } from '../errors.ts'
import type { Logger } from '../logger.ts'
import type { LinearFault, Qa, QaActionFault } from '../services/qa.ts'
import { jsonBody, jsonLimit, jsonOnly, smallJson } from './jsonBody.ts'

/** Draft text up to 10,000 chars plus anchor and attachment IDs. */
const maxDraftBytes = 32_768

export function qaRoutes(qa: Qa, log: Logger) {
  const failed = (c: Context<AppEnv>, error: LinearFault) => {
    const fields = { requestId: c.get('requestId'), reason: error.reason, code: error.code }
    switch (error.reason) {
      case 'unavailable':
        log.warn('qa read failed', fields)
        return errorJson(c, 'linear-unavailable', { message: 'Linear does not answer' })
      case 'badReply':
        log.warn('qa read failed', fields)
        return errorJson(c, 'linear-bad-reply', { message: 'Linear answered with something the server does not read' })
      case 'failed':
        log.error('qa read failed', fields)
        return errorJson(c, 'internal', { message: internalMessage })
    }
  }

  const actionFailed = (c: Context<AppEnv>, error: QaActionFault) => {
    if (error.reason === 'notReady') {
      const messages = {
        launchLimit: 'two QA launches are already running',
        launching: 'another QA launch is currently starting',
        noMethod: 'this repository has no QA launch method',
        noAsk: 'this issue has no QA check comment with a PR',
      } as const
      return errorJson(c, 'qa-not-ready', { state: error.state, message: messages[error.state] })
    }
    log.warn('qa helper failed', { requestId: c.get('requestId'), reason: error.reason, code: error.code })
    return failed(c, error)
  }

  const notFound = (c: Context<AppEnv>, message: string) => errorJson(c, 'not-found', { path: c.req.path, message })

  return new Hono<AppEnv>()
    .get('/:slug/qa', async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      if (!slug.success) return notFound(c, 'no project has this name')
      const listed = await qa.list(slug.data)
      if (!listed.ok) return failed(c, listed.error)
      if (listed.value === 'notFound') return notFound(c, 'no project has this name')
      return c.json(QaListResponse.parse(listed.value), 200)
    })
    .post('/:slug/qa/stop', smallJson, jsonOnly, jsonBody(QaActionRequest), async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      if (!slug.success) return notFound(c, 'no project has this name')
      const stopped = await qa.stopAll(slug.data)
      if (!stopped.ok) return actionFailed(c, stopped.error)
      if (stopped.value === 'notFound') return notFound(c, 'no project has this name')
      return c.json(QaListResponse.parse(stopped.value), 200)
    })
    .get('/:slug/qa/:issue', async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      const issue = QaIssueId.safeParse(c.req.param('issue'))
      if (!slug.success || !issue.success) return notFound(c, 'no QA item has this name')
      const read = await qa.item(slug.data, issue.data)
      if (!read.ok) return failed(c, read.error)
      if (read.value === 'notFound') return notFound(c, 'no QA item has this name')
      return c.json(QaItemDetailResponse.parse(read.value), 200)
    })
    .post('/:slug/qa/:issue/launch', smallJson, jsonOnly, jsonBody(QaActionRequest), async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      const issue = QaIssueId.safeParse(c.req.param('issue'))
      if (!slug.success || !issue.success) return notFound(c, 'no QA item has this name')
      const launched = await qa.launch(slug.data, issue.data)
      if (!launched.ok) return actionFailed(c, launched.error)
      if (launched.value === 'notFound') return notFound(c, 'no QA item has this name')
      return c.json(QaItemResponse.parse({ item: launched.value }), 200)
    })
    .post('/:slug/qa/:issue/stop', smallJson, jsonOnly, jsonBody(QaActionRequest), async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      const issue = QaIssueId.safeParse(c.req.param('issue'))
      if (!slug.success || !issue.success) return notFound(c, 'no QA item has this name')
      const stopped = await qa.stop(slug.data, issue.data)
      if (!stopped.ok) return actionFailed(c, stopped.error)
      if (stopped.value === 'notFound') return notFound(c, 'no QA item has this name')
      return c.json(QaItemResponse.parse({ item: stopped.value }), 200)
    })
    .put('/:slug/qa/:issue/drafts/:draft', jsonLimit(maxDraftBytes), jsonOnly, jsonBody(QaDraftRequest), async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      const issue = QaIssueId.safeParse(c.req.param('issue'))
      const draft = QaDraftId.safeParse(c.req.param('draft'))
      if (!slug.success || !issue.success || !draft.success) return notFound(c, 'no QA draft has this name')
      const saved = await qa.saveDraft(slug.data, issue.data, draft.data, c.req.valid('json'))
      if (!saved.ok) return failed(c, saved.error)
      if (saved.value === 'notFound') return notFound(c, 'no QA item has this name')
      return c.json(QaDraftResponse.parse({ draft: saved.value }), 200)
    })
    .delete('/:slug/qa/:issue/drafts/:draft', async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      const issue = QaIssueId.safeParse(c.req.param('issue'))
      const draft = QaDraftId.safeParse(c.req.param('draft'))
      if (!slug.success || !issue.success || !draft.success) return notFound(c, 'no QA draft has this name')
      const deleted = await qa.deleteDraft(slug.data, issue.data, draft.data)
      if (!deleted.ok) return failed(c, deleted.error)
      if (deleted.value === 'notFound') return notFound(c, 'no QA item has this name')
      return c.body(null, 204)
    })
    .post('/:slug/qa/:issue/review', smallJson, jsonOnly, jsonBody(QaReviewRequest), async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      const issue = QaIssueId.safeParse(c.req.param('issue'))
      if (!slug.success || !issue.success) return notFound(c, 'no QA item has this name')
      const submitted = await qa.submitReview(slug.data, issue.data, c.req.valid('json').answer)
      if (!submitted.ok) {
        log.warn('qa write failed', { requestId: c.get('requestId'), code: submitted.error.code })
        return failed(c, submitted.error)
      }
      if (submitted.value === 'notFound') return notFound(c, 'no QA item has this name')
      return c.json(QaReviewResponse.parse(submitted.value), 200)
    })
}
