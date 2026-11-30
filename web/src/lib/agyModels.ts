// Antigravity (`agy`) models for New chat and the chat header model chip: ships a curated list so the picker opens
// immediately with no flash, and refreshes once from `GET /api/chats/agy-models` on the live server.
import { type AgyModelOption, AgyModelsResponse } from '@bridge/contract'
import { useEffect, useState } from 'react'
import { readsLiveServer } from './dataSource.ts'

export const defaultAgyModels: readonly AgyModelOption[] = [
  { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
  { id: 'gemini-4-neon-xhigh', label: 'Gemini 4 Neon (XHigh)' },
  { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)' },
  { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
  { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)' },
  { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)' },
  { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)' },
  { id: 'gemini-4-argon-high', label: 'Gemini 4 Argon (High)' },
  { id: 'gemini-4-argon-medium', label: 'Gemini 4 Argon (Medium)' },
  { id: 'gemini-4-argon-low', label: 'Gemini 4 Argon (Low)' },
  { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)' },
  { id: 'gemini-4-hydrogen-xhigh', label: 'Gemini 4 Hydrogen (XHigh)' },
  { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)' },
  { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)' },
  { id: 'gemini-pro-orchestrator-neon', label: 'Orchestrator (Neon)' },
  { id: 'gemini-pro-orchestrator', label: 'Orchestrator (Carbon)' },
  { id: 'gemini-pro-orchestrator-argon', label: 'Orchestrator (Argon)' },
  { id: 'gemini-3.8-flash-high', label: 'Gemini 3.8 Flash (High)' },
  { id: 'gemini-3.8-flash-medium', label: 'Gemini 3.8 Flash (Medium)' },
  { id: 'gemini-3.8-flash-low', label: 'Gemini 3.8 Flash (Low)' },
  { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
  { id: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium)' },
  { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)' },
  { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)' },
  { id: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium)' },
  { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)' },
  { id: 'gpt-oss-120b-medium', label: 'GPT-OSS 120B (Medium)' },
]

let loaded: readonly AgyModelOption[] | undefined
let inflight: Promise<readonly AgyModelOption[]> | undefined

const knownLabels = new Map<string, string>(defaultAgyModels.map((m) => [m.id, m.label]))

/** Human label for an Antigravity model ID, or undefined if unknown. */
export function agyModelLabel(id: string): string | undefined {
  return knownLabels.get(id)
}

function fetchAgyModels(): Promise<readonly AgyModelOption[]> {
  if (loaded !== undefined) return Promise.resolve(loaded)
  if (inflight !== undefined) return inflight
  inflight = import('./api.ts')
    .then(({ api }) => api.api.chats['agy-models'].$get(undefined, { init: { signal: AbortSignal.timeout(8_000) } }))
    .then(async (res) => {
      if (!res.ok) return defaultAgyModels
      const parsed = AgyModelsResponse.safeParse(await res.json())
      if (!parsed.success || parsed.data.models.length === 0) return defaultAgyModels
      for (const m of parsed.data.models) knownLabels.set(m.id, m.label)
      loaded = parsed.data.models
      return parsed.data.models
    })
    .catch(() => defaultAgyModels)
    .finally(() => {
      inflight = undefined
    })
  return inflight
}

/** Antigravity models: starts with the curated list and refreshes from the live server when available. */
export function useAgyModels(enabled = true): readonly AgyModelOption[] {
  const [models, setModels] = useState<readonly AgyModelOption[]>(() => loaded ?? defaultAgyModels)
  useEffect(() => {
    if (!enabled || !readsLiveServer() || loaded !== undefined) return
    let active = true
    void fetchAgyModels().then((next) => {
      if (active) setModels(next)
    })
    return () => {
      active = false
    }
  }, [enabled])
  return models
}
