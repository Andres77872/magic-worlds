/**
 * What a world card's depth levels 3 and 4 ask for, and the one step that moves
 * it forward. Field ids are the guided-field ids of `./fields`.
 */
import { cardDepthLevel, hasSubstance, type CardDepthLevel } from '../common/engine/cardDepth'
import type { ReviewFinding } from '../common/engine/cardReview'

export interface WorldDepthFacts {
    name: string
    description: string
    /** Guided-field values by field id. */
    values: Readonly<Record<string, string | undefined>>
}

/** The step the author is pointed to next. `done` means nothing is missing for a scene. */
export type WorldNextStep = 'name' | 'description' | 'describeMore' | 'conflict' | 'ground' | 'power' | 'secret' | 'done'

export interface WorldDepth {
    level: CardDepthLevel
    next: WorldNextStep
}

export function worldDepth(facts: WorldDepthFacts): WorldDepth {
    const has = (fieldId: string) => Boolean(facts.values[fieldId]?.trim())
    const conflict = has('conflict.active')
    const ground = has('scenes.todo') || has('scenes.landmarks')
    const power = has('factions.ruling') || has('factions.rival')
    const secret = has('secrets.truth')

    const level = cardDepthLevel(facts.description, {
        playable: conflict && ground,
        sceneReady: power && secret,
    })

    const next: WorldNextStep = !facts.name.trim()
        ? 'name'
        : !facts.description.trim()
          ? 'description'
          : !hasSubstance(facts.description)
            ? 'describeMore'
            : !conflict
              ? 'conflict'
              : !ground
                ? 'ground'
                : !power
                  ? 'power'
                  : !secret
                    ? 'secret'
                    : 'done'

    return { level, next }
}

export type WorldReviewCode = 'noConflict' | 'nothingToDo' | 'groundOk'

/** What a review says about a world beyond the essentials every card shares. */
export function worldReview(facts: WorldDepthFacts): ReviewFinding<WorldReviewCode>[] {
    const has = (fieldId: string) => Boolean(facts.values[fieldId]?.trim())
    const conflict = has('conflict.active')
    const ground = has('scenes.todo') || has('scenes.landmarks')
    const findings: ReviewFinding<WorldReviewCode>[] = []
    if (!conflict) findings.push({ code: 'noConflict', tone: 'todo' })
    if (!ground) findings.push({ code: 'nothingToDo', tone: 'todo' })
    if (conflict && ground) findings.push({ code: 'groundOk', tone: 'ok' })
    return findings
}
