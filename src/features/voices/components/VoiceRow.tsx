/**
 * The rows of a voice list: a voice from the catalog (`VoiceRow`) and a saved
 * voice (`SavedVoiceRow`). Both have the same parts, in the same places:
 *
 * - a play button, on every row, for the voice's own sample (free). It names
 *   the voice and toggles `aria-pressed`; the player itself is the list's, at
 *   the bottom, so starting a sample moves nothing;
 * - the name and what the row is;
 * - "Use", or the row's state. A row that cannot be used on this surface
 *   stays reachable: its button is `aria-disabled`, says why in the server's
 *   own terms ("Not for calls", "No longer available", "Only for group artists",
 *   "Temporarily unavailable") and, where the server names one, the voice
 *   heard in its place.
 *
 * Whether a row can be used is the server's answer (`usable`), never worked
 * out here from catalog flags.
 */
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Loader2, Play, Settings2, Square } from 'lucide-react'
import type { CatalogVoice, SavedVoice, VoiceUsableSurface } from '@/shared'
import { Badge, Button, Icon, IconButton, Tag, cx } from '@/ui/primitives'
import { catalogBadges } from '../catalogBadges'
import { catalogStateBadges } from '../presetRows'
import { voiceSample, type VoiceSampleChoice } from '../previewPlan'
import type { SamplePlayer } from '../useSamplePlayer'
import { resourceVoiceState, voiceReasonText, type VoiceRowState } from '../voiceUsable'
import { VoiceBadges, languageLabel } from './VoiceBadges'
import { VoiceUseSummary } from './VoiceUseSummary'
import { VoiceProviderTag } from './VoiceProviderTag'
import { FISH_LABELS, preferredFishModel, STORED_FISH_MODEL } from '@/shared/voice/speechAdapters'

interface RowFrameProps {
    testId: string
    rowKey: string
    name: string
    current: boolean
    state: VoiceRowState
    /** The access group for a restricted voice. */
    requiredGroup?: string | null
    sample: VoiceSampleChoice | null
    /** What the player says is playing. */
    sampleTitle: string
    player: SamplePlayer
    onPick: () => void
    pickLabel?: string
    /** Shown beside the name. */
    marks?: ReactNode
    /** Extra actions before "Use" (root's "manage" shortcut). */
    actions?: ReactNode
    children?: ReactNode
}

function RowFrame({ testId, rowKey, name, current, state, requiredGroup, sample, sampleTitle, player, onPick, pickLabel, marks, actions, children }: RowFrameProps) {
    const { t, i18n } = useTranslation()
    const reasonId = useId()
    // This row's own play state: two rows can share a sample (two saved voices on one voice).
    const sampleKey = `${testId}:${rowKey}`
    const playing = Boolean(sample && player.clip?.key === sampleKey)
    const loading = Boolean(sample && player.loadingKey === sampleKey)
    const failed = Boolean(sample && player.error && player.errorKey === sampleKey)
    const reason = voiceReasonText(state, t, requiredGroup)
    const notice = state.notice ? t(`voices.picker.${state.notice}`) : null
    const sampleName = sample
        ? t('voices.catalog.playSampleIn', { name, language: languageLabel(sample.language, i18n.language) })
        : t('voices.catalog.playSample', { name })
    return (
        <li
            className={cx(
                // `scroll-mb-36`: a row reached with Tab scrolls clear of the player slot that sticks to the bottom.
                'flex scroll-mb-36 flex-col gap-1.5 border-l-2 py-3 pl-3 transition-colors',
                current ? 'border-l-ember-500 bg-ember-500/[.05]' : 'border-l-transparent hover:bg-parchment-50/[.02]',
            )}
            data-testid={testId}
            data-row-key={rowKey}
            data-usable={state.pickable ? 'true' : 'false'}
            data-current={current ? 'true' : undefined}
        >
            <div className="flex items-start gap-3">
                <IconButton
                    label={sampleName}
                    aria-pressed={playing}
                    size="sm"
                    className="mt-0.5 shrink-0"
                    disabled={!sample}
                    onClick={() => {
                        if (!sample) return
                        if (playing || loading) player.stop()
                        else void player.play(sample.url, { title: sampleTitle, key: sampleKey })
                    }}
                >
                    <Icon icon={loading ? Loader2 : playing ? Square : Play} size={14} className={loading ? 'animate-spin' : undefined} />
                </IconButton>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="min-w-0 break-words font-ui text-body font-semibold text-parchment-50">{name}</p>
                        {marks}
                    </div>
                    {children}
                    {(reason || notice) && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p id={reasonId} className="font-ui text-caption text-parchment-300" data-testid={reason ? 'voice-row-reason' : 'voice-row-notice'}>
                                {[reason, notice].filter(Boolean).join(' ')}
                                {/* The separator is the paragraph's own text: a space inside the span is dropped from the button's description. */}
                                {state.playsAs && <>{' · '}<span className="text-fg-muted">{t('voices.notice.substituted', { name: state.playsAs })}</span></>}
                            </p>
                        </div>
                    )}
                    {failed && <p role="alert" className="font-ui text-caption text-blood-300">{player.error}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    {actions}
                    <Button
                        // The voice in use reads as a state ("Selected"), not another call to action.
                        variant={current ? 'ghost' : 'secondary'}
                        size="sm"
                        aria-label={current ? t('voices.picker.selectedNamed', { name }) : t('voices.picker.useNamed', { name })}
                        aria-disabled={!state.pickable || undefined}
                        aria-describedby={reason || notice ? reasonId : undefined}
                        // As variants, so they win over the button's own `cursor-pointer` (cx is a plain join).
                        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                        iconLeft={current ? <Icon icon={Check} size={14} /> : undefined}
                        onClick={() => {
                            if (state.pickable) onPick()
                        }}
                    >
                        {current ? t('voices.picker.selected') : (pickLabel ?? t('voices.picker.use'))}
                    </Button>
                </div>
            </div>
        </li>
    )
}

interface VoiceRowCommonProps {
    /** What the voice is being picked for: decides which of the server's answers disables the row. */
    surface: VoiceUsableSurface
    /** The card or story language: which sample plays, and the "not tested" badge. */
    language?: string | null
    current?: boolean
    player: SamplePlayer
    pickLabel?: string
}

/** The languages a voice speaks, as one line ("English, Spanish"). */
function spokenLanguages(voice: CatalogVoice, uiLanguage: string): string {
    return [...new Set(voice.languages.map(entry => entry.language))].map(code => languageLabel(code, uiLanguage)).filter(Boolean).join(', ')
}

interface VoiceRowProps extends VoiceRowCommonProps {
    voice: CatalogVoice
    onPick: (voice: CatalogVoice) => void
    /** Root only: open this voice in the voice console. */
    onManage?: () => void
}

/** A voice from the catalog. */
export function VoiceRow({ voice, surface, language, current = false, player, pickLabel, onPick, onManage }: VoiceRowProps) {
    const { t, i18n } = useTranslation()
    const state = resourceVoiceState(voice, surface)
    const model = voice.provider === 'fish_audio' ? preferredFishModel(voice) : undefined
    const sample = voiceSample(voice, language, model)
    // The lock is said once, as the row's reason; the badge would repeat it.
    const badges = catalogBadges(voice, { language, isCurrent: current }).filter(badge => badge !== 'locked' || state.reason !== 'needsGroup')
    const languages = spokenLanguages(voice, i18n.language)
    return (
        <RowFrame
            testId="voice-row"
            rowKey={voice.voice_key}
            name={voice.display_name}
            current={current}
            state={state}
            requiredGroup={voice.required_group}
            sample={sample}
            sampleTitle={voice.display_name}
            player={player}
            pickLabel={pickLabel}
            onPick={() => onPick(voice)}
            marks={<>
                <VoiceProviderTag provider={voice.provider} name={voice.usable?.[surface].offer?.provider_name} />
                {model && <Tag>{FISH_LABELS[model]}</Tag>}
            </>}
            actions={onManage && (
                <IconButton label={t('voices.studio.v2.manageVoice', { name: voice.display_name })} size="sm" onClick={onManage}>
                    <Icon icon={Settings2} size={15} />
                </IconButton>
            )}
        >
            {voice.description && <p className="break-words font-ui text-sm text-parchment-300">{voice.description}</p>}
            <VoiceUseSummary voice={voice} preview={sample ? 'freeSample' : 'noSample'} />
            <div className="flex flex-wrap items-center gap-1.5">
                {voice.gender && <Tag data-gender={voice.gender}>{t(`voices.catalog.gender.${voice.gender}`, { defaultValue: voice.gender })}</Tag>}
                {voice.age && <Tag data-age={voice.age}>{t(`voices.catalog.age.${voice.age}`, { defaultValue: voice.age })}</Tag>}
                {languages && <span className="font-ui text-caption text-fg-muted" data-testid="voice-row-languages">{languages}</span>}
            </div>
            <VoiceBadges badges={badges} context={{ date: voice.disable_at, language, requiredGroup: voice.required_group }} />
        </RowFrame>
    )
}

interface SavedVoiceRowProps extends VoiceRowCommonProps {
    saved: SavedVoice
    onPick: (saved: SavedVoice) => void
}

/** A saved voice: a voice with the settings someone saved for it. */
export function SavedVoiceRow({ saved, surface, language, current = false, player, pickLabel, onPick }: SavedVoiceRowProps) {
    const { t, i18n } = useTranslation()
    const voice = saved.voice
    const state = resourceVoiceState(saved, surface)
    const model = saved.provider === 'fish_audio' ? saved.model_id ?? STORED_FISH_MODEL : undefined
    const sample = voiceSample(voice, language ?? saved.language_code, model)
    const voiceName = voice?.display_name || saved.voice_name || t('voices.display.fallbackName')
    const languages = voice ? spokenLanguages(voice, i18n.language) : ''
    // What the catalog says of the voice (leaving, retired, …); the lock is the row's reason when it disables it.
    const badges = voice ? catalogStateBadges(voice).filter(badge => badge !== 'locked' || state.reason !== 'needsGroup') : []
    return (
        <RowFrame
            testId="saved-voice-row"
            rowKey={saved.preset_id}
            name={saved.name}
            current={current}
            state={state}
            requiredGroup={voice?.required_group}
            sample={sample}
            sampleTitle={saved.name}
            player={player}
            pickLabel={pickLabel}
            onPick={() => onPick(saved)}
            marks={<>
                {saved.is_global === true && <Badge tone="arcane">{t('voices.picker.recommended')}</Badge>}
                <VoiceProviderTag provider={saved.provider} name={saved.usable?.[surface].offer?.provider_name} />
                {model && <Tag>{FISH_LABELS[model]}</Tag>}
            </>}
        >
            <p className="break-words font-ui text-sm text-parchment-300" data-testid="saved-voice-row-voice">
                {[t('voices.picker.savedVoice'), voiceName, languages].filter(Boolean).join(' · ')}
            </p>
            {saved.is_global === true && <VoiceUseSummary voice={saved} preview={sample ? 'baseSample' : 'noSample'} />}
            {!saved.is_global && model && !sample && <p className="text-caption text-fg-muted">{t('voices.picker.noModelSample')}</p>}
            {badges.length > 0 && <VoiceBadges badges={badges} context={{ date: voice?.disable_at ?? null, requiredGroup: voice?.required_group ?? null }} />}
        </RowFrame>
    )
}
