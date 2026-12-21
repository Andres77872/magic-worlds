/**
 * What a character card's depth levels 3 and 4 ask for, and the one step that
 * moves it forward. Field ids are the guided-field ids of `./fields`.
 */
import type { CharacterRole } from '@/shared/types/character.types'
import { cardDepthLevel, hasSubstance, type CardDepthLevel } from '../common/engine/cardDepth'
import type { ReviewFinding } from '../common/engine/cardReview'

export interface CharacterDepthFacts {
    role: CharacterRole
    name: string
    description: string
    greeting: string
    triggerCount: number
    /** Guided-field values by field id. */
    values: Readonly<Record<string, string | undefined>>
}

/** The step the author is pointed to next. `done` means nothing is missing for a scene. */
export type CharacterNextStep =
    | 'name'
    | 'description'
    | 'describeMore'
    | 'motivation'
    | 'greeting'
    | 'stake'
    | 'tie'
    | 'done'

export interface CharacterDepth {
    level: CardDepthLevel
    next: CharacterNextStep
}

const TIE_FIELDS = ['ties.allies', 'ties.rivals', 'ties.bonds']

export function characterDepth(facts: CharacterDepthFacts): CharacterDepth {
    const has = (fieldId: string) => Boolean(facts.values[fieldId]?.trim())
    // No narration path opens a chat as the user's persona, so a persona needs no first message.
    const opens = facts.role === 'persona' || Boolean(facts.greeting.trim())
    const motivation = has('personality.motivation')
    const stake = has('personality.fear') || has('personality.secret')
    const tie = TIE_FIELDS.some(has)

    const level = cardDepthLevel(facts.description, {
        playable: motivation && (opens || facts.triggerCount > 0),
        sceneReady: opens && stake && tie,
    })

    const next: CharacterNextStep = !facts.name.trim()
        ? 'name'
        : !facts.description.trim()
          ? 'description'
          : !hasSubstance(facts.description)
            ? 'describeMore'
            : !motivation
              ? 'motivation'
              : !opens
                ? 'greeting'
                : !stake
                  ? 'stake'
                  : !tie
                    ? 'tie'
                    : 'done'

    return { level, next }
}

export type CharacterReviewCode = 'noGreeting' | 'noMotivation' | 'drivesOk'

/** What a review says about a character beyond the essentials every card shares. */
export function characterReview(facts: CharacterDepthFacts): ReviewFinding<CharacterReviewCode>[] {
    const has = (fieldId: string) => Boolean(facts.values[fieldId]?.trim())
    const findings: ReviewFinding<CharacterReviewCode>[] = []
    // A persona never opens a chat, so it is not asked for a first message.
    if (facts.role !== 'persona' && !facts.greeting.trim()) findings.push({ code: 'noGreeting', tone: 'todo' })
    if (!has('personality.motivation')) findings.push({ code: 'noMotivation', tone: 'todo' })
    else if (has('personality.fear') || has('personality.secret')) findings.push({ code: 'drivesOk', tone: 'ok' })
    return findings
}
