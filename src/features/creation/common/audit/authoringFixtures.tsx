import { decorateStory } from './decorateStoryFixture'
import { novel, storyChapter, storyScene, storyTrace } from '@/test/fixtures/story'
/** In-memory Storybook fixtures. No authenticated API operation leaves these stories. */
import { useMemo, type ComponentProps, type ReactNode } from 'react'
import { AuthContext } from '@/app/providers/AuthProvider'
import { DataContext } from '@/app/providers/DataProvider'
import { NavigationContext } from '@/app/providers/NavigationProvider'
import { ApiStatusContext } from '@/app/providers/apiStatusContext'
import { BackgroundTasksContext } from '@/app/providers/backgroundTasksContext'
import { FloatingWindowsProvider } from '@/app/providers/FloatingWindowsProvider'
import { apiService, NOTIFICATIONS_CHANGED_EVENT } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import type { Item, Story, StoryCardRef, StoryGeneration } from '@/shared'
import type { McpOperation } from '@/shared/types/appAssistantTools.types'
import { characters, worlds, templates } from '@/ui/components/lists/fixtures'
import { blankEntryDraft, normalizeLorebook } from '@/features/lorebook/lorebookTransforms'
import { normalizeLorebookResource } from '@/features/lorebook/lorebookResources'
import characterArtwork from '@/assets/marketing/features/characters.webp'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { copilotScript, loreScript } from './copilotScript'

export type AuditState = 'populated' | 'empty' | 'error' | 'loading' | 'draft' | 'historical' | 'persona' | 'waiting'
export const noop = () => {}
const done = async () => {}
export const auditItem: Item = { id: 'item-fixture', name: 'The compass of lost things', type: 'relic', rarity: 'rare', description: 'Its needle points toward the last thing its bearer cannot bear to lose.', effects: [], requirements: [], limitations: [] }
export const auditEntry = { ...blankEntryDraft(0), id: 'entry-fixture', lorebookId: 'lore-fixture', title: 'The moonwell', entryType: 'place' as const, content: 'At the heart of Silverwood, the moonwell reflects stars that disappeared centuries ago. The keeper trades a safe passage for a true memory.', keys: ['moonwell', 'Silverwood'], secondaryKeys: ['keeper'] }
export const auditLorebook = normalizeLorebook({ id: 'lore-fixture', name: 'The Silverwood chronicles', description: 'People, places, and secrets beneath the silver trees.', enabled: true, tags: ['forest', 'mystery'], entries: [auditEntry, { ...auditEntry, id: 'secret-fixture', title: 'The keeper’s bargain', entryType: 'secret', keys: ['bargain'], content: 'The keeper is the last witness to the vanished queen.' }], attachments: [], settings: { scanDepth: 4, tokenBudget: 4000, matchWholeWords: true, caseSensitive: false, recursiveScanning: false } })
export const auditResource = normalizeLorebookResource({ id: 'resource-fixture', title: 'Field notes from Silverwood', fileName: 'silverwood.md', fileType: 'md', content: '# Silverwood\n\nThe moonwell lies beyond the old watchtower.\n\n## The keeper\n\nBring a memory to trade for safe passage.', description: 'A traveler’s guide to the forest and its guardian.', triggers: ['Silverwood', 'moonwell'], extractionStatus: 'completed', extraction: { short_summary: 'A guide to Silverwood, the moonwell, and its keeper.', keywords: ['moonwell', 'keeper'], snippets: [] }, createdAt: '2026-09-19T12:00:00Z' })!
export const auditRef: StoryCardRef = { id: 'ref-fixture', storyId: 'story-fixture', chapterId: null, sceneId:null,removedAt:null,kind: 'character', cardId: characters[0].id!, source: 'manual', enabled: true, precedence: 10, snapshot: { id: characters[0].id!, name: characters[0].name, description: characters[0].description ?? '', race: characters[0].race, story_card_kind: 'character' } }
export const auditGeneration: StoryGeneration = { id: 'generation-fixture', storyId: 'story-fixture', chapterId: 'chapter-fixture', sceneId:'scene-fixture',baseRevision:1,command: 'continue', inputRange: null, promptSummary: 'Let the keeper recognize the traveler.', contextTrace: storyTrace({totalEstimatedTokens:420}), output: 'The keeper raised her lantern. “You carry a familiar memory,” she said.', status: 'accepted', createdAt: '2026-09-19T12:00:00Z' }
export const auditStory: Story = decorateStory(novel({id:'story-fixture',title:'The last light of Silverwood',
    description:'A traveler follows the last map into a forest that remembers everyone.',activeCardRefs:[auditRef],
    chapters:Array.from({length:5},(_,index)=>{
        const id=index===0?'chapter-fixture':`chapter-${index}`
        const scene=storyScene({id:index===0?'scene-fixture':`scene-${index}`,storyId:'story-fixture',chapterId:id,
            body:index===0?'The gate held. Beyond its iron bars, the forest whispered Lyra’s name.\n\nShe unfolded the map one last time. The ink had changed overnight: a silver path now ran straight to the moonwell.\n\n“Someone has been expecting you,” said the keeper.':'',
            generationHistory:index===0?[auditGeneration]:[]})
        return storyChapter({id,storyId:'story-fixture',title:['The gate held','A memory for the keeper','The vanished stars','Under the silver branches','The road home'][index],order:index,wordGoal:1200,scenes:[scene],generationHistory:scene.generationHistory})
    }),createdAt:'2026-09-19T12:00:00Z',updatedAt:'2026-09-19T12:00:00Z'}))

/** The stored body of the card each editor route opens (adventure templates keep their scene as raw rows). */
function fixtureCardBody(cardType: unknown): Record<string, unknown> {
    if (cardType === 'world') return { ...worlds[0] }
    if (cardType === 'item') return { ...auditItem }
    if (cardType === 'adventure_template') {
        const template = templates[0]
        return { id: template.id, name: template.scenario, description: template.scenario, characters: template.characters, world: template.world ? [template.world] : [], triggers: [] }
    }
    return { ...characters[0] }
}

/** A change a connected app has waiting on the open document. Approving it writes the draft the editor reads next. */
function waitingChange(route: string | undefined, saved: Record<string, unknown>) {
    const kind = route === 'adventure' ? 'adventure_template' : route ?? 'character'
    const before = String(saved.description ?? '')
    const after = { description: `${before} The light has been fading since the last full moon.` }
    const change = {
        preparation_id: 'waiting-fixture', group: kind === 'lorebook' ? 'lorebooks_edit' : 'cards_edit', action: 'patch', state: 'pending', review_hash: 'c'.repeat(64),
        title: String(saved.name), target: { kind, id: String(saved.id) },
        changes: [kind === 'lorebook' ? { op: 'set', field: 'description', before, after: after.description } : { field: 'description', before, after: after.description }],
    } as unknown as McpOperation
    let approved = false
    return {
        listMcpOperations: async () => ({ operations: approved ? [] : [change], next_cursor: null }),
        decideMcpOperation: async (_change: McpOperation, approve: boolean) => {
            approved = approve
            window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT))
            return approve ? 'saved' : 'rejected'
        },
        draft: () => approved ? after : {},
    }
}

/** Storybook beforeEach installs mocks before child effects run; cleanup restores every method. */
export function installAuthoringApi(state: AuditState = 'populated', route?: string) {
    const service = apiService as unknown as Record<string, unknown>
    const originals = new Map<string, { value: unknown; own: boolean }>()
    // One copilot answers in the card editors and another in the lorebook studio; each route opens only its own.
    const lorebook = { ...auditLorebook, metadata: {}, writeStamp: 'a'.repeat(64), isDraft: false, hasDraft: false, ...(state === 'empty' ? { entries: [] } : {}) }
    const waiting = waitingChange(route, route === 'lorebook' ? { ...lorebook } : fixtureCardBody(route === 'adventure' ? 'adventure_template' : route))
    const replacements: Record<string, (...args: never[]) => Promise<unknown>> = {
        ...copilotScript(),
        ...(route === 'lorebook' ? { ...loreScript(lorebook), getLorebookDraft: async () => ({ ...lorebook, ...waiting.draft() }) } : {}),
        ...(state === 'waiting' ? { listMcpOperations: waiting.listMcpOperations, decideMcpOperation: waiting.decideMcpOperation } : {}),
        getCardDraft: async (cardType) => ({ ...fixtureCardBody(cardType), ...waiting.draft(), ...(cardType === 'character' ? { role: state === 'persona' ? 'persona' : 'character' } : {}), is_draft: state === 'draft', latest_version_number: 3, based_on_version_number: 3, draft_stamp: 'fixture' }),
        getCardVersion: async (cardType) => ({ ...fixtureCardBody(cardType), is_historical: true, viewing_version_number: 2 }),
        getPublishedBody: async (cardType) => fixtureCardBody(cardType),
        getCardUsage: async () => ({ sessions: 2, stories: 1 }),
        listCardVersions: async () => ({ latest_version_number: 3, versions: state === 'empty' ? [] : [3, 2, 1].map(number => ({ version_id: `v${number}`, version_number: number, label: number === 3 ? 'Ready for the next chapter' : 'A first glimpse of the traveler', created_at: '2026-09-19T12:00:00Z' })) }),
        getCharacters: async () => state === 'empty' ? [] : characters,
        getWorlds: async () => state === 'empty' ? [] : worlds,
        getItems: async () => state === 'empty' ? [] : [auditItem],
        getAdventureTemplates: async () => state === 'empty' ? [] : templates,
        getCharacter: async () => characters[0], getWorld: async () => worlds[0], getItem: async () => auditItem,
        getAdventureTemplate: async () => fixtureCardBody('adventure_template'),
        getLorebooks: async (_skip, _limit, query) => state === 'empty' || query ? [] : [auditLorebook],
        getLorebookResources: async (_skip, _limit, query) => state === 'empty' || query ? [] : [auditResource],
        getLorebookResource: async () => auditResource,
        getStories: async (_skip, _limit, query) => state === 'empty' || query ? [] : [auditStory],
        listLorebookAttachments: async () => state === 'empty' ? [] : [{id:'attachment-fixture',lorebookId:auditLorebook.id,targetKind:'character_chat',targetId:'fixture',mode:'linked',enabled:true,priority:0}],
        listAssistantConversations: async () => ({ conversations: [] }),
        listImageJobs: async () => ({ items: state === 'empty' ? [] : [{job_id:'image-fixture',status:'completed',created_at:'2026-09-19T12:00:00Z',assets:[{asset_id:'image-asset-fixture',url:new URL(characterArtwork, window.location.href).href}]}], next_offset: null }),
        listThemeSongs: async () => ({ items: state === 'empty' ? [] : [{job_id:'theme-fixture',status:'completed',target:{type:'character',id:'fixture',display_name:'Lyra Dawnwhisper'},created_at:'2026-09-19T12:00:00Z',assets:[{asset_id:'theme-asset-fixture',url:'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=',duration_ms:90000}]}], next_offset: null }),
    }
    for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(apiService))) {
        const original = service[key]
        if (typeof original !== 'function' || original.constructor.name !== 'AsyncFunction') continue
        originals.set(key, { value: original, own: Object.prototype.hasOwnProperty.call(service, key) })
        service[key] = replacements[key]
            ? state === 'loading' ? () => new Promise(() => {}) : state === 'error' ? async () => { throw new Error('This preview could not load. Try again.')} : replacements[key]
            : async () => { throw new Error('This action is disabled in the visual audit preview.') }
    }
    // Connected apps are part of the assistant, which an account has to have.
    if (state === 'waiting') setTestFeatureFlags({ appAssistant: true })
    return () => {
        if (state === 'waiting') authSession.continueSignedOut()
        for (const [key, original] of originals) {
            if (original.own) service[key] = original.value
            else delete service[key]
        }
    }
}

type AuthValue = NonNullable<ComponentProps<typeof AuthContext.Provider>['value']>
type DataValue = NonNullable<ComponentProps<typeof DataContext.Provider>['value']>
type NavigationValue = NonNullable<ComponentProps<typeof NavigationContext.Provider>['value']>

export function AuthoringProviders({ children, route = 'character', state = 'populated', editing = true }: { children: ReactNode; route?: string; state?: AuditState; editing?: boolean }) {
    const values = useMemo(() => {
        const data = {
            characters, worlds, items: [auditItem], templateAdventures: templates, inProgressAdventures: [], lorebooks: [auditLorebook], stories: [auditStory],
            editingCharacter: editing && route === 'character' ? { ...characters[0], role: state === 'persona' ? 'persona' : 'character' } : null,
            editingWorld: editing && route === 'world' ? worlds[0] : null,
            editingItem: editing && route === 'item' ? auditItem : null,
            editingTemplate: editing && route === 'adventure' ? templates[0] : null,
            editingLorebook: editing && route === 'lorebook' ? (state === 'empty' ? { ...auditLorebook, entries: [] } : auditLorebook) : null,
            activeStory: state === 'empty' ? { ...auditStory, chapters: [storyChapter({id:'empty-chapter',storyId:auditStory.id,scenes:[storyScene({id:'empty-scene',storyId:auditStory.id,chapterId:'empty-chapter'})]})], activeCardRefs: [] } : auditStory,
            loadingState: { status: 'loaded' }, isLoading: false, pendingStoryLifecycle: [],
        }
        return new Proxy(data, { get: (target, key) => key in target ? Reflect.get(target, key) : done }) as unknown as DataValue
    }, [editing, route, state])
    const auth = useMemo(() => ({ isAuthenticated: true, isLoading: false, error: null, user: { user_hash: 'visual-audit', username: 'Traveler' }, userHash: 'visual-audit', accountKey: 'visual-audit', authEpoch: 1, sessionPhase: 'authenticated', openLoginModal: noop, closeLoginModal: noop, isLoginModalOpen: false }) as unknown as AuthValue, [])
    // Workspace R1: private content renders inside a committed workspace; its scoped
    // client inherits the in-memory replacements installed on the singleton.
    const workspace = useMemo(() => createWorkspaceTestState({ api: apiService.withWorkspace(TEST_WORKSPACE_ID) }), [])
    const historicalCardId = route === 'world' ? worlds[0].id : route === 'item' ? auditItem.id : route === 'adventure' ? templates[0].id : characters[0].id
    const navigation = useMemo(() => ({ currentPage: route, currentHash: '', cardEdit: state === 'historical' ? { cardType: route, cardId: historicalCardId, version: 2 } : null, resourceEdit: null, setPage: noop, goBack: noop, replaceHash: noop, registerNavigationInterceptor: () => noop }) as unknown as NavigationValue, [route, state, historicalCardId])
    return <AuthContext.Provider value={auth}><WorkspaceTestProvider state={workspace}><ApiStatusContext.Provider value={{ status: 'online' }}><NavigationContext.Provider value={navigation}><DataContext.Provider value={values}><BackgroundTasksContext.Provider value={{ tasks: [], taskBuckets: { active: [], completed: [], failed: [] }, activeTasks: [], activeCount: 0, drawerOpen: false, openDrawer: noop, closeDrawer: noop, refreshTasks: done, registerTask: noop, registerThemeSongJob: noop, cancelTask: done, clearTerminalTasks: done, terminalHasMore: { completed: false, failed: false }, loadMoreTerminalTasks: done }}><FloatingWindowsProvider>{children}</FloatingWindowsProvider></BackgroundTasksContext.Provider></DataContext.Provider></NavigationContext.Provider></ApiStatusContext.Provider></WorkspaceTestProvider></AuthContext.Provider>
}
