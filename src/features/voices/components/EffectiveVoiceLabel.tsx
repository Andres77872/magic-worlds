/**
 * A stored voice's name, plus what the caller actually hears (R1-FE-03, D35).
 *
 * Without a projection (a share-link reader, an older row) this is the plain text:
 * `voiceDisplayName(stored)` or the translated fallback, no badges. With one,
 * the projection's badges render, and when the voice is substituted the line
 * "Plays as {{name}}" names the voice heard instead.
 *
 * A voice applied from a saved voice is a copy of it (editing the saved voice
 * later changes nothing here), so the label says where it came from:
 * "Applied from “{{name}}”".
 */
import { useTranslation } from 'react-i18next'
import type { EffectiveVoice, StoredCharacterVoice } from '@/shared'
import { isEffectiveVoice, parseStoredVoice, voiceDisplayName } from '@/shared/voice'
import { cx } from '@/ui/primitives'
import { VoiceBadges, type VoiceBadgeContext } from './VoiceBadges'

interface EffectiveVoiceLabelProps {
    stored: StoredCharacterVoice | null | undefined
    effective?: EffectiveVoice | null
    badgeContext?: VoiceBadgeContext
    showBadges?: boolean
    /** False where the saved voice itself is shown (its own card): there is no copy to name the origin of. */
    showOrigin?: boolean
    /** Copy when nothing is assigned or no name is known; defaults to the generic voice name. */
    fallback?: string
    className?: string
    /** Replaces the name line's classes (they are joined, not merged). */
    nameClassName?: string
}

/** The substituted voice's name when the projection says another voice plays; null otherwise. */
export function substitutedName(stored: StoredCharacterVoice | null | undefined, effective: EffectiveVoice | null | undefined): string | null {
    if (!isEffectiveVoice(effective) || !effective.substitution_reason) return null
    const heard = effective.display_name.trim()
    if (!heard) return null
    return heard === (voiceDisplayName(stored) ?? '') ? null : heard
}

export function EffectiveVoiceLabel({
    stored,
    effective,
    badgeContext,
    showBadges = true,
    showOrigin = true,
    fallback,
    className,
    nameClassName,
}: EffectiveVoiceLabelProps) {
    const { t } = useTranslation()
    const projection = isEffectiveVoice(effective) ? effective : null
    const heard = substitutedName(stored, projection)
    // A substituted voice keeps its own name; the voice heard goes on the line below.
    const name = (heard ? voiceDisplayName(stored) : voiceDisplayName(stored, projection))
        ?? (projection?.display_name.trim() || null)
        ?? fallback
        ?? t('voices.display.fallbackName')
    const context: VoiceBadgeContext = { original: voiceDisplayName(stored), name: heard ?? undefined, ...badgeContext }
    // The saved voice this one was copied from. Not said twice when the copy has no other name to show.
    const savedName = parseStoredVoice(stored)?.preset_name?.trim() || null
    const appliedFrom = showOrigin && savedName && savedName !== name ? savedName : null
    return (
        <div className={cx('flex min-w-0 flex-col gap-1', className)}>
            <p className={nameClassName ?? 'truncate font-ui text-sm font-semibold text-parchment-50'}>{name}</p>
            {appliedFrom && <p className="font-ui text-xs text-parchment-400" data-testid="voice-applied-from">{t('voices.display.appliedFrom', { name: appliedFrom })}</p>}
            {heard && <p className="font-ui text-xs text-parchment-300">{t('voices.notice.substituted', { name: heard })}</p>}
            {projection && showBadges && <VoiceBadges badges={projection.badges} context={context} />}
        </div>
    )
}
