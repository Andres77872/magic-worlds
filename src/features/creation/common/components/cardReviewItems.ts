/**
 * Turns the findings of a card review into the lines the copilot draws: each
 * with its text and, where the creator can take the author there, a fix.
 */
import type { TFunction } from 'i18next'
import type { ReviewFinding, ReviewTone } from '../engine/cardReview'

/** One line of a review: what was found and, when the author can act on it here, the button that does. */
export interface CardReviewItem {
    id: string
    tone: ReviewTone
    text: string
    /** Names what the button does. Without it the finding is only read. */
    actionLabel?: string
    onAction?: () => void
    /** The copilot writes it, instead of taking the author to the field. */
    ai?: boolean
}

/** What the button beside a finding does, by finding code. A code without a fix is only read. */
export type ReviewFixes<Code extends string> = Partial<Record<Code, ((finding: ReviewFinding<Code>) => void) | undefined>>

export interface ReviewItemOptions {
    /** How the card type calls the text the AI reads every turn. */
    what: 'description' | 'premise'
    /** A read-only card is reviewed without fixes. */
    readOnly: boolean
}

/** What the copilot can write to settle a finding, by finding code. It goes before the author's own way to fix it. */
export type ReviewSuggestions<Code extends string> = Partial<Record<Code, (() => void) | undefined>>

export function toReviewItems<Code extends string>(
    t: TFunction,
    findings: readonly ReviewFinding<Code>[],
    fixes: ReviewFixes<Code>,
    { what, readOnly }: ReviewItemOptions,
    suggestions: ReviewSuggestions<Code> = {},
): CardReviewItem[] {
    const whatLabel = t(`creatorAids.review.what.${what}`)
    return findings.map((finding) => {
        const fix = readOnly ? undefined : fixes[finding.code]
        const suggest = readOnly ? undefined : suggestions[finding.code]
        return {
            id: `${finding.code}:${finding.ref ?? ''}`,
            tone: finding.tone,
            text: t(`creatorAids.review.findings.${finding.code}`, {
                what: whatLabel,
                subject: finding.subject || t('creatorAids.review.unnamed'),
            }),
            ...(suggest ? { ai: true, actionLabel: t('copilot.field.suggest'), onAction: suggest }
                : fix ? { actionLabel: t(`creatorAids.review.fix.${finding.code}`), onAction: () => fix(finding) } : {}),
        }
    })
}
