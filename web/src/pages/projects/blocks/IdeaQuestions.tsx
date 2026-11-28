// The Open questions panel of an idea's page (d-135, D09): the items of
// the record's "## Open questions" list (../ideaBody.ts), with their count,
// drawn as the Markdown list they are, so a link or code in a question
// works as it does in the text. With none it draws nothing. Props only.
import { MarkdownView, Panel } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import { MarkdownText } from '../../../blocks/MarkdownText.tsx'

// The frames leave about 30 under the last item: the panel's own 12 and the list's last line, plus this.
const list = css({ pb: '8' })

export type IdeaQuestionsProps = {
  /** The panel's title, such as "Open questions". */
  title: string
  /** Each item's Markdown, on one line. */
  questions: readonly string[]
}

export function IdeaQuestions({ title, questions }: IdeaQuestionsProps) {
  if (questions.length === 0) return null
  return (
    <Panel title={title} meta={questions.length}>
      <div className={list}>
        <MarkdownView padding="none">
          <MarkdownText text={questions.map((question) => `- ${question}`).join('\n')} />
        </MarkdownView>
      </div>
    </Panel>
  )
}
