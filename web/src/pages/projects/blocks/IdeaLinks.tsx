// The Links panel of an idea's page (d-135, D09): a compact row for each
// brain record that the idea's text links to, with its kind's icon (a bulb
// for an idea, scales for a decision, a hexagon for a feature), its title,
// its kind and a chevron. An idea's row opens that idea's page. The app has
// no decision or feature page yet, so such a row is no button and has no
// chevron, and its meta line says why (NCC-201). With no link it draws
// nothing. Props only.
import { BulbIcon, ChevronRightIcon, FeatureIcon, ListRow, Panel, RuleIcon } from '@eshelton328/component-library-1701'
import type { IdeaLink, ProjectPageWords } from '../types.ts'

// 16 px, as the frames draw them beside the title.
const icons = {
  idea: <BulbIcon size="16" />,
  decision: <RuleIcon size="16" />,
  feature: <FeatureIcon size="16" />,
} as const

export type IdeaLinksProps = {
  links: readonly IdeaLink[]
  words: Pick<ProjectPageWords['ideaPage'], 'links' | 'linkKinds'> & {
    notBuilt: Pick<ProjectPageWords['ideaPage']['notBuilt'], 'link'>
  }
  /** Opens a linked idea's page. */
  onOpen?: ((id: string) => void) | undefined
}

export function IdeaLinks({ links, words, onOpen }: IdeaLinksProps) {
  if (links.length === 0) return null
  return (
    <Panel title={words.links} meta={links.length}>
      {links.map((link) => {
        const id = link.ideaId
        const opens = link.kind === 'idea'
        return (
          <ListRow
            key={`${link.kind}-${link.title}`}
            density="compact"
            title={link.title}
            meta={opens ? words.linkKinds[link.kind] : `${words.linkKinds[link.kind]} · ${words.notBuilt.link}`}
            leading={icons[link.kind]}
            trailing={opens ? <ChevronRightIcon /> : undefined}
            onSelect={
              !opens || id === undefined || onOpen === undefined
                ? undefined
                : () => {
                    onOpen(id)
                  }
            }
          />
        )
      })}
    </Panel>
  )
}
