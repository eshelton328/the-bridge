// A QA item's page on a project's page (d-135, NCC-191; the live slice,
// plain on every size): Back to QA, the title with its issue,
// `<repository>#<pr>`, status and worktree, What to check with the ask's
// numbered steps (a line when there are none, NCC-223), and Review with each
// thread's comments (author, and the text as Markdown, NCC-224).
// The frames' panels (D07, T07b, T07, M07), the worktree's Open and Stop,
// the times, the drafts and the composer are later PRs'. Props only.
import { BackRow, MarkdownView } from '@eshelton328/component-library-1701'
import type { QaItemDetailResponse } from '@bridge/contract'
import { css } from '../../../../styled-system/css/index.js'
import { MarkdownText } from '../../../blocks/MarkdownText.tsx'
import type { ProjectPageWords } from '../types.ts'

const head = css({ display: 'flex', flexDirection: 'column', gap: '4', pt: '16', pb: '16' })
const title = css({ textStyle: 'heading', color: 'fg.default' })
const meta = css({ textStyle: 'small', color: 'fg.muted' })
const section = css({ display: 'flex', flexDirection: 'column', gap: '8', pb: '24' })
const heading = css({ textStyle: 'small', color: 'fg.muted' })
const body = css({ textStyle: 'body', color: 'fg.default', whiteSpace: 'pre-wrap' })
const steps = css({ listStyleType: 'decimal', pl: '24', display: 'flex', flexDirection: 'column', gap: '4' })
const thread = css({ display: 'flex', flexDirection: 'column', gap: '12', pb: '16' })
const author = css({ textStyle: 'label', color: 'fg.default' })

export type QaItemViewProps = {
  item: QaItemDetailResponse
  words: Pick<ProjectPageWords, 'qaItem' | 'qaStatuses' | 'qaWorktrees'>
  onBack?: (() => void) | undefined
}

export function QaItemView({ item: detail, words, onBack }: QaItemViewProps) {
  const { item } = detail
  const where = item.repository !== null && item.pr !== null ? `${item.repository}#${String(item.pr)}` : null
  const line = [item.issue, where, words.qaStatuses[item.status], words.qaWorktrees[item.worktree]]
    .filter((part) => part !== null)
    .join(' · ')
  // A step's key is its place and text, so two steps with the same words keep their own rows.
  const numbered = detail.steps.map((step, n) => ({ step, key: `${String(n)} ${step}` }))
  return (
    <article>
      <BackRow label={words.qaItem.back} backLabel={words.qaItem.backLabel} onBack={onBack} />
      <div className={head}>
        <h2 className={title}>{item.title}</h2>
        <p className={meta}>{line}</p>
      </div>
      <section className={section} aria-labelledby="qa-item-steps">
        <h3 id="qa-item-steps" className={heading}>
          {words.qaItem.steps}
        </h3>
        {numbered.length === 0 ? (
          <p className={meta}>{words.qaItem.noSteps}</p>
        ) : (
          <ol className={steps}>
            {numbered.map((s) => (
              <li key={s.key} className={body}>
                {s.step}
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className={section} aria-labelledby="qa-item-review">
        <h3 id="qa-item-review" className={heading}>
          {words.qaItem.review}
        </h3>
        {detail.threads.length === 0 ? (
          <p className={meta}>{words.qaItem.noComments}</p>
        ) : (
          <ul aria-label={words.qaItem.review}>
            {detail.threads.map((t) => (
              <li key={t.comments[0]?.id}>
                <ul className={thread}>
                  {t.comments.map((c) => (
                    <li key={c.id}>
                      <p className={author}>{c.author.name}</p>
                      <MarkdownView padding="none">
                        <MarkdownText text={c.text} />
                      </MarkdownView>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  )
}
