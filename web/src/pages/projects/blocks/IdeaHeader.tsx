// The head of an idea's page (d-135, D09, T09b, T09, M09): Back to Ideas,
// the title, then its state as a pill, its tags after a tag icon, and its
// kind with where it came from ("Idea · from your chat on 23 Nov"). On the
// phone the kind and source take their own line, as M09 draws them. Props
// only; the entry goes back.
import { BackRow, MetaLine, StatusPill, TagIcon, TagsLine } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { IdeaPage, ProjectPageWords } from '../types.ts'

// The phone draws the title at 20 px (M09), the `title` style; the desktop and the tablet at 24, which no style has
// (LIBRARY_GAPS.md), so they take `heading`, as a project's name does.
const titleStyle = css.raw({ color: 'fg.default', pt: '8' })
const title = {
  desktop: css(titleStyle, { textStyle: 'heading' }),
  tablet: css(titleStyle, { textStyle: 'heading' }),
  phone: css(titleStyle, { textStyle: 'title' }),
} as const satisfies Record<Viewport, string>
const meta = {
  wide: css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8', pt: '8' }),
  phone: css({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '8',
    pt: '8',
    '& > :last-child': { flexBasis: 'full' },
  }),
}

export type IdeaHeaderProps = {
  idea: IdeaPage
  words: Pick<ProjectPageWords, 'ideaKinds' | 'ideaStates' | 'ideaBack' | 'ideaBackLabel' | 'ideaPage'>
  layout: Viewport
  onBack?: (() => void) | undefined
}

/** Where the idea came from, as the page words it: "from your chat", with " on 23 Nov" when the day is known. */
const sourceLine = (idea: IdeaPage, words: IdeaHeaderProps['words']) => {
  if (idea.source === undefined) return null
  const source = words.ideaPage.sources[idea.source.kind]
  const day = idea.source.day
  return day === undefined ? source : words.ideaPage.sourceDay.replace('{source}', source).replace('{day}', day)
}

export function IdeaHeader({ idea, words, layout, onBack }: IdeaHeaderProps) {
  return (
    <header data-figma="idea header">
      <BackRow label={words.ideaBack} backLabel={words.ideaBackLabel} onBack={onBack} />
      <h2 className={title[layout]}>{idea.row.title}</h2>
      <div className={layout === 'phone' ? meta.phone : meta.wide}>
        <StatusPill label={words.ideaStates[idea.row.state]} dot />
        <TagsLine tags={idea.row.tags} icon={<TagIcon />} label={words.ideaPage.tags} size="sm" />
        <MetaLine items={[words.ideaKinds[idea.row.kind], sourceLine(idea, words)]} />
      </div>
    </header>
  )
}
