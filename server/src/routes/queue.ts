// /api/projects/:slug/queue (f-008 increment four): the Queue, priority writes
// (R12) and Move to Linear (R13). A slug or item that the contract does not
// take, or that names no project/item, is 404. A Linear or owners fault on GET
// still answers 200; on a write, Linear faults map to 503/502/500.
import {
  MoveToLinearRequest,
  MoveToLinearResponse,
  ProjectSlug,
  QueueItemId,
  QueuePriorityRequest,
  QueueResponse,
} from '@bridge/contract'
import { type Context, Hono } from 'hono'
import { type AppEnv, errorJson, internalMessage } from '../errors.ts'
import type { Logger } from '../logger.ts'
import type { Queue, QueueWriteFault } from '../services/queue.ts'
import { jsonBody, jsonOnly, smallJson } from './jsonBody.ts'

export function queueRoutes(queue: Queue, log: Logger) {
  const noProject = (c: Context<AppEnv>) =>
    errorJson(c, 'not-found', { path: c.req.path, message: 'no project has this name' })
  const noItem = (c: Context<AppEnv>) =>
    errorJson(c, 'not-found', { path: c.req.path, message: 'the queue has no item with this ID' })
  const writeFailed = (c: Context<AppEnv>, error: QueueWriteFault) => {
    log.error('queue write failed', { requestId: c.get('requestId'), code: error.code })
    if (error.reason === 'unavailable') return errorJson(c, 'linear-unavailable', { message: 'Linear did not answer' })
    if (error.reason === 'badReply')
      return errorJson(c, 'linear-bad-reply', { message: 'Linear answered with something the server does not read' })
    return errorJson(c, 'internal', { message: internalMessage })
  }

  return new Hono<AppEnv>()
    .get('/:slug/queue', async (c) => {
      const requestId = c.get('requestId')
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      if (!slug.success) return noProject(c)
      const read = await queue.read(slug.data)
      if (!read.ok) {
        log.error('projects read failed', { requestId, code: read.error.code })
        return errorJson(c, 'internal', { message: internalMessage })
      }
      if (read.value === 'notFound') return noProject(c)
      const { ownersFault, linearFault } = read.value
      if (ownersFault !== null) log.warn('queue owners failed', { requestId, code: ownersFault })
      if (linearFault !== null) log.warn('queue linear failed', { requestId, code: linearFault })
      return c.json(QueueResponse.parse(read.value.queue), 200)
    })
    .put('/:slug/queue/priority', smallJson, jsonOnly, jsonBody(QueuePriorityRequest), async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      if (!slug.success) return noProject(c)
      const { item, priority } = c.req.valid('json')
      const updated = await queue.setPriority(slug.data, item, priority)
      if (!updated.ok) return writeFailed(c, updated.error)
      if (updated.value === 'notFound') return noItem(c)
      return c.json(QueueResponse.parse(updated.value), 200)
    })
    .post('/:slug/queue/local/:item/linear', smallJson, jsonOnly, jsonBody(MoveToLinearRequest), async (c) => {
      const slug = ProjectSlug.safeParse(c.req.param('slug'))
      if (!slug.success) return noProject(c)
      const item = QueueItemId.safeParse(c.req.param('item'))
      if (!item.success) return noItem(c)
      const moved = await queue.moveToLinear(slug.data, item.data)
      if (!moved.ok) return writeFailed(c, moved.error)
      if (moved.value === 'notFound') return noItem(c)
      if (moved.value === 'noTeam')
        return errorJson(c, 'project-not-ready', {
          state: 'noTeam',
          message: 'project.yaml names no Linear team',
        })
      return c.json(MoveToLinearResponse.parse({ issue: moved.value }), 201)
    })
}
