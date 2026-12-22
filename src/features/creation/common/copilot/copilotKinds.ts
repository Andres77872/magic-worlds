/**
 * What the copilot does for each card type: the fields a whole card writes,
 * the ones «Fill in what is missing» looks at and the questions it asks. The
 * places are the names the card stores them under.
 */
import type { AssistantCardType } from '@/shared/types/assistant.types'
import type { CardPlace } from './cardEdits'

/** The copy of a card type, under `copilot.kinds`. */
export type CopilotKindKey = 'character' | 'world' | 'item' | 'adventure'

export interface InterviewQuestion {
    /** Its copy, under `copilot.kinds.{key}.questions`. */
    id: string
    place: CardPlace
}

export interface CopilotKind {
    key: CopilotKindKey
    /** The root fields a whole card writes. Its categories come apart. */
    card: readonly string[]
    /** What it fills when asked for what is missing, in the order the author reads it. */
    fill: readonly CardPlace[]
    /** What it asks in an interview, in order. */
    interview: readonly InterviewQuestion[]
}

const at = (category: string, attribute: string): CardPlace => ({ category, attribute })

export const COPILOT_KINDS: Record<AssistantCardType, CopilotKind> = {
    character: {
        key: 'character',
        card: ['name', 'race', 'description', 'greeting', 'system_instructions', 'triggers'],
        fill: [
            { field: 'description' }, { field: 'greeting' },
            at('Personality', 'Motivation'), at('Personality', 'Fear'), at('Voice', 'Speech Style'),
        ],
        interview: [
            { id: 'want', place: at('Personality', 'Motivation') },
            { id: 'fear', place: at('Personality', 'Fear') },
            { id: 'speech', place: at('Voice', 'Speech Style') },
        ],
    },
    world: {
        key: 'world',
        card: ['name', 'type', 'description', 'triggers'],
        fill: [
            { field: 'description' },
            at('Conflict', 'Active Conflict'), at('Factions', 'Ruling Power'), at('Scenes', 'Things to Do'), at('Sensory', 'Sights'),
        ],
        interview: [
            { id: 'conflict', place: at('Conflict', 'Active Conflict') },
            { id: 'ruler', place: at('Factions', 'Ruling Power') },
            { id: 'todo', place: at('Scenes', 'Things to Do') },
        ],
    },
    item: {
        key: 'item',
        card: ['name', 'alias', 'type', 'rarity', 'description', 'effects', 'requirements', 'limitations', 'origin', 'value', 'triggers'],
        fill: [
            { field: 'description' }, { field: 'effects' },
            at('Use', "How It's Used"), at('Use', 'Cost'), at('Whereabouts', 'Owner'),
        ],
        interview: [
            { id: 'use', place: at('Use', "How It's Used") },
            { id: 'cost', place: at('Use', 'Cost') },
            { id: 'owner', place: at('Whereabouts', 'Owner') },
        ],
    },
    adventure_template: {
        key: 'adventure',
        card: ['name', 'description', 'triggers'],
        fill: [
            { field: 'description' },
            at('Opening', 'Opening Scene'), at('Stakes', "What's at Stake"), at('Stakes', 'Ticking Clock'), at('Opposition', 'Antagonist'),
        ],
        interview: [
            { id: 'stake', place: at('Stakes', "What's at Stake") },
            { id: 'clock', place: at('Stakes', 'Ticking Clock') },
            { id: 'opposition', place: at('Opposition', 'Antagonist') },
        ],
    },
}

/** The places this card is asked to fill. A persona speaks for the author, so it opens no chat with a first message. */
export function fillPlaces(cardType: AssistantCardType, persona: boolean): CardPlace[] {
    return COPILOT_KINDS[cardType].fill.filter((place) => !persona || !('field' in place) || place.field !== 'greeting')
}
