// The Repositories tab (f-008 increment two, R2, R8; d-135): one card for each
// repository in `project.yaml` order, each its head (name, visibility, role,
// Architecture and View on GitHub), its stat tiles and its Open PRs, CI jobs
// and Context drift panels; the line of a read
// that missed, or of no repository. A tablet list as wide as `shell.detailWide`
// (an iPad in landscape, T02b) lays each card out as the desktop's row does
// (`useWideCards`). The first card starts 28 under the tabs
// (their 12 gap and 16 here); the cards sit 32 apart, each after the first
// under a rule 24 over its head. D02's rule 219:372 and T02's 221:311 sit 28
// under the card and 28 over the next, which no spacing token has, so the
// rule stays 32 under the card and the head comes 24 under it. On the phone
// (M02) the first card starts 20 under the tabs and the rule sits 20 under
// the card, as the frame draws them. Props only.
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectPageWords, ProjectRepositories } from '../types.ts'
import { RepositoryCard, type RepositoryCardWords } from './RepositoryCard.tsx'
import { useWideCards } from './useWideCards.ts'

const list = {
  wide: css({ display: 'flex', flexDirection: 'column', gap: '32', pt: '16' }),
  phone: css({ display: 'flex', flexDirection: 'column', gap: '20', pt: '8' }),
}
const item = css({
  '& + &': { pt: '24', borderTopWidth: 'default', borderTopStyle: 'solid', borderTopColor: 'border.default' },
})
const line = css({ textStyle: 'small', color: 'fg.muted', px: '10', pt: '12' })

/** The words the list draws. */
type RepositoryWords = RepositoryCardWords & Pick<ProjectPageWords, 'repositories' | 'noRepositories'>

export type RepositoriesListProps = {
  repositories: ProjectRepositories
  words: RepositoryWords
  layout: Viewport
  /** Opens the Architecture tab on a repository. */
  onArchitecture?: ((repo: string) => void) | undefined
  /** Run check of a repository's Context drift panel. */
  onRunDrift?: ((repo: string) => void) | undefined
  /** Opens a link in a new tab: an Open PR row's PR. */
  onLinkOpen?: ((url: string) => void) | undefined
}

export function RepositoriesList(props: RepositoriesListProps) {
  const { repositories, words, layout, onArchitecture, onRunDrift, onLinkOpen } = props
  const [listRef, wideList] = useWideCards()
  const wide = layout === 'desktop' || (layout === 'tablet' && wideList)
  if (repositories.notRead !== undefined)
    return (
      <p role="status" className={line}>
        {repositories.notRead}
      </p>
    )
  if (repositories.rows.length === 0) return <p className={line}>{words.noRepositories}</p>
  return (
    <ul ref={listRef} className={layout === 'phone' ? list.phone : list.wide} aria-label={words.repositories}>
      {repositories.rows.map((row) => (
        <li key={row.id} className={item}>
          <RepositoryCard
            row={row}
            words={words}
            layout={layout}
            wide={wide}
            onArchitecture={onArchitecture}
            onRunDrift={onRunDrift}
            onLinkOpen={onLinkOpen}
          />
        </li>
      ))}
    </ul>
  )
}
