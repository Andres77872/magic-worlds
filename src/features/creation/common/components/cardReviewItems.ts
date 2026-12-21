/**
 * Turns the findings of a card review into the lines the depth header draws:
 * each with its text and, where the creator can take the author there, a fix.
 */
import type { TFunction } from 'i18next'
import type { ReviewFinding } from '../engine/cardReview'
import type { CardReviewItem } from './CardDepthHeader'

/** What the button beside a finding does, by finding code. A code without a fix is only read. */
export type ReviewFixes<Code extends string> = Partial<Record<Code, ((finding: ReviewFinding<Code>) => void) | undefined>>

export interface ReviewItemOptions {
    /** How the card type calls the text the AI reads every turn. */
    what: 'description' | 'premise'
    /** A read-only card is reviewed without fixes. */
    readOnly: boolean
}

export function toReviewItems<Code extends string>(
    t: TFunction,
    findings: readonly ReviewFinding<Code>[],
    fixes: ReviewFixes<Code>,
    { what, readOnly }: ReviewItemOptions,
): CardReviewItem[] {
    const whatLabel = t(`creatorAids.review.what.${what}`)
    return findings.map((finding) => {
        const fix = readOnly ? undefined : fixes[finding.code]
        return {
            id: `${finding.code}:${finding.ref ?? ''}`,
            tone: finding.tone,
            text: t(`creatorAids.review.findings.${finding.code}`, {
                what: whatLabel,
                subject: finding.subject || t('creatorAids.review.unnamed'),
            }),
            actionLabel: fix ? t(`creatorAids.review.fix.${finding.code}`) : undefined,
            onAction: fix ? () => fix(finding) : undefined,
        }
    })
}
