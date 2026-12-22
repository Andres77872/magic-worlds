/**
 * What each place of a card is called in its creator, by the name the card
 * stores it under. For a reader that shows a card without its form, such as the
 * review of a change a connected app proposes.
 */
import type { TFunction } from 'i18next'
import { getAdventureFields, getAdventureSections } from '../adventure/fields'
import { getCharacterFields, getCharacterSections } from '../character/fields'
import { isAttribute, type CardPlace } from '../common/copilot/cardEdits'
import type { CardFieldDefinition, GuidedSectionDefinition } from '../common/engine'
import { getItemFields, getItemSections } from '../item/fields'
import { getWorldFields, getWorldSections, PLACE_TYPE_MIRROR } from '../world/fields'

export type LabelledCard = 'character' | 'persona' | 'world' | 'item' | 'adventure_template'

const CHARACTER = {
    name: 'creation.character.fieldsForm.nameLabel',
    description: 'creation.character.fieldsForm.descriptionLabel',
    greeting: 'creatorAids.essentials.greeting',
    system_instructions: 'creation.character.fieldsForm.directionLabel',
    race: 'creation.character.fieldsForm.raceLabel',
    triggers: 'creation.character.fieldsForm.triggersLabel',
}
const FIELDS: Record<LabelledCard, Readonly<Record<string, string>>> = {
    character: CHARACTER,
    persona: { ...CHARACTER, system_instructions: 'creation.character.fieldsForm.directionLabelPersona' },
    world: {
        name: 'creation.world.fieldsForm.nameLabel',
        description: 'creation.world.fieldsForm.descriptionLabel',
        type: 'creation.world.fieldsForm.genreLabel',
        triggers: 'creation.world.fieldsForm.triggersLabel',
    },
    item: {
        name: 'creation.item.fieldsForm.nameLabel',
        alias: 'creation.item.fieldsForm.aliasLabel',
        description: 'creation.item.fieldsForm.descriptionLabel',
        type: 'creation.item.fieldsForm.typeLabel',
        rarity: 'creation.item.fieldsForm.rarityLabel',
        effects: 'creation.item.fieldsForm.effectsLabel',
        requirements: 'creation.item.fieldsForm.requirementsLabel',
        limitations: 'creation.item.fieldsForm.limitationsLabel',
        origin: 'creation.item.fieldsForm.originLabel',
        value: 'creation.item.fieldsForm.valueLabel',
        triggers: 'creation.item.fieldsForm.triggersLabel',
    },
    adventure_template: {
        name: 'creation.adventure.fieldsForm.nameLabel',
        description: 'creation.adventure.fieldsForm.premiseLabel',
        triggers: 'creation.adventure.fieldsForm.triggersLabel',
    },
}
/** An adventure names its cast by the group that chooses it. */
const CAST: Readonly<Record<string, string>> = { characters: 'cast', persona: 'persona', world: 'world' }

function guided(kind: LabelledCard, t: TFunction): { fields: CardFieldDefinition[]; sections: GuidedSectionDefinition[] } {
    if (kind === 'world') return { fields: getWorldFields(t), sections: getWorldSections(t) }
    if (kind === 'item') return { fields: getItemFields(t), sections: getItemSections(t) }
    if (kind === 'adventure_template') return { fields: getAdventureFields(t), sections: getAdventureSections(t) }
    return { fields: getCharacterFields(kind, t), sections: Object.values(getCharacterSections(kind, t)) }
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export interface CardLabels {
    place: (place: CardPlace) => string
    /** The category that shows an attribute, by its name on screen. */
    category: (place: CardPlace) => string | undefined
}

export function cardLabels(kind: LabelledCard, t: TFunction): CardLabels {
    const { fields, sections } = guided(kind, t)
    const guidedAt = (place: CardPlace) => (isAttribute(place)
        ? fields.find(({ binding }) => same(binding.group, place.category) && same(binding.key, place.attribute))
        : undefined)
    return {
        place: (place) => {
            if (isAttribute(place)) {
                const mirror = kind === 'world' && same(place.category, PLACE_TYPE_MIRROR.group) && same(place.attribute, PLACE_TYPE_MIRROR.key)
                return guidedAt(place)?.label ?? (mirror ? t('creation.world.fieldsForm.placeTypeLabel') : place.attribute)
            }
            const cast = kind === 'adventure_template' ? sections.find(({ id }) => id === CAST[place.field]) : undefined
            return cast?.title ?? t(FIELDS[kind][place.field] ?? `copilot.changes.fields.${place.field}`, { defaultValue: place.field.replace(/_/g, ' ') })
        },
        category: (place) => {
            if (!isAttribute(place)) return undefined
            const field = guidedAt(place)
            return sections.find(({ fieldIds }) => field && fieldIds.includes(field.id))?.title ?? place.category
        },
    }
}
