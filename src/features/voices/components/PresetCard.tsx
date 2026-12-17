/**
 * One saved voice in Voice Studio (R1-FE-02). Shows the name and description,
 * the voice (with its effective projection and catalog badges), the settings
 * chips, and the actions its kind allows:
 *
 * - the account's own: Preview, Edit, Delete, and the 05 §7.8 owner prompts
 *   next to its badges (`leaving` → "Switch to {replacement}",
 *   `needs_reselect` → "Choose a voice" / "Keep for now", `retired` → "Pick
 *   another");
 * - a recommended one (the app's): read-only, with Preview and Copy (the
 *   section says so once).
 *
 * A saved voice whose preview is the voice's free sample says "Free: voice
 * sample" by its Preview button (AC-P2, 05 §6.3). What the preview plays, and
 * in which language, is the page's preview plan (`previewPlan`), the rule
 * every screen uses; the card shows what it is told.
 *
 * `not_tested_language` shows when `language` (the saved voice's, else the
 * preferred one) has no accepted row for the voice (05 §5.5, §7.7).
 *
 * 05 §10 audio controls: the Preview button names the saved voice, the voice
 * and the language heard (`previewLanguage`). Its name starts with its visible
 * text (WCAG 2.5.3): "Preview · 1 credit: {name}, …" when it shows the credit.
 * While its preview is under way it is a "Stop" action (05 §6.3) named "Stop
 * the preview of {name}", so it is not a toggle (`aria-pressed` with a
 * changing name gives two contradictory signals, WAI-ARIA APG): the clip's own
 * play button (`VoiceClipPlayer`) carries `aria-pressed` while it plays.
 */
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Loader2, Pencil, Play, Square, Trash2 } from 'lucide-react'
import type { CatalogVoice, VoicePreset } from '@/shared'
import { voiceDisplayName } from '@/shared/voice'
import { Avatar, Badge, Button, Icon, IconButton } from '@/ui/primitives'
import { emotionLabel, presetRowBadges } from '../presetRows'
import { settingsChips } from '../voiceSettings'
import { voiceFromPreset } from '../voiceFromPreset'
import { EffectiveVoiceLabel } from './EffectiveVoiceLabel'
import { VoiceBadges, languageLabel } from './VoiceBadges'
import { VoiceOwnerPrompts, type VoiceReplacement } from './VoiceOwnerPrompts'

interface PresetCardProps {
    row: VoicePreset
    /** The catalog entry of the row's voice (lookup), when known. */
    catalogItem?: CatalogVoice | null
    /** The language the voice is checked against for `not_tested_language`. */
    language?: string | null
    /** The language the preview is heard in (the preview plan's), when known. */
    previewLanguage?: string | null
    /** Owner prompt: write the leaving voice's replacement. */
    onSwitchVoice?: (replacement: VoiceReplacement) => void
    /** Owner prompt: open the editor on the voice picker. */
    onChooseVoice?: () => void
    /** The replacement is being written. */
    switching?: boolean
    previewing?: boolean
    previewDisabled?: boolean
    /** The preview is past the free renders: the button reads "Preview · 1 credit" (AC-P5, 05 §6.3). */
    previewCostsCredit?: boolean
    /** The preview is the voice's free catalog sample: "Free: voice sample" by the button (AC-P2, 05 §6.3). */
    previewFree?: boolean
    deleting?: boolean
    /** The preview player and its error, rendered under the card. */
    children?: ReactNode
    onPreview?: () => void
    onEdit?: () => void
    onDuplicate?: () => void
    onDelete?: () => void
}

export function PresetCard({
    row,
    catalogItem = null,
    language = null,
    previewLanguage = null,
    onSwitchVoice,
    onChooseVoice,
    switching = false,
    previewing = false,
    previewDisabled = false,
    previewCostsCredit = false,
    previewFree = false,
    deleting = false,
    children,
    onPreview,
    onEdit,
    onDuplicate,
    onDelete,
}: PresetCardProps) {
    const { t, i18n } = useTranslation()
    const chips = settingsChips(row.settings, t)
    const badges = presetRowBadges(row, catalogItem, language)
    const owner = !row.is_global
    const freeHintId = useId()
    const showFreeHint = Boolean(onPreview) && previewFree && !previewing
    const paidLabel = `${t('voices.studio.v2.preview')} · ${t('voices.preview.costsCredit')}`
    const voice = voiceDisplayName(voiceFromPreset(row)) ?? t('voices.display.fallbackName')
    const previewName = (() => {
        if (previewing) return t('voices.studio.v2.stopNamed', { name: row.name })
        const heard = previewLanguage
        const values = { name: row.name, voice, label: paidLabel, ...(heard ? { language: languageLabel(heard, i18n.language) } : {}) }
        // WCAG 2.5.3: the paid name starts with the visible "Preview · 1 credit".
        if (previewCostsCredit) return t(heard ? 'voices.studio.v2.previewNamedCredit' : 'voices.studio.v2.previewNamedVoiceCredit', values)
        return t(heard ? 'voices.studio.v2.previewNamed' : 'voices.studio.v2.previewNamedVoice', values)
    })()
    return (
        <article data-testid="preset-card-v2" data-preset-id={row.preset_id}>
            <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                {/* The voice's portrait: the same seed as its catalog row, so the two read as one speaker. */}
                <Avatar name={catalogItem?.display_name ?? voice} size={40} />
                <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 break-words font-ui text-body font-semibold text-parchment-50">{row.name}</p>
                        {row.provider === 'fish_audio' && <Badge tone="neutral">Fish Audio · {row.model_id === 's2.1-pro' ? 'S2.1 Pro' : 'Drama 3'}</Badge>}
                        {row.is_global && <Badge tone="arcane">{t('voices.picker.recommended')}</Badge>}
                    </div>
                    <EffectiveVoiceLabel
                        stored={voiceFromPreset(row)}
                        effective={row.effective_voice}
                        showBadges={false}
                        showOrigin={false}
                        nameClassName="truncate font-ui text-caption text-parchment-300"
                    />
                    {row.description && <p className="break-words font-ui text-sm text-parchment-300">{row.description}</p>}
                    {(chips.length > 0 || row.emotion) && (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                            {chips.map((chip) => (
                                <Badge key={chip} tone="glass">{chip}</Badge>
                            ))}
                            {row.emotion && <Badge tone="glass">{emotionLabel(row.emotion, t)}</Badge>}
                        </div>
                    )}
                    {badges.length > 0 && (
                        <VoiceBadges
                            badges={badges}
                            context={{
                                date: catalogItem?.disable_at ?? null,
                                requiredGroup: catalogItem?.required_group ?? null,
                                original: row.voice_name ?? null,
                                name: catalogItem?.replacement?.display_name ?? null,
                                language,
                            }}
                        />
                    )}
                    {owner && badges.length > 0 && (
                        <VoiceOwnerPrompts
                            className="mt-1"
                            badges={badges}
                            replacement={catalogItem?.replacement ?? null}
                            onSwitch={onSwitchVoice}
                            onChoose={onChooseVoice}
                            busy={switching}
                        />
                    )}
                    {children}
                </div>
                </div>
                <div className="flex shrink-0 flex-col items-start gap-1.5 pl-[52px] sm:items-end sm:pl-0">
                    <div className="flex flex-wrap gap-2 sm:justify-end">
                        {onPreview && (
                            <Button
                                variant="secondary"
                                size="sm"
                                disabled={previewDisabled && !previewing}
                                iconLeft={<Icon icon={previewing ? Square : Play} size={14} />}
                                aria-label={previewName}
                                aria-describedby={showFreeHint ? freeHintId : undefined}
                                onClick={onPreview}
                            >
                                {previewing
                                    ? t('voices.preview.stop')
                                    : previewCostsCredit
                                      ? paidLabel
                                      : t('voices.studio.v2.preview')}
                            </Button>
                        )}
                        {row.is_global && (
                            <IconButton
                                label={t('voices.studio.duplicateLabel', { name: row.name })}
                                size="sm"
                                disabled={!onDuplicate}
                                onClick={onDuplicate}
                            >
                                <Icon icon={Copy} size={15} />
                            </IconButton>
                        )}
                        {!row.is_global && onEdit && (
                            <IconButton label={t('voices.studio.editLabel', { name: row.name })} size="sm" onClick={onEdit}>
                                <Icon icon={Pencil} size={15} />
                            </IconButton>
                        )}
                        {!row.is_global && onDelete && (
                            <IconButton
                                label={t('voices.studio.deleteLabel', { name: row.name })}
                                size="sm"
                                tone="danger"
                                disabled={deleting}
                                onClick={onDelete}
                            >
                                <Icon icon={deleting ? Loader2 : Trash2} size={15} className={deleting ? 'animate-spin' : undefined} />
                            </IconButton>
                        )}
                    </div>
                    {showFreeHint && (
                        <p id={freeHintId} className="font-ui text-caption text-fg-muted" data-testid="preset-card-free-sample">
                            {t('voices.preview.freeSample')}
                        </p>
                    )}
                </div>
            </div>
        </article>
    )
}
