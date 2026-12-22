import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * AppAssistantPage — the `#/assistant` route ("Assistant" in the sidebar, next
 * to Home and Community). Wires the sources and tool groups a turn may use, the
 * conversation hook, the `app_assistant` model control, and in-app link handling
 * into the view. Every turn runs the assistant's tools: the server reads the guide
 * and the saved content itself, so the page sends only what the turn may read.
 * Its history holds every assistant's conversations; a card or lorebook one
 * continues in its editor, which opens its assistant panel on it.
 *
 * Deep link: `#/assistant?conversation=<id>` reopens a saved thread; the page
 * keeps the hash in sync (replaceState) as the active thread changes.
 *
 * Library links in replies preview their record on hover (`HoverCardsProvider`):
 * cards nest, lock open, tear off when dragged, and can join the focus shelf.
 * Clicking a record link (or a card's View) previews it over the thread; a
 * card's Open, and every other link in a reply, opens in a new browser tab.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LorebookProposals } from '@/features/lorebook/components/LorebookProposals'
import { useAuth, useData, useFloatingWindows, useLanguage, useNavigation } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import type { PageType } from '@/shared'
import type { StudioProposal } from '@/shared/types/characterVisual.types'
import { LoadingSpinner } from '@/ui/components'
import { isContentTypeFeatureEnabled,isNovelsFeatureEnabled } from '@/shared/featureFlags'
import type { AssistantConversation } from '@/shared/types/assistant.types'
import { buildCardEditHash, buildLinkedEditorHash, pageHash } from '@/features/gallery/galleryLinks'
import { useOriginNavigation } from '@/features/workspaces/originNavigation'
import { CardPreviewModal, useCardPreviewModal } from '@/features/cards'
import { lorebookWindow } from '@/features/floatingWindows'
import { KeyBar } from '@/features/llmProfiles/KeyBar'
import { ModelPicker } from '@/features/llmProfiles/ModelPicker'
import { useKeyGate } from '@/shared/ai/keyGate'
import { useAssistant } from '@/features/creation/common/components/assistant/useAssistant'
import { withAssistantConversation } from '@/features/creation/common/components/assistant/assistantHandoff'
import { AssistantLinkContext } from '@/features/creation/common/components/assistant/assistantLinkContext'
import { conversationTargetId } from '@/features/creation/common/components/assistant/assistantModel'
import { Toast } from '@/ui/primitives'
import { KNOWLEDGE_SOURCE_KEYS } from '../appKnowledge'
import { adventureName } from '../focusCandidates'
import { assistantTag } from '../assistantTags'
import { turnPolicy } from '../toolCatalog'
import { appAssistantAdapter } from '../appAssistantAdapter'
import { availableAssistantSuggestions } from '../assistantSuggestions'
import { isAssistantLinkFeatureEnabled } from '../replyLinks'
import { FOCUS_LIMIT, useAssistantKnowledge } from '../hooks/useAssistantKnowledge'
import { HoverCardsProvider, focusMatchKey, parseHoverCardHref, previewTargetFor, type HoverCardRef } from '../hoverCards'
import { AssistantFocusPicker } from './AssistantFocusPicker'
import { AssistantReplyLink } from './AssistantReplyLink'
import { AppAssistantView } from './AppAssistantView'
import { AppAssistantToolsPanel } from './AppAssistantToolsPanel'
import { AssistantMcp } from './AssistantMcp'
import { useAppAssistantTools } from '../hooks/useAppAssistantTools'
import { isAppAssistantRun } from '@/infrastructure/api/appAssistantToolsContract'
import type { AppAssistantTools, AssistantContentKind, AssistantSource } from '@/shared/types/appAssistantTools.types'
import { invalidateRemotePreview } from '../hoverCards/hoverCardCache'

const contextSources = new Set<AssistantSource>(KNOWLEDGE_SOURCE_KEYS)
const AppAssistantStudio = lazy(() => import('./AppAssistantStudio'))

function conversationIdFromHash(hash: string): number | null {
    const [, query = ''] = hash.split('?')
    const value = Number(new URLSearchParams(query).get('conversation'))
    return Number.isSafeInteger(value) && value > 0 ? value : null
}

function conversationHash(id: number | null): string {
    return id ? `${pageHash('assistant')}?${new URLSearchParams({ conversation: String(id) }).toString()}` : pageHash('assistant')
}

export function AppAssistantPage() {
    const featureFlagGeneration = useFeatureFlags().generation
    const { t } = useTranslation()
    const { isAuthenticated, openLoginModal, accountKey } = useAuth()
    const {
        lorebooks, characters, worlds, items, templateAdventures, loadData,
        editLorebook, setEditingLorebook, editCharacter, setEditingCharacter, editWorld, setEditingWorld,
        editItem, setEditingItem, editTemplate, setEditingTemplate,
    } = useData()
    const { language } = useLanguage()
    const { setPage, previousPage, currentHash, replaceHash } = useNavigation()
    const cardPreview = useCardPreviewModal()
    const { openWindow } = useFloatingWindows()
    const { selectedWorkspaceId, selectedWorkspace, api: workspaceApi, capture, isCurrent } = useWorkspace()
    // Archived workspace: conversations stay readable; new turns would be refused (409).
    const readOnly = useWorkspaceReadOnly()
    const { navigateToOrigin } = useOriginNavigation()
    const [pickerOpen, setPickerOpen] = useState(false)
    const [linkNotice, setLinkNotice] = useState<string | null>(null)

    // The page the reader came from anchors "this page" questions; frozen on mount.
    const [originPage] = useState<PageType | null>(() => (previousPage && previousPage !== 'assistant' ? previousPage : null))
    const [initialConversationId] = useState(() => conversationIdFromHash(currentHash))

    const toolSettings = useAppAssistantTools(isAuthenticated ? workspaceApi : null, accountKey + ':' + selectedWorkspaceId)
    const knowledge = useAssistantKnowledge(toolSettings.policy.toolsets, toolSettings.capabilities?.sources ?? [])
    const policy = useMemo<AppAssistantTools>(() => {
        const enabledContextSources: ReadonlySet<AssistantSource> = knowledge.enabled
        const sources = (toolSettings.capabilities?.sources ?? [...knowledge.enabled])
            .filter(source => !contextSources.has(source) || enabledContextSources.has(source))
        return { ...toolSettings.policy, sources,
            focus: knowledge.focus.map(ref => ({ kind: (ref.kind === 'adventure' ? 'adventure_template' : ref.kind) as AssistantContentKind, id: ref.id })) }
    }, [toolSettings.policy, toolSettings.capabilities, knowledge.enabled, knowledge.focus])
    const tools = useMemo(() => turnPolicy(policy, toolSettings.capabilities), [policy, toolSettings.capabilities])
    const readNovelScenes = useCallback(async (storyId: string, signal: AbortSignal) => {
        if (!workspaceApi) return []
        const index = await workspaceApi.getStoryStudioIndex(storyId, { signal })
        const parts = new Map(index.parts.map(part => [part.id, part]))
        return index.chapters.filter(chapter => !chapter.trashedAt && !chapter.mergedInto && (!chapter.partId || !parts.get(chapter.partId)?.trashedAt && !parts.get(chapter.partId)?.mergedInto)).flatMap(chapter => chapter.scenes
            .filter(scene => !scene.trashedAt && !scene.mergedInto && !scene.inheritance?.readOnly && scene.inheritance?.values.includeInAI !== false)
            .map(scene => ({ id: scene.id, title: chapter.title + ' / ' + scene.title })))
    }, [workspaceApi])

    const syncHash = useCallback((id: number | null) => {
        replaceHash(conversationHash(id))
    }, [replaceHash])

    // The hook reads the binding at send time, so a turn always carries the sources as they are right now.
    const assistant = useAssistant({
        adapter: appAssistantAdapter,
        binding: {
            locale: language,
            page: originPage ? pageHash(originPage) : null,
            tools,
        },
        isAuthenticated,
        onAuthRequired: openLoginModal,
        initialConversationId,
        onActiveConversationChange: syncHash,
        // The server refused the turn because a tool group was changed elsewhere (another
        // tab or device): show the settings as they are saved now.
        onRefused: ({ code }) => {
            if (code === 'ASSISTANT_TOOLSET_DISABLED' || code === 'ASSISTANT_TOOL_UNAVAILABLE') toolSettings.refresh()
        },
    })

    const studioScope = JSON.stringify([accountKey, selectedWorkspaceId, assistant.activeConversation?.conversation_id])
    const [studio, setStudio] = useState<{ scope: string; request: StudioProposal }>()
    const studioOffered = isAuthenticated && !!workspaceApi && !!selectedWorkspaceId && !readOnly && !assistant.unavailable
        && toolSettings.capabilities?.enabled && toolSettings.capabilities.cards_edit && !toolSettings.failed
        && (!assistant.activeConversation || assistant.activeConversation.kind === 'app'
            && (!assistant.activeConversation.organization?.workspace_id
                || assistant.activeConversation.organization.workspace_id === selectedWorkspaceId))
    const canUseStudio = !!studioOffered && !toolSettings.busy && tools.toolsets.cards_edit && tools.toolsets.cards_read
    if (studio && (!canUseStudio || studio.scope !== studioScope)) setStudio(undefined)

    const refreshedRuns = useRef(new Set<string>())
    useEffect(() => {
        if (assistant.activeConversation?.organization?.workspace_id && assistant.activeConversation.organization.workspace_id !== selectedWorkspaceId) return
        let changed = false
        for (const turn of assistant.turns) {
            const run = turn.message.metadata?.app_run
            if (!isAppAssistantRun(run) || !run.actions.length) continue
            const key = selectedWorkspaceId + ':' + run.request_id
            if (refreshedRuns.current.has(key)) continue
            refreshedRuns.current.add(key)
            changed = true
            for (const action of run.actions) {
                const kind = action.ref.kind === 'adventure_template' ? 'adventure' : action.ref.kind
                if (selectedWorkspaceId && kind !== 'novel' && kind !== 'resource')
                    invalidateRemotePreview({ kind, id: action.ref.id }, selectedWorkspaceId)
            }
        }
        if (changed) {
            const owner = capture()
            void loadData({ silent: true }).catch(() => { if (isCurrent(owner)) setLinkNotice(t('appAssistantTools.searchFailed')) })
        }
    }, [assistant.turns, assistant.activeConversation, selectedWorkspaceId, loadData, capture, isCurrent, t])

    const targetNames = useMemo(() => {
        const { library } = knowledge
        return new Map<string, string>([
            ...library.characters.map((card): [string, string] => [card.id, card.name]),
            ...library.worlds.map((card): [string, string] => [card.id, card.name]),
            ...library.items.map((card): [string, string] => [card.id, card.name]),
            ...library.adventures.map((card): [string, string] => [card.id, adventureName(card)]),
            ...library.lorebooks.map((book): [string, string] => [book.id, book.name]),
        ])
    }, [knowledge])

    const readable = useMemo(() => knowledge.sources.filter(key => tools.sources.includes(key) &&
        tools.toolsets[key === 'library' ? 'cards_read' : key + '_read' as keyof typeof tools.toolsets]),
    [knowledge.sources, tools])
    const suggestions = useMemo(
        () => {
            const preferred = originPage === 'gallery-lorebooks' ? 'lorebooks' : originPage === 'gallery-resources'
                ? 'resources' : originPage === 'library' ? 'library' : originPage === 'gallery-stories' ? 'novels' : null
            return availableAssistantSuggestions(readable, tools.toolsets.cards_edit).sort((a, b) => Number(b.key === preferred) - Number(a.key === preferred))
        },
        [readable, originPage, tools.toolsets.cards_edit],
    )

    const knowledgeSummary = useMemo(() => {
        const { library } = knowledge
        const cards = library.characters.length + library.worlds.length + library.items.length + library.adventures.length
        const parts = cards && readable.includes('library') ? [t('appAssistant.summary.cards', { count: cards })] : []
        if (library.lorebooks.length && readable.includes('lorebooks')) parts.push(t('appAssistant.summary.lorebooks', { count: library.lorebooks.length }))
        if (library.resources.length && readable.includes('resources')) parts.push(t('appAssistant.summary.resources', { count: library.resources.length }))
        if (library.stories.length && readable.includes('novels')) parts.push(t('appAssistant.summary.novels', { count: library.stories.length }))
        return parts.join(' · ')
    }, [knowledge, readable, t])

    // Hover cards pin records to the same focus shelf the panel edits (a persona
    // may be stored under either kind, so match it the way the cards do).
    const { library, focus: focusRefs, setFocus, removeFocus, canFocus } = knowledge
    const toggleFocus = useCallback((ref: HoverCardRef) => {
        if (!isContentTypeFeatureEnabled(ref.kind) || !canFocus(ref)) return
        const key = focusMatchKey(ref)
        const current = focusRefs.find((entry) => focusMatchKey(entry) === key)
        if (current) removeFocus(current)
        else if (focusRefs.length < FOCUS_LIMIT) setFocus([...focusRefs, ref])
    }, [focusRefs, setFocus, removeFocus, canFocus, featureFlagGeneration])
    // A record previews over the thread: a card in its preview modal, and a
    // lorebook (which has none) in its preview window.
    const viewRecord = useCallback((ref: HoverCardRef) => {
        if (!isContentTypeFeatureEnabled(ref.kind)) return
        const target = previewTargetFor(ref)
        if (target) return cardPreview.openCardPreview(target)
        const lorebook = lorebooks.find((book) => book.id === ref.id)
        if (lorebook) openWindow(lorebookWindow(lorebook))
        else setLinkNotice(t('appAssistant.notices.linkMissing'))
    }, [cardPreview, lorebooks, openWindow, t, featureFlagGeneration])

    // Every other working link opens in a new tab (`AssistantReplyLink`), so
    // only record links and links to nowhere reach the page.
    const navigateLink = useCallback((href: string) => {
        if (!isAssistantLinkFeatureEnabled(href)) return
        const ref = parseHoverCardHref(href)
        if (ref) viewRecord(ref)
        else setLinkNotice(t('appAssistant.notices.linkMissing'))
    }, [viewRecord, t])

    // A card or lorebook conversation keeps going in its editor: open the saved
    // document (or a fresh draft for an unbound one) with the conversation handed over.
    // Workspace R1: a conversation of another workspace continues there — the
    // coordinator guards the switch and the editor loads the record from its route.
    const continueInEditor = useCallback((conversation: AssistantConversation) => {
        const id = conversation.conversation_id
        const targetId = conversationTargetId(conversation)
        const missing = () => setLinkNotice(t('appAssistant.handoff.missing'))
        const tag = assistantTag(conversation)
        if (tag === 'app') return
        if (tag === 'novel') {
            if (!isNovelsFeatureEnabled() || !targetId) return missing()
            const hash=withAssistantConversation(buildLinkedEditorHash('story',targetId),id)
            const origin=conversation.organization?.workspace_id
            if (origin && origin!==selectedWorkspaceId) {
                void navigateToOrigin({workspaceId:origin,page:'story',hash}).then(outcome=>{
                    if(outcome==='unavailable')setLinkNotice(t('workspaceActivity.assistant.unavailable'))
                })
            } else setPage('story',{hash})
            return
        }
        if (!isContentTypeFeatureEnabled(tag)) return
        const origin = conversation.organization?.workspace_id ?? null
        if (origin && origin !== selectedWorkspaceId) {
            const page: PageType = tag === 'adventure_template' ? 'adventure' : tag
            const route = !targetId
                ? pageHash(page)
                : tag === 'lorebook' ? buildLinkedEditorHash('lorebook', targetId)
                    : tag === 'adventure_template' ? buildLinkedEditorHash('adventure', targetId)
                        : buildCardEditHash(tag, targetId)
            void navigateToOrigin({ workspaceId: origin, page, hash: withAssistantConversation(route, id) }).then((outcome) => {
                if (outcome === 'unavailable') setLinkNotice(t('workspaceActivity.assistant.unavailable'))
            })
            return
        }
        if (tag === 'lorebook') {
            const lorebook = targetId ? lorebooks.find((book) => book.id === targetId) : null
            if (targetId && !lorebook) return missing()
            if (lorebook) editLorebook(lorebook)
            else setEditingLorebook(null)
            setPage('lorebook', { hash: withAssistantConversation(pageHash('lorebook'), id) })
            return
        }
        if (tag === 'adventure_template') {
            const template = targetId ? templateAdventures.find((card) => card.id === targetId) : null
            if (targetId && !template) return missing()
            if (template) editTemplate(template)
            else setEditingTemplate(null)
            setPage('adventure', { hash: withAssistantConversation(pageHash('adventure'), id) })
            return
        }
        // Character, world and item editors load a saved card missing from the library from their own route.
        const byId = <C extends { id: string }>(cards: C[]) => (targetId ? cards.find((card) => card.id === targetId) : undefined)
        if (tag === 'character') {
            const card = byId(characters)
            if (card) editCharacter(card)
            else setEditingCharacter(null)
        } else if (tag === 'world') {
            const card = byId(worlds)
            if (card) editWorld(card)
            else setEditingWorld(null)
        } else {
            const card = byId(items)
            if (card) editItem(card)
            else setEditingItem(null)
        }
        const route = targetId ? buildCardEditHash(tag, targetId) : pageHash(tag)
        setPage(tag, { hash: withAssistantConversation(route, id) })
    }, [t, lorebooks, templateAdventures, characters, worlds, items, setPage, editLorebook, setEditingLorebook,
        editTemplate, setEditingTemplate, editCharacter, setEditingCharacter, editWorld, setEditingWorld, editItem, setEditingItem,
        selectedWorkspaceId, navigateToOrigin, featureFlagGeneration])

    // The picker resolves the `app_assistant` profile, which only exists on servers that
    // offer the assistant: wait for the history to confirm it instead of showing an error.
    const modelControl = assistant.ready && !assistant.unavailable
        ? <ModelPicker feature="app_assistant" disabled={assistant.status === 'streaming'} />
        : undefined
    const keyGate = useKeyGate('app_assistant')

    return (
        <HoverCardsProvider
            library={library}
            focus={focusRefs}
            focusLimit={FOCUS_LIMIT}
            focusBusy={assistant.status === 'streaming'}
            canFocus={canFocus}
            onToggleFocus={toggleFocus}
            onView={viewRecord}
        >
            <AssistantLinkContext.Provider value={AssistantReplyLink}>
                <AppAssistantView
                    draftScope={JSON.stringify(['app', accountKey, selectedWorkspaceId])}
                    signedIn={isAuthenticated}
                    onLogin={openLoginModal}
                    status={assistant.status}
                    historyReady={assistant.ready}
                    conversations={assistant.conversations}
                    activeConversation={assistant.activeConversation}
                    targetNames={targetNames}
                    turns={assistant.turns}
                    notice={assistant.notice}
                    unavailable={assistant.unavailable}
                    onRecheck={assistant.recheck}
                    suggestions={suggestions}
                    knowledgeSummary={knowledgeSummary}
                    knowledge={{
                        sources: knowledge.sources,
                        counts: knowledge.counts,
                        enabled: knowledge.enabled,
                        onToggle: knowledge.toggleSource,
                        focus: knowledge.focusChips,
                        focusLimit: FOCUS_LIMIT,
                        onAddFocus: () => setPickerOpen(true),
                        onRemoveFocus: knowledge.removeFocus,
                        loading: knowledge.resourcesLoading,
                    }}
                    modelControl={modelControl}
                    studioAvailable={canUseStudio}
                    onStudio={studioOffered ? request => setStudio({ scope: studioScope, request }) : undefined}
                    keyBar={<KeyBar features="app_assistant" className="mb-2" />}
                    sendGate={keyGate.ensure}
                    sendDisabled={toolSettings.busy}
                    activity={assistant.activity}
                    toolControl={<><AppAssistantToolsPanel key={accountKey + ':' + selectedWorkspaceId}
                        policy={policy} capabilities={toolSettings.capabilities} loading={toolSettings.busy} failed={toolSettings.failed}
                        disabled={assistant.status === 'streaming' || readOnly} onChange={toolSettings.change}
                        onScenes={readNovelScenes} novels={knowledge.library.stories.map(story => ({ id: story.id, title: story.title }))} />
                        {workspaceApi && toolSettings.capabilities?.enabled && !readOnly &&
                          <AssistantMcp key={accountKey + ':' + selectedWorkspaceId + ':mcp'} api={workspaceApi}
                            workspaceName={selectedWorkspace?.name}
                            policy={policy} capabilities={toolSettings.capabilities} disabled={toolSettings.busy || toolSettings.failed} />}
                     </>}
                    review={assistant.activeConversation?.kind === 'app' && toolSettings.capabilities?.lorebooks_edit &&
                          <LorebookProposals key={`${accountKey}:${selectedWorkspaceId}:${assistant.activeConversation.conversation_id}`}
                            conversationId={assistant.activeConversation.conversation_id} workspaceId={selectedWorkspaceId}
                            revision={`${assistant.activeConversation.conversation_version}:${assistant.status}:${assistant.turns.length}`}
                            disabled={readOnly || assistant.status !== 'idle'}
                            canApply={!toolSettings.busy && tools.toolsets.lorebooks_edit}
                            onApplied={book => {
                                const refreshOwner = capture()
                                if (selectedWorkspaceId) invalidateRemotePreview({ kind: 'lorebook', id: book.id }, selectedWorkspaceId)
                                void loadData({ silent: true }).catch(() => {
                                    if (isCurrent(refreshOwner)) setLinkNotice(t('appAssistantTools.searchFailed'))
                                })
                            }} />}
                    readOnly={readOnly}
                    onSend={(text) => {
                        if (readOnly || toolSettings.busy) return
                        void assistant.send(text)
                    }}
                    onStop={assistant.stop}
                    onRetry={readOnly ? undefined : assistant.retry}
                    onReload={() => void assistant.reloadConversation()}
                    onDismissNotice={assistant.clearNotice}
                    onNewConversation={assistant.newConversation}
                    onSelectConversation={(id) => void assistant.selectConversation(id)}
                    onDeleteConversation={(id) => void assistant.deleteConversation(id)}
                    onContinueInEditor={continueInEditor}
                    onNavigateLink={navigateLink}
                    overlays={(
                        <>
                            {canUseStudio && studio?.scope === studioScope && selectedWorkspaceId && <Suspense fallback={<LoadingSpinner />}>
                                <AppAssistantStudio request={studio.request} workspaceId={selectedWorkspaceId}
                                    characters={knowledge.library.characters} onClose={() => setStudio(undefined)} />
                            </Suspense>}
                            <AssistantFocusPicker
                                open={pickerOpen}
                                onClose={() => setPickerOpen(false)}
                                candidates={knowledge.candidates}
                                selected={knowledge.focus}
                                limit={FOCUS_LIMIT}
                                onApply={knowledge.setFocus}
                            />
                            <CardPreviewModal
                                target={cardPreview.target}
                                card={cardPreview.card}
                                loading={cardPreview.loading}
                                error={cardPreview.error}
                                onClose={cardPreview.closeCardPreview}
                                showUsage
                            />
                            <Toast
                                open={Boolean(linkNotice)}
                                tone="error"
                                title={linkNotice ?? ''}
                                autoCloseMs={3200}
                                onClose={() => setLinkNotice(null)}
                            />
                        </>
                    )}
                />
            </AssistantLinkContext.Provider>
        </HoverCardsProvider>
    )
}
