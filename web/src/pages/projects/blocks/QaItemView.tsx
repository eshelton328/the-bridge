// A QA item's page on a project's page (f-008 increment three, R11–R14; D07, T07b, T07, M07):
// Back to QA, the title with both pills (status + worktree) and Linear link, a two-column layout on
// desktop and landscape tablet (What to check + Review threads/drafts on the left, Worktree + Submit
// review on the right) and single-column on portrait tablet and phone. Props only.
import type { QaAnswer, QaDraft, QaDraftRequest, QaItemDetailResponse, QaLaunchBlock } from '@bridge/contract'
import {
  ApproveIcon,
  BackRow,
  Badge,
  Button,
  CheckIcon,
  ClipIcon,
  CopyIcon,
  CrossMarkIcon,
  EditIcon,
  ExternalLinkIcon,
  LinearIcon,
  MarkdownView,
  PageHeader,
  Panel,
  PlayIcon,
  Stack,
  StatusPill,
  StopIcon,
  TextField,
  TrashIcon,
} from '@eshelton328/component-library-1701'
import { useState } from 'react'
import { css, cx } from '../../../../styled-system/css/index.js'
import { button } from '../../../../styled-system/recipes/index.js'
import { MarkdownText } from '../../../blocks/MarkdownText.tsx'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectPageWords } from '../types.ts'
import { QaWorktreeMark } from './QaWorktreeMark.tsx'
import { statusTones } from './qaRow.ts'

const blockedReasons: Record<QaLaunchBlock, string> = {
  ciFailing: 'PR checks are failing',
  noPr: 'No pull request in QA check comment',
  noMethod: 'Repository has no launch method',
  noAsk: 'No QA check comment on this issue',
}

const oneColumn = css.raw({
  display: 'grid',
  gap: '20',
  alignItems: 'start',
  gridTemplateColumns: '[minmax(0, 1fr)]',
  gridTemplateAreas: '["worktree" "steps" "review" "submit"]',
})
const twoColumns = css.raw({
  gridTemplateColumns: '[minmax(0, 8fr) minmax(0, 5fr)]',
  gridTemplateRows: '[auto auto 1fr]',
  gridTemplateAreas: '["steps worktree" "review submit" "review ."]',
})
const gridLayout = {
  desktop: css(oneColumn, twoColumns, { pt: '20' }),
  tablet: css(oneColumn, { pt: '20', _landscape: twoColumns }),
  phone: css(oneColumn, { pt: '16', gap: '16' }),
} as const satisfies Record<Viewport, string>

const area = {
  steps: css({ gridArea: 'steps' }),
  worktree: css({ gridArea: 'worktree' }),
  review: css({ gridArea: 'review' }),
  submit: css({ gridArea: 'submit' }),
}

const headerBlock = css({ display: 'flex', flexDirection: 'column', gap: '8', pt: '16' })
const titleRow = css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10' })
const title = css({ textStyle: 'heading', color: 'fg.default' })
const metaRow = css({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '10',
  textStyle: 'small',
  color: 'fg.muted',
})
const linearLink = css({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4',
  color: 'fg.muted',
  textDecoration: 'none',
  _hover: { color: 'fg.default', textDecoration: 'underline' },
})
const panelInner = css({ display: 'flex', flexDirection: 'column', gap: '12', p: '4' })
const stepsList = css({ listStyleType: 'decimal', pl: '20', display: 'flex', flexDirection: 'column', gap: '6' })
const stepItem = css({ textStyle: 'body', color: 'fg.default' })
const muted = css({ textStyle: 'small', color: 'fg.muted' })
const monoUrl = css({
  textStyle: 'monoSm',
  color: 'fg.default',
  bg: 'surface.well',
  borderRadius: 'md',
  px: '10',
  py: '6',
  overflowWrap: 'anywhere',
})
const actionRow = css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8' })
const threadCard = css({
  borderWidth: 'default',
  borderStyle: 'solid',
  borderColor: 'border.default',
  borderRadius: 'md',
  p: '12',
  display: 'flex',
  flexDirection: 'column',
  gap: '10',
})
const replyBox = css({
  pl: '16',
  borderLeftWidth: 'default',
  borderLeftStyle: 'solid',
  borderLeftColor: 'border.default',
  display: 'flex',
  flexDirection: 'column',
  gap: '8',
})
const commentHead = css({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8',
})
const authorRow = css({ display: 'flex', alignItems: 'center', gap: '6' })
const authorName = css({ textStyle: 'label', color: 'fg.default' })
const attachRow = css({ display: 'flex', flexWrap: 'wrap', gap: '6', pt: '4' })
const attachChip = css({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4',
  px: '8',
  py: '2',
  borderRadius: 'full',
  bg: 'surface.well',
  textStyle: 'small',
  color: 'fg.default',
})
const draftCard = css({
  borderWidth: 'default',
  borderStyle: 'dashed',
  borderColor: 'border.default',
  borderRadius: 'md',
  p: '12',
  display: 'flex',
  flexDirection: 'column',
  gap: '8',
  bg: 'surface.well',
})
const textarea = css({
  w: '[100%]',
  minH: '[88px]',
  p: '10',
  borderWidth: 'default',
  borderStyle: 'solid',
  borderColor: 'border.default',
  borderRadius: 'md',
  bg: 'surface.well',
  color: 'fg.default',
  textStyle: 'body',
  resize: 'vertical',
  _focusVisible: { outlineWidth: '[2px]', outlineStyle: 'solid', outlineColor: 'border.focus' },
})
const composerBox = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '10',
  pt: '8',
  borderTopWidth: 'default',
  borderTopStyle: 'solid',
  borderTopColor: 'border.default',
})

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function randomDraftId(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type QaItemViewProps = {
  item: QaItemDetailResponse
  words: Pick<ProjectPageWords, 'qaItem' | 'qaStatuses' | 'qaWorktrees' | 'qaTools'>
  layout?: Viewport | undefined
  busy?: boolean | undefined
  notice?: string | undefined
  onBack?: (() => void) | undefined
  onLaunch?: ((issue: string) => void) | undefined
  onStop?: ((issue: string) => void) | undefined
  onSaveDraft?: ((issue: string, draftId: string, draft: QaDraftRequest) => Promise<boolean>) | undefined
  onDeleteDraft?: ((issue: string, draftId: string) => Promise<boolean>) | undefined
  onSubmitReview?: ((issue: string, answer: QaAnswer) => Promise<boolean>) | undefined
}

export function QaItemView({
  item: detail,
  words,
  layout = 'desktop',
  busy = false,
  notice,
  onBack,
  onLaunch,
  onStop,
  onSaveDraft,
  onDeleteDraft,
  onSubmitReview,
}: QaItemViewProps) {
  const { item } = detail
  const size = layout === 'desktop' ? 'md' : 'lg'
  const [copied, setCopied] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [replyThread, setReplyThread] = useState<string | null>(null)
  const [anchor, setAnchor] = useState('')
  const [text, setText] = useState('')
  const [draftBusy, setDraftBusy] = useState(false)
  const [reviewBusy, setReviewBusy] = useState(false)

  const where = item.repository !== null && item.pr !== null ? `${item.repository}#${String(item.pr)}` : null
  const numbered = detail.steps.map((step, n) => ({ step, key: `${String(n)} ${step}` }))
  const isRunning = item.worktree === 'running' || item.worktree === 'starting'
  const servedUrl = item.phase === 'afterMerge' ? '/' : item.launch.url

  const startEditDraft = (draft: QaDraft) => {
    setEditingId(draft.id)
    setReplyThread(draft.thread)
    setAnchor(draft.anchor ?? '')
    setText(draft.text)
  }

  const resetComposer = () => {
    setEditingId(null)
    setReplyThread(null)
    setAnchor('')
    setText('')
  }

  const handleSaveDraft = async () => {
    if (onSaveDraft === undefined || text.trim() === '') return
    setDraftBusy(true)
    const id = editingId ?? randomDraftId()
    const ok = await onSaveDraft(item.issue, id, {
      thread: replyThread,
      anchor: replyThread === null && anchor.trim() !== '' ? anchor.trim() : null,
      text: text.trim(),
      attachments: [],
    })
    setDraftBusy(false)
    if (ok) resetComposer()
  }

  const handleDeleteDraft = async (draftId: string) => {
    if (onDeleteDraft === undefined) return
    setDraftBusy(true)
    const ok = await onDeleteDraft(item.issue, draftId)
    setDraftBusy(false)
    if (ok && editingId === draftId) resetComposer()
  }

  const handleReview = async (answer: QaAnswer) => {
    if (onSubmitReview === undefined) return
    setReviewBusy(true)
    await onSubmitReview(item.issue, answer)
    setReviewBusy(false)
  }

  const copyUrl = () => {
    if (servedUrl === null) return
    void navigator.clipboard?.writeText(servedUrl).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    })
  }

  return (
    <article data-figma="qa item page">
      <BackRow label={words.qaItem.back} backLabel={words.qaItem.backLabel} onBack={onBack} />
      <div className={headerBlock}>
        <div className={titleRow}>
          <h2 className={title}>{item.title}</h2>
          <StatusPill label={words.qaStatuses[item.status]} tone={statusTones[item.status]} />
          <QaWorktreeMark worktree={item.worktree} label={words.qaWorktrees[item.worktree]} />
        </div>
        <div className={metaRow}>
          <span>{item.issue}</span>
          {where !== null ? <span>· {where}</span> : null}
          <a className={linearLink} href={item.issueUrl} target="_blank" rel="noopener noreferrer">
            <LinearIcon size="12" />
            Open in Linear
            <ExternalLinkIcon size="12" />
          </a>
        </div>
      </div>

      {notice === undefined ? null : (
        <p role="status" className={muted} style={{ paddingTop: 12 }}>
          {notice}
        </p>
      )}

      <div className={gridLayout[layout]}>
        {/* What to check */}
        <section className={area.steps} aria-labelledby="qa-item-steps">
          <Panel>
            <div className={panelInner}>
              <PageHeader title={words.qaItem.steps} level={3} size="pane" />
              {numbered.length === 0 ? (
                <p className={muted}>{words.qaItem.noSteps}</p>
              ) : (
                <ol className={stepsList}>
                  {numbered.map((s) => (
                    <li key={s.key} className={stepItem}>
                      {s.step}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </Panel>
        </section>

        {/* Worktree panel */}
        <section className={area.worktree} aria-labelledby="qa-item-worktree">
          <Panel>
            <div className={panelInner}>
              <PageHeader title="Worktree" level={3} size="pane" />
              <p className={muted}>
                {item.phase === 'afterMerge'
                  ? 'Served app (merged to main)'
                  : detail.method !== null
                    ? `Method: ${detail.method}`
                    : 'No launch method configured'}
              </p>
              {servedUrl !== null ? (
                <Stack gap="8">
                  {item.phase === 'beforeMerge' ? <div className={monoUrl}>{servedUrl}</div> : null}
                  <div className={actionRow}>
                    <a
                      className={cx(button({ variant: 'primary', size }))}
                      href={servedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLinkIcon />
                      {words.qaTools.open}
                    </a>
                    {item.phase === 'beforeMerge' ? (
                      <Button variant="secondary" size={size} onClick={copyUrl}>
                        {copied ? <CheckIcon /> : <CopyIcon />}
                        {copied ? 'Copied' : 'Copy URL'}
                      </Button>
                    ) : null}
                  </div>
                </Stack>
              ) : null}
              {item.phase === 'beforeMerge' ? (
                <div className={actionRow}>
                  {isRunning ? (
                    <Button
                      variant="secondaryDanger"
                      size={size}
                      disabled={busy || onStop === undefined}
                      onClick={() => onStop?.(item.issue)}
                    >
                      <StopIcon />
                      {words.qaTools.stop}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size={size}
                      disabled={busy || onLaunch === undefined || item.launch.blocked !== null}
                      title={item.launch.blocked !== null ? blockedReasons[item.launch.blocked] : undefined}
                      onClick={() => onLaunch?.(item.issue)}
                    >
                      <PlayIcon />
                      {words.qaTools.launch}
                    </Button>
                  )}
                </div>
              ) : null}
              {item.phase === 'beforeMerge' && item.launch.blocked !== null ? (
                <p className={muted}>{blockedReasons[item.launch.blocked]}</p>
              ) : null}
            </div>
          </Panel>
        </section>

        {/* Review panel: threads + drafts + composer */}
        <section className={area.review} aria-labelledby="qa-item-review">
          <Panel>
            <div className={panelInner}>
              <PageHeader title={words.qaItem.review} count={detail.threads.length} level={3} size="pane" />
              {detail.threads.length === 0 && detail.drafts.length === 0 ? (
                <p className={muted}>{words.qaItem.noComments}</p>
              ) : null}

              {detail.threads.map((t) => {
                const root = t.comments[0]
                if (root === undefined) return null
                const replies = t.comments.slice(1)
                return (
                  <div key={root.id} className={threadCard}>
                    <div className={commentHead}>
                      <div className={authorRow}>
                        {t.anchor !== null ? <Badge label={t.anchor} variant="pill" size="xs" /> : null}
                        <span className={authorName}>{root.author.name}</span>
                        <span className={muted}>{formatTime(root.at)}</span>
                      </div>
                      {onSaveDraft !== undefined ? (
                        <Button
                          variant="text"
                          size="sm"
                          onClick={() => {
                            setEditingId(null)
                            setReplyThread(root.id)
                            setAnchor('')
                          }}
                        >
                          Reply
                        </Button>
                      ) : null}
                    </div>
                    <MarkdownView padding="none">
                      <MarkdownText text={root.text} />
                    </MarkdownView>
                    {root.attachments.length > 0 ? (
                      <div className={attachRow}>
                        {root.attachments.map((a) => (
                          <span key={a.id} className={attachChip}>
                            <ClipIcon size="12" />
                            {a.name}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {replies.length > 0 ? (
                      <div className={replyBox}>
                        {replies.map((reply) => (
                          <div key={reply.id}>
                            <div className={authorRow}>
                              <span className={authorName}>{reply.author.name}</span>
                              <span className={muted}>{formatTime(reply.at)}</span>
                            </div>
                            <MarkdownView padding="none">
                              <MarkdownText text={reply.text} />
                            </MarkdownView>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )
              })}

              {detail.drafts.map((draft) => (
                <div key={draft.id} className={draftCard}>
                  <div className={commentHead}>
                    <div className={authorRow}>
                      <Badge label="Draft" variant="pill" tone="needsYou" size="xs" />
                      {draft.anchor !== null ? <Badge label={draft.anchor} variant="pill" size="xs" /> : null}
                      {draft.thread !== null ? <span className={muted}>Reply in thread</span> : null}
                    </div>
                    <div className={actionRow}>
                      <Button variant="text" size="sm" disabled={draftBusy} onClick={() => startEditDraft(draft)}>
                        <EditIcon size="12" />
                        Edit
                      </Button>
                      <Button
                        variant="text"
                        size="sm"
                        disabled={draftBusy}
                        onClick={() => void handleDeleteDraft(draft.id)}
                      >
                        <TrashIcon size="12" />
                        Delete
                      </Button>
                    </div>
                  </div>
                  <MarkdownView padding="none">
                    <MarkdownText text={draft.text} />
                  </MarkdownView>
                  {draft.attachments.length > 0 ? (
                    <div className={attachRow}>
                      {draft.attachments.map((a) => (
                        <span key={a.upload} className={attachChip}>
                          <ClipIcon size="12" />
                          {a.name}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}

              {onSaveDraft !== undefined ? (
                <div className={composerBox}>
                  {replyThread !== null ? (
                    <div className={commentHead}>
                      <span className={muted}>Replying to thread</span>
                      <Button variant="text" size="sm" onClick={resetComposer}>
                        Cancel reply
                      </Button>
                    </div>
                  ) : (
                    <TextField
                      size="form"
                      padding="form"
                      labelStyle="label"
                      label="Part of screen (optional)"
                      placeholder="e.g. Queue panel, Header"
                      value={anchor}
                      onValueChange={setAnchor}
                    />
                  )}
                  <textarea
                    className={textarea}
                    aria-label={replyThread !== null ? 'Reply text' : 'Comment text'}
                    placeholder={replyThread !== null ? 'Write a reply draft…' : 'Write a review comment draft…'}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                  <div className={actionRow}>
                    <Button
                      variant="secondary"
                      size={size}
                      disabled={draftBusy || text.trim() === ''}
                      onClick={() => void handleSaveDraft()}
                    >
                      {editingId !== null ? 'Update draft' : 'Save draft'}
                    </Button>
                    {editingId !== null ? (
                      <Button variant="text" size={size} onClick={resetComposer}>
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </Panel>
        </section>

        {/* Submit review panel */}
        <section className={area.submit} aria-labelledby="qa-item-submit">
          <Panel>
            <div className={panelInner}>
              <PageHeader title="Submit review" level={3} size="pane" />
              <p className={muted}>
                {detail.drafts.length === 0
                  ? 'Posts your QA answer to Linear.'
                  : detail.drafts.length === 1
                    ? 'Posts 1 saved draft and your QA answer to Linear.'
                    : `Posts ${String(detail.drafts.length)} saved drafts and your QA answer to Linear.`}
                {detail.owner !== null ? ' Notifies the owner chat.' : ''}
              </p>
              <Stack gap="8">
                <Button
                  variant="primary"
                  size={size}
                  disabled={reviewBusy || onSubmitReview === undefined}
                  onClick={() => void handleReview('approve')}
                >
                  <ApproveIcon />
                  Approve
                </Button>
                <Button
                  variant="secondary"
                  size={size}
                  disabled={reviewBusy || onSubmitReview === undefined}
                  onClick={() => void handleReview('changes')}
                >
                  <EditIcon />
                  Request changes
                </Button>
                <Button
                  variant="secondaryDanger"
                  size={size}
                  disabled={reviewBusy || onSubmitReview === undefined}
                  onClick={() => void handleReview('deny')}
                >
                  <CrossMarkIcon />
                  Deny
                </Button>
              </Stack>
            </div>
          </Panel>
        </section>
      </div>
    </article>
  )
}
