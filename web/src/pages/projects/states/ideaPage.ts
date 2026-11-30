// Projects D09 (references/projects/D09, Figma yJaVpShE9RVoQwUeUBnMQ4 node
// 266:2 "Desktop / Idea", d-135): the page of the idea "Speech to text in
// the-bridge" on NCC-1701's Ideas tab, on the desktop. The idea is the
// frame's design data of 2026-11-26, word for word, except the owner's name,
// which the secret scan keeps out of web/ ("the owner"). Its Open questions
// list is taken out of the text, as the loader does (../ideaBody.ts). The
// other idea page states share it.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { IdeaPage, ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'

const speechIdea = {
  row: {
    id: '110178e6-1ceb-4bc4-ac05-7181dec9296a',
    title: 'Speech to text in the-bridge',
    summary: 'Dictation in the composer of the-bridge that is better than built-in dictation.',
    tags: ['area/the-bridge'],
    kind: 'idea',
    state: 'open',
    updated: '23 Nov',
  },
  body: `# Speech to text in the-bridge

Dictation in the composer of the-bridge that is better than the dictation built into the iPad and the phone, with the words showing live as the owner speaks.

> I would want live words if it’s possible. I would want to compare the two options because I don’t want any latency

## Requirements from the owner

- Live words: the text shows while the owner speaks.
- No noticeable delay.
- Better than Apple dictation.

## The two engines to compare

- Local on the Mac: free, and the audio stays on the tailnet.
- Cloud speech API: paid per minute, and the audio goes to the provider.

## Test plan

A lab prototype in a local worktree, lab-dictation, with a microphone button and a Local or Cloud switch. Each try shows the delay to the first word and to the final text.
`,
  file: 'ideas/speech-to-text.md',
  questions: [
    'Which local models and which cloud provider to try.',
    'Whether the cleanup step runs locally or on Claude Haiku.',
    'Where the word list of project names lives.',
  ],
  source: { kind: 'chat', day: '23 Nov' },
  links: [
    { kind: 'idea', title: 'Rapid prototype lab', ideaId: 'b722d7b0-f0c5-4844-b72d-f1b127f477c5' },
    { kind: 'decision', title: 'd-112 Push and machine load' },
    { kind: 'decision', title: 'd-119 Settings page from the lab' },
  ],
} satisfies IdeaPage

/** The idea's page on NCC-1701's Ideas tab, with no menu open. */
export const ideaPageUi = { open: 'ncc-1701', tab: 'ideas', idea: speechIdea.row.id } satisfies ProjectsUi

export const ideaPage = {
  title: 'The page of the idea "Speech to text in the-bridge" on the desktop',
  frames: [{ id: 'D09', node: '266:2', viewport: 'desktop' }],
  data: { ...menuOpen.data, railBadge: 0, idea: speechIdea },
  ui: ideaPageUi,
} satisfies ScreenState<ProjectsData, ProjectsUi>
