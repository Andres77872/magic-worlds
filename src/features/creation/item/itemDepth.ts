/**
 * What an item card's depth levels 3 and 4 ask for, and the one step that moves
 * it forward. Field ids are the guided-field ids of `./fields`.
 */
import { cardDepthLevel, hasSubstance, type CardDepthLevel } from '../common/engine/cardDepth'
import type { ReviewFinding } from '../common/engine/cardReview'

export interface ItemDepthFacts {
    name: string
    description: string
    effectCount: number
    limitationCount: number
    triggerCount: number
    /** Guided-field values by field id. */
    values: Readonly<Record<string, string | undefined>>
}

/** The step the author is pointed to next. `done` means nothing is missing for a scene. */
export type ItemNextStep = 'name' | 'description' | 'describeMore' | 'effect' | 'use' | 'limit' | 'whereabouts' | 'done'

export interface ItemDepth {
    level: CardDepthLevel
    next: ItemNextStep
}

export function itemDepth(facts: ItemDepthFacts): ItemDepth {
    const has = (fieldId: string) => Boolean(facts.values[fieldId]?.trim())
    const effect = facts.effectCount > 0
    // How it is used, or the words that bring it into a scene.
    const use = has('use.how') || facts.triggerCount > 0
    const limit = has('use.cost') || facts.limitationCount > 0
    const whereabouts = has('whereabouts.owner') || has('whereabouts.location')

    const level = cardDepthLevel(facts.description, {
        playable: effect && use,
        sceneReady: limit && whereabouts,
    })

    const next: ItemNextStep = !facts.name.trim()
        ? 'name'
        : !facts.description.trim()
          ? 'description'
          : !hasSubstance(facts.description)
            ? 'describeMore'
            : !effect
              ? 'effect'
              : !use
                ? 'use'
                : !limit
                  ? 'limit'
                  : !whereabouts
                    ? 'whereabouts'
                    : 'done'

    return { level, next }
}

export type ItemReviewCode = 'noEffects' | 'noLimits' | 'effectOk'

/** What a review says about an item beyond the essentials every card shares. */
export function itemReview(facts: ItemDepthFacts): ReviewFinding<ItemReviewCode>[] {
    const effect = facts.effectCount > 0
    const limit = Boolean(facts.values['use.cost']?.trim()) || facts.limitationCount > 0
    const findings: ReviewFinding<ItemReviewCode>[] = []
    if (!effect) findings.push({ code: 'noEffects', tone: 'todo' })
    if (!limit) findings.push({ code: 'noLimits', tone: 'todo' })
    if (effect && limit) findings.push({ code: 'effectOk', tone: 'ok' })
    return findings
}
