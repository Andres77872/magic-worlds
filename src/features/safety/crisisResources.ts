/**
 * Optional named crisis resources shown alongside a voice safety pause.
 *
 * Kept intentionally empty by default: the panel shows generic emergency
 * guidance (`voiceSafety.paused`, `voiceSafety.emergency`) without maintaining
 * country-specific phone numbers. Entries can be added here later if needed.
 */
import { isShippable, type LegalDraft, type LegalLanguage } from '@/features/legal/documents'

export interface CrisisResource {
    /** Stable id, e.g. a country code plus a slug. */
    id: string
    /** ISO 3166-1 alpha-2 country the line serves, or null for an international line. */
    country: string | null
    name: string
    /** How to reach it (number or short instruction). */
    contact: string
}

export const CRISIS_RESOURCES: LegalDraft<CrisisResource[]> = {
    id: 'crisis-resources',
    status: 'final',
    en: [],
    es: [],
}

/**
 * The entries the panel may render: none if the document is not shippable
 * (`draft` or carrying a pending marker).
 */
export function shippableCrisisResources(
    language: LegalLanguage,
    resources: LegalDraft<CrisisResource[]> = CRISIS_RESOURCES,
): CrisisResource[] {
    return isShippable(resources) ? resources[language] : []
}
