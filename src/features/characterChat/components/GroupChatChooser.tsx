import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * The Chatroom's group chooser (`#/chatroom?mode=group-chat`): pick two to six
 * of the workspace's character cards, then the persona who speaks for you, and
 * the group chat opens.
 *
 * The list is the Library's card feed narrowed to characters, so it searches
 * and pages on the server. The selection is kept apart from the list: a search
 * or another page never drops a chosen character. It belongs to one account
 * in one workspace and is gone when either changes.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Loader2, Plus, RefreshCw, Search, Users, X } from 'lucide-react'
import { useAuth, useData, useNavigation } from '@/app/hooks'
import { useFreshCharacters } from '@/app/hooks/useFreshCharacters'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import type { Character } from '@/shared'
import { CardGrid, GalleryCard, GalleryCardSkeleton, PersonaPickerDialog } from '@/ui/components'
import { Button, Callout, Chip, controlClass, cx, Icon, IconButton, IconTile, PageHeader, Toast } from '@/ui/primitives'
import type { GalleryItem } from '@/features/gallery/galleryConfig'
import { buildPersonaCreatorHash } from '@/features/gallery/galleryLinks'
import { cardGridDensity, cardGridLayout, galleryCardView } from '@/features/gallery/galleryView'
import { GalleryViewToggle } from '@/features/gallery/components/GalleryViewToggle'
import { useGalleryView } from '@/features/gallery/hooks/useGalleryView'
import { useLibraryCards, type LibraryLocationQuery } from '@/features/library/hooks/useLibraryCards'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY, useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { errorMessage } from '@/utils/errors'

/** The server accepts two to six different characters in a group chat (`startCharacterGroupChat`). */
const MIN_GROUP_CHARACTERS = 2
const MAX_GROUP_CHARACTERS = 6
const SEARCH_DEBOUNCE_MS = 300

interface Selection {
    /** The account and workspace the chosen cards belong to. */
    owner: string
    items: readonly GalleryItem[]
}

const NOTHING_CHOSEN: readonly GalleryItem[] = []

export function GroupChatChooser() {
    useFeatureFlags()
    const { t } = useTranslation()
    const { setPage, goBack } = useNavigation()
    const { accountKey } = useAuth()
    const { api, selectedWorkspaceId, workspaceEpoch } = useWorkspace()
    const { characters, startCharacterGroupChat, ensurePlayCatalog, setEditingCharacter } = useData()
    const readOnly = useWorkspaceReadOnly()
    const [layoutView, setLayoutView] = useGalleryView()

    const [searchInput, setSearchInput] = useState('')
    const [query, setQuery] = useState('')
    useEffect(() => {
        const timer = window.setTimeout(() => setQuery(searchInput.trim()), SEARCH_DEBOUNCE_MS)
        return () => window.clearTimeout(timer)
    }, [searchInput])
    const location = useMemo<LibraryLocationQuery>(
        () => ({ collectionId: null, query, typeFilter: 'character', uncollected: false }),
        [query],
    )
    // An archived workspace cannot start a chat, so its characters are not listed for choosing.
    const cards = useLibraryCards(readOnly ? null : api, readOnly ? null : selectedWorkspaceId, location)

    const owner = `${accountKey}:${workspaceEpoch}`
    const [selection, setSelection] = useState<Selection>({ owner, items: NOTHING_CHOSEN })
    const chosen = selection.owner === owner ? selection.items : NOTHING_CHOSEN
    const chosenIds = useMemo(() => new Set(chosen.map((item) => item.id)), [chosen])
    const full = chosen.length >= MAX_GROUP_CHARACTERS

    const [groupFull, setGroupFull] = useState(false)
    const [picking, setPicking] = useState(false)
    // The picker lists personas from the whole character catalog, read again as it opens.
    const personasLoading = useFreshCharacters(picking, ensurePlayCatalog)
    const [starting, setStarting] = useState(false)
    const [startError, setStartError] = useState<string | null>(null)
    const mountedRef = useRef(false)
    useEffect(() => {
        mountedRef.current = true
        return () => { mountedRef.current = false }
    }, [])

    const toggle = (item: GalleryItem) => {
        if (chosenIds.has(item.id)) {
            setGroupFull(false)
            setSelection({ owner, items: chosen.filter((candidate) => candidate.id !== item.id) })
            return
        }
        if (full) {
            setGroupFull(true)
            return
        }
        setSelection({ owner, items: [...chosen, item] })
    }

    const choosePersona = () => {
        if (chosen.length < MIN_GROUP_CHARACTERS) return
        setStartError(null)
        setPicking(true)
    }

    const closePicker = () => {
        if (starting) return
        setPicking(false)
        setStartError(null)
    }

    const start = async (persona: Character) => {
        if (starting) return
        setStartError(null)
        setStarting(true)
        try {
            await startCharacterGroupChat(chosen.map((item) => item.source as Character), persona)
            if (mountedRef.current) setPage('character-chat')
        } catch (error) {
            if (mountedRef.current) setStartError(errorMessage(error, t('gallery.action.startGroupFailedBody')))
        } finally {
            if (mountedRef.current) setStarting(false)
        }
    }

    const createPersona = () => {
        if (starting) return
        setPicking(false)
        setEditingCharacter(null)
        setPage('character', { hash: buildPersonaCreatorHash() })
    }

    const createCharacter = () => {
        setEditingCharacter(null)
        setPage('character')
    }

    const hasQuery = searchInput.trim().length > 0
    const searching = hasQuery && (searchInput.trim() !== query || cards.loading)
    const searchPlaceholder = t('gallery.type.character.search')

    return (
        <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-6 px-5 py-8 sm:px-8 sm:py-10" data-testid="group-chat-chooser">
            <PageHeader
                eyebrow={t('characterChat.room.eyebrow')}
                eyebrowTone="arcane"
                icon={<IconTile icon={Users} tone="arcane" />}
                title={t('characterChat.room.newGroupChat')}
                subtitle={t('gallery.groupHint')}
                size="lg"
                actions={
                    <Button variant="ghost" onClick={() => goBack('chatroom')} className="shrink-0">
                        {t('common.cancel')}
                    </Button>
                }
            />

            <Toast
                open={groupFull}
                tone="error"
                title={t('gallery.groupFullTitle')}
                message={t('gallery.groupFullBody')}
                autoCloseMs={false}
                onClose={() => setGroupFull(false)}
            />

            {readOnly ? (
                <Callout tone="warning">{t(ARCHIVED_WORKSPACE_MESSAGE_KEY)}</Callout>
            ) : (
                <>
                    <div className="flex flex-wrap items-center gap-3 border-b border-line-faint pb-5">
                        <div className="relative flex w-full items-center sm:w-80 sm:max-w-full">
                            <span className="pointer-events-none absolute left-3 flex items-center text-parchment-400">
                                <Icon icon={Search} size={16} />
                            </span>
                            <input
                                type="search"
                                value={searchInput}
                                onChange={(event) => setSearchInput(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === 'Escape') setSearchInput('')
                                }}
                                placeholder={searchPlaceholder}
                                aria-label={searchPlaceholder}
                                className={cx(controlClass, 'rounded-full pl-10', searching ? 'pr-16' : 'pr-12')}
                                data-testid="group-chat-search-input"
                            />
                            {searching && (
                                <Loader2 className="absolute right-12 animate-spin text-ember-500" size={16} aria-hidden="true" />
                            )}
                            {hasQuery && (
                                <IconButton size="sm" onClick={() => setSearchInput('')} label={t('gallery.clearSearch')} className="absolute right-2">
                                    <Icon icon={X} size={16} />
                                </IconButton>
                            )}
                        </div>
                        <GalleryViewToggle value={layoutView} onChange={setLayoutView} className="shrink-0 sm:ml-auto" />
                    </div>

                    <div
                        className="sticky top-17 z-[10] flex flex-col gap-3 rounded-lg border border-ember-500/25 bg-ink-700/95 px-4 py-3 shadow-lg backdrop-blur md:flex-row md:items-center md:justify-between lg:top-3"
                        data-testid="group-chat-selection"
                    >
                        <div className="flex min-w-0 flex-col gap-2">
                            <p className="m-0 font-ui text-sm font-semibold text-parchment-50" aria-live="polite">
                                {t('gallery.selectedCount', { count: chosen.length })}
                            </p>
                            {chosen.length > 0 && (
                                <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                                    {chosen.map((item) => (
                                        <li key={item.id}>
                                            <Chip
                                                active
                                                icon={<Icon icon={X} size={13} />}
                                                aria-label={t('gallery.cardAction.removeFromGroup', { title: item.title })}
                                                onClick={() => toggle(item)}
                                            >
                                                {item.title}
                                            </Chip>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        <Button
                            variant="primary"
                            size="sm"
                            iconLeft={<Icon icon={Users} size={15} />}
                            disabled={chosen.length < MIN_GROUP_CHARACTERS}
                            onClick={choosePersona}
                            className="shrink-0"
                        >
                            {t('gallery.startGroupChat')}
                        </Button>
                    </div>

                    {cards.error && (
                        <Callout
                            tone="danger"
                            role="alert"
                            action={
                                <Button variant="secondary" size="sm" iconLeft={<Icon icon={RefreshCw} size={14} />} onClick={cards.refresh}>
                                    {t('gallery.retry')}
                                </Button>
                            }
                        >
                            {t('common.loadError')}
                        </Callout>
                    )}

                    <CardGrid
                        items={cards.items}
                        layout={cardGridLayout(layoutView)}
                        density={cardGridDensity(layoutView)}
                        getItemKey={(item) => item.id}
                        loading={cards.loading}
                        renderSkeleton={() => <GalleryCardSkeleton view={galleryCardView(layoutView)} />}
                        hasMore={cards.hasMore}
                        loadingMore={cards.loadingMore}
                        onLoadMore={cards.loadMore}
                        emptyStateTitle={t(`gallery.type.character.${hasQuery ? 'noMatchTitle' : 'emptyTitle'}`)}
                        emptyStateDescription={hasQuery ? t('gallery.noMatchDescription') : t('gallery.type.character.emptyDescription')}
                        emptyStateAction={hasQuery ? (
                            <Button variant="secondary" size="sm" onClick={() => setSearchInput('')}>
                                {t('gallery.clearSearch')}
                            </Button>
                        ) : (
                            <Button variant="primary" size="sm" iconLeft={<Icon icon={Plus} size={16} />} onClick={createCharacter}>
                                {t('gallery.type.character.create')}
                            </Button>
                        )}
                        showEmptyState={!cards.error}
                        data-testid="group-chat-characters"
                        renderCard={(item) => {
                            const selected = chosenIds.has(item.id)
                            return (
                                <GalleryCard
                                    id={item.id}
                                    view={galleryCardView(layoutView)}
                                    title={item.title}
                                    badge={item.badge}
                                    description={item.description}
                                    tags={item.tags}
                                    imageUrl={item.imageUrl}
                                    onClick={() => toggle(item)}
                                    actionLabel={t(selected ? 'gallery.cardAction.removeFromGroup' : 'gallery.cardAction.addToGroup', { title: item.title })}
                                    highlighted={selected}
                                    footer={
                                        <Button
                                            variant={selected ? 'primary' : 'secondary'}
                                            size="sm"
                                            full
                                            iconLeft={<Icon icon={selected ? CheckCircle2 : Plus} size={15} />}
                                            aria-pressed={selected}
                                            onClick={() => toggle(item)}
                                        >
                                            {selected ? t('gallery.selected') : t('gallery.select')}
                                        </Button>
                                    }
                                />
                            )
                        }}
                    />
                    {/* Explicit paging next to the scroll trigger (keyboard and screen-reader users). */}
                    {cards.hasMore && cards.items.length > 0 && (
                        <div className="flex justify-center">
                            <Button variant="secondary" onClick={cards.loadMore} disabled={cards.loadingMore}>
                                {cards.loadingMore ? t('library.loadingMore') : t('library.loadMore')}
                            </Button>
                        </div>
                    )}
                </>
            )}

            <PersonaPickerDialog
                open={picking}
                title={t('gallery.choosePersona')}
                actionLabel={t('gallery.startGroupChat')}
                description={t('gallery.personaGroupDescription')}
                error={startError}
                isConfirming={starting}
                loading={personasLoading}
                characters={characters}
                onConfirm={start}
                onClose={closePicker}
                onCreateCharacter={createPersona}
            />
        </div>
    )
}
