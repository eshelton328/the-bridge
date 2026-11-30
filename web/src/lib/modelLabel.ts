// How the app writes a model: the Claude model families a live chat's model chip offers (W10), as `claude --model` takes them
// (the contract's `ModelAlias`), and how the app writes each: "sonnet" is "Sonnet".
import { ModelAlias } from '@bridge/contract'
import { agyModelLabel } from './agyModels.ts'

export const modelFamilies = {
  fable: 'Fable',
  opus: 'Opus',
  sonnet: 'Sonnet',
  haiku: 'Haiku',
} as const satisfies Record<ModelAlias, string>

/** The families in the contract's order, as the chip's menu lists them. */
export const modelChoices: readonly ModelAlias[] = ModelAlias.options

const isFamily = (name: string): name is keyof typeof modelFamilies => Object.hasOwn(modelFamilies, name)

/**
 * A model ID as the app writes it: "claude-opus-5-5" is "Opus 5.5", "gpt-5.5" is "GPT-5.5". A family alone, as the
 * list gives a chat restarted with a new model until its next turn (W10, backend #390), is the family: "sonnet" is
 * "Sonnet".
 */
export function modelLabel(model: string): string {
  if (isFamily(model)) return modelFamilies[model]
  const agy = agyModelLabel(model)
  if (agy !== undefined) return agy
  const claude = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(model)
  const family = claude?.[1]
  if (claude && family !== undefined && isFamily(family))
    return `${modelFamilies[family]} ${claude[2] ?? ''}.${claude[3] ?? ''}`
  if (model.startsWith('gpt-')) return `GPT-${model.slice(4)}`
  return model
}
