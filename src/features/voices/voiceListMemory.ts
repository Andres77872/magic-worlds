/**
 * Where a voice list was left: which side was showing (saved voices or all
 * voices), the search text, the filters and how far it was scrolled.
 *
 * Kept while the app is open, one entry per place the list is used (the
 * character's voice picker, the call setup, Voice Studio, the saved-voice
 * editor), so closing a picker and opening it again returns to the same place.
 * It is a convenience of this tab: nothing is stored on the device, and a
 * change of account forgets it.
 */
import { authSession } from '@/infrastructure/api/authSession'
import type { CatalogQuery } from '@/shared'

/** The filters a person edits: everything but the cursor, the page size and what the host fixes. */
export type VoiceListFilters = Omit<CatalogQuery, 'limit' | 'recommended_for' | 'works_in_calls' | 'accent'>

export type VoiceListSide = 'saved' | 'all'

export interface VoiceListMemory {
    side: VoiceListSide | null
    filters: VoiceListFilters
    /** The person chose a language or "Any": the default language no longer applies. */
    languageTouched: boolean
    recommended: boolean
    scrollTop: number
}

const memory = new Map<string, VoiceListMemory>()
let owner: string | null = null

function sync(): void {
    const account = authSession.getSnapshot().accountKey
    if (account === owner) return
    owner = account
    memory.clear()
}

const EMPTY: VoiceListMemory = Object.freeze({ side: null, filters: Object.freeze({}), languageTouched: false, recommended: false, scrollTop: 0 })

/** What was left under `key`; a place never visited reads as empty. */
export function readVoiceListMemory(key: string | null | undefined): VoiceListMemory {
    sync()
    return (key && memory.get(key)) || EMPTY
}

export function rememberVoiceList(key: string | null | undefined, patch: Partial<VoiceListMemory>): void {
    if (!key) return
    sync()
    memory.set(key, { ...(memory.get(key) ?? EMPTY), ...patch })
}

/** Forget every place (tests). */
export function clearVoiceListMemory(): void {
    memory.clear()
}
