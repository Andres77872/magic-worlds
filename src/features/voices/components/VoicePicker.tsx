/**
 * The voice picker: one control for a character's voice, the narrator and a
 * call. It is the voice list (`VoiceList`: *Saved · All voices*, filters that
 * survive closing, a play button on every row, rows that say why they cannot
 * be used) under the voice in use.
 *
 * - `VoicePicker` is the overlay: a drawer, and a bottom sheet on a phone.
 * - `VoicePickerBody` is the same content without an overlay, for a host that
 *   shows it as a step of its own dialog (the call setup).
 *
 * Every pick is a stored voice: a saved voice with its settings and its link
 * to the saved voice, or a voice from the catalog with none.
 *
 * The row of the voice in use shows what is actually heard (a substitute's
 * name and why), a sample of it, and the owner's prompts: "Switch to
 * {replacement}" writes the replacement and closes; "Choose a voice" and "Pick
 * another" open *All voices* with the focus on its search.
 *
 * Samples only: the picker plays each voice's own recorded sample, which is
 * free. Hearing a saved voice with its settings is Voice Studio's preview.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { storedSpeechLabel, STORED_FISH_MODEL } from '@/shared/voice/speechAdapters'
import { useTranslation } from 'react-i18next'
import { AudioLines, Check, Loader2, Play, Square } from 'lucide-react'
import type { EffectiveVoice, StoredCharacterVoice, VoiceUsableSurface } from '@/shared'
import { pageHash } from '@/features/gallery/galleryLinks'
import { hasAssignedVoice, isEffectiveVoice, parseStoredVoice } from '@/shared/voice'
import { useVoiceContext, type VoiceScope } from '@/shared/voice/voiceStore'
import { Button, Drawer, Icon, IconButton } from '@/ui/primitives'
import type { CatalogRecommendationTarget } from '../hooks/useVoiceCatalog'
import { leavingVoiceKey } from '../hooks/useLeavingVoice'
import { voiceSample } from '../previewPlan'
import { useSamplePlayer } from '../useSamplePlayer'
import { readVoiceListMemory, rememberVoiceList, type VoiceListSide } from '../voiceListMemory'
import { CardVoiceOwnerPrompts } from './CardVoiceOwnerPrompts'
import { EffectiveVoiceLabel } from './EffectiveVoiceLabel'
import { languageLabel } from './VoiceBadges'
import { VoiceList, type VoiceListSlotInset } from './VoiceList'

interface VoicePickerCommonProps {
    currentVoice?: StoredCharacterVoice | null
    /** The current voice's read-only projection: what is heard, and its badges. */
    currentEffectiveVoice?: EffectiveVoice | null
    /** A saved, non-persona character card: "Recommended for this character" among all voices. */
    recommendedFor?: CatalogRecommendationTarget | null
    /** The card or story language (first filter, badges and samples). */
    language?: string | null
    /** What the voice is picked for; a call disables the voices that cannot take one. */
    surface?: VoiceUsableSurface
    /** Who the rows are judged for: a call passes its chat. */
    scope?: VoiceScope | null
    /** Where the side, search and filters are remembered; one name per place the picker is used. */
    memoryKey?: string
}

export interface VoicePickerBodyProps extends VoicePickerCommonProps {
    /** Read and play while true (the overlay is open, the step is showing). */
    active: boolean
    onPick: (voice: StoredCharacterVoice) => void
    /** Classes of the list's player slot (the background of the surface it sticks to). */
    slotClassName?: string
    /** The overlay whose body scrolls the list (see `VoiceList`). */
    slotInset?: VoiceListSlotInset
}

/** The sample player's key for the voice in use (`SampleRequest.key`). */
const CURRENT_SAMPLE_KEY = 'voice-picker-current'

export function VoicePickerBody({
    active,
    currentVoice,
    currentEffectiveVoice,
    recommendedFor = null,
    language,
    surface = 'narration',
    scope = null,
    memoryKey = 'picker',
    onPick,
    slotClassName,
    slotInset,
}: VoicePickerBodyProps) {
    const { t, i18n } = useTranslation()
    const currentKey = parseStoredVoice(currentVoice)?.voice_key ?? null
    // The voice the current row auditions: the one it plays as (a substitute), else the stored voice.
    const projection = isEffectiveVoice(currentEffectiveVoice) ? currentEffectiveVoice : null
    const heardKey = (hasAssignedVoice(currentVoice) ? projection?.voice_key : null) || currentKey
    // One read with the list: the context describes the saved voices and these two.
    const context = useVoiceContext({ enabled: active, scope, keys: [currentKey, heardKey] })
    const player = useSamplePlayer()
    const stopSample = player.stop
    const [side, setSide] = useState<VoiceListSide | undefined>(undefined)
    // "Choose a voice" / "Pick another" send focus to the search once all voices show.
    const searchRef = useRef<HTMLInputElement>(null)
    const [searchFocusRequest, setSearchFocusRequest] = useState(0)
    const currentRowRef = useRef<HTMLDivElement>(null)
    const currentLabelId = useId()

    useEffect(() => {
        if (!active) stopSample()
    }, [active, stopSample])

    useEffect(() => {
        if (searchFocusRequest) searchRef.current?.focus()
    }, [searchFocusRequest])

    const chooseVoice = () => {
        setSide('all')
        rememberVoiceList(memoryKey, { side: 'all' })
        setSearchFocusRequest(value => value + 1)
    }

    const currentItem = context.voice(currentKey)
    const heardItem = context.voice(heardKey)
    // The leaving voice (the stored voice) dates the badge and names the replacement.
    const leavingKey = hasAssignedVoice(currentVoice) ? leavingVoiceKey(currentVoice, projection) : null
    const leavingItem = context.voice(leavingKey)
    const sampleModel = heardKey === currentKey && currentVoice?.provider === 'fish_audio'
        ? currentVoice.model_id ?? STORED_FISH_MODEL : undefined
    const sample = voiceSample(heardItem, language, sampleModel)
    // Its own play state: the same sample can play from the voice's row below.
    const playing = Boolean(sample && player.clip?.key === CURRENT_SAMPLE_KEY)
    const loading = Boolean(sample && player.loadingKey === CURRENT_SAMPLE_KEY)
    const failed = Boolean(sample && player.error && player.errorKey === CURRENT_SAMPLE_KEY)

    return (
        <div className="flex flex-col gap-4" data-testid="voice-picker" data-surface={surface}>
            {hasAssignedVoice(currentVoice) && (
                <div
                    ref={currentRowRef}
                    tabIndex={-1}
                    role="group"
                    aria-labelledby={currentLabelId}
                    className="flex flex-col gap-2 border-l-2 border-ember-500/45 py-2.5 pl-3"
                    data-testid="voice-picker-current"
                >
                    <div className="flex items-start gap-2">
                        <Icon icon={Check} size={16} className="mt-0.5 shrink-0 text-ember-400" />
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                            <div>
                                <p id={currentLabelId} className="font-ui text-[0.7rem] uppercase tracking-wide text-ember-300/80">{t('voices.picker.currentlyUsing')}</p>
                                <EffectiveVoiceLabel
                                    stored={currentVoice}
                                    effective={currentEffectiveVoice}
                                    badgeContext={{ date: leavingItem?.disable_at ?? currentItem?.disable_at ?? null, language }}
                                />
                                {heardKey === currentKey && <p className="mt-1 text-caption text-parchment-300">{storedSpeechLabel(currentVoice)}</p>}
                            </div>
                            <CardVoiceOwnerPrompts
                                stored={currentVoice}
                                effective={currentEffectiveVoice}
                                onSwitch={onPick}
                                onChoose={chooseVoice}
                                leavingItem={leavingItem}
                                returnFocus={() => currentRowRef.current?.focus()}
                            />
                        </div>
                        {heardItem && sample && (
                            <IconButton
                                label={t('voices.catalog.playCurrentSample', { name: heardItem.display_name, language: languageLabel(sample.language, i18n.language) })}
                                aria-pressed={playing}
                                size="sm"
                                className="shrink-0"
                                onClick={() => {
                                    if (playing || loading) player.stop()
                                    else void player.play(sample.url, { title: heardItem.display_name, key: CURRENT_SAMPLE_KEY })
                                }}
                            >
                                <Icon icon={loading ? Loader2 : playing ? Square : Play} size={14} className={loading ? 'animate-spin' : undefined} />
                            </IconButton>
                        )}
                    </div>
                    {failed && <p role="alert" className="font-ui text-caption text-blood-300">{player.error}</p>}
                </div>
            )}

            <VoiceList
                active={active}
                surface={surface}
                scope={scope}
                memoryKey={memoryKey}
                currentVoice={currentVoice}
                language={language}
                recommendedFor={recommendedFor}
                player={player}
                searchRef={searchRef}
                side={side}
                onSideChange={setSide}
                manageHref={`${pageHash('voice-studio')}?view=saved`}
                slotClassName={slotClassName}
                slotInset={slotInset}
                onPick={pick => onPick(pick.voice)}
            />
        </div>
    )
}

export interface VoicePickerProps extends VoicePickerCommonProps {
    open: boolean
    /** Whose voice it is ("Voice for Mira"); default "Choose a voice". */
    title?: string
    onSelect: (voice: StoredCharacterVoice | null) => void
    onClose: () => void
}

export function VoicePicker({ open, title, onSelect, onClose, memoryKey = 'picker', ...body }: VoicePickerProps) {
    const { t } = useTranslation()
    const bodyRef = useRef<HTMLDivElement>(null)

    // Reopening returns to where the list was left.
    useEffect(() => {
        if (!open) return
        const node = bodyRef.current
        const top = readVoiceListMemory(memoryKey).scrollTop
        const frame = node && top > 0 ? requestAnimationFrame(() => { node.scrollTop = top }) : 0
        return () => {
            if (frame) cancelAnimationFrame(frame)
            if (node) rememberVoiceList(memoryKey, { scrollTop: node.scrollTop })
        }
    }, [open, memoryKey])

    return (
        <Drawer
            open={open}
            onClose={onClose}
            size="lg"
            phoneSheet
            bodyRef={bodyRef}
            eyebrow={t('voices.picker.eyebrow')}
            icon={<Icon icon={AudioLines} size={18} className="text-ember-400" />}
            title={title ?? t('voices.picker.title')}
            footer={
                <Button variant="ghost" onClick={() => { onSelect(null); onClose() }}>
                    {t('voices.picker.clearVoice')}
                </Button>
            }
        >
            <VoicePickerBody
                {...body}
                active={open}
                memoryKey={memoryKey}
                slotClassName="bg-ink-700"
                slotInset="drawer"
                onPick={(voice) => { onSelect(voice); onClose() }}
            />
        </Drawer>
    )
}
