// /api/projects/:slug/queue (f-008 increment four): the Queue. A slug that the
// contract does not take, or that names no project, is 404, and a fault of the
// project record or its PRs 500, as on the other project routes. A Linear or
// owners fault still answers 200; its code goes to the log only.
import { ProjectSlug, QueueResponse } from '@bridge/contract'
import { Hono } from 'hono'
import { type AppEnv, errorJson, internalMessage } from '../errors.ts'
import type { Logger } from '../logger.ts'
import type { Queue } from '../services/queue.ts'

export function queueRoutes(queue: Queue, log: Logger) {
  return new Hono<AppEnv>().get('/:slug/queue', async (c) => {
    const requestId = c.get('requestId')
    const notFound = () => errorJson(c, 'not-found', { path: c.req.path, message: 'no project has this name' })
    const slug = ProjectSlug.safeParse(c.req.param('slug'))
    if (!slug.success) return notFound()
    const read = await queue.read(slug.data)
    if (!read.ok) {
      log.error('projects read failed', { requestId, code: read.error.code })
      return errorJson(c, 'internal', { message: internalMessage })
    }
    if (read.value === 'notFound') return notFound()
    const { ownersFault, linearFault } = read.value
    if (ownersFault !== null) log.warn('queue owners failed', { requestId, code: ownersFault })
    if (linearFault !== null) log.warn('queue linear failed', { requestId, code: linearFault })
    return c.json(QueueResponse.parse(read.value.queue), 200)
  })
}
