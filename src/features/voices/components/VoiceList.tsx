/**
 * The one list of voices, used wherever a voice is chosen: the voice picker
 * (a character's voice, the narrator), the call setup, Voice Studio and the
 * saved-voice editor.
 *
 * - **One list with a switch**, *Saved · All voices*. The side shown, the
 *   search text and the filters are remembered while the app is open
 *   (`memoryKey`), so closing and reopening returns to the same place.
 * - **Opening costs one read, none when warm.** Saved voices come from the
 *   shared voice context with everything a row needs (voice, languages,
 *   sample, whether it can be used). *All voices* loads its first page only
 *   when that side is shown, and keeps the pages it loaded.
 * - **A play button on every row** plays the voice's own sample, which costs
 *   nothing. The player sits in a slot at the bottom that is always there, so
 *   starting a sample moves nothing; a sample played before starts from memory.
 * - **A row that cannot be used on this surface is disabled, reachable, and
 *   says why**, with the server's reason (`usable`).
 *
 * `sides="voices"` is the catalog alone, for the places that pick a voice to
 * give settings to (Voice Studio, the saved-voice editor).
 */
import { STORED_FISH_MODEL } from '@/shared/voice/speechAdapters'
import { useEffect, useMemo, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight, AudioLines, Loader2 } from 'lucide-react'
import type { CatalogVoice, SavedVoice, StoredCharacterVoice, VoiceUsableSurface } from '@/shared'
import { SUPPORTED_LANGUAGE_OPTIONS } from '@/app/i18n/languages'
import { parseStoredVoice } from '@/shared/voice'
import { useVoiceContext, type VoiceScope } from '@/shared/voice/voiceStore'
import { VoiceClipPlayer } from '@/ui/components/audio'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { Button, ButtonLink, Callout, Chip, Icon, cx } from '@/ui/primitives'
import { useVoiceCatalog, type CatalogRecommendationTarget } from '../hooks/useVoiceCatalog'
import { baseLanguageCode } from '../languageCode'
import { useSamplePlayer, type SamplePlayer } from '../useSamplePlayer'
import { voiceFromCatalog } from '../voiceFromCatalog'
import { presetMatchesVoice, voiceFromPreset } from '../voiceFromPreset'
import { readVoiceListMemory, rememberVoiceList, type VoiceListFilters, type VoiceListSide } from '../voiceListMemory'
import { CatalogFilters } from './CatalogFilters'
import { SavedVoiceRow, VoiceRow } from './VoiceRow'

/** What was picked, as the stored voice it writes, with the row it came from. */
export type VoicePick =
    | { kind: 'saved'; voice: StoredCharacterVoice; saved: SavedVoice }
    | { kind: 'voice'; voice: StoredCharacterVoice; item: CatalogVoice }

export interface VoiceListProps {
    /** Read and play while true. False reads nothing and keeps what is held (a closed picker, a list under an editor). */
    active?: boolean
    /** `voices`: the catalog alone, without the saved side. */
    sides?: 'both' | 'voices'
    /** What the voice is picked for: decides which of the server's answers disables a row. */
    surface?: VoiceUsableSurface
    /** Who the rows are judged for: a call setup passes its chat. */
    scope?: VoiceScope | null
    /** Where the side, search and filters are remembered while the app is open. */
    memoryKey?: string | null
    /** The voice in use: its row is marked, and the list opens on its side. */
    currentVoice?: StoredCharacterVoice | null
    /** The card or story language: the first language filter, the samples and the language badge. */
    language?: string | null
    /** Start on every language instead of the account's (Voice Studio browses the whole catalog). */
    allLanguagesInitially?: boolean
    /** A saved, non-persona character card: enables "Recommended for this character". */
    recommendedFor?: CatalogRecommendationTarget | null
    onPick: (pick: VoicePick) => void
    pickLabel?: string
    /** Root only: open a voice in the voice console. */
    onManageVoice?: (voice: CatalogVoice) => void
    /** "Manage voices": where saved voices are edited (Voice Studio). Opens in a new tab so a draft behind the list survives. */
    manageHref?: string | null
    /** The host's sample player, when it also plays samples outside the list (one sample at a time). */
    player?: SamplePlayer
    /** The search input, for a host that sends the person to it ("Choose a voice"). */
    searchRef?: Ref<HTMLInputElement>
    /** The side to show: set by a host that sends the person to one ("Choose a voice" opens all voices). */
    side?: VoiceListSide
    onSideChange?: (side: VoiceListSide) => void
    /** Classes of the player slot; it sticks to the bottom of its scroller and needs that surface's background. */
    slotClassName?: string
    /**
     * The overlay whose body scrolls the list. A sticky element stops at the scroller's padding, so rows would show
     * in the strip under the slot: named here, the slot reaches over that padding to the body's edge.
     * `drawerSection` is a list with more of the drawer's content after it.
     */
    slotInset?: VoiceListSlotInset
    className?: string
}

function matchesSaved(saved: SavedVoice, filters: VoiceListFilters): boolean {
    const voice = saved.voice
    const text = filters.q?.trim().toLowerCase()
    if (text && ![saved.name, saved.voice_name, voice?.display_name, saved.description].some(value => value?.toLowerCase().includes(text))) return false
    if (filters.provider && (saved.provider ?? 'elevenlabs') !== filters.provider) return false
    if (filters.gender && voice?.gender !== filters.gender) return false
    if (filters.age && voice?.age !== filters.age) return false
    const language = baseLanguageCode(filters.language)
    if (language && voice && !voice.languages.some(entry => baseLanguageCode(entry.language) === language)) return false
    return true
}

/** What a stored voice sounds like besides its voice: its settings, emotion and Fish model and direction. */
function tuningOf(voice: StoredCharacterVoice): string {
    const loose = voice as StoredCharacterVoice & { emotion?: unknown; model_id?: unknown; performance?: unknown }
    const settings = Object.entries(voice.settings ?? {})
        .filter(([, value]) => value !== null && value !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
    return JSON.stringify([settings, loose.emotion ?? null, voice.provider === 'fish_audio' ? [loose.model_id ?? STORED_FISH_MODEL, loose.performance ?? null] : null])
}

/**
 * The saved voice in use: the one it is linked to, or, for a voice stored without a link (written before saved voices
 * were linked), a saved voice on the same voice with the same settings. A plain voice from the catalog is not any saved
 * voice on it: those sound different.
 */
function isSavedInUse(saved: SavedVoice, current: StoredCharacterVoice | null): boolean {
    if (!current) return false
    if (current.preset_id) return current.preset_id === saved.preset_id
    return presetMatchesVoice(saved, current) && tuningOf(voiceFromPreset(saved)) === tuningOf(current)
}

function RowSkeletons({ count = 4 }: { count?: number }) {
    return (
        <ul aria-hidden="true" className="flex flex-col divide-y divide-line-faint" data-testid="voice-list-skeleton">
            {Array.from({ length: count }, (_, index) => (
                <li key={index} className="flex items-start gap-3 py-3 pl-3">
                    <span className="h-8 w-8 shrink-0 rounded-md bg-ink-600" />
                    <span className="flex flex-1 flex-col gap-2 pt-1">
                        <span className="h-4 w-2/5 rounded-sm bg-ink-600" />
                        <span className="h-3 w-3/5 rounded-sm bg-ink-600" />
                    </span>
                    <span className="h-8 w-14 shrink-0 rounded-md bg-ink-600" />
                </li>
            ))}
        </ul>
    )
}

export type VoiceListSlotInset = 'modal' | 'drawer' | 'drawerSection'

/** The bottom padding of each overlay's body, taken back by the slot: `Modal` is `py-6`, `Drawer` is `py-5`. */
const SLOT_INSET: Record<VoiceListSlotInset, string> = {
    modal: '-bottom-6 -mb-6',
    drawer: '-bottom-5 -mb-5',
    // Not the last thing in the body: the slot sticks at the body's edge, and keeps its own place at the list's end.
    drawerSection: '-bottom-5',
}

export function VoiceList({
    active = true,
    sides = 'both',
    surface = 'narration',
    scope = null,
    memoryKey = null,
    currentVoice = null,
    language,
    allLanguagesInitially = false,
    recommendedFor = null,
    onPick,
    pickLabel,
    onManageVoice,
    manageHref = null,
    player: hostPlayer,
    searchRef,
    side: hostSide,
    onSideChange,
    slotClassName,
    slotInset,
    className,
}: VoiceListProps) {
    const { t, i18n } = useTranslation()
    const current = parseStoredVoice(currentVoice)
    const currentKey = current?.voice_key ?? null
    const both = sides === 'both'
    // The side this place was left on; a place never visited opens on the side that holds the voice in use.
    const [ownSide, setOwnSide] = useState<VoiceListSide>(() => readVoiceListMemory(memoryKey).side ?? (currentKey && !current?.preset_id ? 'all' : 'saved'))
    const side: VoiceListSide = both ? hostSide ?? ownSide : 'all'
    const setSide = (next: VoiceListSide) => {
        setOwnSide(next)
        rememberVoiceList(memoryKey, { side: next })
        onSideChange?.(next)
    }

    const context = useVoiceContext({ enabled: active, scope, keys: [currentKey] })
    const cardLanguage = baseLanguageCode(language)
    const needsPreferred = !cardLanguage && !allLanguagesInitially
    const preferredLanguage = context.context?.preferredLanguage ?? null
    const defaultLanguage = cardLanguage ?? (allLanguagesInitially ? null : preferredLanguage)
    const effectiveLanguage = defaultLanguage ?? i18n.language.split('-')[0]
    const catalog = useVoiceCatalog({
        enabled: active && side === 'all',
        memoryKey,
        scope,
        recommendedFor,
        defaultLanguage,
        // The account's language comes with the context: the first page waits for it, so it is the filtered one.
        defaultsPending: needsPreferred && context.context === null && !context.failed,
        worksInCalls: surface === 'call',
    })
    const ownPlayer = useSamplePlayer()
    const player = hostPlayer ?? ownPlayer
    const stopSample = player.stop

    // A list that is not showing plays nothing.
    useEffect(() => {
        if (!active) stopSample()
    }, [active, stopSample])

    const languages = useMemo(() => {
        const codes = SUPPORTED_LANGUAGE_OPTIONS.map(option => option.code as string)
        const wanted = effectiveLanguage.toLowerCase()
        return wanted && !codes.includes(wanted) ? [...codes, wanted] : codes
    }, [effectiveLanguage])
    const tags = useMemo(() => [...new Set(catalog.items.flatMap(item => item.tags))].sort(), [catalog.items])

    // The saved side is the whole list, already here: its search and filters are applied to it as it stands.
    // The language it opens on (the account's, or the card's) does not narrow it: a saved voice is shown whatever
    // it speaks. A language the person picks does, that same one included.
    const savedFilters: VoiceListFilters = useMemo(
        () => (catalog.languagePicked ? catalog.filters : { ...catalog.filters, language: undefined }),
        [catalog.filters, catalog.languagePicked],
    )
    const saved = useMemo(() => context.saved.filter(entry => matchesSaved(entry, savedFilters)), [context.saved, savedFilters])
    const rowLanguage = catalog.filters.language ?? (allLanguagesInitially ? null : effectiveLanguage)
    // A saved voice in use marks its own row on the saved side, not its voice's; one that is no longer among the
    // saved voices (deleted, or a list without that side) is marked where its voice is.
    const currentSavedShown = Boolean(current?.preset_id) && both
        && (context.context === null || context.saved.some(entry => isSavedInUse(entry, current)))

    const pickSaved = (entry: SavedVoice) => {
        player.stop()
        onPick({ kind: 'saved', voice: voiceFromPreset(entry), saved: entry })
    }
    const pickVoice = (item: CatalogVoice) => {
        player.stop()
        onPick({ kind: 'voice', voice: voiceFromCatalog(item), item })
    }

    const count = side === 'saved' ? saved.length : catalog.items.length
    const settled = side === 'saved' ? context.context !== null : !catalog.loading
    return (
        <div className={cx('flex flex-col gap-4', className)} data-testid="voice-list" data-side={side}>
            {both && (
                <div className="flex gap-2" role="group" aria-label={t('voices.picker.sideLabel')}>
                    <Chip active={side === 'saved'} aria-pressed={side === 'saved'} onClick={() => setSide('saved')}>
                        {t('voices.picker.savedSide')}
                    </Chip>
                    <Chip active={side === 'all'} aria-pressed={side === 'all'} onClick={() => setSide('all')}>
                        {t('voices.picker.allSide')}
                    </Chip>
                </div>
            )}

            <CatalogFilters
                filters={catalog.filters}
                onChange={catalog.setFilters}
                languages={languages}
                tags={tags}
                // Tags, locked voices and recommendations are the catalog's own questions.
                catalogOnly={side === 'all'}
                canRecommend={side === 'all' && catalog.canRecommend}
                recommended={catalog.recommended}
                onRecommendedChange={catalog.setRecommended}
                searchRef={searchRef}
                languageNote={side === 'all' ? <p className="font-ui text-caption text-fg-muted">{t('voices.notice.language_scope')}</p> : undefined}
                summary={count > 0 && settled ? (
                    <p role="status" aria-live="polite" className="font-ui text-caption text-fg-muted">
                        {t('voices.catalog.count', { count })}
                    </p>
                ) : null}
            />

            {/* A list of voices alone has no saved side: nothing of it is rendered, hidden or not. */}
            {both && (
                <div hidden={side !== 'saved'} data-testid="voice-list-saved">
                    {context.context === null && context.failed ? (
                        <Callout tone="danger" role="alert" action={<Button variant="secondary" size="sm" onClick={context.reload}>{t('voices.catalog.retry')}</Button>}>
                            {t('voices.picker.savedUnavailable')}
                        </Callout>
                    ) : context.context === null ? (
                        <RowSkeletons />
                    ) : context.saved.length === 0 ? (
                        <EmptyState icon={<Icon icon={AudioLines} size={36} />} message={t('voices.picker.noSaved')}
                            secondaryText={t('voices.picker.noSavedHelper')}
                            button={{ label: t('voices.picker.browseAll'), onClick: () => setSide('all') }} />
                    ) : saved.length === 0 ? (
                        <p role="status" className="py-6 font-ui text-sm text-parchment-300">{t('voices.picker.noSavedMatch')}</p>
                    ) : (
                        <ul className="flex flex-col divide-y divide-line-faint">
                            {saved.map(entry => (
                                <SavedVoiceRow
                                    key={entry.preset_id}
                                    saved={entry}
                                    surface={surface}
                                    language={cardLanguage}
                                    current={isSavedInUse(entry, current)}
                                    player={player}
                                    pickLabel={pickLabel}
                                    onPick={pickSaved}
                                />
                            ))}
                        </ul>
                    )}
                </div>
            )}

            <div hidden={side !== 'all'} data-testid="voice-list-all">
                {catalog.error === 'failed' ? (
                    <Callout tone="danger" role="alert" action={<Button variant="secondary" size="sm" onClick={catalog.retry}>{t('voices.catalog.retry')}</Button>}>
                        {t('voices.catalog.unavailable')}
                    </Callout>
                ) : catalog.error === 'unavailable' ? (
                    <p role="status" className="font-ui text-sm text-parchment-300">{t('voices.catalog.unavailable')}</p>
                ) : catalog.loading ? (
                    <RowSkeletons />
                ) : catalog.items.length === 0 ? (
                    <EmptyState icon={<Icon icon={AudioLines} size={36} />} message={t('voices.catalog.empty')} />
                ) : (
                    <div className="flex flex-col gap-2">
                        <ul className="flex flex-col divide-y divide-line-faint">
                            {catalog.items.map(item => (
                                <VoiceRow
                                    key={item.voice_key}
                                    voice={item}
                                    surface={surface}
                                    language={rowLanguage}
                                    current={item.voice_key === currentKey && !currentSavedShown}
                                    player={player}
                                    pickLabel={pickLabel}
                                    onPick={pickVoice}
                                    onManage={onManageVoice ? () => { player.stop(); onManageVoice(item) } : undefined}
                                />
                            ))}
                        </ul>
                        {catalog.moreFailed && (
                            <Callout tone="danger" role="alert" action={<Button variant="secondary" size="sm" onClick={catalog.loadMore}>{t('voices.catalog.retry')}</Button>}>
                                {t('voices.catalog.unavailable')}
                            </Callout>
                        )}
                        {catalog.nextCursor && (
                            <Button
                                variant="secondary"
                                size="sm"
                                className="self-center"
                                disabled={catalog.loadingMore}
                                iconLeft={catalog.loadingMore ? <Icon icon={Loader2} size={14} className="animate-spin" /> : undefined}
                                onClick={catalog.loadMore}
                            >
                                {t('voices.catalog.loadMore')}
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {/* Keep the player in flow on short screens. In landscape the sheet
                header, footer and a pinned player can cover the entire list. */}
            <div
                className={cx('[@media(min-height:34rem)]:sticky z-[2] -mx-1 flex flex-col gap-1 border-t border-line-faint px-1 pb-1 pt-3',
                    slotInset ? SLOT_INSET[slotInset] : 'bottom-0', slotClassName ?? 'bg-ink-800')}
                data-testid="voice-list-player"
            >
                {/* `h-20` holds the title line and the player (a 36px control and its time row) or the two-line hint. */}
                <div className="flex h-20 flex-col justify-center gap-1" data-testid="voice-list-player-stage">
                    {player.clip ? (
                        <>
                            {/* One line, so the slot keeps its height; the whole name is the row's and the tooltip's. */}
                            <p className="truncate font-ui text-caption text-parchment-300" title={player.clip.title ?? undefined} data-testid="voice-list-playing">
                                {player.clip.title ?? t('voices.display.fallbackName')}
                            </p>
                            <VoiceClipPlayer src={player.clip.src} volume={player.clip.volume} autoPlay
                                title={t('voices.catalog.playSample', { name: player.clip.title ?? t('voices.display.fallbackName') })} />
                        </>
                    ) : (
                        <p className="flex items-center gap-2 font-ui text-caption text-fg-muted">
                            <Icon icon={player.loading ? Loader2 : AudioLines} size={14} className={cx('shrink-0', player.loading && 'animate-spin')} />
                            {t(player.loading ? 'voices.picker.sampleLoading' : 'voices.picker.sampleSlot')}
                        </p>
                    )}
                </div>
                {manageHref && (
                    <ButtonLink variant="ghost" size="xs" className="-ml-2 self-start" href={manageHref} target="_blank" rel="noopener noreferrer"
                        aria-label={`${t('voices.picker.manage')} ${t('voices.catalog.opensInNewTab')}`}
                        iconRight={<Icon icon={ArrowUpRight} size={12} />}>
                        {t('voices.picker.manage')}
                    </ButtonLink>
                )}
            </div>
        </div>
    )
}
