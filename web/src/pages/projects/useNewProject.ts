// New project & Edit details form for ProjectsPage.tsx (increment four, R1–R8):
// the draft, the folder of the name as typed (create mode) and Create project / Save.
// Only the newest folder answer counts, as answers can cross. A create/save that
// misses keeps the form and its values with one line. On fixtures (`live` false)
// no read or write goes out.
import { ProjectIconName } from '@bridge/contract'
import { useRef, useState } from 'react'
import type { NewProjectDraft } from './blocks/NewProjectFields.tsx'
import type { NewProjectView } from './blocks/NewProjectForm.tsx'
import { createProject, readSlug, type SlugCheck, updateProject } from './liveProjects.ts'
import type { ProjectCard } from './types.ts'

const empty: NewProjectDraft = { name: '', purpose: '', icon: null }

type Form = {
  /** Undefined when creating a new project; the project's slug when editing details (R8). */
  editingSlug?: string | undefined
  draft: NewProjectDraft
  picking: boolean
  folder?: SlugCheck & { name: string }
  line?: string
}

/** The form's view while it is open, `open` (create) and `openEdit` (edit details). */
export function useNewProject(live: boolean, onCreated: (slug: string) => void, onUpdated?: () => void) {
  const [form, setForm] = useState<Form | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const askedRef = useRef(0)
  const update = (change: Partial<Form>) => {
    setForm((f) => (f === undefined ? f : { ...f, ...change }))
  }
  const close = () => {
    askedRef.current += 1
    formRef.current += 1
    setForm(undefined)
  }
  // The open form's number: an answer for a form that closed is not this form's.
  const formRef = useRef(0)
  const checkFolder = (name: string) => {
    askedRef.current += 1
    const mine = askedRef.current
    if (name.trim() === '') return
    void readSlug(name).then((check) => {
      if (mine === askedRef.current) update({ folder: { ...check, name } })
    })
  }
  const onChange = (change: Partial<NewProjectDraft>) => {
    if (form === undefined) return
    const draft = { ...form.draft, ...change }
    update({ draft })
    if (form.editingSlug === undefined && change.name !== undefined && live) checkFolder(draft.name)
  }
  const isEditing = form?.editingSlug !== undefined
  const folder = isEditing
    ? { line: `Folder: ${form.editingSlug}`, free: true }
    : form?.folder?.name === form?.draft.name
      ? form?.folder
      : undefined
  const onSubmit = () => {
    if (form === undefined) return
    const sent = formRef.current
    setBusy(true)
    if (form.editingSlug !== undefined) {
      void updateProject(form.editingSlug, form.draft).then((saved) => {
        setBusy(false)
        if (sent !== formRef.current) return
        if (!saved.ok) {
          update({ line: saved.error })
          return
        }
        close()
        onUpdated?.()
      })
      return
    }
    void createProject(form.draft).then((made) => {
      setBusy(false)
      if (sent !== formRef.current) return
      if (!made.ok) {
        update({ line: made.error.line })
        if (made.error.unknown) checkFolder(form.draft.name)
        return
      }
      close()
      onCreated(made.value)
    })
  }
  const view: NewProjectView | undefined =
    form === undefined
      ? undefined
      : {
          title: isEditing ? 'Edit details' : undefined,
          submitLabel: isEditing ? 'Save' : undefined,
          draft: form.draft,
          folder,
          picking: form.picking,
          line: form.line,
          canCreate:
            !busy &&
            (isEditing ? form.draft.name.trim() !== '' : live ? folder?.free === true : form.draft.name.trim() !== ''),
          onCreate: live ? onSubmit : undefined,
          onChange,
          onPickingChange: (picking) => {
            update({ picking })
          },
          onClose: close,
        }
  return {
    view,
    open: () => {
      setForm({ draft: empty, picking: false })
    },
    openEdit: (project: ProjectCard) => {
      const parsedIcon = project.icon === null ? null : ProjectIconName.safeParse(project.icon)
      setForm({
        editingSlug: project.slug,
        draft: {
          name: project.name,
          purpose: project.purpose,
          icon: parsedIcon !== null && parsedIcon.success ? parsedIcon.data : null,
        },
        picking: false,
      })
    },
  }
}
