// New project & Edit details fields (increment four, R2, R4, R8; Figma 38:2, 51:2, 48:2):
// Name with its folder line (or why the name cannot be made), "Picture or icon" with the tile
// the card draws and Choose picture (which opens a panel grid of the library's project icons,
// with a second press or "Use initial letter" returning to the first letter), and Description.
// Props only.
import { type ProjectIconName, projectIconNames } from '@bridge/contract'
import { Button, Grid, Panel, Stack, TextArea, TextField } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import { projectIcons, ProjectTile } from './ProjectTile.tsx'

export const newProjectWords = {
  title: 'New project',
  back: 'Projects',
  backLabel: 'Back to Projects',
  cancel: 'Cancel',
  create: 'Create project',
  name: 'Name',
  picture: 'Picture or icon',
  choose: 'Choose picture',
  clearIcon: 'Use initial letter',
  icons: 'Project icons',
  description: 'Description',
} as const

// TextField's `label` label style: Medium 14 in `fg.default`, 6 over the control.
const label = css({ textStyle: 'label', color: 'fg.default' })
const pictureRow = css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12' })
const iconPickerPad = css({ p: '4' })
const missLine = css({ textStyle: 'small', color: 'fg.muted' })
const field = { size: 'form', padding: 'form', labelStyle: 'label' } as const

/** What the form holds; `icon` null draws the name's first letter, as a card does. */
export type NewProjectDraft = { name: string; purpose: string; icon: ProjectIconName | null }

export type NewProjectFieldsProps = {
  draft: NewProjectDraft
  /** The line under Name: "Folder: <slug>" when `free`, else the reason, as the field's error. */
  folder?: { readonly line: string; readonly free: boolean } | undefined
  /** The icon grid shows. */
  picking: boolean
  /** The last create/save miss, such as "Not created — the brain is busy; try again in a moment". */
  line?: string | undefined
  onChange: (change: Partial<NewProjectDraft>) => void
  onPickingChange: (picking: boolean) => void
}

export function NewProjectFields({ draft, folder, picking, line, onChange, onPickingChange }: NewProjectFieldsProps) {
  const words = newProjectWords
  return (
    <Stack gap="20">
      <TextField
        {...field}
        label={words.name}
        placeholder="e.g. HoldemTX"
        value={draft.name}
        onValueChange={(name) => {
          onChange({ name })
        }}
        {...(folder === undefined ? {} : folder.free ? { helperText: folder.line } : { error: folder.line })}
      />
      <Stack gap="8">
        <span className={label}>{words.picture}</span>
        <div className={pictureRow}>
          <ProjectTile name={draft.name} icon={draft.icon} size="picture" />
          <Button
            variant="secondary"
            pressed={picking}
            onClick={() => {
              onPickingChange(!picking)
            }}
          >
            {words.choose}
          </Button>
          {draft.icon !== null ? (
            <Button
              variant="text"
              size="sm"
              onClick={() => {
                onChange({ icon: null })
              }}
            >
              {words.clearIcon}
            </Button>
          ) : null}
        </div>
        {picking ? (
          <Panel>
            <div className={iconPickerPad}>
              <Grid columns="6" gap="8" role="group" aria-label={words.icons}>
                {projectIconNames.map((name) => {
                  const Icon = projectIcons[name]
                  return (
                    <Button
                      key={name}
                      variant={draft.icon === name ? 'primary' : 'secondary'}
                      aria-label={name}
                      pressed={draft.icon === name}
                      onClick={() => {
                        onChange({ icon: draft.icon === name ? null : name })
                      }}
                    >
                      <Icon />
                    </Button>
                  )
                })}
              </Grid>
            </div>
          </Panel>
        ) : null}
      </Stack>
      <TextArea
        {...field}
        label={words.description}
        placeholder="What this project is for in one sentence"
        rows={3}
        value={draft.purpose}
        onValueChange={(purpose) => {
          // Keep single-line as the contract specifies (`purpose` has no line breaks).
          onChange({ purpose: purpose.replace(/[\r\n]+/g, ' ') })
        }}
      />
      {line === undefined ? null : (
        <p role="status" className={missLine}>
          {line}
        </p>
      )}
    </Stack>
  )
}
