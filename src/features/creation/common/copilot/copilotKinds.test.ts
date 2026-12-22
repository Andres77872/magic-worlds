import { describe, expect, it } from 'vitest'
import { i18n } from '@/app/i18n'
import type { AssistantCardType } from '@/shared/types/assistant.types'
import { copilot as copy } from '@/app/i18n/locales/copilot'
import { getAdventureFields } from '../../adventure/fields'
import { getCharacterFields } from '../../character/fields'
import { getItemFields } from '../../item/fields'
import { getWorldFields } from '../../world/fields'
import type { CardFieldDefinition } from '../engine/types'
import { isAttribute } from './cardEdits'
import { COPILOT_KINDS, fillPlaces } from './copilotKinds'

const FIELDS: Record<AssistantCardType, CardFieldDefinition[]> = {
    character: getCharacterFields('character', i18n.t), world: getWorldFields(i18n.t), item: getItemFields(i18n.t), adventure_template: getAdventureFields(i18n.t),
}

describe.each(Object.keys(COPILOT_KINDS) as AssistantCardType[])('what the copilot fills and asks in a %s', (cardType) => {
    const { key, fill, interview, card } = COPILOT_KINDS[cardType]

    it('is a field of its editor', () => {
        for (const place of [...fill, ...interview.map((question) => question.place)]) {
            if (isAttribute(place)) {
                expect(FIELDS[cardType].some(({ binding }) => binding.group === place.category && binding.key === place.attribute), `${place.category} · ${place.attribute}`).toBe(true)
            } else expect(card).toContain(place.field)
        }
    })

    it('has its question written in both languages', () => {
        for (const { id } of interview) {
            for (const language of ['en', 'es'] as const) {
                expect((copy[language].kinds[key].questions as Record<string, string>)[id]).toBeTruthy()
            }
        }
    })
})

it('asks a persona for no first message: it opens no chat', () => {
    expect(fillPlaces('character', false)).toContainEqual({ field: 'greeting' })
    expect(fillPlaces('character', true)).not.toContainEqual({ field: 'greeting' })
})
