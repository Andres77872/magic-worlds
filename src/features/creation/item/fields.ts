/**
 * Item guided-field registry — built as a playable object: what can the player
 * do with it, and what changes when they do. The `(group, key)` bindings are
 * the round-trip contract with saved cards: do not rename.
 *
 * The bindings are never localized. Everything the author reads resolves through
 * the threaded `t`, and so do the suggestions: those fields are free text, and a
 * card keeps the name it was given in the author's language (`fieldSuggestions`).
 */
import { BookOpen, MapPin, Sparkles, Tags, Zap } from 'lucide-react'
import type { TFunction } from 'i18next'
import type { SuggestOption } from '@/ui/primitives'
import { fieldSuggestions } from '../common/engine/fieldSuggestions'
import type { CardFieldDefinition, GuidedSectionDefinition } from '../common/engine'

/** What each list suggests, in order; `creation.item.options` names and explains them. */
const ITEM_TYPES = [
    'weapon', 'armor', 'tool', 'key', 'clue', 'relic', 'consumable', 'book', 'device', 'container',
    'vehicle', 'trinket', 'instrument', 'prop',
]

const ITEM_RARITIES = ['common', 'uncommon', 'rare', 'legendary', 'unique', 'cursed', 'sacred', 'forbidden']

const ITEM_CONDITIONS = [
    'intact', 'carried', 'equipped', 'hidden', 'lockedAway', 'damaged', 'spent', 'depleted', 'attuned',
    'cursed', 'awakened', 'missing',
]

export function getItemTypeOptions(t: TFunction): SuggestOption[] {
    return fieldSuggestions(t, 'creation.item.options.type', ITEM_TYPES)
}

export function getItemRarityOptions(t: TFunction): SuggestOption[] {
    return fieldSuggestions(t, 'creation.item.options.rarity', ITEM_RARITIES)
}

export function getItemConditionOptions(t: TFunction): SuggestOption[] {
    return fieldSuggestions(t, 'creation.item.options.condition', ITEM_CONDITIONS)
}

const USE = 'Use'
const WHEREABOUTS = 'Whereabouts'
const STORY = 'Story'

const groupDescription = (group: string, t: TFunction): string => {
    switch (group) {
        case USE:
            return t('creation.item.groups.use')
        case WHEREABOUTS:
            return t('creation.item.groups.whereabouts')
        case STORY:
            return t('creation.item.groups.story')
        default:
            return ''
    }
}

const bind = (group: string, key: string, t: TFunction) => ({ group, key, groupDescription: groupDescription(group, t) })

export function getItemFields(t: TFunction): CardFieldDefinition[] {
    return [
        {
            id: 'use.how',
            label: t('creation.item.fields.how.label'),
            helper: t('creation.item.fields.how.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.item.how'),
            defaultActive: true,
            binding: bind(USE, "How It's Used", t),
        },
        {
            id: 'use.activation',
            label: t('creation.item.fields.activation.label'),
            helper: t('creation.item.fields.activation.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.item.activation'),
            binding: bind(USE, 'Activation', t),
        },
        {
            id: 'use.cost',
            label: t('creation.item.fields.cost.label'),
            helper: t('creation.item.fields.cost.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.item.cost'),
            defaultActive: true,
            binding: bind(USE, 'Cost', t),
        },
        {
            id: 'whereabouts.owner',
            label: t('creation.item.fields.owner.label'),
            helper: t('creation.item.fields.owner.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.item.owner'),
            defaultActive: true,
            binding: bind(WHEREABOUTS, 'Owner', t),
        },
        {
            id: 'whereabouts.location',
            label: t('creation.item.fields.location.label'),
            helper: t('creation.item.fields.location.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.item.location'),
            binding: bind(WHEREABOUTS, 'Location', t),
        },
        {
            id: 'whereabouts.condition',
            label: t('creation.item.fields.condition.label'),
            helper: t('creation.item.fields.condition.helper'),
            input: 'suggest',
            options: getItemConditionOptions(t),
            exampleHint: t('creatorAids.examples.item.condition'),
            binding: bind(WHEREABOUTS, 'Condition', t),
        },
        {
            id: 'story.truth',
            label: t('creation.item.fields.truth.label'),
            helper: t('creation.item.fields.truth.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.item.truth'),
            binding: bind(STORY, 'Hidden Truth', t),
        },
        {
            id: 'story.reveal',
            label: t('creation.item.fields.reveal.label'),
            helper: t('creation.item.fields.reveal.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.item.reveal'),
            binding: bind(STORY, 'Reveal Condition', t),
        },
        {
            id: 'story.seekers',
            label: t('creation.item.fields.seekers.label'),
            helper: t('creation.item.fields.seekers.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.item.seekers'),
            binding: bind(STORY, 'Who Wants It', t),
        },
        {
            id: 'story.complication',
            label: t('creation.item.fields.complication.label'),
            helper: t('creation.item.fields.complication.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.item.complication'),
            binding: bind(STORY, 'Complication', t),
        },
    ]
}

export function getItemSections(t: TFunction): GuidedSectionDefinition[] {
    return [
        {
            id: 'effects',
            icon: Sparkles,
            title: t('creation.item.sections.effects.title'),
            description: t('creation.item.sections.effects.description'),
            fieldIds: [],
        },
        {
            id: 'limits',
            icon: Zap,
            title: t('creation.item.sections.limits.title'),
            description: t('creation.item.sections.limits.description'),
            fieldIds: ['use.how', 'use.activation', 'use.cost'],
        },
        {
            id: 'whereabouts',
            icon: MapPin,
            title: t('creation.item.sections.whereabouts.title'),
            description: t('creation.item.sections.whereabouts.description'),
            fieldIds: ['whereabouts.owner', 'whereabouts.location', 'whereabouts.condition'],
        },
        {
            id: 'story',
            icon: BookOpen,
            title: t('creation.item.sections.story.title'),
            description: t('creation.item.sections.story.description'),
            fieldIds: ['story.truth', 'story.reveal', 'story.seekers', 'story.complication'],
        },
        {
            id: 'triggers',
            icon: Tags,
            title: t('creation.item.sections.triggers.title'),
            description: t('creation.item.sections.triggers.description'),
            fieldIds: [],
        },
    ]
}
