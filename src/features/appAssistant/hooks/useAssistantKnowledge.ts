import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * useAssistantKnowledge — gathers what the assistant may read and remembers the
 * viewer's choices. Library lists come from DataProvider (already loaded for
 * the galleries); lorebook resources are the one list it fetches itself.
 *
 * Source switches and the focus shelf are per-viewer conveniences, so they live
 * in localStorage (focus is scoped per API origin + user + workspace — never by
 * the transient accountKey) and fall back to defaults when storage is unavailable.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth, useData } from '@/app/hooks'
import { useWorkspace, useWorkspaceStorageScope } from '@/app/hooks/useWorkspace'
import { ASSISTANT_FOCUS_STORAGE_BASE, workspaceStorageKey } from '@/shared/workspaceStorage'
import type { LorebookResource, PageType } from '@/shared'
import {
    isAdventuresFeatureEnabled,
    isLorebookResourcesFeatureEnabled,
    isLorebooksFeatureEnabled,
    isNovelsFeatureEnabled,
} from '@/shared/featureFlags'
import { normalizeLorebookResource } from '@/features/lorebook/lorebookResources'
import { isRouteFeatureEnabled } from '@/app/router/linkAvailability'
import { pageHash } from '@/features/gallery/galleryLinks'
import { isPersonaCard } from '@/utils/characterRoles'
import {
    composeKnowledge,
    findFocusRecord,
    KNOWLEDGE_SOURCE_KEYS,
    knowledgeCounts,
    type AppKnowledge,
    type FocusRef,
    type KnowledgeLibrary,
    type KnowledgeSourceKey,
} from '../appKnowledge'
import type { FocusCandidate } from '../components/AssistantFocusPicker'
import type { FocusChip } from '../components/knowledgeIcons'

export const FOCUS_LIMIT = 6
/** The list endpoint's page size (its maximum). Every page is loaded, like the rest of the library. */
const RESOURCE_PAGE_SIZE = 100
const SOURCES_STORAGE_KEY = 'magic-worlds-assistant-sources-off'

function readJson<T>(key: string, fallback: T): T {
    try {
        const raw = window.localStorage.getItem(key)
        return raw ? (JSON.parse(raw) as T) : fallback
    } catch {
        return fallback
    }
}

function writeJson(key: string, value: unknown) {
    try {
        window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
        // Private mode / blocked storage: the choice simply lasts for this visit.
    }
}

function isFocusRef(value: unknown): value is FocusRef {
    return !!value && typeof value === 'object' && typeof (value as FocusRef).id === 'string' && typeof (value as FocusRef).kind === 'string'
}

function readFocus(key: string | null): FocusRef[] {
    if (!key) return []
    const stored = readJson<unknown>(key, [])
    return Array.isArray(stored) ? stored.filter(isFocusRef).slice(0, FOCUS_LIMIT) : []
}

/** Sources whose feature is on for this build. */
export function availableSources(): KnowledgeSourceKey[] {
    return KNOWLEDGE_SOURCE_KEYS.filter((key) => {
        if (key === 'lorebooks') return isLorebooksFeatureEnabled()
        if (key === 'resources') return isLorebookResourcesFeatureEnabled()
        if (key === 'novels') return isNovelsFeatureEnabled()
        return true
    })
}

function normalizeResourceList(raw: unknown): LorebookResource[] {
    const source = Array.isArray(raw)
        ? raw
        : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown[] }).items) ? (raw as { items: unknown[] }).items : []
    return source.map(normalizeLorebookResource).filter((resource): resource is LorebookResource => Boolean(resource))
}

export interface UseAssistantKnowledgeResult {
    /** The digest a text reply sends; null when none was asked for (a tools turn sends none). */
    knowledge: AppKnowledge | null
    /** Records per source, for the source switches. */
    counts: Record<KnowledgeSourceKey, number>
    library: KnowledgeLibrary
    sources: KnowledgeSourceKey[]
    enabled: ReadonlySet<KnowledgeSourceKey>
    toggleSource: (key: KnowledgeSourceKey, on: boolean) => void
    focus: FocusRef[]
    focusChips: FocusChip[]
    setFocus: (refs: FocusRef[]) => void
    removeFocus: (ref: FocusRef) => void
    candidates: FocusCandidate[]
    resourcesLoading: boolean
}

/**
 * `digest` asks for the Markdown a text reply sends (assistant tools off); a
 * tools turn reads saved content on the server, so it passes null and nothing
 * is composed. `inputTokens` is the selected LLM profile's input budget (unknown
 * until it resolves): the digest is fitted to its share of it by whole records.
 */
export function useAssistantKnowledge(originPage: PageType | null, digest: { inputTokens: number | null } | null = null): UseAssistantKnowledgeResult {
    const featureFlagGeneration = useFeatureFlags().generation
    const { t } = useTranslation()
    const { isAuthenticated, accountKey } = useAuth()
    const { characters, worlds, items, templateAdventures, lorebooks, stories } = useData()
    const sources = useMemo(() => availableSources(), [featureFlagGeneration])

    const [disabled, setDisabled] = useState<KnowledgeSourceKey[]>(() => {
        const stored = readJson<unknown>(SOURCES_STORAGE_KEY, [])
        return Array.isArray(stored) ? stored.filter((key): key is KnowledgeSourceKey => KNOWLEDGE_SOURCE_KEYS.includes(key)) : []
    })
    const enabled = useMemo(() => new Set(sources.filter((key) => !disabled.includes(key))), [sources, disabled])

    const toggleSource = useCallback((key: KnowledgeSourceKey, on: boolean) => {
        setDisabled((current) => {
            const next = on ? current.filter((value) => value !== key) : [...new Set([...current, key])]
            writeJson(SOURCES_STORAGE_KEY, next)
            return next
        })
    }, [])

    // The shelf belongs to the committed workspace.
    const storageScope = useWorkspaceStorageScope()
    const focusKey = storageScope ? workspaceStorageKey(ASSISTANT_FOCUS_STORAGE_BASE, storageScope) : null
    const [focusState, setFocusState] = useState<{ key: string | null; refs: FocusRef[] }>(() => ({ key: focusKey, refs: readFocus(focusKey) }))
    // A different account or workspace reads its own shelf.
    const focus = useMemo(() => (focusState.key === focusKey ? focusState.refs : readFocus(focusKey)), [focusState, focusKey])

    const setFocus = useCallback((refs: FocusRef[]) => {
        const next = refs.slice(0, FOCUS_LIMIT)
        if (focusKey) writeJson(focusKey, next)
        setFocusState({ key: focusKey, refs: next })
    }, [focusKey])

    const removeFocus = useCallback((ref: FocusRef) => {
        setFocus(focus.filter((entry) => entry.kind !== ref.kind || entry.id !== ref.id))
    }, [focus, setFocus])

    // Resources are not part of DataProvider; fetch one page of the committed
    // workspace's resources while the source is usable (Workspace R1: knowledge
    // and context never mix workspaces).
    const { status: workspaceStatus, selectedWorkspaceId, api: workspaceApi, capture, isCurrent } = useWorkspace()
    const wantsResources = isAuthenticated && enabled.has('resources') && workspaceStatus === 'ready' && selectedWorkspaceId !== null
    // `owner` records whose list arrived (account + workspace); until it matches, the list is loading.
    const owner = `${accountKey}:${selectedWorkspaceId}`
    const [resources, setResources] = useState<{ owner: string | null; items: LorebookResource[] }>({ owner: null, items: [] })
    useEffect(() => {
        if (!wantsResources || !workspaceApi) return
        let cancelled = false
        const scope = capture()
        const loadAll = async (): Promise<LorebookResource[]> => {
            const items: LorebookResource[] = []
            const seen = new Set<string>()
            for (let skip = 0; ; skip += RESOURCE_PAGE_SIZE) {
                const page = normalizeResourceList(await workspaceApi.getLorebookResources(skip, RESOURCE_PAGE_SIZE))
                const fresh = page.filter((resource) => !seen.has(resource.id))
                for (const resource of fresh) seen.add(resource.id)
                items.push(...fresh)
                // A short page is the last one; a page with nothing new means the list stopped advancing.
                if (page.length < RESOURCE_PAGE_SIZE || fresh.length === 0) return items
            }
        }
        loadAll()
            .then((items) => {
                if (!cancelled && isCurrent(scope)) setResources({ owner, items })
            })
            .catch((error) => {
                console.warn('Assistant could not load resources:', error)
                if (!cancelled && isCurrent(scope)) setResources({ owner, items: [] })
            })
        return () => {
            cancelled = true
        }
    }, [wantsResources, owner, workspaceApi, capture, isCurrent])

    const library = useMemo<KnowledgeLibrary>(() => ({
        characters: isAuthenticated ? characters : [],
        worlds: isAuthenticated ? worlds : [],
        items: isAuthenticated ? items : [],
        adventures: isAuthenticated && isAdventuresFeatureEnabled() ? templateAdventures : [],
        lorebooks: isAuthenticated && isLorebooksFeatureEnabled() ? lorebooks : [],
        resources: wantsResources && resources.owner === owner ? resources.items : [],
        stories: isAuthenticated && isNovelsFeatureEnabled() ? stories : [],
    }), [isAuthenticated, characters, worlds, items, templateAdventures, lorebooks, stories, wantsResources, resources, owner, featureFlagGeneration])

    const liveFocus = useMemo(() => focus.filter((ref) => findFocusRecord(library, ref)), [focus, library])

    const wantsDigest = digest !== null
    const inputTokens = digest?.inputTokens ?? null
    const knowledge = useMemo(() => wantsDigest ? composeKnowledge({
        t,
        library,
        enabled,
        focus: liveFocus,
        isPageVisible: (page, hash) => isRouteFeatureEnabled(page, hash ?? pageHash(page)),
        originPage,
        inputTokens,
    }) : null, [wantsDigest, t, library, enabled, liveFocus, originPage, inputTokens, featureFlagGeneration])
    const counts = useMemo(() => knowledgeCounts(library, t), [library, t])

    const focusChips = useMemo<FocusChip[]>(() => liveFocus.map((ref) => ({ ...ref, name: findFocusRecord(library, ref)?.name ?? ref.id })), [liveFocus, library])

    const candidates = useMemo<FocusCandidate[]>(() => [
        ...library.characters.map((card): FocusCandidate => ({
            kind: isPersonaCard(card) ? 'persona' : 'character', id: card.id, name: card.name, detail: [card.race, card.class].filter(Boolean).join(' · '),
        })),
        ...library.worlds.map((world): FocusCandidate => ({ kind: 'world', id: world.id, name: world.name, detail: world.type })),
        ...library.items.map((item): FocusCandidate => ({ kind: 'item', id: item.id, name: item.name, detail: [item.type, item.rarity].filter(Boolean).join(' · ') })),
        ...library.adventures.map((adventure): FocusCandidate => ({
            kind: 'adventure', id: adventure.id, name: findFocusRecord(library, { kind: 'adventure', id: adventure.id })?.name ?? adventure.id,
            detail: adventure.world?.name,
        })),
        ...library.lorebooks.map((lorebook): FocusCandidate => ({
            kind: 'lorebook', id: lorebook.id, name: lorebook.name, detail: t('appAssistant.knowledge.entryCount', { count: lorebook.entries.length }),
        })),
        ...library.resources.map((resource): FocusCandidate => ({ kind: 'resource', id: resource.id, name: resource.title, detail: resource.fileName })),
        ...library.stories.map((story): FocusCandidate => ({
            kind: 'novel', id: story.id, name: story.title, detail: t('appAssistant.knowledge.chapterCount', { count: story.chapterCount ?? story.chapters?.length ?? 0 }),
        })),
    ], [library, t])

    return {
        knowledge,
        counts,
        library,
        sources,
        enabled,
        toggleSource,
        focus: liveFocus,
        focusChips,
        setFocus,
        removeFocus,
        candidates,
        resourcesLoading: wantsResources && resources.owner !== owner,
    }
}
