/**
 * Adventure guided-field registry — built as the opening contract: the exact
 * first image, the stakes and clock, who pushes back, and how the AI game
 * master should run it. The `(group, key)` bindings are the round-trip
 * contract with saved cards: do not rename.
 *
 * The bindings are never localized. Everything the author reads resolves through
 * the threaded `t`, and so do the suggestions: those fields are free text, and a
 * card keeps the name it was given in the author's language (`fieldSuggestions`).
 */
import {
    Clapperboard,
    Globe,
    Hourglass,
    Sunrise,
    Swords,
    Tags,
    Target,
    UserCircle,
    Users,
} from 'lucide-react'
import type { TFunction } from 'i18next'
import type { SuggestOption } from '@/ui/primitives'
import { fieldSuggestions } from '../common/engine/fieldSuggestions'
import type { CardFieldDefinition, GuidedSectionDefinition } from '../common/engine'

/** What each list suggests, in order; `creation.adventure.options` names and explains them. */
const STAKES_AT_RISK = ['life', 'community', 'secret', 'power', 'soul', 'honor', 'freedom', 'world']
const CLOCKS = ['dawn', 'threeDays', 'festival', 'pursuers', 'supplies', 'ritual', 'verdict']
const TONES = ['heroic', 'grim', 'eerie', 'cozy', 'mischievous', 'romantic', 'epic', 'noir', 'whimsical']
const PACINGS = ['slowBurn', 'steady', 'breakneck']
const NARRATIONS = ['cinematic', 'literary', 'sparse', 'conversational']

export function getStakesOptions(t: TFunction): SuggestOption[] {
    return fieldSuggestions(t, 'creation.adventure.options.stakes', STAKES_AT_RISK)
}

const OPENING = 'Opening'
const STAKES = 'Stakes'
const OPPOSITION = 'Opposition'
const SCENES = 'Scenes'
const DIRECTION = 'Direction'

const groupDescription = (group: string, t: TFunction): string => {
    switch (group) {
        case OPENING:
            return t('creation.adventure.groups.opening')
        case STAKES:
            return t('creation.adventure.groups.stakes')
        case OPPOSITION:
            return t('creation.adventure.groups.opposition')
        case SCENES:
            return t('creation.adventure.groups.scenes')
        case DIRECTION:
            return t('creation.adventure.groups.direction')
        default:
            return ''
    }
}

const bind = (group: string, key: string, t: TFunction) => ({ group, key, groupDescription: groupDescription(group, t) })

export function getAdventureFields(t: TFunction): CardFieldDefinition[] {
    return [
        {
            id: 'opening.scene',
            label: t('creation.adventure.fields.scene.label'),
            helper: t('creation.adventure.fields.scene.helper'),
            input: 'textarea',
            rows: 3,
            exampleHint: t('creatorAids.examples.adventure.scene'),
            defaultActive: true,
            binding: bind(OPENING, 'Opening Scene', t),
        },
        {
            id: 'opening.incident',
            label: t('creation.adventure.fields.incident.label'),
            helper: t('creation.adventure.fields.incident.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.adventure.incident'),
            defaultActive: true,
            binding: bind(OPENING, 'Inciting Incident', t),
        },
        {
            id: 'opening.choice',
            label: t('creation.adventure.fields.choice.label'),
            helper: t('creation.adventure.fields.choice.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.adventure.choice'),
            binding: bind(OPENING, 'First Choice', t),
        },
        {
            id: 'stakes.what',
            label: t('creation.adventure.fields.what.label'),
            helper: t('creation.adventure.fields.what.helper'),
            input: 'suggest',
            options: getStakesOptions(t),
            exampleHint: t('creatorAids.examples.adventure.what'),
            defaultActive: true,
            binding: bind(STAKES, "What's at Stake", t),
        },
        {
            id: 'stakes.clock',
            label: t('creation.adventure.fields.clock.label'),
            helper: t('creation.adventure.fields.clock.helper'),
            input: 'suggest',
            options: fieldSuggestions(t, 'creation.adventure.options.clock', CLOCKS),
            exampleHint: t('creatorAids.examples.adventure.clock'),
            defaultActive: true,
            binding: bind(STAKES, 'Ticking Clock', t),
        },
        {
            id: 'stakes.fail',
            label: t('creation.adventure.fields.fail.label'),
            helper: t('creation.adventure.fields.fail.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.adventure.fail'),
            defaultActive: true,
            binding: bind(STAKES, 'If They Fail', t),
        },
        {
            id: 'opposition.antagonist',
            label: t('creation.adventure.fields.antagonist.label'),
            helper: t('creation.adventure.fields.antagonist.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.adventure.antagonist'),
            defaultActive: true,
            binding: bind(OPPOSITION, 'Antagonist', t),
        },
        {
            id: 'opposition.goal',
            label: t('creation.adventure.fields.goal.label'),
            helper: t('creation.adventure.fields.goal.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.adventure.goal'),
            defaultActive: true,
            binding: bind(OPPOSITION, 'Their Goal', t),
        },
        {
            id: 'opposition.move',
            label: t('creation.adventure.fields.move.label'),
            helper: t('creation.adventure.fields.move.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.adventure.move'),
            binding: bind(OPPOSITION, 'Their Next Move', t),
        },
        {
            id: 'scenes.beats',
            label: t('creation.adventure.fields.beats.label'),
            helper: t('creation.adventure.fields.beats.helper'),
            input: 'textarea',
            rows: 3,
            exampleHint: t('creatorAids.examples.adventure.beats'),
            binding: bind(SCENES, 'Possible Beats', t),
        },
        {
            id: 'scenes.places',
            label: t('creation.adventure.fields.places.label'),
            helper: t('creation.adventure.fields.places.helper'),
            input: 'text',
            exampleHint: t('creatorAids.examples.adventure.places'),
            binding: bind(SCENES, 'Likely Places', t),
        },
        {
            id: 'direction.tone',
            label: t('creation.adventure.fields.tone.label'),
            helper: t('creation.adventure.fields.tone.helper'),
            input: 'suggest',
            options: fieldSuggestions(t, 'creation.adventure.options.tone', TONES),
            exampleHint: t('creatorAids.examples.adventure.tone'),
            defaultActive: true,
            binding: bind(DIRECTION, 'Tone', t),
        },
        {
            id: 'direction.pacing',
            label: t('creation.adventure.fields.pacing.label'),
            helper: t('creation.adventure.fields.pacing.helper'),
            input: 'suggest',
            options: fieldSuggestions(t, 'creation.adventure.options.pacing', PACINGS),
            exampleHint: t('creatorAids.examples.adventure.pacing'),
            binding: bind(DIRECTION, 'Pacing', t),
        },
        {
            id: 'direction.narration',
            label: t('creation.adventure.fields.narration.label'),
            helper: t('creation.adventure.fields.narration.helper'),
            input: 'suggest',
            options: fieldSuggestions(t, 'creation.adventure.options.narration', NARRATIONS),
            exampleHint: t('creatorAids.examples.adventure.narration'),
            binding: bind(DIRECTION, 'Narration Style', t),
        },
        {
            id: 'direction.agency',
            label: t('creation.adventure.fields.agency.label'),
            helper: t('creation.adventure.fields.agency.helper'),
            input: 'textarea',
            rows: 3,
            exampleHint: t('creatorAids.examples.adventure.agency'),
            binding: bind(DIRECTION, 'Player Agency', t),
        },
    ]
}

export function getAdventureSections(t: TFunction): GuidedSectionDefinition[] {
    return [
        {
            id: 'opening',
            icon: Sunrise,
            title: t('creation.adventure.sections.opening.title'),
            description: t('creation.adventure.sections.opening.description'),
            fieldIds: ['opening.scene', 'opening.incident', 'opening.choice'],
        },
        {
            id: 'stakes',
            icon: Hourglass,
            title: t('creation.adventure.sections.stakes.title'),
            description: t('creation.adventure.sections.stakes.description'),
            fieldIds: ['stakes.what', 'stakes.clock', 'stakes.fail'],
        },
        {
            id: 'opposition',
            icon: Swords,
            title: t('creation.adventure.sections.opposition.title'),
            description: t('creation.adventure.sections.opposition.description'),
            fieldIds: ['opposition.antagonist', 'opposition.goal', 'opposition.move'],
        },
        {
            id: 'cast',
            icon: Users,
            title: t('creation.adventure.sections.cast.title'),
            description: t('creation.adventure.sections.cast.description'),
            fieldIds: [],
        },
        {
            id: 'persona',
            icon: UserCircle,
            title: t('creation.adventure.sections.persona.title'),
            description: t('creation.adventure.sections.persona.description'),
            fieldIds: [],
        },
        {
            id: 'world',
            icon: Globe,
            title: t('creation.adventure.sections.world.title'),
            description: t('creation.adventure.sections.world.description'),
            fieldIds: [],
        },
        {
            id: 'objectives',
            icon: Target,
            title: t('creation.adventure.sections.objectives.title'),
            description: t('creation.adventure.sections.objectives.description'),
            fieldIds: ['scenes.beats', 'scenes.places'],
        },
        {
            id: 'direction',
            icon: Clapperboard,
            title: t('creation.adventure.sections.direction.title'),
            description: t('creation.adventure.sections.direction.description'),
            fieldIds: ['direction.tone', 'direction.pacing', 'direction.narration', 'direction.agency'],
        },
        {
            id: 'triggers',
            icon: Tags,
            title: t('creation.adventure.sections.triggers.title'),
            description: t('creation.adventure.sections.triggers.description'),
            fieldIds: [],
        },
    ]
}
