// The head of a repository card (d-135): its name with its visibility and release pills,
// its role from project.yaml (with the line of GitHub's facts not read), and
// Architecture and View on GitHub ("GitHub" on the phone), secondary, with a
// 16 px icon, md on the desktop and lg elsewhere, as the project's header
// sizes Quick chat. View on GitHub is a plain link that opens a new tab, drawn
// with the library's `button` recipe as `Button` draws it (as Artifacts' Open
// artifact), so the Home Screen app opens Safari. Off GitHub it is left out.
// The buttons sit centred beside the name and role, 12 apart (D02, T02; 8 on the phone, M02); on the
// desktop and the tablet the name and role take the room the buttons leave,
// so the name's pills wrap under the name and the buttons stay at the end
// (T02); only when the buttons do not fit beside the name (a 430 px tablet
// layout, the phone) do they wrap under the role.
// Props only; the entry opens the Architecture tab.
import { Badge, Button, ExternalLinkIcon, LinksIcon } from '@eshelton328/component-library-1701'
import { css, cx } from '../../../../styled-system/css/index.js'
import { button } from '../../../../styled-system/recipes/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectPageWords, RepositoryRow } from '../types.ts'

const head = css({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '12',
})
// minW 0 lets the name and role shrink to the card on the phone, where they do not grow, so a long name or pill wraps
// inside the card.
const titled = css({ display: 'flex', flexDirection: 'column', gap: '4', minW: '[0]' })
const titledGrows = css({ flex: '1' })
// The library `Badge` keeps its label on one line and never shrinks (`whiteSpace: nowrap`, `flexShrink: 0`) and takes no
// class (LIBRARY_GAPS.md, Badge that wraps), so a long release tag such as
// "v1.0.0-beta.133+build.2026-11-28.…" would run past a phone card. Here its pills may shrink and wrap the whole tag.
const nameRow = css({
  display: 'flex',
  alignItems: 'center',
  // A pill that wraps sits 4 under the name, near the frame's 5 (T02); no spacing token is 5.
  columnGap: '8',
  rowGap: '4',
  flexWrap: 'wrap',
  minW: '[0]',
  '& .badge__root': { flexShrink: '1', minW: '[0]', whiteSpace: 'normal', overflowWrap: 'anywhere' },
})
const name = css({ textStyle: 'title', color: 'fg.default', overflowWrap: 'anywhere' })
const role = css({ textStyle: 'small', color: 'fg.muted' })
const actions = css({ display: 'flex', gap: '12', flexWrap: 'wrap', flexShrink: '0' })
const actionsPhone = css({ gap: '8' })

/** The words the head draws. */
type RepositoryHeadWords = Pick<ProjectPageWords, 'visibility' | 'unread' | 'architecture' | 'repository'>

export type RepositoryHeadProps = {
  row: RepositoryRow
  words: RepositoryHeadWords
  layout: Viewport
  /** The ID of the card's name, which names the card. */
  nameId: string
  /** Opens the Architecture tab on this repository. */
  onArchitecture?: ((repo: string) => void) | undefined
}

export function RepositoryHead({ row, words, layout, nameId, onArchitecture }: RepositoryHeadProps) {
  const size = layout === 'desktop' ? 'md' : 'lg'
  const about = row.unread.includes('about') ? [words.unread.about] : []
  const github = row.github
  return (
    <div className={head} data-figma="repository head">
      <div className={layout === 'phone' ? titled : cx(titled, titledGrows)}>
        <div className={nameRow}>
          <h2 id={nameId} className={name}>
            {row.id}
          </h2>
          {row.visibility === null ? null : (
            <Badge variant="pill" tone="idle" label={words.visibility[row.visibility]} />
          )}
          {row.release === null ? null : <Badge variant="pill" tone="idle" label={row.release} />}
        </div>
        <p className={role}>{[row.role, ...about].filter((part) => part !== '').join(' · ')}</p>
      </div>
      <div className={layout === 'phone' ? cx(actions, actionsPhone) : actions}>
        <Button variant="secondary" size={size} keepIconSize onClick={() => onArchitecture?.(row.id)}>
          <LinksIcon size="16" />
          {words.architecture}
        </Button>
        {github === null ? null : (
          <a
            className={button({ variant: 'secondary', size, keepIconSize: true })}
            href={`https://github.com/${encodeURIComponent(github.owner)}/${encodeURIComponent(github.name)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLinkIcon size="16" />
            {layout === 'phone' ? words.repository.githubShort : words.repository.github}
          </a>
        )}
      </div>
    </div>
  )
}
