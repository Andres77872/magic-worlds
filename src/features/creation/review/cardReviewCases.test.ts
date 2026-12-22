/** The review a connected app reads is the server's. It runs these same cases, so both say the same of a card. */
import { describe, expect, it } from 'vitest'
import cases from '@/test/fixtures/cardReviewCases.json'
import { i18n } from '@/app/i18n'
import type { CharacterRole } from '@/shared/types/character.types'
import { adventureDepth, adventureReview, type AdventureNextStep } from '../adventure/adventureDepth'
import { getAdventureFields } from '../adventure/fields'
import { characterDepth, characterReview, type CharacterNextStep } from '../character/characterDepth'
import { getCharacterFields } from '../character/fields'
import { reviewCard, type ReviewFinding } from '../common/engine/cardReview'
import type { CardFieldDefinition } from '../common/engine/types'
import { readCategoryAttribute } from '../common/engine/useGuidedCard'
import { getItemFields } from '../item/fields'
import { itemDepth, itemReview, type ItemNextStep } from '../item/itemDepth'
import { getWorldFields } from '../world/fields'
import { worldDepth, worldReview, type WorldNextStep } from '../world/worldDepth'

interface SavedCard {
    name?: string
    description?: string
    greeting?: string
    triggers?: string[]
    effects?: string[]
    limitations?: string[]
    characters?: unknown[]
    category?: { name: string; description: string; attributes: Record<string, string>[] }[]
}

/** Where each step is settled in a saved card: a field, or the id of a guided field. */
type Steps<Step extends string> = Partial<Record<Step, string>>
const CHARACTER: Steps<CharacterNextStep> = { name: 'name', description: 'description', describeMore: 'description', motivation: 'personality.motivation', greeting: 'greeting', stake: 'personality.fear' }
const WORLD: Steps<WorldNextStep> = { name: 'name', description: 'description', describeMore: 'description', conflict: 'conflict.active', ground: 'scenes.todo', power: 'factions.ruling', secret: 'secrets.truth' }
const ITEM: Steps<ItemNextStep> = { name: 'name', description: 'description', describeMore: 'description', effect: 'effects', use: 'use.how', limit: 'use.cost', whereabouts: 'whereabouts.owner' }
const ADVENTURE: Steps<AdventureNextStep> = { premise: 'description', describeMore: 'description', stake: 'stakes.what', start: 'characters', opening: 'opening.scene', antagonist: 'opposition.antagonist', cast: 'characters' }

function reviewed(kind: string, card: SavedCard) {
    const { t } = i18n
    const role: CharacterRole = kind === 'persona' ? 'persona' : 'character'
    const fields: CardFieldDefinition[] = kind === 'world' ? getWorldFields(t) : kind === 'item' ? getItemFields(t)
        : kind === 'adventure_template' ? getAdventureFields(t) : getCharacterFields(role, t)
    const values = Object.fromEntries(fields.map(({ id, binding }) => [id, readCategoryAttribute(card, binding.group, binding.key)]))
    const { name = '', description = '', greeting = '', triggers = [], effects = [], limitations = [], characters = [] } = card
    const place = (at: string | undefined) => {
        const binding = fields.find(({ id }) => id === at)?.binding
        return !at ? null : binding ? { category: binding.group, attribute: binding.key } : { field: at }
    }
    const answer = (level: number, next: string | undefined, own: ReviewFinding[]) => ({
        level,
        next: place(next),
        findings: reviewCard({ name, description, triggers, categories: [] }, own).map(({ code }) => code),
    })
    if (kind === 'world') {
        const facts = { name, description, values }
        const { level, next } = worldDepth(facts)
        return answer(level, WORLD[next], worldReview(facts))
    }
    if (kind === 'item') {
        const facts = { name, description, effectCount: effects.length, limitationCount: limitations.length, triggerCount: triggers.length, values }
        const { level, next } = itemDepth(facts)
        return answer(level, ITEM[next], itemReview(facts))
    }
    if (kind === 'adventure_template') {
        const facts = { premise: description, castCount: characters.length, values }
        const { level, next } = adventureDepth(facts)
        return answer(level, ADVENTURE[next], adventureReview(facts))
    }
    const facts = { role, name, description, greeting, triggerCount: triggers.length, values }
    const { level, next } = characterDepth(facts)
    // The tie each role is offered first: a persona's bonds, a character's allies.
    return answer(level, next === 'tie' ? role === 'persona' ? 'ties.bonds' : 'ties.allies' : CHARACTER[next], characterReview(facts))
}

describe('the review of a saved card', () => {
    it.each(cases)('$name', ({ kind, card, level, next, findings }) => {
        expect(reviewed(kind, card as SavedCard)).toEqual({ level, next, findings })
    })
})
