/**
 * Card depth — how far a card is from holding a scene, on a five-step scale.
 *
 * The level only orients the author: it never blocks a save and never changes
 * what is saved. Levels 0 to 2 are the same for every card type; each type
 * says what its levels 3 and 4 ask for. The scale has a sixth step
 * (campaign-ready) that has no rule yet, so the app stops at 4.
 */

export type CardDepthLevel = 0 | 1 | 2 | 3 | 4

/** The highest level the app draws. */
export const CARD_DEPTH_MAX: CardDepthLevel = 4

/**
 * Length, in characters, from which a description counts as enough for the AI
 * to answer basic questions about the card (level 2): about one full sentence.
 * It moves the advisory level only. It is not a limit on the description.
 */
export const DESCRIPTION_SUBSTANCE_CHARS = 60

export interface CardDepthRules {
    /** Level 3: the card has what a scene needs to move. */
    playable: boolean
    /** Level 4, on top of level 3: the card can open and hold a scene. */
    sceneReady: boolean
}

export function hasSubstance(description: string): boolean {
    return description.trim().length >= DESCRIPTION_SUBSTANCE_CHARS
}

export function cardDepthLevel(description: string, rules: CardDepthRules): CardDepthLevel {
    if (!description.trim()) return 0
    if (!hasSubstance(description)) return 1
    if (!rules.playable) return 2
    return rules.sceneReady ? 4 : 3
}
