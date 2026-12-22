/** The depth header's next step, with what the copilot can do about it. */
import type { TFunction } from 'i18next'
import type { CardDepthStep } from '../components/CardDepthHeader'
import { isAttribute, type CardPlace } from './cardEdits'
import type { CardCopilot } from './useCardCopilot'

/** `place`: what the step asks for, when the copilot can write it. A field that is not on screen yet goes by its name. */
export function copilotStep(copilot: CardCopilot | null, step: CardDepthStep, place: CardPlace | undefined, t: TFunction): CardDepthStep {
    if (!copilot || !place) return step
    const adds = isAttribute(place) || place.field === 'effects'
    return {
        ...step,
        ...(adds ? { actionLabel: copilot.form.label(place), adds } : {}),
        assist: {
            label: t(adds ? 'copilot.field.propose' : 'copilot.field.suggest'),
            disabled: copilot.busy || copilot.readOnly,
            onAssist: () => copilot.suggest(place),
        },
    }
}
