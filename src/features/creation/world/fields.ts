/**
 * World guided-field registry — built for scene-setting. The `(group, key)`
 * bindings are the round-trip contract with saved cards: do not rename.
 *
 * The bindings are never localized. Everything the author reads resolves through
 * the threaded `t`, and so do the genre suggestions: genre is free text, and a card
 * keeps the name it was given in the author's language (`fieldSuggestions`). The
 * kind of place is the exception: the card stores one of a fixed set of values and
 * the screen shows its name (`worldPlaceTypeLabel`).
 */
import { CloudMoon, Crown, Flame, KeyRound, Map, Tags } from 'lucide-react'
import type { TFunction } from 'i18next'
import type { SelectOption, SuggestOption } from '@/ui/primitives'
import { CUSTOM_WORLD_PLACE_TYPE, worldPlaceTypeOptions } from '@/shared'
import { fieldSuggestions } from '../common/engine/fieldSuggestions'
import type { CardFieldDefinition, GuidedSectionDefinition } from '../common/engine'

/** The stored Setting / Place type category binding. The `group`/`key` are
 * saved-card data; the description resolves through `t`. */
export const PLACE_TYPE_MIRROR = {
    group: 'Setting',
    key: 'Place type',
} as const

/** The Place type mirror with its description resolved through `t`. */
export function placeTypeMirror(t: TFunction) {
    return { ...PLACE_TYPE_MIRROR, groupDescription: t('creation.world.placeTypeMirror') }
}

const PLACE_TYPE_DESCRIPTION_KEYS: Record<string, string> = {
    world: 'creation.world.options.placeType.world',
    place: 'creation.world.options.placeType.place',
    continent: 'creation.world.options.placeType.continent',
    country: 'creation.world.options.placeType.country',
    region: 'creation.world.options.placeType.region',
    city: 'creation.world.options.placeType.city',
    settlement: 'creation.world.options.placeType.settlement',
    landmark: 'creation.world.options.placeType.landmark',
    plane: 'creation.world.options.placeType.plane',
}

/** The shared kinds of place with an example of each, after the option of not choosing one. */
export function getPlaceTypeSelectOptions(t: TFunction): SelectOption[] {
    return [
        { value: '', label: t('creation.world.options.placeType.none') },
        ...worldPlaceTypeOptions().map((option) => ({
            ...option,
            description: PLACE_TYPE_DESCRIPTION_KEYS[option.value] ? t(PLACE_TYPE_DESCRIPTION_KEYS[option.value]) : undefined,
        })),
        { value: CUSTOM_WORLD_PLACE_TYPE, label: t('creation.world.options.placeType.customLabel'), description: t('creation.world.options.placeType.custom') },
    ]
}

/** What the genre list suggests, in order; `creation.world.options` names and explains them. */
const GENRES = [
    'highFantasy', 'darkFantasy', 'gothicHorror', 'cosmicHorror', 'sciFi', 'cyberpunk', 'steampunk',
    'solarpunk', 'postApocalyptic', 'urbanFantasy', 'historical', 'mythic', 'fairyTale',
    'politicalIntrigue', 'cozy',
]

export function getGenreOptions(t: TFunction): SuggestOption[] {
    return fieldSuggestions(t, 'creation.world.options.genre', GENRES)
}

const SENSORY = 'Sensory'
const FACTIONS = 'Factions'
const CONFLICT = 'Conflict'
const SECRETS = 'Secrets'
const SCENES = 'Scenes'

const groupDescription = (group: string, t: TFunction): string => {
    switch (group) {
        case SENSORY:
            return t('creation.world.groups.sensory')
        case FACTIONS:
            return t('creation.world.groups.factions')
        case CONFLICT:
            return t('creation.world.groups.conflict')
        case SECRETS:
            return t('creation.world.groups.secrets')
        case SCENES:
            return t('creation.world.groups.scenes')
        default:
            return ''
    }
}

const bind = (group: string, key: string, t: TFunction) => ({ group, key, groupDescription: groupDescription(group, t) })

export function getWorldFields(t: TFunction): CardFieldDefinition[] {
    return [
        {
            id: 'sensory.sights',
            label: t('creation.world.fields.sights.label'),
            helper: t('creation.world.fields.sights.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.sights'),
            defaultActive: true,
            binding: bind(SENSORY, 'Sights', t),
        },
        {
            id: 'sensory.sounds',
            label: t('creation.world.fields.sounds.label'),
            helper: t('creation.world.fields.sounds.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.sounds'),
            defaultActive: true,
            binding: bind(SENSORY, 'Sounds', t),
        },
        {
            id: 'sensory.smells',
            label: t('creation.world.fields.smells.label'),
            helper: t('creation.world.fields.smells.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.smells'),
            binding: bind(SENSORY, 'Smells & Air', t),
        },
        {
            id: 'sensory.weather',
            label: t('creation.world.fields.weather.label'),
            helper: t('creation.world.fields.weather.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.weather'),
            binding: bind(SENSORY, 'Weather & Light', t),
        },
        {
            id: 'factions.ruling',
            label: t('creation.world.fields.ruling.label'),
            helper: t('creation.world.fields.ruling.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.ruling'),
            defaultActive: true,
            binding: bind(FACTIONS, 'Ruling Power', t),
        },
        {
            id: 'factions.rival',
            label: t('creation.world.fields.rival.label'),
            helper: t('creation.world.fields.rival.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.rival'),
            defaultActive: true,
            binding: bind(FACTIONS, 'Rival Power', t),
        },
        {
            id: 'factions.wildcard',
            label: t('creation.world.fields.wildcard.label'),
            helper: t('creation.world.fields.wildcard.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.wildcard'),
            binding: bind(FACTIONS, 'Wildcard', t),
        },
        {
            id: 'conflict.active',
            label: t('creation.world.fields.active.label'),
            helper: t('creation.world.fields.active.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.active'),
            defaultActive: true,
            binding: bind(CONFLICT, 'Active Conflict', t),
        },
        {
            id: 'conflict.scarcity',
            label: t('creation.world.fields.scarcity.label'),
            helper: t('creation.world.fields.scarcity.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.scarcity'),
            binding: bind(CONFLICT, 'Scarcity', t),
        },
        {
            id: 'conflict.changing',
            label: t('creation.world.fields.changing.label'),
            helper: t('creation.world.fields.changing.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.changing'),
            binding: bind(CONFLICT, "What's Changing", t),
        },
        {
            id: 'secrets.truth',
            label: t('creation.world.fields.truth.label'),
            helper: t('creation.world.fields.truth.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.truth'),
            binding: bind(SECRETS, 'Hidden Truth', t),
        },
        {
            id: 'secrets.who',
            label: t('creation.world.fields.who.label'),
            helper: t('creation.world.fields.who.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.who'),
            binding: bind(SECRETS, 'Who Knows', t),
        },
        {
            id: 'secrets.reveal',
            label: t('creation.world.fields.reveal.label'),
            helper: t('creation.world.fields.reveal.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.reveal'),
            binding: bind(SECRETS, 'Reveal Condition', t),
        },
        {
            id: 'scenes.todo',
            label: t('creation.world.fields.todo.label'),
            helper: t('creation.world.fields.todo.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.todo'),
            defaultActive: true,
            binding: bind(SCENES, 'Things to Do', t),
        },
        {
            id: 'scenes.landmarks',
            label: t('creation.world.fields.landmarks.label'),
            helper: t('creation.world.fields.landmarks.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.landmarks'),
            binding: bind(SCENES, 'Landmarks', t),
        },
        {
            id: 'scenes.dangers',
            label: t('creation.world.fields.dangers.label'),
            helper: t('creation.world.fields.dangers.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.world.dangers'),
            binding: bind(SCENES, 'Dangers', t),
        },
    ]
}

export function getWorldSections(t: TFunction): GuidedSectionDefinition[] {
    return [
        {
            id: 'atmosphere',
            icon: CloudMoon,
            title: t('creation.world.sections.atmosphere.title'),
            description: t('creation.world.sections.atmosphere.description'),
            fieldIds: ['sensory.sights', 'sensory.sounds', 'sensory.smells', 'sensory.weather'],
        },
        {
            id: 'powers',
            icon: Crown,
            title: t('creation.world.sections.powers.title'),
            description: t('creation.world.sections.powers.description'),
            fieldIds: ['factions.ruling', 'factions.rival', 'factions.wildcard'],
        },
        {
            id: 'pressure',
            icon: Flame,
            title: t('creation.world.sections.pressure.title'),
            description: t('creation.world.sections.pressure.description'),
            fieldIds: ['conflict.active', 'conflict.scarcity', 'conflict.changing'],
        },
        {
            id: 'secrets',
            icon: KeyRound,
            title: t('creation.world.sections.secrets.title'),
            description: t('creation.world.sections.secrets.description'),
            fieldIds: ['secrets.truth', 'secrets.who', 'secrets.reveal'],
        },
        {
            id: 'ground',
            icon: Map,
            title: t('creation.world.sections.ground.title'),
            description: t('creation.world.sections.ground.description'),
            fieldIds: ['scenes.todo', 'scenes.landmarks', 'scenes.dangers'],
        },
        {
            id: 'triggers',
            icon: Tags,
            title: t('creation.world.sections.triggers.title'),
            description: t('creation.world.sections.triggers.description'),
            fieldIds: [],
        },
    ]
}
