import { describe, expect, it } from 'vitest'
import type { IdeaRow } from '../types.ts'
import { tagChips } from './ideaRows.ts'

const row = (id: string, tags: string[]): IdeaRow => ({
  id,
  title: id,
  summary: '',
  tags,
  kind: 'idea',
  state: 'open',
  updated: 'Today',
})

describe('tagChips', () => {
  it('counts the ideas of each tag, the most first, then by name', () => {
    expect(tagChips([row('a', ['voice', 'audit']), row('b', ['voice'])])).toEqual([
      { value: 'voice', label: 'voice', count: 2 },
      { value: 'audit', label: 'audit', count: 1 },
    ])
  })

  it('counts a tag once for an idea that has it twice', () => {
    expect(tagChips([row('a', ['voice', 'voice'])])).toEqual([{ value: 'voice', label: 'voice', count: 1 }])
  })
})
