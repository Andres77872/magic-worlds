/**
 * Character guided-field registry — built for portrayal. The `(group, key)`
 * bindings below are the round-trip contract with saved cards: do not rename.
 *
 * The registry is role-adaptive: labels/helpers shift for user personas, and
 * `roles`/`defaultActive` drive which fields show per role. Field ids stay
 * constant across roles so values survive toggling.
 *
 * The bindings are never localized. Everything the author reads resolves through
 * the threaded `t`, and so do the suggestions: those fields are free text, and a
 * card keeps the name it was given in the author's language (`fieldSuggestions`).
 */
import { Flame, HeartHandshake, Quote, ScrollText, Shield, Swords, Tags, User } from 'lucide-react'
import type { TFunction } from 'i18next'
import type { SuggestOption } from '@/ui/primitives'
import { fieldSuggestions } from '../common/engine/fieldSuggestions'
import type { CardFieldDefinition, GuidedSectionDefinition } from '../common/engine'
import type { CharacterRole } from '@/shared/types/character.types'

/** What each list suggests, in order; `creation.character.options` names and explains them. */
const RACES = [
    'human', 'elf', 'dwarf', 'halfling', 'orc', 'goblin', 'tiefling', 'dragonkin', 'fae', 'vampire',
    'shapeshifter', 'undead', 'android', 'alien', 'spirit',
]

const ARCHETYPES = [
    'companion', 'mentor', 'guardian', 'trickster', 'rival', 'villain', 'rogue', 'sage', 'innocent',
    'leader', 'outcast', 'wildcard',
]

const SPEECH_STYLES = [
    'gruffWarm', 'menacinglyPolite', 'playfulTeasing', 'formalArchaic', 'scholarly', 'poetic', 'terse',
    'streetSharp', 'warmRambling', 'coldPrecise', 'shyHalting', 'theatrical',
]

/** Race suggestions, for the card's own Race field. */
export function getRaceOptions(t: TFunction): SuggestOption[] {
    return fieldSuggestions(t, 'creation.character.options.race', RACES)
}

const PERSONALITY = 'Personality'
const VOICE = 'Voice'
const RELATIONSHIPS = 'Relationships'
const BOUNDARIES = 'Boundaries'

const groupDescription = (group: string, t: TFunction): string => {
    switch (group) {
        case PERSONALITY:
            return t('creation.character.groups.personality')
        case VOICE:
            return t('creation.character.groups.voice')
        case RELATIONSHIPS:
            return t('creation.character.groups.relationships')
        case BOUNDARIES:
            return t('creation.character.groups.boundaries')
        default:
            return ''
    }
}

const bind = (group: string, key: string, t: TFunction) => ({ group, key, groupDescription: groupDescription(group, t) })

/** The guided enrichment fields, adapted to the current card role. */
export function getCharacterFields(role: CharacterRole, t: TFunction): CardFieldDefinition[] {
    const persona = role === 'persona'
    return [
        {
            id: 'personality.archetype',
            label: t('creation.character.fields.archetype.label'),
            helper: t('creation.character.fields.archetype.helper'),
            input: 'suggest',
            options: fieldSuggestions(t, 'creation.character.options.archetype', ARCHETYPES),
            exampleHint: t('creatorAids.examples.character.archetype'),
            defaultActive: ['character'],
            binding: bind(PERSONALITY, 'Archetype', t),
        },
        {
            id: 'personality.motivation',
            label: persona ? t('creation.character.fields.motivation.labelPersona') : t('creation.character.fields.motivation.label'),
            helper: t('creation.character.fields.motivation.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.motivation'),
            defaultActive: true,
            binding: bind(PERSONALITY, 'Motivation', t),
        },
        {
            id: 'personality.fear',
            label: t('creation.character.fields.fear.label'),
            helper: t('creation.character.fields.fear.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.fear'),
            defaultActive: ['character'],
            binding: bind(PERSONALITY, 'Fear', t),
        },
        {
            id: 'personality.secret',
            label: t('creation.character.fields.secret.label'),
            helper: t('creation.character.fields.secret.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.secret'),
            defaultActive: ['character'],
            binding: bind(PERSONALITY, 'Secret', t),
        },
        {
            id: 'personality.quirks',
            label: t('creation.character.fields.quirks.label'),
            helper: t('creation.character.fields.quirks.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.quirks'),
            binding: bind(PERSONALITY, 'Quirks', t),
        },
        {
            id: 'personality.values',
            label: t('creation.character.fields.values.label'),
            helper: t('creation.character.fields.values.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.values'),
            binding: bind(PERSONALITY, 'Values', t),
        },
        {
            id: 'personality.pressure',
            label: persona ? t('creation.character.fields.pressure.labelPersona') : t('creation.character.fields.pressure.label'),
            helper: persona
                ? t('creation.character.fields.pressure.helperPersona')
                : t('creation.character.fields.pressure.helper'),
            input: 'text',
            exampleHint: t(persona ? 'creatorAids.examples.character.pressurePersona' : 'creatorAids.examples.character.pressure'),
            defaultActive: ['persona'],
            binding: bind(PERSONALITY, 'Pressure', t),
        },
        {
            id: 'voice.speech',
            label: t('creation.character.fields.speech.label'),
            helper: t('creation.character.fields.speech.helper'),
            input: 'suggest',
            options: fieldSuggestions(t, 'creation.character.options.speech', SPEECH_STYLES),
            exampleHint: t('creatorAids.examples.character.speech'),
            defaultActive: ['character'],
            binding: bind(VOICE, 'Speech Style', t),
        },
        {
            id: 'voice.catchphrase',
            label: t('creation.character.fields.catchphrase.label'),
            helper: t('creation.character.fields.catchphrase.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.catchphrase'),
            roles: ['character'],
            binding: bind(VOICE, 'Catchphrase', t),
        },
        {
            id: 'voice.example',
            label: t('creation.character.fields.example.label'),
            helper: t('creation.character.fields.example.helper'),
            input: 'textarea',
            rows: 3,
            exampleHint: t('creatorAids.examples.character.example'),
            roles: ['character'],
            binding: bind(VOICE, 'Example Dialogue', t),
        },
        {
            id: 'voice.wont',
            label: t('creation.character.fields.wont.label'),
            helper: t('creation.character.fields.wont.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.wont'),
            roles: ['character'],
            binding: bind(VOICE, "Won't Discuss", t),
        },
        {
            id: 'ties.allies',
            label: t('creation.character.fields.allies.label'),
            helper: t('creation.character.fields.allies.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.allies'),
            defaultActive: ['character'],
            binding: bind(RELATIONSHIPS, 'Allies', t),
        },
        {
            id: 'ties.rivals',
            label: t('creation.character.fields.rivals.label'),
            helper: t('creation.character.fields.rivals.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.rivals'),
            binding: bind(RELATIONSHIPS, 'Rivals', t),
        },
        {
            id: 'ties.bonds',
            label: persona ? t('creation.character.fields.bonds.labelPersona') : t('creation.character.fields.bonds.label'),
            helper: t('creation.character.fields.bonds.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.bonds'),
            defaultActive: ['persona'],
            binding: bind(RELATIONSHIPS, 'Bonds', t),
        },
        {
            id: 'boundaries.agency',
            label: t('creation.character.fields.agency.label'),
            helper: t('creation.character.fields.agency.helper'),
            input: 'textarea',
            rows: 3,
            exampleHint: t('creatorAids.examples.character.agency'),
            roles: ['persona'],
            defaultActive: ['persona'],
            binding: bind(BOUNDARIES, 'Player Agency', t),
        },
        {
            id: 'boundaries.address',
            label: t('creation.character.fields.address.label'),
            helper: t('creation.character.fields.address.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.address'),
            roles: ['persona'],
            defaultActive: ['persona'],
            binding: bind(BOUNDARIES, 'Address & Pronouns', t),
        },
        {
            id: 'boundaries.lines',
            label: t('creation.character.fields.lines.label'),
            helper: t('creation.character.fields.lines.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.lines'),
            roles: ['persona'],
            defaultActive: ['persona'],
            binding: bind(BOUNDARIES, 'Lines & Veils', t),
        },
        {
            id: 'boundaries.skills',
            label: t('creation.character.fields.skills.label'),
            helper: t('creation.character.fields.skills.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.skills'),
            roles: ['persona'],
            defaultActive: ['persona'],
            binding: bind(BOUNDARIES, 'Skills & Limits', t),
        },
        {
            id: 'boundaries.knownsecrets',
            label: t('creation.character.fields.knownsecrets.label'),
            helper: t('creation.character.fields.knownsecrets.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.character.knownsecrets'),
            roles: ['persona'],
            binding: bind(BOUNDARIES, 'Known Secrets', t),
        },
    ]
}

export interface CharacterSections {
    identity: GuidedSectionDefinition
    portrayal: GuidedSectionDefinition
    drives: GuidedSectionDefinition
    boundaries: GuidedSectionDefinition
    voice: GuidedSectionDefinition
    ties: GuidedSectionDefinition
    traits: GuidedSectionDefinition
    triggers: GuidedSectionDefinition
}

/** All sections in render order, adapted to role. Bespoke sections keep empty fieldIds. */
export function getCharacterSections(role: CharacterRole, t: TFunction): CharacterSections {
    const persona = role === 'persona'
    return {
        identity: {
            id: 'identity',
            icon: User,
            title: t('creation.character.sections.identity.title'),
            description: t('creation.character.sections.identity.description'),
            fieldIds: [],
        },
        portrayal: {
            id: 'portrayal',
            icon: ScrollText,
            title: persona ? t('creation.character.sections.portrayal.titlePersona') : t('creation.character.sections.portrayal.title'),
            description: persona
                ? t('creation.character.sections.portrayal.descriptionPersona')
                : t('creation.character.sections.portrayal.description'),
            fieldIds: [],
        },
        drives: {
            id: 'drives',
            icon: Flame,
            title: persona ? t('creation.character.sections.drives.titlePersona') : t('creation.character.sections.drives.title'),
            description: persona
                ? t('creation.character.sections.drives.descriptionPersona')
                : t('creation.character.sections.drives.description'),
            fieldIds: [
                'personality.archetype',
                'personality.motivation',
                'personality.fear',
                'personality.secret',
                'personality.quirks',
                'personality.values',
                'personality.pressure',
            ],
        },
        boundaries: {
            id: 'boundaries',
            icon: Shield,
            title: t('creation.character.sections.boundaries.title'),
            description: t('creation.character.sections.boundaries.description'),
            fieldIds: [
                'boundaries.agency',
                'boundaries.address',
                'boundaries.lines',
                'boundaries.skills',
                'boundaries.knownsecrets',
            ],
        },
        voice: {
            id: 'voice',
            icon: Quote,
            title: t('creation.character.sections.voice.title'),
            description: t('creation.character.sections.voice.description'),
            fieldIds: ['voice.speech', 'voice.catchphrase', 'voice.example', 'voice.wont'],
        },
        ties: {
            id: 'ties',
            icon: HeartHandshake,
            title: t('creation.character.sections.ties.title'),
            description: t('creation.character.sections.ties.description'),
            fieldIds: ['ties.allies', 'ties.rivals', 'ties.bonds'],
        },
        traits: {
            id: 'traits',
            icon: Swords,
            title: t('creation.character.sections.traits.title'),
            description: t('creation.character.sections.traits.description'),
            fieldIds: [],
        },
        triggers: {
            id: 'triggers',
            icon: Tags,
            title: t('creation.character.sections.triggers.title'),
            description: t('creation.character.sections.triggers.description'),
            fieldIds: [],
        },
    }
}
