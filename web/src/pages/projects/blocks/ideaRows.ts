// The Ideas tab's data parts (D08 262:2, T08 264:2): the tag chips with their counts, the meta line, the sort and
// the text a search matches. `IdeasList` draws the tab with them.
import { IdeaRow, type IdeaSort, type ProjectPageWords } from '../types.ts'

/** The words the list draws. */
export type IdeaWords = Pick<ProjectPageWords, 'ideas' | 'noIdeas' | 'ideaKinds' | 'ideaStates' | 'ideaTools'>

/** Each tag of `rows` with its number of ideas, the most first, then by name. A tag twice on one idea counts once. */
export function tagChips(rows: IdeaRow[]) {
  const counts = new Map<string, number>()
  for (const tag of rows.flatMap((r) => [...new Set(r.tags)])) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts]
    .sort(([a, n], [b, m]) => m - n || a.localeCompare(b))
    .map(([value, count]) => ({ value, label: value, count }))
}

/** An idea's kind, state and tags as one line, as the idea's page draws them under its title. */
export const ideaMeta = (idea: IdeaRow, words: Pick<IdeaWords, 'ideaKinds' | 'ideaStates'>) =>
  [words.ideaKinds[idea.kind], words.ideaStates[idea.state], ...idea.tags].join(' · ')

/** `rows` in the order of `sort` and `dir`; Updated is the server's order (newest change first), and a tie keeps it. */
export function sorted(rows: IdeaRow[], sort: IdeaSort, dir: 'asc' | 'desc'): IdeaRow[] {
  const kinds = IdeaRow.shape.kind.options
  const states = IdeaRow.shape.state.options
  const key = (r: IdeaRow) => (sort === 'kind' ? kinds.indexOf(r.kind) : states.indexOf(r.state))
  const asc =
    sort === 'updated'
      ? rows.toReversed()
      : rows.toSorted((a, b) => (sort === 'title' ? a.title.localeCompare(b.title) : key(a) - key(b)))
  return dir === 'asc' ? asc : sort === 'updated' ? rows : asc.toReversed()
}

/** The text a search matches: the title, the summary, the tags and the kind and state words, in lower case. */
export const ideaText = (idea: IdeaRow, words: IdeaWords) =>
  [idea.title, idea.summary, words.ideaKinds[idea.kind], words.ideaStates[idea.state], ...idea.tags]
    .join(' ')
    .toLowerCase()
