// The Links panel of an idea's page (d-135, D09): a compact row for each
// brain record that the idea's text links to, with its kind's icon (a bulb
// for an idea, scales for a decision, a hexagon for a feature), its title,
// its kind and a chevron. An idea's row opens that idea's page; a decision's
// or a feature's row does nothing, as the app has no page for them yet. With
// no link it draws nothing. Props only.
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
  words: Pick<ProjectPageWords['ideaPage'], 'links' | 'linkKinds'>
  /** Opens a linked idea's page. */
  onOpen?: ((id: string) => void) | undefined
}

export function IdeaLinks({ links, words, onOpen }: IdeaLinksProps) {
  if (links.length === 0) return null
  return (
    <Panel title={words.links} meta={links.length}>
      {links.map((link) => {
        const id = link.ideaId
        return (
          <ListRow
            key={`${link.kind}-${link.title}`}
            density="compact"
            title={link.title}
            meta={words.linkKinds[link.kind]}
            leading={icons[link.kind]}
            trailing={<ChevronRightIcon />}
            onSelect={
              id === undefined || onOpen === undefined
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
