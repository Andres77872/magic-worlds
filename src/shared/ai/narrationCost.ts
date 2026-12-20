import type { NarrationEstimate } from '@/shared/types/credits.types'

/** The server measures normalized text, including provider directions. Add
 * all model costs before rounding once for the turn, just like the hold. */
export function narrationCost(estimate: NarrationEstimate, indexes?: readonly number[]) {
    const parts = estimate.parts.filter(part => !indexes || indexes.includes(part.index))
    const micros = parts.reduce((sum, part) => sum + part.units * part.micros_per_unit, 0)
    const lines = new Map<string, Pick<typeof parts[number], 'provider_name' | 'model_id' | 'model_name' | 'unit' | 'units'>>()
    for (const part of parts) {
        const { provider_name, model_id, model_name, unit, units } = part
        const key = JSON.stringify([provider_name, model_id, unit])
        lines.set(key, { provider_name, model_id, model_name, unit, units: units + (lines.get(key)?.units ?? 0) })
    }
    return { credits: Math.ceil(micros / estimate.micros_per_credit), lines: [...lines.values()], micros }
}
