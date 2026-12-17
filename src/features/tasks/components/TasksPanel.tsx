import { CreditLine } from '@/features/credits/CreditActivity'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * Shared body for the background-tasks UI. Rendered in two hosts: the desktop
 * `SidebarTasksMenu` popover (rises from the rail) and the mobile `TasksDrawer`
 * (full-height slide-in). Owns the tab control, the manual-refresh action, the
 * inline-expandable task rows and the attached-card modal, so both hosts stay
 * visually and behaviourally identical.
 */
import { isTaskFeatureEnabled, isPageFeatureEnabled } from '@/shared/featureFlags'
import { useMemo, useRef, useState } from 'react'
import { AlertCircle, ArrowUpRight, BookOpen, CalendarClock, CheckCircle2, ChevronDown, Clock3, FileAudio, ListTodo, Loader2, MessageSquare, Music2, RefreshCw, Trash2, XCircle } from 'lucide-react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useBackgroundTasks, useData } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { apiService, resolveMediaUrl } from '@/infrastructure/api'
import type { Adventure, BackgroundTaskBuckets, BackgroundTaskPublic, CardMediaTargetType, Character, Item, PageType, World } from '@/shared'
import { buildCardEditHash, buildLinkedEditorHash, buildResourceHash } from '@/features/gallery/galleryLinks'
import { useOriginNavigation } from '@/features/workspaces/originNavigation'
import { WorkspaceOriginLabel } from '@/ui/components/WorkspaceOriginLabel'
import { readWorldPlaceType, worldPlaceTypeLabel } from '@/shared'
import { transformCharacters, transformItems, transformTemplates, transformWorlds } from '@/utils/cardTransforms'
import { formatApiDateTime, formatRelativeTime } from '@/utils/time'
import { narrationErrorKey } from '@/features/interaction/utils/narrationQueue'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { AudioWavePlayer } from '@/ui/components/audio'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { LoadingSpinner } from '@/ui/components/LoadingSpinner'
import { Card as DomainCard } from '@/ui/components/lists/Card'
import { AuthenticatedImage, Badge, Button, Callout, Icon, IconButton, Modal, Tag, cx } from '@/ui/primitives'

const ACTIVE = new Set(['pending', 'in_progress', 'synthesizing', 'mirroring'])
const TAB_ORDER = ['active', 'completed', 'failed'] as const

type TaskTab = (typeof TAB_ORDER)[number]

interface AttachedCardPreview {
    id: string
    type: CardMediaTargetType
    title: string
    badge?: string
    description?: string
    imageUrl?: string
    themeSongUrl?: string
    triggers: string[]
    categories?: Array<{ name: string; description?: string; attributes?: Array<Record<string, string>> }>
    createdAt?: string
    updatedAt?: string
}

const EMPTY_ICON: Record<TaskTab, typeof Music2> = {
    active: ListTodo,
    completed: CheckCircle2,
    failed: XCircle,
}

type StatusTone = 'live' | 'nsfw' | 'arcane'

const TILE_TONE: Record<StatusTone, string> = {
    live: 'bg-verdant-500/12 text-verdant-500',
    nsfw: 'bg-blood-500/12 text-blood-500',
    arcane: 'bg-arcane-500/12 text-arcane-300',
}

function statusCopy(task: BackgroundTaskPublic, t: TFunction): string {
    if (task.status === 'in_progress' && task.operation !== 'theme_song') return t(`tasksDrawer.operations.${task.operation}`)
    if (task.status === 'synthesizing' && task.operation === 'text_to_speech') return t('tasksDrawer.operations.text_to_speech')
    if (task.status === 'mirroring' && task.operation !== 'theme_song') return t('tasksDrawer.savingResult')
    return t(`tasksDrawer.status.${task.status}`)
}

function statusIcon(status: BackgroundTaskPublic['status']) {
    if (status === 'completed') return CheckCircle2
    if (status === 'failed' || status === 'canceled') return XCircle
    if (status === 'pending') return Clock3
    return Loader2
}

function statusTone(status: BackgroundTaskPublic['status']): StatusTone {
    return status === 'completed' ? 'live' : status === 'failed' || status === 'canceled' ? 'nsfw' : 'arcane'
}

function formatDateTime(value?: string | null): string {
    return formatApiDateTime(value)
}

function formatDuration(ms?: number | null): string {
    if (!ms || ms <= 0) return ''
    const totalSeconds = Math.round(ms / 1000)
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

function targetTypeLabel(type: BackgroundTaskPublic['target']['type'], t: TFunction): string {
    return t(`tasksDrawer.types.${type}`)
}

function attachedCardLabel(task: BackgroundTaskPublic, t: TFunction): string {
    const name = task.target.display_name || task.target.id
    return t('tasksDrawer.attached.label', { type: targetTypeLabel(task.target.type, t), name })
}

/**
 * Copy for a task's error. Narration jobs carry the public voice codes
 * (03 §5.8; 09 §4.5): each known code gets its localized line, the same one
 * the narrated turn shows. `content_blocked` arrives as the category of a job
 * that the task list folds into `failed`. Use trusted recovery copy before
 * falling back to the public server detail.
 */
function taskErrorCopy(task: BackgroundTaskPublic, t: TFunction): string | null {
    const error = task.error
    if (!error) return null
    if (task.operation === 'text_to_speech') {
        if (error.code === 'content_blocked' || error.category === 'content_blocked') return t('tasksDrawer.errors.contentBlocked')
        const key = narrationErrorKey({ category: error.category, detail: error.detail, code: error.code })
        if (key) return t(key)
    }
    return llmRecoveryMessage(error, t) || error.detail || null
}

function taskTitle(task: BackgroundTaskPublic, t: TFunction): string {
    if (task.operation === 'pdf_import') return t('tasksDrawer.pdfTitle', { name: task.title || task.target.display_name })
    if (task.operation === 'lorebook_extraction') return t('tasksDrawer.metadataTitle', { name: task.title || task.target.display_name })
    if (task.operation === 'image_generation') return task.target.type === 'media'
        ? t('tasksDrawer.fallback.image') : t('tasksDrawer.imageTitle', { name: task.title || task.target.display_name })
    if (task.operation === 'text_to_speech') return t('tasksDrawer.fallback.narration')
    return task.title || task.target.display_name || t('tasksDrawer.fallback.themeSong')
}

function tabTasks(buckets: BackgroundTaskBuckets, tab: TaskTab): BackgroundTaskPublic[] {
    return buckets[tab]
}

function toCharacterPreview(card: Character, targetId: string, t: TFunction): AttachedCardPreview {
    return {
        id: card.id || targetId,
        type: 'character',
        title: card.name || t('tasksDrawer.fallback.character'),
        badge: card.race || targetTypeLabel('character', t),
        description: card.description,
        imageUrl: card.image_url,
        themeSongUrl: card.theme_song_url,
        triggers: card.triggers ?? [],
        categories: card.category,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
    }
}

function toWorldPreview(card: World, targetId: string, t: TFunction): AttachedCardPreview {
    return {
        id: card.id || targetId,
        type: 'world',
        title: card.name || t('tasksDrawer.fallback.world'),
        badge: [worldPlaceTypeLabel(readWorldPlaceType(card)), card.type].filter(Boolean).join(' / ') || targetTypeLabel('world', t),
        description: card.description,
        imageUrl: card.image_url,
        themeSongUrl: card.theme_song_url,
        triggers: card.triggers ?? [],
        categories: card.category,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
    }
}

function toItemPreview(card: Item, targetId: string, t: TFunction): AttachedCardPreview {
    return {
        id: card.id || targetId,
        type: 'item',
        title: card.name || t('tasksDrawer.fallback.item'),
        badge: [card.type, card.rarity].filter(Boolean).join(' / ') || targetTypeLabel('item', t),
        description: card.description,
        imageUrl: card.image_url,
        themeSongUrl: card.theme_song_url,
        triggers: card.triggers ?? [],
        categories: card.category,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
    }
}

function toAdventurePreview(card: Adventure, targetId: string, t: TFunction): AttachedCardPreview {
    return {
        id: card.id || targetId,
        type: 'adventure_template',
        title: card.scenario || t('tasksDrawer.fallback.adventure'),
        badge: targetTypeLabel('adventure_template', t),
        description: card.scenario,
        imageUrl: card.image_url,
        themeSongUrl: card.theme_song_url,
        triggers: card.triggers ?? [],
        categories: card.category,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
    }
}

/** The workspace a task was submitted in (null for a legacy task without one). */
function taskOrigin(task: BackgroundTaskPublic): string | null {
    return task.organization?.workspace_id ?? null
}

type CardTaskTarget = BackgroundTaskPublic['target'] & { type: CardMediaTargetType }

/** Card targets (character/world/item/adventure) open the attached-card preview; the rest navigate or show nothing. */
function isCardTarget(target: BackgroundTaskPublic['target']): target is CardTaskTarget {
    return target.type !== 'resource' && target.type !== 'lorebook' && target.type !== 'media'
}

/** The editor that opens a task's card. */
function cardEditorTarget(target: CardTaskTarget): { page: PageType; hash: string } {
    if (target.type === 'adventure_template') return { page: 'adventure', hash: buildLinkedEditorHash('adventure', target.id) }
    return { page: target.type, hash: buildCardEditHash(target.type, target.id) }
}

/** The page that shows a resource/lorebook task's saved result. */
function nonCardTarget(target: BackgroundTaskPublic['target']): { page: PageType; hash: string } | null {
    if (target.type === 'resource') return { page: 'gallery-resources', hash: buildResourceHash(target.id) }
    if (target.type === 'lorebook') return { page: 'lorebook', hash: buildLinkedEditorHash('lorebook', target.id) }
    return null
}

export function TasksPanel({ dense = false }: { dense?: boolean }) {
    const featureFlagGeneration = useFeatureFlags().generation
    const { t } = useTranslation()
    const {
        taskBuckets,
        refreshTasks,
        cancelTask,
        clearTerminalTasks,
        terminalHasMore,
        loadMoreTerminalTasks,
        closeDrawer,
    } = useBackgroundTasks()
    const { characters, worlds, items, templateAdventures, characterChats, inProgressAdventures, resumeCharacterChat, editInProgress } = useData()
    const { selectedWorkspaceId, workspaceEpoch, capture, isCurrent } = useWorkspace()
    const { navigateToOrigin } = useOriginNavigation()
    const [activeTab, setActiveTab] = useState<TaskTab>('active')
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [isClearing, setIsClearing] = useState(false)
    const [isLoadingMore, setIsLoadingMore] = useState(false)
    const [clearError, setClearError] = useState<string | null>(null)
    const [expandedKey, setExpandedKey] = useState<string | null>(null)
    const [selectedTask, setSelectedTask] = useState<BackgroundTaskPublic | null>(null)
    const [selectedCard, setSelectedCard] = useState<AttachedCardPreview | null>(null)
    const [cardLoading, setCardLoading] = useState(false)
    const [cardError, setCardError] = useState<string | null>(null)
    const [openCardError, setOpenCardError] = useState<string | null>(null)
    const [isOpeningCard, setIsOpeningCard] = useState(false)
    const [targetError, setTargetError] = useState<string | null>(null)
    const cardRequestRef = useRef(0)
    // A committed switch closes this panel's per-workspace views (the attached
    // card was read for the previous selection).
    const [panelEpoch, setPanelEpoch] = useState(workspaceEpoch)
    if (panelEpoch !== workspaceEpoch) {
        setPanelEpoch(workspaceEpoch)
        setExpandedKey(null)
        setSelectedTask(null)
        setSelectedCard(null)
        setCardError(null)
        setCardLoading(false)
        setOpenCardError(null)
        setTargetError(null)
    }
    const visibleTasks = tabTasks(taskBuckets, activeTab).filter(isTaskFeatureEnabled)
    const counts = useMemo(
        () => ({
            active: taskBuckets.active.filter(isTaskFeatureEnabled).length,
            completed: taskBuckets.completed.filter(isTaskFeatureEnabled).length,
            failed: taskBuckets.failed.filter(isTaskFeatureEnabled).length,
        }),
        [taskBuckets, featureFlagGeneration],
    )

    /** The library lists hold the selected workspace only; another workspace's card is read there. */
    const isLocalTask = (task: BackgroundTaskPublic): boolean => {
        const origin = taskOrigin(task)
        return origin === null || origin === selectedWorkspaceId
    }

    const findLocalCard = (task: BackgroundTaskPublic): AttachedCardPreview | null => {
        if (!isCardTarget(task.target) || !isLocalTask(task)) return null
        if (task.target.type === 'character') {
            const card = characters.find((item) => item.id === task.target.id)
            return card ? toCharacterPreview(card, task.target.id, t) : null
        }
        if (task.target.type === 'world') {
            const card = worlds.find((item) => item.id === task.target.id)
            return card ? toWorldPreview(card, task.target.id, t) : null
        }
        if (task.target.type === 'item') {
            const card = items.find((item) => item.id === task.target.id)
            return card ? toItemPreview(card, task.target.id, t) : null
        }
        const card = templateAdventures.find((item) => item.id === task.target.id)
        return card ? toAdventurePreview(card, task.target.id, t) : null
    }

    const fetchAttachedCard = async (task: BackgroundTaskPublic): Promise<AttachedCardPreview | null> => {
        const local = findLocalCard(task)
        if (local) return local
        // The card is read in the workspace the task belongs to.
        const workspaceId = taskOrigin(task) ?? selectedWorkspaceId
        if (!workspaceId) return null
        const api = apiService.withWorkspace(workspaceId)
        if (task.target.type === 'character') {
            const card = transformCharacters([await api.getCharacter(task.target.id)])[0]
            return card ? toCharacterPreview(card, task.target.id, t) : null
        }
        if (task.target.type === 'world') {
            const card = transformWorlds([await api.getWorld(task.target.id)])[0]
            return card ? toWorldPreview(card, task.target.id, t) : null
        }
        if (task.target.type === 'item') {
            const card = transformItems([await api.getItem(task.target.id)])[0]
            return card ? toItemPreview(card, task.target.id, t) : null
        }
        const card = transformTemplates([await api.getAdventureTemplate(task.target.id)])[0]
        return card ? toAdventurePreview(card, task.target.id, t) : null
    }

    const openAttachedCard = async (task: BackgroundTaskPublic) => {
        if (task.target.type === 'media') return
        const pageTarget = nonCardTarget(task.target)
        if (pageTarget) {
            void openTaskPage(task, pageTarget)
            return
        }
        const request = cardRequestRef.current + 1
        cardRequestRef.current = request
        setSelectedTask(task)
        setSelectedCard(null)
        setCardError(null)
        setOpenCardError(null)
        setCardLoading(true)
        try {
            const card = await fetchAttachedCard(task)
            if (cardRequestRef.current === request) setSelectedCard(card)
        } catch {
            if (cardRequestRef.current === request) setCardError(t('tasksDrawer.attached.loadFailed'))
        } finally {
            if (cardRequestRef.current === request) setCardLoading(false)
        }
    }

    const closeCardModal = () => {
        cardRequestRef.current += 1
        setSelectedTask(null)
        setSelectedCard(null)
        setCardError(null)
        setCardLoading(false)
        setOpenCardError(null)
    }

    /**
     * Opens a resource/lorebook task's result in the task's own workspace (the
     * coordinator guards a switch); an unavailable workspace is reported here.
     */
    const openTaskPage = async (task: BackgroundTaskPublic, target: { page: PageType; hash?: string }) => {
        if (!isTaskFeatureEnabled(task) || !isPageFeatureEnabled(target.page)) return
        setTargetError(null)
        const scope = capture()
        const outcome = await navigateToOrigin({ workspaceId: taskOrigin(task) ?? selectedWorkspaceId, ...target })
        if (outcome === 'navigated') closeDrawer()
        else if (outcome === 'unavailable' && isCurrent(scope)) setTargetError(t('workspaceActivity.tasks.targetUnavailable'))
    }

    /**
     * Opens the chat a scene image or narration belongs to. The chat lists hold
     * the selected workspace only: a chat found there reopens directly; any
     * other (another workspace, not loaded yet) opens on its chat list.
     */
    const openTaskChat = (task: BackgroundTaskPublic) => {
        const origin = task.origin
        if (origin?.kind !== 'chat') return
        const sessionId = String(origin.session_id)
        if (origin.session_kind === 'adventure') {
            const adventure = isLocalTask(task) ? (inProgressAdventures ?? []).find((item) => item.id === sessionId) : undefined
            if (adventure && isPageFeatureEnabled('interaction')) {
                editInProgress(adventure)
                void openTaskPage(task, { page: 'interaction' })
                return
            }
            void openTaskPage(task, { page: 'active-adventures' })
            return
        }
        const chat = isLocalTask(task) ? (characterChats ?? []).find((item) => item.id === sessionId) : undefined
        if (chat && isPageFeatureEnabled('character-chat')) {
            resumeCharacterChat(chat)
            void openTaskPage(task, { page: 'character-chat' })
            return
        }
        void openTaskPage(task, { page: 'chatroom' })
    }

    /** Opens the card's editor in its own workspace (the coordinator guards a switch). */
    const openCardInEditor = async (task: BackgroundTaskPublic) => {
        if (!isTaskFeatureEnabled(task) || !isCardTarget(task.target)) return
        setOpenCardError(null)
        setIsOpeningCard(true)
        try {
            const outcome = await navigateToOrigin({ workspaceId: taskOrigin(task) ?? selectedWorkspaceId, ...cardEditorTarget(task.target) })
            if (outcome === 'navigated') {
                closeCardModal()
                closeDrawer()
            } else if (outcome === 'unavailable') {
                setOpenCardError(t('workspaceActivity.tasks.unavailable'))
            }
        } finally {
            setIsOpeningCard(false)
        }
    }

    const handleRefresh = async () => {
        setIsRefreshing(true)
        try {
            await refreshTasks()
        } finally {
            setIsRefreshing(false)
        }
    }

    const handleClear = async () => {
        if (activeTab === 'active') return
        setClearError(null)
        setIsClearing(true)
        try {
            await clearTerminalTasks(activeTab)
        } catch {
            setClearError(t('tasksDrawer.errors.clearFailed'))
        } finally {
            setIsClearing(false)
        }
    }

    const handleLoadMore = async () => {
        if (activeTab === 'active') return
        setIsLoadingMore(true)
        try {
            await loadMoreTerminalTasks(activeTab)
        } finally {
            setIsLoadingMore(false)
        }
    }

    return (
        <>
            <div className={cx('flex flex-col', dense ? 'gap-2.5' : 'gap-4')}>
                <div className="flex items-center gap-2">
                    <div
                        className="grid flex-1 grid-cols-3 gap-1 rounded-lg border border-parchment-50/10 bg-ink-900/45 p-1"
                        role="group"
                        aria-label={t('tasksDrawer.filterAria')}
                    >
                        {TAB_ORDER.map((tab) => (
                            <button
                                key={tab}
                                type="button"
                                aria-pressed={activeTab === tab}
                                className={cx(
                                    'flex min-h-9 items-center justify-center gap-1.5 rounded-md px-2 font-ui text-xs font-semibold transition-colors',
                                    activeTab === tab
                                        ? 'bg-ember-500/20 text-parchment-50 ring-1 ring-inset ring-ember-500/40'
                                        : 'text-parchment-400 hover:bg-parchment-50/[.05] hover:text-parchment-100',
                                )}
                                onClick={() => {
                                    setActiveTab(tab)
                                    setExpandedKey(null)
                                    setClearError(null)
                                }}
                            >
                                <span>{t(`tasksDrawer.tabs.${tab}`)}</span>
                                <Badge tone={tab === 'failed' && counts[tab] > 0 ? 'nsfw' : tab === 'active' && counts[tab] > 0 ? 'ember' : 'neutral'}>
                                    {counts[tab]}
                                </Badge>
                            </button>
                        ))}
                    </div>
                    <IconButton
                        label={t('tasksDrawer.actions.refresh')}
                        disabled={isRefreshing}
                        onClick={() => void handleRefresh()}
                    >
                        <Icon icon={RefreshCw} size={16} className={isRefreshing ? 'animate-spin' : undefined} />
                    </IconButton>
                </div>
                <span role="status" className="sr-only">
                    {t('tasksDrawer.activeStatus', { count: counts.active })}
                </span>

                {activeTab !== 'active' && visibleTasks.length > 0 && (
                    <div className="-mt-1 flex justify-end">
                        <Button
                            variant="ghost"
                            size="sm"
                            iconLeft={<Icon icon={isClearing ? Loader2 : Trash2} className={isClearing ? 'animate-spin' : undefined} size={14} />}
                            onClick={() => void handleClear()}
                            disabled={isClearing}
                        >
                            {t(activeTab === 'completed' ? 'tasksDrawer.actions.clearCompleted' : 'tasksDrawer.actions.clearFailed')}
                        </Button>
                    </div>
                )}

                {clearError && <Callout tone="danger" role="alert">{clearError}</Callout>}
                {targetError && <Callout tone="warning" role="alert">{targetError}</Callout>}

                {visibleTasks.length === 0 ? (
                    <EmptyState
                        icon={<Icon icon={EMPTY_ICON[activeTab]} size={28} />}
                        message={t(`tasksDrawer.empty.${activeTab}Title`)}
                        secondaryText={t(`tasksDrawer.empty.${activeTab}Body`)}
                    />
                ) : (
                    <div className={cx('flex flex-col', dense ? 'gap-2' : 'gap-2.5')}>
                        {visibleTasks.map((task) => {
                            const key = `${task.operation}:${task.task_id}`
                            return (
                                <TaskRow
                                    key={key}
                                    task={task}
                                    attachedCard={findLocalCard(task)}
                                    expanded={expandedKey === key}
                                    onToggle={() => setExpandedKey((current) => (current === key ? null : key))}
                                    onCancel={() => void cancelTask(task.operation, task.task_id)}
                                    onOpenCard={() => void openAttachedCard(task)}
                                    onOpenChat={() => openTaskChat(task)}
                                />
                            )
                        })}
                        {activeTab !== 'active' && terminalHasMore[activeTab] && (
                            <Button
                                variant="secondary"
                                size="sm"
                                disabled={isLoadingMore}
                                iconLeft={<Icon icon={isLoadingMore ? Loader2 : RefreshCw} size={14} className={isLoadingMore ? 'animate-spin' : undefined} />}
                                onClick={() => void handleLoadMore()}
                            >
                                Load more
                            </Button>
                        )}
                    </div>
                )}
            </div>
            <AttachedCardModal
                task={selectedTask}
                card={selectedCard}
                loading={cardLoading}
                error={cardError}
                onClose={closeCardModal}
                onOpenInEditor={selectedTask ? () => void openCardInEditor(selectedTask) : undefined}
                opening={isOpeningCard}
                openError={openCardError}
            />
        </>
    )
}

function TaskRow({
    task,
    attachedCard,
    expanded,
    onToggle,
    onCancel,
    onOpenCard,
    onOpenChat,
}: {
    task: BackgroundTaskPublic
    attachedCard?: AttachedCardPreview | null
    expanded: boolean
    onToggle: () => void
    onCancel: () => void
    onOpenCard: () => void
    onOpenChat: () => void
}) {
    useFeatureFlags()
    const { t } = useTranslation()
    const IconCmp = statusIcon(task.status)
    const audioAsset = task.operation === 'text_to_speech' ? task.result?.tts_assets?.[0] : task.result?.assets?.[0]
    const assetUrl = audioAsset?.url
    const resolvedAudio = resolveMediaUrl(assetUrl)
    const tone = statusTone(task.status)
    const isWorking = ACTIVE.has(task.status) && task.status !== 'pending'
    const title = taskTitle(task, t)
    const createdTime = formatDateTime(task.created_at)
    const updatedTime = formatDateTime(task.updated_at)
    const createdRelative = formatRelativeTime(task.created_at)
    const updatedRelative = formatRelativeTime(task.updated_at)
    const duration = formatDuration(audioAsset?.duration_ms)
    const format = audioAsset?.output_format?.toUpperCase()
    const cardLabel = attachedCardLabel(task, t)
    const errorCopy = taskErrorCopy(task, t)
    const regionId = `task-detail-${task.operation}-${task.task_id}`

    return (
        <div className="border-b border-line-faint last:border-b-0">
            <button
                type="button"
                aria-expanded={expanded}
                aria-controls={regionId}
                aria-label={t(expanded ? 'tasksDrawer.collapse' : 'tasksDrawer.expand', { title })}
                onClick={onToggle}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-parchment-50/[.04]"
            >
                <span className={cx('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md', TILE_TONE[tone])}>
                    <Icon icon={IconCmp} size={17} className={isWorking ? 'animate-spin' : undefined} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <span className="max-w-full truncate font-ui text-sm font-semibold text-parchment-50">{title}</span>
                    <WorkspaceOriginLabel workspaceId={task.organization?.workspace_id} />
                    {task.credit && <CreditLine credit={task.credit} narration={task.operation === 'text_to_speech'} />}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                    {task.status === 'completed' && duration && (
                        <span className="font-mono text-[10px] text-parchment-400">{duration}</span>
                    )}
                    <Badge tone={tone}>{statusCopy(task, t)}</Badge>
                    <Icon
                        icon={ChevronDown}
                        size={15}
                        className={cx('text-parchment-400 transition-transform duration-200', expanded && 'rotate-180')}
                    />
                </span>
            </button>

            {isWorking && (
                <div aria-hidden="true" className="mx-3 h-1 overflow-hidden rounded-full bg-ink-900/60">
                    <div className="shimmer-arcane h-full w-full" />
                </div>
            )}

            <div
                id={regionId}
                inert={!expanded}
                className={cx('grid transition-[grid-template-rows] duration-200 ease-out', expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}
            >
                <div className="min-h-0 overflow-hidden">
                    <div className="flex flex-col gap-3 px-3 pb-3 pt-2">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-parchment-400">
                            {createdRelative && (
                                <span title={createdTime} className="inline-flex items-center gap-1">
                                    <Icon icon={CalendarClock} size={12} />
                                    {t('tasksDrawer.metadata.created', { time: createdRelative })}
                                </span>
                            )}
                            {updatedRelative && updatedRelative !== createdRelative && (
                                <span title={updatedTime}>{t('tasksDrawer.metadata.updated', { time: updatedRelative })}</span>
                            )}
                            {(duration || format) && (
                                <span className="inline-flex items-center gap-1">
                                    <Icon icon={FileAudio} size={12} />
                                    {[duration, format].filter(Boolean).join(' · ')}
                                </span>
                            )}
                        </div>

                        {task.target.type !== 'media' && <button
                            type="button"
                            title={t('tasksDrawer.attached.aria', { label: cardLabel })}
                            aria-label={t('tasksDrawer.attached.aria', { label: cardLabel })}
                            className="inline-flex max-w-full items-center gap-1 self-start rounded-sm font-ui text-[11px] text-parchment-400 underline-offset-2 hover:text-parchment-50 hover:underline"
                            onClick={onOpenCard}
                            disabled={task.operation === 'pdf_import' && task.status !== 'completed'}
                        >
                            <Icon icon={BookOpen} size={12} />
                            <span className="truncate">{cardLabel}</span>
                        </button>}

                        {task.origin?.kind === 'chat' && <button
                            type="button"
                            className="inline-flex max-w-full items-center gap-1 self-start rounded-sm font-ui text-[11px] text-parchment-400 underline-offset-2 hover:text-parchment-50 hover:underline"
                            onClick={onOpenChat}
                        >
                            <Icon icon={MessageSquare} size={12} />
                            <span className="truncate">{t('workspaceActivity.tasks.openChat')}</span>
                        </button>}

                        {task.status === 'completed' && task.result?.image_assets?.[0] && (
                            <AuthenticatedImage src={task.result.image_assets[0].url} alt={title} className="w-full rounded-md" />
                        )}

                        {resolvedAudio && task.status === 'completed' && task.target.type !== 'resource' && task.target.type !== 'lorebook' && (
                            <AudioWavePlayer
                                src={resolvedAudio}
                                title={task.operation === 'theme_song' ? t('tasksDrawer.metadata.theme', { title }) : title}
                                trackMeta={task.target.type === 'media' ? undefined : {
                                    cardName: attachedCard?.title || task.target.display_name || undefined,
                                    cardType: task.target.type,
                                    cardId: task.target.id,
                                    artworkUrl: resolveMediaUrl(attachedCard?.imageUrl),
                                    workspaceId: task.organization?.workspace_id,
                                }}
                                className="py-2"
                            />
                        )}
                        {errorCopy && (
                            <Callout tone="danger" icon={<Icon icon={AlertCircle} size={14} />}>{errorCopy}</Callout>
                        )}
                        {task.status === 'pending' && task.cancel_url && (
                            <Button variant="secondary" size="sm" className="self-start" onClick={onCancel}>
                                {t('tasksDrawer.actions.cancel')}
                            </Button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}

function AttachedCardModal({
    task,
    card,
    loading,
    error,
    onClose,
    onOpenInEditor,
    opening = false,
    openError = null,
}: {
    task: BackgroundTaskPublic | null
    card: AttachedCardPreview | null
    loading: boolean
    error: string | null
    onClose: () => void
    /** Opens the card's editor in the task's workspace. */
    onOpenInEditor?: () => void
    opening?: boolean
    openError?: string | null
}) {
    useFeatureFlags()
    const { t } = useTranslation()
    const isOpen = Boolean(task)
    const fallbackTitle = task ? attachedCardLabel(task, t) : t('tasksDrawer.attached.title')
    return (
        <Modal
            open={isOpen}
            onClose={onClose}
            size="lg"
            title={t('tasksDrawer.attached.title')}
            icon={<Icon icon={BookOpen} size={18} className="text-arcane-300" />}
            closeLabel={t('common.close')}
            footer={onOpenInEditor ? (
                <Button
                    variant="secondary"
                    size="sm"
                    disabled={opening}
                    iconLeft={<Icon icon={opening ? Loader2 : ArrowUpRight} size={14} className={opening ? 'animate-spin' : undefined} />}
                    onClick={onOpenInEditor}
                >
                    {t('workspaceActivity.tasks.openCard')}
                </Button>
            ) : undefined}
        >
            {openError && <Callout tone="warning" role="alert" className="mb-4">{openError}</Callout>}
            {task && <WorkspaceOriginLabel workspaceId={task.organization?.workspace_id} className="mb-3" />}
            {loading ? (
                <LoadingSpinner size="small" message={t('tasksDrawer.attached.loading')} />
            ) : card ? (
                <div className="flex flex-col gap-4">
                    <DomainCard
                        title={card.title}
                        imageUrl={resolveMediaUrl(card.imageUrl)}
                        themeSongUrl={resolveMediaUrl(card.themeSongUrl)}
                        subtitle={<Tag>{card.badge || targetTypeLabel(card.type, t)}</Tag>}
                    >
                        <div className="flex flex-col gap-3">
                            {card.description && (
                                <p className="font-narrative text-sm leading-relaxed text-parchment-400">
                                    {card.description}
                                </p>
                            )}
                            <CardMetadata card={card} />
                        </div>
                    </DomainCard>
                </div>
            ) : (
                <div className="rounded-lg border border-parchment-50/10 bg-ink-800/60 p-4">
                    <div className="font-ui text-sm font-semibold text-parchment-100">{fallbackTitle}</div>
                    <p className="mt-2 font-ui text-xs leading-relaxed text-parchment-400">
                        {error || t('tasksDrawer.attached.unavailable')}
                    </p>
                    {task && (
                        <div className="mt-3 flex flex-wrap gap-2">
                            <Tag>{targetTypeLabel(task.target.type, t)}</Tag>
                            <span className="inline-flex items-center rounded-full bg-ink-600 px-2.5 py-[3px] font-mono text-[11px] text-parchment-200">
                                {task.target.id}
                            </span>
                        </div>
                    )}
                </div>
            )}
        </Modal>
    )
}

function CardMetadata({ card }: { card: AttachedCardPreview }) {
    useFeatureFlags()
    const { t } = useTranslation()
    const createdAt = formatDateTime(card.createdAt)
    const updatedAt = formatDateTime(card.updatedAt)
    const attrs = (card.categories ?? [])
        .flatMap((category) => category.attributes ?? [])
        .flatMap((record) => Object.entries(record))
        .filter(([key, value]) => key && value)
        .slice(0, 5)

    return (
        <div className="flex flex-col gap-3">
            {(createdAt || updatedAt) && (
                <div className="flex flex-wrap gap-2">
                    {createdAt && <Tag>{t('tasksDrawer.metadata.created', { time: createdAt })}</Tag>}
                    {updatedAt && updatedAt !== createdAt && <Tag>{t('tasksDrawer.metadata.updated', { time: updatedAt })}</Tag>}
                </div>
            )}
            {attrs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {attrs.map(([key, value]) => (
                        <Tag key={`${key}:${value}`}>{key}: {value}</Tag>
                    ))}
                </div>
            )}
            {card.triggers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {card.triggers.slice(0, 8).map((trigger) => (
                        <Tag key={trigger}>{trigger}</Tag>
                    ))}
                    {card.triggers.length > 8 && <Tag>+{card.triggers.length - 8}</Tag>}
                </div>
            )}
        </div>
    )
}
