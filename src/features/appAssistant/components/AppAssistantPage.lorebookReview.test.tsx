import type { ComponentProps, ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DataProvider } from '@/app/providers/DataProvider'
import { useData } from '@/app/hooks/useData'
import { authSession } from '@/infrastructure/api/authSession'
import { sessionAuthValue, signInTestUser } from '@/test-utils/authSession'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { createWorkspaceTestState, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { DEFAULT_LOREBOOK_SETTINGS } from '@/features/lorebook/lorebookTransforms'
import { DEFAULT_ASSISTANT_TOOLS } from '@/shared/types/appAssistantTools.types'
import type { AppAssistantViewProps } from './AppAssistantView'
import type { AppAssistantToolsPanel } from './AppAssistantToolsPanel'
import { AppAssistantPage } from './AppAssistantPage'

const api = vi.hoisted(() => Object.fromEntries(['getCharacters','getWorlds','getItems','getAdventureTemplates','getAdventureSessions',
    'getCharacterChats','getPlayCounts','getLorebooks','getStories','getAppAssistantTools','getAppToolPreferences','listLorebookProposals',
    'applyLorebookProposal','getLorebook'].map(key => [key, vi.fn()])))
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
    FOCUS_LIMIT:4, useAssistantKnowledge: () => ({counts:{guide:0,library:0,lorebooks:0,resources:0,novels:0},sources:['lorebooks'],enabled:new Set(['lorebooks']),
        library:{characters:[],items:[],worlds:[],lorebooks:[],adventures:[],stories:[],resources:[]},focus:[],focusChips:[]}),
}))
vi.mock('@/features/creation/common/components/assistant/useAssistant', () => ({ useAssistant: () => ({
    activeConversation:{kind:'app',conversation_id:5,conversation_version:1},ready:false,status:'idle',turns:[],conversations:[],
}) }))
vi.mock('../hoverCards', async original => ({ ...await original<typeof import('../hoverCards')>(), HoverCardsProvider: ({children}:{children:ReactNode}) => children }))
vi.mock('./AppAssistantToolsPanel', () => ({ AppAssistantToolsPanel: ({policy,onChange}:ComponentProps<typeof AppAssistantToolsPanel>) => <>
    <output>{policy.mode}:{policy.target?.id ?? 'none'}</output>
    <button onClick={() => onChange({...policy,mode:'edit',target:{kind:'lorebook',id:null}})}>New book target</button></> }))
vi.mock('./AppAssistantView', async () => {
    const { AssistantComposer } = await import('@/features/creation/common/components/assistant/AssistantComposer')
    return { AppAssistantView: ({toolControl,onSend,onStop}:AppAssistantViewProps) => <>{toolControl}<AssistantComposer streaming={false}
        disabled={false} placeholder="Next question" onSend={onSend} onStop={onStop}/></> }
})

// AppRouter replaces private pages with a spinner during blocking library loads.
function PageGate() { return useData().loadingState.isLoading ? <span>Library loading</span> : <AppAssistantPage/> }
afterEach(() => authSession.continueSignedOut())

it('keeps the created target and unsent question throughout the post-Apply library refresh', async () => {
    signInTestUser('reviewer')
    setTestFeatureFlags({lorebooks:true,appAssistant:true})
    for (const fn of Object.values(api)) fn.mockResolvedValue([])
    api.getPlayCounts.mockResolvedValue({ worlds:0, items:0, chats:0, adventures:0, novels:0, lorebooks:0 })
    api.getAppAssistantTools.mockResolvedValue({enabled:true,version:1,sources:['lorebooks'],lorebooks_edit:true})
    api.getAppToolPreferences.mockResolvedValue({version:1,toolsets:{...DEFAULT_ASSISTANT_TOOLS.toolsets,lorebooks_read:true,lorebooks_edit:true}})
    const proposal = {version:1,request_id:'r1',draft_key:'new',draft_version:null,book_id:null,review_hash:'c'.repeat(64),base_stamp:null,
        changes:[{field:'name',before:'Untitled',after:'Harbor'}],receipt:null}
    api.listLorebookProposals.mockResolvedValue([proposal])
    api.applyLorebookProposal.mockResolvedValue({book_id:'book-1',review_hash:proposal.review_hash,write_stamp:'a'.repeat(64)})
    api.getLorebook.mockResolvedValue({id:'book-1',writeStamp:'a'.repeat(64),name:'Harbor',description:null,tags:[],enabled:true,
        entries:[],attachments:[],metadata:{resources:[]},settings:DEFAULT_LOREBOOK_SETTINGS})
    render(<WorkspaceTestProvider state={createWorkspaceTestState({api})}><DataProvider><PageGate/></DataProvider></WorkspaceTestProvider>)
    await screen.findByRole('button',{name:/Review name/})
    fireEvent.click(screen.getByRole('button',{name:'New book target'}))
    fireEvent.change(screen.getByPlaceholderText('Next question'),{target:{value:'A partially typed question'}})
    let release!: () => void
    api.getCharacters.mockImplementationOnce(() => new Promise(resolve => {release = () => resolve([])}))
    fireEvent.click(screen.getByRole('button',{name:/Review name/}))
    fireEvent.click(screen.getByRole('button',{name:'Apply reviewed changes'}))
    await waitFor(() => expect(release).toBeDefined())
    expect(screen.queryByText('Library loading')).toBeNull()
    expect(screen.getByText('edit:book-1')).toBeInTheDocument()
    await act(async () => release())
    expect(api.applyLorebookProposal).toHaveBeenCalledTimes(1)
    expect(screen.getByPlaceholderText('Next question')).toHaveValue('A partially typed question')
    expect(screen.getByText('edit:book-1')).toBeInTheDocument()
})
