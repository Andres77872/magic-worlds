/**
 * What an adventure's depth levels 3 and 4 ask for, the one step that moves it
 * forward, and the name it is offered while the author has not written one.
 * Field ids are the guided-field ids of `./fields`.
 */
import { cardDepthLevel, hasSubstance, type CardDepthLevel } from '../common/engine/cardDepth'
import type { ReviewFinding } from '../common/engine/cardReview'

export interface AdventureDepthFacts {
    /** The premise: an adventure's description. */
    premise: string
    /** Characters in the cast. The player's persona is not one of them. */
    castCount: number
    /** Guided-field values by field id. */
    values: Readonly<Record<string, string | undefined>>
}

/** The step the author is pointed to next. `done` means nothing is missing for a scene. */
export type AdventureNextStep = 'premise' | 'describeMore' | 'stake' | 'start' | 'opening' | 'antagonist' | 'cast' | 'done'

export interface AdventureDepth {
    level: CardDepthLevel
    next: AdventureNextStep
}

export function adventureDepth(facts: AdventureDepthFacts): AdventureDepth {
    const has = (fieldId: string) => Boolean(facts.values[fieldId]?.trim())
    const stake = has('stakes.what')
    const opening = has('opening.scene')
    const antagonist = has('opposition.antagonist')
    const cast = facts.castCount > 0

    const level = cardDepthLevel(facts.premise, {
        playable: stake && (cast || opening),
        sceneReady: opening && antagonist && cast,
    })

    const next: AdventureNextStep = !facts.premise.trim()
        ? 'premise'
        : !hasSubstance(facts.premise)
          ? 'describeMore'
          : !stake
            ? 'stake'
            : !cast && !opening
              ? 'start'
              : !opening
                ? 'opening'
                : !antagonist
                  ? 'antagonist'
                  : !cast
                    ? 'cast'
                    : 'done'

    return { level, next }
}

export type AdventureReviewCode = 'noStakes' | 'noOpening' | 'noCast' | 'sceneOk'

/** What a review says about an adventure beyond the essentials every card shares. */
export function adventureReview(facts: AdventureDepthFacts): ReviewFinding<AdventureReviewCode>[] {
    const has = (fieldId: string) => Boolean(facts.values[fieldId]?.trim())
    const stake = has('stakes.what')
    const opening = has('opening.scene')
    const findings: ReviewFinding<AdventureReviewCode>[] = []
    if (!stake) findings.push({ code: 'noStakes', tone: 'todo' })
    if (!opening) findings.push({ code: 'noOpening', tone: 'todo' })
    if (facts.castCount === 0) findings.push({ code: 'noCast', tone: 'todo' })
    if (stake && opening) findings.push({ code: 'sceneOk', tone: 'ok' })
    return findings
}

/**
 * Length, in characters, a proposed name aims to stay under, so it reads as a
 * title on a card and in a list. It shapes the proposal only: the name the
 * author types is never shortened.
 */
export const PROPOSED_NAME_CHARS = 48

/** Where a sentence ends: its closing mark, with any quote or bracket that follows it. */
const SENTENCE_END = /[.!?…]+["'”’»)\]]*(?=\s|$)/

/** A sentence that ends in a full stop or an ellipsis, with any quote or bracket after it. */
const FULL_STOP_END = /[.…]+["'”’»)\]]*$/

/** Opening marks and the mark that closes each. */
const CLOSERS: Record<string, string> = { '"': '"', "'": "'", '“': '”', '‘': '’', '«': '»', '(': ')', '[': ']' }

/** Drops an opening quote or bracket whose closing mark was left behind with the end of the sentence. */
function withoutOpenMark(text: string): string {
    const closer = CLOSERS[text[0]]
    return closer && !text.slice(1).includes(closer) ? text.slice(1).trim() : text
}

/**
 * The name an adventure is offered from its premise: the first sentence, cut at
 * a word boundary when it runs long. Empty when the premise is.
 */
export function proposeAdventureName(premise: string): string {
    const firstLine = premise.trim().split('\n')[0].trim()
    const end = SENTENCE_END.exec(firstLine)
    const whole = end ? firstLine.slice(0, end.index + end[0].length) : firstLine
    // A full stop is not part of a title. A question or an exclamation keeps its mark.
    const sentence = withoutOpenMark(whole.replace(FULL_STOP_END, '').trim())
    if (sentence.length <= PROPOSED_NAME_CHARS) return sentence

    const words = sentence.split(/\s+/)
    let name = ''
    for (const word of words) {
        const longer = name ? `${name} ${word}` : word
        if (longer.length > PROPOSED_NAME_CHARS - 1) break
        name = longer
    }
    // One word longer than the whole title: keep it whole rather than cut inside it.
    if (!name) return words[0]
    return `${name.replace(/[,;:—–-]+$/, '')}…`
}
