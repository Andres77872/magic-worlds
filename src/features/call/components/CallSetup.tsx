/**
 * CallSetup — the call's voice and conversation model, chosen before calling.
 * Shown in the start dialog, and again from the end panel's "Call settings".
 *
 * Voice: the chat's own voice unless the user picked one for calls with this
 * character. The pick is sent with each call (`voice_start.voice`) and
 * remembered per character; the card and the chat are never changed.
 * "Change voice" asks the host for the voice list (`onChooseVoice`), which the
 * start dialog shows in place of this setup, never as a second overlay. When
 * the voice the call would use cannot start one (`voiceUnavailable`, the
 * server's answer), the row says so and "Change voice" becomes the main
 * action; when it starts as another voice, the row names it (`playsAs`).
 *
 * Model: the callbot feature control, passed in as `model` (it reads the
 * profile context). The caller can choose a compatible app profile for new
 * calls one call at a time. With nothing assigned, root can set the app default.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Bot, Undo2, Volume2, type LucideIcon } from 'lucide-react'
import type { StoredCharacterVoice } from '@/shared/types'
import { storedSpeechLabel } from '@/shared/voice/speechAdapters'
import { Badge, Button, Eyebrow, Icon, cx } from '@/ui/primitives'

export interface CallSetupProps {
    /** The character's name (hint copy). */
    name: string
    /** The chat's own voice (the call's voice without a pick). */
    characterVoice: StoredCharacterVoice | null
    /** The voice picked for calls with this character, or null. */
    pick: StoredCharacterVoice | null
    onPick: (voice: StoredCharacterVoice | null) => void
    /** Show the voice list (the host swaps it in for this setup). */
    onChooseVoice: () => void
    /** The voice the call would use cannot start one: the start waits for another voice. */
    voiceUnavailable?: boolean
    voiceStatus?: 'checkingCall' | 'checkOnUse'
    onRetryVoice?: () => void
    /** The voice the call starts with instead, when the one above cannot take calls. */
    playsAs?: string | null
    /** The conversation-model control (callbot), as a setting row (`ModelPicker variant="row"`). */
    model?: ReactNode
    disabled?: boolean
    className?: string
}

export function CallSetup({
    name,
    characterVoice,
    pick,
    onPick,
    onChooseVoice,
    voiceUnavailable = false,
    voiceStatus,
    onRetryVoice,
    playsAs = null,
    model,
    disabled = false,
    className,
}: CallSetupProps) {
    const { t } = useTranslation()
    const voice = pick ?? characterVoice
    const voiceName = voice?.voice_name?.trim() || t('call.setup.defaultVoice')

    return (
        <section
            aria-label={t('call.setup.title')}
            className={cx('flex flex-col gap-3 rounded-lg border border-parchment-50/10 bg-ink-700/60 p-4', className)}
            data-testid="call-setup"
        >
            <Eyebrow tone="muted">{t('call.setup.title')}</Eyebrow>

            <div className="flex flex-col divide-y divide-parchment-50/[.08]">
                <SetupRow icon={Volume2} label={t('call.setup.voice')}>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                        <p className="flex min-w-0 flex-[1_1_10rem] flex-wrap items-center gap-x-2 gap-y-1 text-body text-parchment-50">
                            <span className="min-w-0 break-words" data-testid="call-setup-voice">
                                {voiceName}
                                {voice && <span className="block text-caption text-parchment-300">{storedSpeechLabel(voice)}</span>}
                            </span>
                            {pick && <Badge tone="neutral">{t('call.setup.forCalls')}</Badge>}
                        </p>
                        {/* `data-step-return`: where focus goes back to when the voice list closes. */}
                        <Button variant={voiceUnavailable ? 'primary' : 'secondary'} size="sm" onClick={onChooseVoice} disabled={disabled} data-step-return>
                            {t('call.setup.change')}
                        </Button>
                    </div>
                    {onRetryVoice ? (
                        <div role="alert" className="mt-1 flex flex-wrap items-center gap-2 text-caption text-amber-500">
                            {t('call.setup.refreshFailed')}
                            <Button size="xs" variant="secondary" onClick={onRetryVoice}>{t('voices.catalog.retry')}</Button>
                        </div>
                    ) : voiceStatus && (voiceStatus === 'checkingCall' || !voiceUnavailable) ? (
                        <p role="status" className="mt-1 text-caption text-parchment-300">{t(`voices.picker.${voiceStatus}`)}</p>
                    ) : voiceUnavailable ? (
                        <p role="status" className="mt-1 flex items-start gap-1.5 text-caption text-amber-500" data-testid="call-setup-voice-unavailable">
                            <Icon icon={AlertTriangle} size={13} className="mt-0.5 shrink-0" />
                            <span>{t('call.setup.voiceUnavailable')}</span>
                        </p>
                    ) : playsAs ? (
                        <p role="status" className="mt-1 text-caption text-parchment-300" data-testid="call-setup-plays-as">{t('voices.notice.substituted', { name: playsAs })}</p>
                    ) : pick?.preset_name ? (
                        <p className="mt-1 text-caption text-parchment-400">{t('call.setup.savedPick', { voice: pick.preset_name, name })}</p>
                    ) : pick ? (
                        <p className="mt-1 text-caption text-parchment-400">{t('call.setup.pickHint', { name })}</p>
                    ) : null}
                    {pick && (
                        <Button variant="ghost" size="xs" className="-ml-2.5 mt-1" iconLeft={<Icon icon={Undo2} size={13} />} onClick={() => onPick(null)} disabled={disabled}>
                            {t('call.setup.useCharacterVoice')}
                        </Button>
                    )}
                </SetupRow>

                {model && (
                    <SetupRow icon={Bot} label={t('call.setup.model')}>
                        {model}
                        <p className="mt-1 text-caption text-fg-subtle">{t('aiModels.callOnly')}</p>
                    </SetupRow>
                )}
            </div>
        </section>
    )
}

/** One setting: an arcane glyph (the AI side), its label, then the host's value row. */
function SetupRow({ icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
    return (
        <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            <span aria-hidden className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-arcane-500/15 text-arcane-300">
                <Icon icon={icon} size={16} />
            </span>
            <div className="min-w-0 flex-1">
                <p className="mb-0.5 text-label text-parchment-300">{label}</p>
                {children}
            </div>
        </div>
    )
}
