/**
 * Card review — what a card is missing or risks, gathered in one list.
 *
 * The rules are local: nothing is sent anywhere and no model is asked. A
 * finding only informs the author. It never blocks a save and never changes
 * what is saved. Every card type shares the findings below; each type adds its
 * own (`characterReview`, `worldReview`, `itemReview`, `adventureReview`).
 */
import { hasSubstance } from './cardDepth'
import { isBroadTrigger } from '../components/triggerQuality'

/** `ok`: worth saying it is there. `todo`: missing. `warn`: there, and likely to misbehave in play. */
export type ReviewTone = 'ok' | 'todo' | 'warn'

export interface ReviewFinding<Code extends string = string> {
    code: Code
    tone: ReviewTone
    /** What the finding names, when it is something of the author's: a trigger, a category. */
    subject?: string
    /** The id of that thing, for the action that goes to it. */
    ref?: string
}

export type SharedReviewCode =
    | 'noName'
    | 'noDescription'
    | 'shortDescription'
    | 'descriptionOk'
    | 'broadTrigger'
    | 'emptyCategory'
    | 'emptyCategoryFields'

export interface ReviewCategory {
    id: string
    name: string
    fields: readonly { key: string; value: string }[]
}

export interface CardReviewFacts {
    name: string
    /** The text the AI reads every turn: a description, or an adventure's premise. */
    description: string
    triggers: readonly string[]
    /** The author's own categories, with the fields each holds. */
    categories: readonly ReviewCategory[]
}

/**
 * The whole review, in the order it is read: the essentials, the triggers that
 * would fire everywhere, what the card type asks for, then the author's own
 * categories that would not be saved as they are.
 */
export function reviewCard<Code extends string>(
    facts: CardReviewFacts,
    typeFindings: readonly ReviewFinding<Code>[],
): ReviewFinding<SharedReviewCode | Code>[] {
    const findings: ReviewFinding<SharedReviewCode | Code>[] = []
    if (!facts.name.trim()) findings.push({ code: 'noName', tone: 'todo' })

    const description = facts.description.trim()
    if (!description) findings.push({ code: 'noDescription', tone: 'todo' })
    else if (!hasSubstance(description)) findings.push({ code: 'shortDescription', tone: 'todo' })
    else findings.push({ code: 'descriptionOk', tone: 'ok' })

    for (const trigger of facts.triggers) {
        if (isBroadTrigger(trigger)) findings.push({ code: 'broadTrigger', tone: 'warn', subject: trigger.trim(), ref: trigger })
    }

    findings.push(...typeFindings)

    for (const category of facts.categories) {
        // Only a field with a name and a value is saved, and a category is saved with its fields.
        const complete = category.fields.filter((field) => field.key.trim() && field.value.trim()).length
        if (complete === category.fields.length && complete > 0) continue
        findings.push({
            code: category.fields.length === 0 ? 'emptyCategory' : 'emptyCategoryFields',
            tone: 'todo',
            subject: category.name.trim(),
            ref: category.id,
        })
    }
    return findings
}
