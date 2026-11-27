/** What every model picker's trigger shares: the box it keeps from first paint, and the tones of its states. */

export type PickerVariant = 'chip' | 'row' | 'field'

/** `model`: something is chosen and runs. `amber`: it needs the user. `red`: nothing can run. `muted`: not known. */
export type PickerTone = 'model' | 'muted' | 'amber' | 'red'

/** The boxes each presentation keeps from first paint: a skeleton of the same size stands in until the model is known. */
export const BOX: Record<PickerVariant, string> = {
    chip: 'h-8 min-w-[9rem] max-w-[14rem] rounded-full',
    row: 'h-[3.875rem] w-full rounded-md',
    field: 'h-11 w-full rounded-md',
}

export const CHIP_TONE: Record<PickerTone, string> = {
    model: 'border-arcane-400/25 text-arcane-200 hover:bg-arcane-500/10',
    muted: 'border-line text-fg-muted hover:bg-ink-700',
    amber: 'border-amber-500/40 text-fg hover:bg-amber-500/10',
    red: 'border-blood-500/40 text-blood-300 hover:bg-blood-500/10',
}

export const DOT: Partial<Record<PickerTone, string>> = { amber: 'bg-amber-500', red: 'bg-blood-500' }
