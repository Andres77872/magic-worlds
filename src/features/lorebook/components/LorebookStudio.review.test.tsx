import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { ApiError } from '@/infrastructure/api'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { WorkspaceTestProvider, createWorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import { assistantConversationFixture, assistantTurnFixture } from '@/test/assistantFixtures'
import { memberContext } from '@/test/aiContextServer'
import { DEFAULT_LOREBOOK_SETTINGS, normalizeLorebookEntry } from '../lorebookTransforms'
import type { Lorebook, LorebookProposal } from '@/shared/types/lorebook.types'
import type { AssistantStreamEvent } from '@/shared/types/assistant.types'

const net = vi.hoisted(() => ({
    listAssistantConversations: vi.fn(), getAssistantConversation: vi.fn(), getAssistantTurn: vi.fn(), streamAssistantMessage: vi.fn(),
    listLorebookProposals: vi.fn(), reviewLoreSelection: vi.fn(), applyLorebookProposal: vi.fn(), getLorebookDraft: vi.fn(), saveLorebookDraft: vi.fn(),
    createLorebook: vi.fn(), getLorebookByDraft: vi.fn(), getAiContext: vi.fn(),
}))
vi.mock('@/infrastructure/api', async original => ({
    ...await original<typeof import('@/infrastructure/api')>(),
    apiService: { getAiContext: net.getAiContext, withWorkspace: () => net },
}))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, openLoginModal: vi.fn() }),
    useNavigation: () => ({ setPage: vi.fn(), currentHash: editorHash, replaceHash }),
    useData: () => ({ editingLorebook: initialBook, lorebooks: [book], setEditingLorebook: vi.fn(), setLorebooks: vi.fn() }),
}))
vi.mock('@/features/llmProfiles/ModelPicker', () => ({ ModelPicker: () => null }))
vi.mock('./LorebookAttachPanel', () => ({ LorebookAttachPanel: () => null }))
vi.mock('./ActivationPreviewPanel', () => ({ ActivationPreviewPanel: () => null }))
import { LorebookStudio } from './LorebookStudio'

// A new book saves; a saved book saves its draft.
const SAVE = /^Save( draft)?$/

const book: Lorebook = { id:'book-1', name:'Harbor', description:'Original description', tags:[], enabled:true,
    settings:DEFAULT_LOREBOOK_SETTINGS, entries:[], attachments:[], metadata:{}, writeStamp:'a'.repeat(64), isDraft:false }
const next = { ...book, name:'First harbor', writeStamp:'b'.repeat(64) }
let initialBook: Lorebook | null
let editorHash: string
const replaceHash = (nextHash: string) => { editorHash = nextHash }
const chat = assistantConversationFixture('lorebook', { lorebook_id:book.id })
const proposal: LorebookProposal = { version:1, request_id:'one', base_stamp:book.writeStamp!, book_id:book.id,
    draft_key:null, draft_version:null, review_hash:'c'.repeat(64), receipt:null,
    changes:[{ field:'name', before:book.name, after:next.name }] }
function open() {
    return render(<WorkspaceTestProvider state={createWorkspaceTestState({ api: net })}><LorebookStudio /></WorkspaceTestProvider>)
}
const name = () => screen.getByRole('textbox', { name:'Name' })
/** The description and the tags of a book sit under its Settings tab. */
const description = () => {
    const settings = screen.getByRole('tab', { name: 'Settings' })
    if (settings.getAttribute('aria-selected') !== 'true') fireEvent.click(settings)
    return screen.getByRole('textbox', { name: 'Description' })
}
function typeDescription(text: string) { fireEvent.change(description(), { target:{ value:text } }) }

/** An action of the «⋯» menu in the bar. */
const menuAction = (label: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    return screen.getByRole('menuitem', { name: label })
}

beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    editorHash = '#/lorebook'
    initialBook = book
    net.getAiContext.mockResolvedValue(memberContext())
    authSession.authenticate('author', 'fixture')
    setTestFeatureFlags({ lorebooks:true, lorebookResources:false })
    net.listAssistantConversations.mockResolvedValue({ conversations:[chat] })
    net.getAssistantConversation.mockResolvedValue({ conversation:chat, messages:[], target:book,
        target_cas:{ revision:'2026-11-01T12:00:00', content_hash:'d'.repeat(64) } })
    net.listLorebookProposals.mockResolvedValue([])
    net.getLorebookDraft.mockResolvedValue(next)
})
afterEach(() => authSession.continueSignedOut())

it('keeps typing during a turn; a historical receipt cannot replace the form', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name:/Open lorebook assistant/ }))
    await waitFor(() => expect(screen.getByRole('button', { name:'Conversations' })).toBeEnabled())
    expect(screen.queryByRole('switch', { name: /Propose changes/ })).toBeNull()
    let finish!: () => void
    net.streamAssistantMessage.mockImplementation((_id, _body, emit: (event: AssistantStreamEvent) => void, {requestId}) =>
        new Promise<void>(resolve => { finish = () => {
            emit({type:'final', ...assistantTurnFixture('lorebook',requestId,{conversation:chat,target:book,applied_actions:[]})})
            resolve()
        } }))
    fireEvent.change(screen.getByPlaceholderText('Write a message…'), {target:{value:'Rename the book'}})
    fireEvent.click(screen.getByRole('button', { name:'Send message' }))
    await waitFor(() => expect(net.streamAssistantMessage).toHaveBeenCalled())
    expect(net.streamAssistantMessage.mock.calls[0][1]).toMatchObject({ mode:'propose',write_stamp:book.writeStamp })
    typeDescription('My unsaved edit')
    net.listLorebookProposals.mockResolvedValue([proposal])
    await act(async () => finish())
    expect(description()).toHaveValue('My unsaved edit')
    expect(name()).toHaveValue(book.name)
    fireEvent.click(await screen.findByRole('button', {name:/Review name/}))
    expect(screen.getByRole('button', { name:'Apply reviewed changes' })).toBeDisabled()
    expect(net.applyLorebookProposal).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', {name:'Load in editor'})).toBeNull()
})

it('delivers the fresh head only after explicit Apply and preserves typing made during that request', async () => {
    net.listLorebookProposals.mockResolvedValue([proposal])
    let resolve!: (value: unknown) => void
    net.applyLorebookProposal.mockImplementation(() => new Promise(r => {resolve = r}))
    open()
    fireEvent.click(screen.getByRole('button', {name:/Open lorebook assistant/}))
    fireEvent.click(await screen.findByRole('button', {name:/Review name/}))
    const apply = screen.getByRole('button', {name:'Apply reviewed changes'})
    await waitFor(() => expect(apply).toBeEnabled())
    fireEvent.click(apply)
    typeDescription('Typing during Apply')
    await act(async () => resolve({book_id:book.id, write_stamp:next.writeStamp, review_hash:proposal.review_hash}))
    expect(net.getLorebookDraft).toHaveBeenCalledWith(book.id)
    expect(description()).toHaveValue('Typing during Apply')
    expect(name()).toHaveValue(book.name)
    expect(screen.getByRole('button',{name:SAVE})).toBeDisabled()
    fireEvent.click(menuAction('Compare latest saved version'))
    fireEvent.click(await screen.findByRole('button',{name:'Keep non-conflicting edits in draft'}))
    expect(name()).toHaveValue(next.name)
    expect(description()).toHaveValue('Typing during Apply')
    expect(net.saveLorebookDraft).not.toHaveBeenCalled()
})

it('preserves edits made while a manual Save is pending', async () => {
    let resolve!: (result: unknown) => void
    net.saveLorebookDraft.mockImplementation(() => new Promise(r => {resolve = r}))
    open()
    fireEvent.change(name(),{target:{value:next.name}})
    fireEvent.click(screen.getByRole('button',{name:SAVE}))
    typeDescription('Typed after Save')
    await act(async () => resolve(next))
    expect(description()).toHaveValue('Typed after Save')
    expect(net.saveLorebookDraft).toHaveBeenCalledWith(book.id,expect.objectContaining({name:next.name}),book.writeStamp)
    expect(screen.getByRole('button',{name:SAVE})).toBeEnabled()
})

it('saves typing made during first creation directly to the acknowledged book and stamp', async () => {
    initialBook = null
    let finish!: (value: Lorebook) => void
    net.createLorebook.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    net.saveLorebookDraft.mockResolvedValue({ ...next, description:'Written during creation' })
    open()
    fireEvent.change(name(), { target:{value:next.name} })
    fireEvent.click(screen.getByRole('button', {name:SAVE}))
    typeDescription('Written during creation')
    await act(async () => finish(next))
    expect(description()).toHaveValue('Written during creation')
    fireEvent.click(screen.getByRole('button', {name:SAVE}))
    await waitFor(() => expect(net.saveLorebookDraft).toHaveBeenCalledWith(next.id,
        expect.objectContaining({description:'Written during creation'}),next.writeStamp))
    expect(net.createLorebook).toHaveBeenCalledTimes(1)
})

it('keeps buffered keys with their own new entry through save and server reordering', async () => {
    const market = normalizeLorebookEntry({id:'market',title:'Market',content:'First entry',keys:['market']},book.id)
    const coast = normalizeLorebookEntry({id:'coast',title:'Coast',content:'Another entry',keys:['coast'],insertionOrder:99},book.id)
    initialBook = {...book,entries:[market,coast]}
    vi.stubGlobal('matchMedia', () => ({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}))
    let finish!: (value: Lorebook) => void
    net.saveLorebookDraft.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    try {
        open()
        fireEvent.click(screen.getByRole('button',{name:'New'}))
        fireEvent.click(screen.getByRole('menuitem',{name:'Blank entry'}))
        fireEvent.change(screen.getByRole('textbox',{name:'Title'}),{target:{value:'Harbor'}})
        fireEvent.change(screen.getByPlaceholderText('What the AI should know when this comes up.'),{target:{value:'Ships arrive here.'}})
        fireEvent.click(screen.getByRole('button',{name:SAVE}))
        const row = net.saveLorebookDraft.mock.calls[0][1].entries[2]
        expect(row.newEntryId).toMatch(/^[a-f0-9-]{36}$/)
        expect(row.id).toBeUndefined()
        const input = screen.getByRole('textbox', { name: 'It activates when the chat mentions' })
        fireEvent.change(input,{target:{value:'harbor-only'}})
        const head = {...next,entries:[market,normalizeLorebookEntry({...row,id:row.newEntryId},book.id),coast]}
        net.saveLorebookDraft.mockResolvedValue(head)
        await act(async () => finish(head))
        expect(screen.getByRole('textbox',{name:'Title'})).toHaveValue('Harbor')
        expect(input).toHaveValue('harbor-only')
        fireEvent.blur(input)
        fireEvent.click(screen.getByRole('button',{name:SAVE}))
        await waitFor(() => expect(net.saveLorebookDraft).toHaveBeenCalledTimes(2))
        expect(net.saveLorebookDraft.mock.calls[1][1].entries).toEqual([
            expect.objectContaining({id:market.id,keys:['market']}),
            expect.objectContaining({id:coast.id,keys:['coast']}),
            expect.objectContaining({id:row.newEntryId,keys:['harbor-only']}),
        ])
    } finally { vi.unstubAllGlobals() }
})

it.each(['before', 'after'])('ignores an older Compare read that returns %s Save acknowledgement', async order => {
    let read!: (v: Lorebook) => void, save!: (v: Lorebook) => void
    net.getLorebookDraft.mockImplementation(() => new Promise(resolve => {read = resolve}))
    net.saveLorebookDraft.mockImplementation(() => new Promise(resolve => {save = resolve}))
    open()
    fireEvent.change(name(),{target:{value:next.name}})
    fireEvent.click(menuAction('Compare latest saved version'))
    fireEvent.click(screen.getByRole('button',{name:SAVE}))
    if (order === 'before') {
        await act(async () => read(book))
        expect(screen.queryByRole('dialog',{name:'Compare latest saved version'})).toBeNull()
    }
    await act(async () => save(next))
    if (order === 'after') await act(async () => read(book))
    expect(screen.queryByRole('dialog',{name:'Compare latest saved version'})).toBeNull()
    expect(name()).toHaveValue(next.name)
    expect(screen.getByRole('button',{name:SAVE})).toBeEnabled()
})

it('reopens a pending creation by conversation, compares the recovered head and keeps later typing', async () => {
    initialBook = null
    const unbound = {...chat,lorebook_id:null}
    net.listAssistantConversations.mockResolvedValue({conversations:[unbound]})
    net.getAssistantConversation.mockResolvedValue({conversation:unbound,messages:[],target:null,target_cas:null})
    net.createLorebook.mockRejectedValue(new TypeError('Response lost'))
    net.getLorebookByDraft.mockResolvedValue({...next,description:null})
    const first = open()
    fireEvent.click(screen.getByRole('button',{name:/Open lorebook assistant/}))
    await waitFor(() => expect(net.getAssistantConversation).toHaveBeenCalled())
    fireEvent.change(name(),{target:{value:next.name}})
    fireEvent.click(screen.getByRole('button',{name:SAVE}))
    await screen.findByRole('alert')
    const key = net.createLorebook.mock.calls[0][1]
    typeDescription('Keep this after reopening')
    fireEvent.change(screen.getByRole('textbox',{name:'Tags'}),{target:{value:'unfinished tag'}})
    first.unmount()

    // Start a genuinely different draft in this tab, then return via handoff,
    // not via the previous mount or the workspace's last-opened draft.
    editorHash = '#/lorebook?new=1'
    const other = open()
    expect(name()).toHaveValue('')
    expect(editorHash).not.toContain(key)
    other.unmount()
    editorHash = `#/lorebook?assistant=${chat.conversation_id}`
    open()
    await screen.findByRole('dialog',{name:'Compare latest saved version'})
    expect(net.getLorebookByDraft).toHaveBeenCalledWith(key)
    expect(description()).toHaveValue('Keep this after reopening')
    expect(screen.getByRole('textbox',{name:'Tags'})).toHaveValue('unfinished tag')
    fireEvent.click(screen.getByRole('button',{name:'Keep non-conflicting edits in draft'}))
    fireEvent.blur(screen.getByRole('textbox',{name:'Tags'}))
    net.saveLorebookDraft.mockResolvedValue({...next,description:'Keep this after reopening'})
    fireEvent.click(screen.getByRole('button',{name:SAVE}))
    await waitFor(() => expect(net.saveLorebookDraft).toHaveBeenCalledWith(next.id,
        expect.objectContaining({description:'Keep this after reopening',tags:['unfinished tag']}),next.writeStamp))
    expect(net.createLorebook).toHaveBeenCalledTimes(1)
})

it('recovers a dropped stream as chat history without loading the historical book', async () => {
    let close!: () => void
    net.streamAssistantMessage.mockImplementation(() => new Promise<void>(resolve => { close = resolve }))
    net.getAssistantTurn.mockImplementation(async (_kind, _id, requestId) => assistantTurnFixture('lorebook',requestId,{
        conversation:chat, target:{...book,name:'Historical name'}, applied_actions:[{type:'patch_lorebook',target_id:book.id,fields:['name']}],
    }))
    open()
    fireEvent.click(screen.getByRole('button',{name:/Open lorebook assistant/}))
    await waitFor(() => expect(screen.getByRole('button',{name:'Conversations'})).toBeEnabled())
    fireEvent.change(screen.getByPlaceholderText('Write a message…'),{target:{value:'What changed?'}})
    fireEvent.click(screen.getByRole('button',{name:'Send message'}))
    await waitFor(() => expect(net.streamAssistantMessage).toHaveBeenCalled())
    typeDescription('Written while disconnected')
    await act(async () => close())
    expect(net.getAssistantTurn).toHaveBeenCalled()
    expect(name()).toHaveValue(book.name)
    expect(description()).toHaveValue('Written while disconnected')
    expect(screen.queryByRole('button',{name:'Load in editor'})).toBeNull()
})

it('retries an uncommitted first save using its original key and body, then updates with later edits', async () => {
    initialBook = null
    net.createLorebook.mockRejectedValueOnce(new TypeError('Response lost')).mockResolvedValueOnce(next)
    net.getLorebookByDraft.mockRejectedValue(new ApiError(404,'Not created'))
    const first = open()
    fireEvent.change(name(),{target:{value:next.name}})
    fireEvent.click(screen.getByRole('button',{name:SAVE}))
    await screen.findByRole('alert')
    typeDescription('Added before the retry')
    first.unmount()
    open()
    await waitFor(() => expect(screen.getByRole('button',{name:SAVE})).toBeEnabled())
    expect(net.getLorebookByDraft).toHaveBeenCalledWith(net.createLorebook.mock.calls[0][1])
    fireEvent.click(screen.getByRole('button',{name:SAVE}))
    await waitFor(() => expect(net.createLorebook).toHaveBeenCalledTimes(2))
    expect(net.createLorebook.mock.calls[1]).toEqual(net.createLorebook.mock.calls[0])
    expect(description()).toHaveValue('Added before the retry')
    net.saveLorebookDraft.mockResolvedValue({...next,description:'Added before the retry'})
    fireEvent.click(screen.getByRole('button',{name:SAVE}))
    await waitFor(() => expect(net.saveLorebookDraft).toHaveBeenCalledWith(next.id,
        expect.objectContaining({description:'Added before the retry'}),next.writeStamp))
})

it('reopens the same unsaved proposal with the exact local draft version, not a chat snapshot', async () => {
    initialBook = null
    const unbound = {...chat,lorebook_id:null}
    net.listAssistantConversations.mockResolvedValue({conversations:[unbound]})
    net.getAssistantConversation.mockResolvedValue({conversation:unbound,messages:[],target:null,target_cas:null})
    net.streamAssistantMessage.mockImplementation(async (_id, body, emit, {requestId}) => {
        net.listLorebookProposals.mockResolvedValue([{...proposal, request_id:requestId,book_id:null,base_stamp:null,
            draft_key:body.draft_key,draft_version:body.draft_version}])
        emit({type:'final', ...assistantTurnFixture('lorebook',requestId,{conversation:unbound,target:null,applied_actions:[]})})
    })
    const first = open()
    fireEvent.change(name(),{target:{value:'My local book'}})
    fireEvent.click(screen.getByRole('button',{name:/Open lorebook assistant/}))
    await waitFor(() => expect(screen.getByRole('button',{name:'Conversations'})).toBeEnabled())
    expect(screen.queryByRole('switch', { name: /Propose changes/ })).toBeNull()
    fireEvent.change(screen.getByPlaceholderText('Write a message…'),{target:{value:'Rename it'}})
    fireEvent.click(screen.getByRole('button',{name:'Send message'}))
    await screen.findByRole('button',{name:/Review name/})
    first.unmount()
    editorHash = `#/lorebook?assistant=${chat.conversation_id}`
    open()
    fireEvent.click(await screen.findByRole('button',{name:/Review name/}))
    expect(name()).toHaveValue('My local book')
    expect(screen.getByRole('button',{name:'Apply reviewed changes'})).toBeEnabled()
    typeDescription('A different draft version')
    expect(screen.getByRole('button',{name:'Apply reviewed changes'})).toBeDisabled()
    expect(net.applyLorebookProposal).not.toHaveBeenCalled()
})

it('merges typing during the first proposal Apply into the created book, then saves with its stamp', async () => {
    initialBook = null
    const unbound = {...chat,lorebook_id:null}
    net.listAssistantConversations.mockResolvedValue({conversations:[unbound]})
    net.getAssistantConversation.mockResolvedValue({conversation:unbound,messages:[],target:null,target_cas:null})
    net.streamAssistantMessage.mockImplementation(async (_id, body, emit, {requestId}) => {
        net.listLorebookProposals.mockResolvedValue([{...proposal, request_id:requestId,book_id:null,base_stamp:null,
            draft_key:body.draft_key,draft_version:body.draft_version}])
        emit({type:'final', ...assistantTurnFixture('lorebook',requestId,{conversation:unbound,target:null,applied_actions:[]})})
    })
    let finish!: (value:unknown) => void
    net.applyLorebookProposal.mockImplementation(() => new Promise(resolve => {finish = resolve}))
    const head = {...next,description:null}
    net.getLorebookDraft.mockResolvedValue(head)
    open()
    fireEvent.change(name(),{target:{value:book.name}})
    fireEvent.click(screen.getByRole('button',{name:/Open lorebook assistant/}))
    await waitFor(() => expect(screen.getByRole('button',{name:'Conversations'})).toBeEnabled())
    expect(screen.queryByRole('switch', { name: /Propose changes/ })).toBeNull()
    fireEvent.change(screen.getByPlaceholderText('Write a message…'),{target:{value:'Rename it'}})
    fireEvent.click(screen.getByRole('button',{name:'Send message'}))
    fireEvent.click(await screen.findByRole('button',{name:/Review name/}))
    fireEvent.click(screen.getByRole('button',{name:'Apply reviewed changes'}))
    typeDescription('Keep this during Apply')
    expect(screen.getByRole('button',{name:SAVE})).toBeDisabled()
    net.getAssistantConversation.mockResolvedValue({conversation:chat,messages:[],target:head,target_cas:null})
    await act(async () => finish({book_id:head.id,write_stamp:head.writeStamp,review_hash:proposal.review_hash}))
    fireEvent.click(await screen.findByRole('button',{name:'Keep non-conflicting edits in draft'}))
    expect(name()).toHaveValue(head.name)
    expect(description()).toHaveValue('Keep this during Apply')
    net.saveLorebookDraft.mockResolvedValue({...head,description:'Keep this during Apply'})
    fireEvent.click(screen.getByRole('button',{name:SAVE}))
    await waitFor(() => expect(net.saveLorebookDraft).toHaveBeenCalledWith(head.id,
        expect.objectContaining({name:head.name,description:'Keep this during Apply'}),head.writeStamp))
    expect(net.createLorebook).not.toHaveBeenCalled()
})

it('retries only the current-book read when Apply was confirmed and preserves intervening typing', async () => {
    net.listLorebookProposals.mockResolvedValue([proposal])
    net.applyLorebookProposal.mockResolvedValue({book_id:book.id,write_stamp:next.writeStamp,review_hash:proposal.review_hash})
    net.getLorebookDraft.mockRejectedValueOnce(new Error('Offline'))
    open()
    fireEvent.click(screen.getByRole('button',{name:/Open lorebook assistant/}))
    fireEvent.click(await screen.findByRole('button',{name:/Review name/}))
    fireEvent.click(screen.getByRole('button',{name:'Apply reviewed changes'}))
    expect(await screen.findByRole('alert')).toHaveTextContent('The changes were applied')
    typeDescription('Local work after Apply')
    fireEvent.click(screen.getByRole('button',{name:'Load saved book'}))
    await waitFor(() => expect(screen.queryByRole('dialog',{name:'Applied lorebook changes'})).toBeNull())
    expect(net.applyLorebookProposal).toHaveBeenCalledTimes(1)
    expect(net.getLorebookDraft).toHaveBeenCalledTimes(2)
    expect(description()).toHaveValue('Local work after Apply')
})

it('requires an explicit deletion confirmation and shows a read-only receipt afterwards', async () => {
    const removal: LorebookProposal = {...proposal, changes:[{op:'delete',id:'entry-2',title:'Harbor guild',
        before:{title:'Harbor guild',keys:['guild']},after:null}]}
    net.listLorebookProposals.mockResolvedValue([removal])
    net.applyLorebookProposal.mockResolvedValue({book_id:book.id,write_stamp:next.writeStamp,review_hash:removal.review_hash})
    open()
    fireEvent.click(screen.getByRole('button',{name:/Open lorebook assistant/}))
    fireEvent.click(await screen.findByRole('button',{name:/Review Harbor guild/}))
    expect(screen.getByText('Keys')).toBeVisible()
    expect(screen.getByText('guild')).toBeVisible()
    expect(screen.getByText('Not set')).toBeVisible()
    expect(screen.getByText('Technical details').closest('details')).not.toHaveAttribute('open')
    const apply = screen.getByRole('button',{name:'Apply reviewed changes'})
    expect(apply).toBeDisabled()
    fireEvent.click(screen.getByRole('switch',{name:'Confirm the listed entry deletions'}))
    fireEvent.click(apply)
    fireEvent.click(await screen.findByRole('button',{name:/Applied: Harbor guild/}))
    expect(net.applyLorebookProposal).toHaveBeenCalledWith(chat.conversation_id,removal,true)
    expect(screen.getByRole('dialog',{name:'Applied lorebook changes'})).toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Apply reviewed changes'})).not.toBeInTheDocument()
})

it('recovers a first save by the same draft key without replacing local text or creating a second book', async () => {
    initialBook = null
    net.createLorebook.mockRejectedValue(new ApiError(409,'Already created.',{code:'LOREBOOK_DRAFT_ALREADY_CREATED'}))
    net.getLorebookByDraft.mockResolvedValue(next)
    open()
    fireEvent.change(name(),{target:{value:'My draft'}})
    fireEvent.click(screen.getByRole('button',{name:SAVE}))
    await screen.findByRole('dialog',{name:'Compare latest saved version'})
    expect(net.getLorebookByDraft).toHaveBeenCalledWith(net.createLorebook.mock.calls[0][1])
    expect(name()).toHaveValue('My draft')
    // This head differs from the body we tried to create. Identity alone
    // doesn't prove that body ever committed, so it isn't a safe merge base.
    expect(screen.queryByRole('button',{name:'Keep non-conflicting edits in draft'})).toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'Replace local draft with saved book'}))
    expect(name()).toHaveValue(next.name)
    expect(net.createLorebook).toHaveBeenCalledTimes(1)
})

it('does not hand a late Apply result to a different signed-in author', async () => {
    let finish!: (v: unknown) => void
    net.applyLorebookProposal.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    net.listLorebookProposals.mockResolvedValue([proposal])
    open()
    fireEvent.click(screen.getByRole('button',{name:/Open lorebook assistant/}))
    fireEvent.click(await screen.findByRole('button',{name:/Review name/}))
    fireEvent.click(screen.getByRole('button',{name:'Apply reviewed changes'}))
    await waitFor(() => expect(net.applyLorebookProposal).toHaveBeenCalled())
    await act(async () => {
        authSession.authenticate('another author','different session')
        finish({book_id:book.id,write_stamp:next.writeStamp,review_hash:proposal.review_hash})
    })
    expect(net.getLorebookDraft).not.toHaveBeenCalled()
    expect(name()).toHaveValue(book.name)
})

it('restores unsaved text for an existing book without leaking it into another one', () => {
    const first = open()
    typeDescription('Unsaved lighthouse')
    first.unmount()
    initialBook = { ...book, id: 'other' }
    const second = open()
    expect(description()).toHaveValue(book.description)
    second.unmount()
    initialBook = book
    open()
    expect(description()).toHaveValue('Unsaved lighthouse')
    expect(net.saveLorebookDraft).not.toHaveBeenCalled()
})

it('verifies a subset before accepting it and leaves unselected deletions untouched', async () => {
    const two = { ...proposal, changes: [...proposal.changes, {op:'delete' as const,id:'entry-2',title:'Guild',
        before:{title:'Guild',keys:['guild']},after:null}] }
    const selected = { operation_ids: [0], selection_hash: 'b'.repeat(64) }
    net.listLorebookProposals.mockResolvedValue([two])
    net.reviewLoreSelection.mockResolvedValue(selected)
    net.applyLorebookProposal.mockResolvedValue({book_id:book.id,write_stamp:next.writeStamp,review_hash:two.review_hash,...selected})
    open()
    fireEvent.click(screen.getByRole('button',{name:/Open lorebook assistant/}))
    fireEvent.click(await screen.findByRole('button',{name:/Review .*changes/i}))
    fireEvent.click(screen.getByRole('switch',{name:/Choose changes · 2/}))
    fireEvent.click(screen.getByRole('button',{name:'Review selection'}))
    const apply = await screen.findByRole('button',{name:'Apply reviewed changes'})
    expect(net.reviewLoreSelection).toHaveBeenCalledWith(expect.any(Number),two,[0])
    expect(net.applyLorebookProposal).not.toHaveBeenCalled()
    expect(screen.queryByText('Guild')).not.toBeInTheDocument()
    fireEvent.click(apply)
    await waitFor(() => expect(net.applyLorebookProposal).toHaveBeenCalledWith(expect.any(Number),two,false,selected))
})
