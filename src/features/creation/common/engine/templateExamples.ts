import type { TFunction } from 'i18next'
import type { CardTemplate } from './types'

/** The name an example is filed under: the last part of the field's id (`voice.speech` → `speech`). */
const exampleName = (fieldId: string) => fieldId.slice(fieldId.lastIndexOf('.') + 1)

/** The faint example of each guided field the template opens, in the language of the interface. */
export function templateHints(t: TFunction, template: CardTemplate | null | undefined): Record<string, string> {
    if (!template?.examplesKey) return {}
    return Object.fromEntries(template.fieldIds.map((id) => [id, t(`${template.examplesKey}.${exampleName(id)}`)]))
}

/** The same for the card's own fields the template speaks for, by field name. */
export function templateCardExamples(t: TFunction, template: CardTemplate | null | undefined): Record<string, string | undefined> {
    if (!template?.examplesKey) return {}
    return Object.fromEntries((template.cardFields ?? []).map((name) => [name, t(`${template.examplesKey}.${name}`)]))
}
