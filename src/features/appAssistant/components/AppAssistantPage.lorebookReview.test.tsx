import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DataProvider } from '@/app/providers/DataProvider'
import { useData } from '@/app/hooks/useData'
import { authSession } from '@/infrastructure/api/authSession'
import { sessionAuthValue, signInTestUser } from '@/test-utils/authSession'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { createWorkspaceTestState, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { DEFAULT_LOREBOOK_SETTINGS } from '@/features/lorebook/lorebookTransforms'
import { DEFAULT_ASSISTANT_TOOLS, type AppAssistantTools } from '@/shared/types/appAssistantTools.types'
import type { AppAssistantViewProps } from './AppAssistantView'
import { AppAssistantPage } from './AppAssistantPage'

const api = vi.hoisted(() => Object.fromEntries(['getCharacters','getWorlds','getItems','getAdventureTemplates','getAdventureSessions',
    'getCharacterChats','getPlayCounts','getLorebooks','getStories','getAppAssistantTools','getAppToolPreferences','listLorebookProposals',
    'applyLorebookProposal','getLorebookDraft'].map(key => [key, vi.fn()])))
vi.mock('@/infrastructure/api', async original => ({
    ...await original<typeof import('@/infrastructure/api')>(), apiService: { ...api, withWorkspace: () => api },
}))
vi.mock('@/app/hooks/useAuth', () => ({ useAuth: () => sessionAuthValue() }))
vi.mock('@/app/hooks', async () => ({
    useAuth: (await import('@/app/hooks/useAuth')).useAuth, useData: (await import('@/app/hooks/useData')).useData,
    useLanguage: () => ({language:'en'}), useNavigation: () => ({previousPage:null,currentHash:'#/assistant',replaceHash:vi.fn()}),
    useFloatingWindows: () => ({openWindow:vi.fn()}),
}))
vi.mock('@/features/workspaces/originNavigation', () => ({ useOriginNavigation: () => ({navigateToOrigin:vi.fn()}) }))
vi.mock('@/features/cards', () => ({ CardPreviewModal: () => null, useCardPreviewModal: () => ({}) }))
vi.mock('../hooks/useAssistantKnowledge', () => ({
    FOCUS_LIMIT:4, useAssistantKnowledge: () => ({counts:{guide:0,library:0,lorebooks:0,resources:0,novels:0},sources:['library','lorebooks'],enabled:new Set(['library','lorebooks']),
        library:{characters:[],items:[],worlds:[],lorebooks:[],adventures:[],stories:[],resources:[]},focus:[],focusChips:[]}),
}))
const send = vi.hoisted(() => vi.fn())
vi.mock('@/features/creation/common/components/assistant/useAssistant', () => ({ useAssistant: ({binding}:{binding:{tools:AppAssistantTools}}) => ({
    send: (message:string) => send(message, binding.tools),
    activeConversation:{kind:'app',conversation_id:5,conversation_version:1},ready:false,status:'idle',turns:[],conversations:[],
}) }))
vi.mock('../hoverCards', async original => ({ ...await original<typeof import('../hoverCards')>(), HoverCardsProvider: ({children}:{children:ReactNode}) => children }))
vi.mock('./AppAssistantView', async () => {
    const { AssistantComposer } = await import('@/features/creation/common/components/assistant/AssistantComposer')
    return { AppAssistantView: ({toolControl,review,onSend,onStop,sendDisabled}:AppAssistantViewProps) => <>{toolControl}{review}<AssistantComposer streaming={false}
        disabled={sendDisabled} placeholder="Next question" onSend={onSend} onStop={onStop}/></> }
})

// AppRouter replaces private pages with a spinner during blocking library loads.
function PageGate() { return useData().loadingState.isLoading ? <span>Library loading</span> : <AppAssistantPage/> }
afterEach(() => authSession.continueSignedOut())

function setup() {
    signInTestUser('reviewer')
    setTestFeatureFlags({lorebooks:true,appAssistant:true})
    for (const fn of Object.values(api)) fn.mockResolvedValue([])
    api.getPlayCounts.mockResolvedValue({ worlds:0, items:0, chats:0, adventures:0, novels:0, lorebooks:0 })
    api.getAppAssistantTools.mockResolvedValue({enabled:true,version:1,sources:['library','lorebooks'],cards_edit:true,lorebooks_edit:true})
    api.getAppToolPreferences.mockResolvedValue({version:1,toolsets:{...DEFAULT_ASSISTANT_TOOLS.toolsets,cards_edit:true,lorebooks_edit:true}})
}

it('sends a creation request straight from the composer with the saved permissions and no target', async () => {
    setup()
    render(<WorkspaceTestProvider state={createWorkspaceTestState({api})}><DataProvider><PageGate/></DataProvider></WorkspaceTestProvider>)
    const input = await screen.findByPlaceholderText('Next question')
    await waitFor(() => expect(input).toBeEnabled())
    expect(screen.getByRole('switch', { name: 'Create and edit cards' })).toBeChecked()
    expect(screen.queryByRole('combobox')).toBeNull()
    const message = 'Crea un mundo donde la marea vuelva una vez al año'
    fireEvent.change(input, {target:{value:message}})
    fireEvent.keyDown(input, {key:'Enter'})
    expect(send).toHaveBeenCalledWith(message, expect.objectContaining({
        mode:'edit', target:null, focus:[], toolsets:expect.objectContaining({cards_edit:true,lorebooks_edit:true}),
    }))
})

it.each([
    { cards: false, books: false, mode: 'ask' },
    { cards: false, books: true, mode: 'edit' },
    { cards: true, books: false, mode: 'edit' },
])('keeps sending available with card access $cards and lorebook access $books', async ({ cards, books, mode }) => {
    setup()
    api.getAppAssistantTools.mockResolvedValue({
        enabled: true, version: 1, sources: ['library', 'lorebooks'], cards_edit: cards, lorebooks_edit: books,
    })
    render(<WorkspaceTestProvider state={createWorkspaceTestState({api})}><DataProvider><PageGate/></DataProvider></WorkspaceTestProvider>)
    const input = await screen.findByPlaceholderText('Next question')
    await waitFor(() => expect(input).toBeEnabled())
    fireEvent.change(input, {target:{value:'How does the tide work?'}})
    fireEvent.keyDown(input, {key:'Enter'})
    expect(send).toHaveBeenLastCalledWith('How does the tide work?', expect.objectContaining({
        mode, target: null, toolsets: expect.objectContaining({ cards_edit: cards, lorebooks_edit: books }),
    }))
})

it('keeps an unsent question through review and refresh without binding the next turn to the new book', async () => {
    setup()
    const proposal = {version:1,request_id:'r1',draft_key:'new',draft_version:null,book_id:null,review_hash:'c'.repeat(64),base_stamp:null,
        changes:[{field:'name',before:'Untitled',after:'Harbor'}],receipt:null}
    api.listLorebookProposals.mockResolvedValue([proposal])
    api.applyLorebookProposal.mockResolvedValue({book_id:'book-1',review_hash:proposal.review_hash,write_stamp:'a'.repeat(64)})
    api.getLorebookDraft.mockResolvedValue({id:'book-1',writeStamp:'a'.repeat(64),name:'Harbor',description:null,tags:[],enabled:true,
        entries:[],attachments:[],metadata:{resources:[]},settings:DEFAULT_LOREBOOK_SETTINGS})
    render(<WorkspaceTestProvider state={createWorkspaceTestState({api})}><DataProvider><PageGate/></DataProvider></WorkspaceTestProvider>)
    await screen.findByRole('button',{name:/Review name/})
    fireEvent.change(screen.getByPlaceholderText('Next question'),{target:{value:'A partially typed question'}})
    let release!: () => void
    api.getCharacters.mockImplementationOnce(() => new Promise(resolve => {release = () => resolve([])}))
    fireEvent.click(screen.getByRole('button',{name:/Review name/}))
    fireEvent.click(screen.getByRole('button',{name:'Apply reviewed changes'}))
    await waitFor(() => expect(release).toBeDefined())
    expect(screen.queryByText('Library loading')).toBeNull()
    await act(async () => release())
    expect(api.applyLorebookProposal).toHaveBeenCalledTimes(1)
    expect(screen.getByPlaceholderText('Next question')).toHaveValue('A partially typed question')
    fireEvent.keyDown(screen.getByPlaceholderText('Next question'), {key:'Enter'})
    expect(send).toHaveBeenCalledWith('A partially typed question', expect.objectContaining({target:null}))
})
