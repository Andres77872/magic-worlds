/** How the fields of a form reach its copilot. A field drawn without one shows no control of it. */
import { createContext, useContext } from 'react'
import { readPlace, type CardPlace } from './cardEdits'
import type { CardCopilot, CopilotFieldState } from './useCardCopilot'

export const CopilotFields = createContext<CardCopilot | null>(null)

export interface CopilotFieldApi {
    copilot: CardCopilot
    state: CopilotFieldState
    /** What the field holds, as the card would be sent now. */
    value: unknown
}

/** Which rows of a category say what the copilot wrote, by their position. */
export function useWrittenRows(category: string, rows: readonly { key: string; value: string }[]): (index: number) => boolean {
    const copilot = useContext(CopilotFields)
    return (index) => {
        const { key, value } = rows[index]
        if (!copilot || !key.trim() || !value.trim()) return false
        const same = (row: { key: string; value: string }) => row.value.trim() !== '' && row.key.trim().toLowerCase() === key.trim().toLowerCase()
        const nth = rows.slice(0, index).filter(same).length
        return copilot.field({ category, attribute: key, ...(nth ? { nth } : {}) }).written
    }
}

/** What the copilot can do in a field, and what it did. Null without a copilot, and for a field it has no part in. */
export function useCopilotField(place: CardPlace | undefined): CopilotFieldApi | null {
    const copilot = useContext(CopilotFields)
    return copilot && place ? { copilot, state: copilot.field(place), value: readPlace(copilot.card, place) } : null
}
