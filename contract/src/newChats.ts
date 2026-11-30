// Start a new chat from the app (slice W3): `POST /api/chats` starts Claude
// in a new pane beside a chat, or in a new tab of a workspace, and answers
// with its pane and, once Claude has a session, its chat ID. The server
// starts it only in a folder under its chat root, with no flag that skips
// a permission, and answers no prompt of the new chat: a start that waits
// for the owner (such as Claude's folder trust question) is `needsYou`.
// `POST /api/chats/:chat/model` restarts a chat with a new model (slice W10).
import { z } from 'zod'
import { ChatId, PaneId, SendId, WorkspaceId } from './ids.ts'
import { SplitDirection } from './layout.ts'
import { ProjectSlug } from './projects.ts'
import { ModelAlias } from './workspaces.ts'

/** A chat's name in herdr and in Claude Code: a small letter, then at most 31 small letters, digits, "-" or "_". */
export const ChatName = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/)

/** The agent kinds that `POST /api/chats` can start. */
export const StartChatKind = z.enum(['claude', 'agy'])
export type StartChatKind = z.infer<typeof StartChatKind>

/** An Antigravity (`agy`) model ID, such as `gemini-4-neon-high` or `claude-opus-5-5-high`. */
export const AgyModel = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/)
export type AgyModel = z.infer<typeof AgyModel>

/** Any model ID accepted by `POST /api/chats` or `POST /api/chats/:chat/model`: a Claude alias or an Antigravity model ID. */
export const ChatModel = z.union([ModelAlias, AgyModel])
export type ChatModel = z.infer<typeof ChatModel>

/** One Antigravity model from `GET /api/chats/agy-models`. */
export const AgyModelOption = z.strictObject({ id: AgyModel, label: z.string().min(1) })
export type AgyModelOption = z.infer<typeof AgyModelOption>

/** The response of `GET /api/chats/agy-models`: the models available in the local `agy` CLI. */
export const AgyModelsResponse = z.strictObject({ models: z.array(AgyModelOption) })
export type AgyModelsResponse = z.infer<typeof AgyModelsResponse>

/**
 * The body of `POST /api/chats`: a Claude or Antigravity chat with an optional name (the server picks one when it has
 * none) and an optional model (a Claude alias for `claude`, or an `agy` model ID for `agy`), in a new pane beside the
 * chat `beside` (in its folder) or in a new tab of `workspace` (in the folder of its first pane), with no focus change;
 * herdr labels a new tab with its next number. A `project` place (NCC-129) starts it in the brain project's code
 * folder: a new tab of the workspace whose first pane is in that folder, else a new workspace labelled with the slug;
 * the server tags the pane with the project. `createId` is the page's ID of this start, so a retry starts no second
 * chat.
 */
export const StartChatRequest = z
  .strictObject({
    kind: StartChatKind,
    name: ChatName.optional(),
    model: ChatModel.optional(),
    place: z.discriminatedUnion('in', [
      z.strictObject({ in: z.literal('split'), beside: ChatId, direction: SplitDirection }),
      z.strictObject({ in: z.literal('tab'), workspace: WorkspaceId }),
      z.strictObject({ in: z.literal('project'), project: ProjectSlug }),
    ]),
    createId: SendId.optional(),
  })
  .refine(
    (r) =>
      r.model === undefined ||
      (r.kind === 'claude' ? ModelAlias.safeParse(r.model).success : AgyModel.safeParse(r.model).success),
    {
      message: 'model does not match the chat kind',
      path: ['model'],
    },
  )
export type StartChatRequest = z.infer<typeof StartChatRequest>

/**
 * The state of a new chat: `ready` for input, `needsYou` when it waits for the owner's answer in the chat, or
 * `starting` when it was not ready in 30 s; the workspaces list then shows it, by its pane, when it is.
 */
export const StartState = z.enum(['ready', 'needsYou', 'starting'])
export type StartState = z.infer<typeof StartState>

/** The answer to a start (201): the new pane, the chat ID once Claude has a session, and the state. */
export const StartChatResponse = z.strictObject({ pane: PaneId, chat: ChatId.optional(), state: StartState })
export type StartChatResponse = z.infer<typeof StartChatResponse>

/**
 * The body of `POST /api/chats/:chat/model` (slice W10): restart an idle Claude chat in its own pane with the same
 * session and a new model, as `/model` would also save the owner's default. `confirm` must be the chat's ID. The
 * restart keeps each flag of the chat's first command line that the server knows, and refuses one it does not
 * know or one that skips a permission; settings from that line that are not flags (environment variables) are not
 * kept.
 */
export const RestartModelRequest = z.strictObject({ model: ChatModel, confirm: ChatId })
export type RestartModelRequest = z.infer<typeof RestartModelRequest>

/** A Claude session's ID. */
export const SessionId = z.uuid()

/**
 * The answer to a restart: 200 with the chat (the same session, so the same chat ID) and its state as for a start,
 * or 502 with `failed` and the session, when the old chat ended and the new one did not start with that session;
 * the server tries no second start, and the owner resumes it in the terminal (`claude --resume <session>`).
 */
export const RestartModelResponse = z.union([
  z.strictObject({ state: StartState, chat: ChatId }),
  z.strictObject({ state: z.literal('failed'), session: SessionId }),
])
export type RestartModelResponse = z.infer<typeof RestartModelResponse>
