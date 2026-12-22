/** The copilot as an author uses it, in the editor of a world that is not saved. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scriptedCardChat } from '@/test/assistantFixtures'
import { openCardRequest } from '@/test/openCardFixture'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, type WorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'

const mocks = vi.hoisted(() => ({
    workspace: null as unknown as WorkspaceTestState,
    withWorkspace: vi.fn(),
    openLoginModal: vi.fn(),
    setPage: vi.fn(),
    createAssistantConversation: vi.fn(),
    listAssistantConversations: vi.fn(),
    getAssistantConversation: vi.fn(),
    streamAssistantMessage: vi.fn(),
    writeOpenCard: vi.fn(),
    createWorld: vi.fn(),
    isAuthenticated: true,
    userHash: null as string | null,
    library: {} as Record<string, unknown[]>,
}))

vi.mock('@/app/hooks', () => ({
    useNavigation: () => ({ setPage: mocks.setPage, goBack: vi.fn(), cardEdit: null, currentHash: '', replaceHash: vi.fn(), registerNavigationInterceptor: () => () => {} }),
    useData: () => ({ editingWorld: null, setEditingWorld: vi.fn(), loadData: vi.fn(), ...mocks.library }),
    useAuth: () => ({ isAuthenticated: mocks.isAuthenticated, openLoginModal: mocks.openLoginModal, userHash: mocks.userHash }),
    useBackgroundTasks: () => ({ tasks: [], registerThemeSongJob: vi.fn() }),
}))
vi.mock('@/app/hooks/useWorkspace', () => ({ useWorkspace: () => mocks.workspace.value() }))
vi.mock('@/features/library/creationOrigin', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/features/library/creationOrigin')>()),
    useCreationOrigin: () => ({
        origin: { workspaceId: TEST_WORKSPACE_ID, collectionId: null, returnTo: null }, isCaptured: false,
        capture: vi.fn(), clear: vi.fn(), registerReturnHandler: vi.fn(), returnToLibrary: () => false,
    }),
}))
vi.mock('@/infrastructure/api', () => ({
    ApiError: class ApiError extends Error {
        status: number
        constructor(status = 0, message = 'error') { super(message); this.status = status }
        get isTransient() { return this.status === 0 || this.status >= 500 }
    },
    NOTIFICATIONS_CHANGED_EVENT: 'notifications:changed',
    resolveMediaUrl: (url?: string | null) => url ?? undefined,
    isProtectedMediaUrl: () => false,
    isWorkspaceApiError: () => false,
    apiService: {
        withWorkspace: mocks.withWorkspace,
        createAssistantConversation: mocks.createAssistantConversation,
        listAssistantConversations: mocks.listAssistantConversations,
        getAssistantConversation: mocks.getAssistantConversation,
        streamAssistantMessage: mocks.streamAssistantMessage,
        writeOpenCard: mocks.writeOpenCard,
        createWorld: mocks.createWorld,
        listThemeSongs: vi.fn().mockResolvedValue({ items: [] }),
        getImageProfiles: vi.fn(async () => ({ items: [], system_default_profile_id: null, user_default_profile_id: null, effective_default_profile_id: null })),
    },
}))

import { ApiError, apiService } from '@/infrastructure/api'
import { WorldCreator } from './WorldCreator'

const DESCRIPTION = 'A valley of forges where every forged thing remembers the last oath sworn before it.'
const CONFLICT = 'Every night another forge goes out, and nobody knows who puts them out.'
const category = (name: string, ...attributes: Record<string, string>[]) => ({ name, description: '', attributes })
const conflict = (after: string, before: unknown = null) => ({ field: 'category', before, after: [category('Conflict', { 'Active Conflict': after })] })

let server: ReturnType<typeof scriptedCardChat>

const nameBox = () => screen.getByRole('textbox', { name: /^name/i })
const descriptionBox = () => screen.getByRole('textbox', { name: /^description/i })
const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } })
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
/** A button that waits for the copilot to finish what it is doing. */
async function pressWhenFree(find: () => HTMLElement) {
    await waitFor(() => expect(find()).toBeEnabled())
    fireEvent.click(find())
}
/** The version that waits in a field, as it would read: without the words it takes out. */
function proposed() {
    const block = screen.getByRole('group', { name: /a suggestion from the copilot/i }).cloneNode(true) as HTMLElement
    block.querySelectorAll('del').forEach((words) => words.remove())
    return block.querySelectorAll('p')[1].textContent?.replace(/\s+/g, ' ').trim()
}
/** The panel moves with the editor (from the entry to the form), so it is looked up each time. */
const panel = () => within(screen.getByRole('dialog', { name: 'Copilot' }))
const openRow = (name: string) => {
    const header = screen.getByRole('button', { name })
    if (header.getAttribute('aria-expanded') !== 'true') fireEvent.click(header)
}

/** The editor of a new world with its essentials written, and nothing else. */
function openEditor() {
    const view = render(<WorldCreator />)
    press(/^start blank$/i)
    type(nameBox(), 'Forge Valley')
    type(descriptionBox(), DESCRIPTION)
    return view
}
async function openChat() {
    press(/open the copilot/i)
    await waitFor(() => expect(panel().getAllByRole('button', { name: /^(Review|Write the whole card)$/ })[0]).toBeEnabled())
    return panel()
}
function say(chat: ReturnType<typeof within>, text: string) {
    type(chat.getByRole('textbox'), text)
    fireEvent.click(chat.getByRole('button', { name: /send message/i }))
}
/** A promise the test settles when it wants the answer to arrive. */
function gate() {
    let open!: () => void
    const promise = new Promise<void>((resolve) => { open = resolve })
    return { promise, open: () => act(async () => open()) }
}

beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    mocks.isAuthenticated = true
    mocks.userHash = null
    mocks.library = {}
    mocks.withWorkspace.mockImplementation((workspaceId: string) => Object.assign(Object.create(apiService), { workspaceScope: { workspaceId, initialCollectionIds: [] } }))
    mocks.workspace = createWorkspaceTestState({ api: mocks.withWorkspace(TEST_WORKSPACE_ID) })
    mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    mocks.createAssistantConversation.mockResolvedValue({
        conversation: { conversation_id: 2, kind: 'card', card_type: 'world', card_id: null, title: 'Forge Valley' }, messages: [], target: null, target_cas: null,
    })
    server = scriptedCardChat(mocks.streamAssistantMessage)
})
afterEach(() => sessionStorage.clear())

describe('what the copilot reads beside the world', () => {
    const MARA = { id: 'mara', name: 'Mara', role: 'character', race: 'Human', description: 'A smith.', triggers: [], category: [] }
    const elsewhere = { ...MARA, id: 'other', name: 'Someone else', organization: { workspace_id: 'another-workspace', collection_ids: [] } }
    const picker = () => within(screen.getByRole('dialog', { name: 'What else should I read?' }))

    beforeEach(() => {
        mocks.library = {
            characters: [{ ...MARA, organization: { workspace_id: TEST_WORKSPACE_ID, collection_ids: [] } }, elsewhere],
            items: [{ id: 'bell', name: 'The Cold Bell', type: 'Relic', description: '', triggers: [] }],
        }
    })

    async function choose(...names: string[]) {
        fireEvent.click(panel().getByRole('button', { name: /^(Read other cards…|Change what the copilot also reads)$/ }))
        names.forEach((name) => fireEvent.click(picker().getByRole('button', { name: new RegExp(name) })))
        fireEvent.click(picker().getByRole('button', { name: 'Use selection' }))
    }

    it('reads what the author chose with every request, until they take it out', async () => {
        server.reply('It agrees with Mara.')
        server.reply('Without her.')
        openEditor()
        const chat = await openChat()
        fireEvent.click(chat.getByRole('button', { name: 'Read other cards…' }))
        // Only what is in the same workspace can be read.
        expect(picker().queryByText('Someone else')).toBeNull()
        fireEvent.click(picker().getByRole('button', { name: 'Cancel' }))
        await choose('Mara', 'The Cold Bell')

        fireEvent.click(panel().getByRole('button', { name: 'Review' }))
        await pressWhenFree(() => panel().getByRole('button', { name: 'Review in depth' }))
        await panel().findByText('It agrees with Mara.')
        expect(server.asked[0].sources).toEqual([
            { kind: 'card', card_type: 'character', card_id: 'mara' }, { kind: 'card', card_type: 'item', card_id: 'bell' },
        ])

        await pressWhenFree(() => panel().getByRole('button', { name: 'Stop reading “Mara”' }))
        await pressWhenFree(() => panel().getByRole('button', { name: 'Stop reading “The Cold Bell”' }))
        say(panel(), 'And on its own?')
        await panel().findByText('Without her.')
        expect(server.asked[1]).not.toHaveProperty('sources')
    })

    it('reads it too when it writes the whole card', async () => {
        openCardRequest(mocks.writeOpenCard, {})
        render(<WorldCreator />)
        press(/^start blank$/i)
        await openChat()
        await choose('Mara')
        fireEvent.click(panel().getByRole('button', { name: 'Write the whole card' }))
        say(panel(), 'A valley of forges')
        await waitFor(() => expect(mocks.writeOpenCard).toHaveBeenCalled())
        expect(mocks.writeOpenCard.mock.calls[0][2]).toMatchObject({ sources: [{ kind: 'card', card_type: 'character', card_id: 'mara' }] })
    })

    it('says what to do when one of them is gone', async () => {
        mocks.streamAssistantMessage.mockRejectedValueOnce(Object.assign(new ApiError(404, 'ASSISTANT_CONTENT_NOT_FOUND'), { code: 'ASSISTANT_CONTENT_NOT_FOUND' }))
        openEditor()
        await openChat()
        await choose('Mara')
        say(panel(), 'Does it agree with Mara?')
        expect(await panel().findByText(/Take it out of what I also read and try again/)).toBeInTheDocument()
    })
})

describe('the copilot in a field', () => {
    it('writes an empty field from its own button, says so and takes it back', async () => {
        server.reply('I wrote a conflict.', { changes: [conflict(CONFLICT)] })
        openEditor()
        openRow('Pressure')
        press('Suggest: Active conflict')

        await waitFor(() => expect(screen.getByLabelText('Active conflict')).toHaveValue(CONFLICT))
        expect(server.asked[0]).toMatchObject({
            apply: 'propose', message: 'Write “Active conflict”.', ask: { kind: 'write', places: [{ category: 'Conflict', attribute: 'Active Conflict' }] },
            current: { name: 'Forge Valley', description: DESCRIPTION },
        })
        expect(screen.getByText('Written with AI')).toBeInTheDocument()
        expect(mocks.createWorld).not.toHaveBeenCalled()

        await pressWhenFree(() => screen.getByRole('button', { name: 'Undo: Active conflict' }))
        expect(screen.getByLabelText('Active conflict')).toHaveValue('')
        expect(screen.queryByText('Written with AI')).toBeNull()
    })

    it('stops being the copilot’s once the author changes it', async () => {
        server.reply('Done.', { changes: [conflict(CONFLICT)] })
        openEditor()
        openRow('Pressure')
        press('Suggest: Active conflict')
        await screen.findByText('Written with AI')
        type(screen.getByLabelText('Active conflict'), `${CONFLICT} Somebody does.`)
        expect(screen.queryByText('Written with AI')).toBeNull()
        expect(screen.queryByRole('button', { name: 'Undo: Active conflict' })).toBeNull()
    })

    it('keeps the author’s text until they accept another version, and never offers the same one twice', async () => {
        server.reply('Shorter.', { changes: [{ field: 'description', before: DESCRIPTION, after: 'A valley of forges that remember oaths.' }] })
        server.reply('Another.', { changes: [{ field: 'description', before: DESCRIPTION, after: 'Forges that remember every oath.' }] })
        openEditor()
        press('Improve: Description')
        fireEvent.click(screen.getByRole('button', { name: 'Shorter' }))

        await screen.findByRole('group', { name: /a suggestion from the copilot/i })
        expect(proposed()).toBe('A valley of forges that remember oaths.')
        press('Create World')
        await waitFor(() => expect(mocks.createWorld).toHaveBeenCalledWith(expect.objectContaining({ description: DESCRIPTION })))

        await pressWhenFree(() => screen.getByRole('button', { name: 'Another version' }))
        await waitFor(() => expect(proposed()).toBe('Forges that remember every oath.'))
        expect(server.asked[1]).toMatchObject({ ask: { kind: 'write', places: [{ field: 'description', rejected: 'A valley of forges that remember oaths.' }] } })
        await pressWhenFree(() => screen.getByRole('button', { name: 'Accept' }))
        expect(descriptionBox()).toHaveValue('Forges that remember every oath.')
        expect(descriptionBox()).toHaveFocus()
    })

    it('leaves the text alone when the author turns a version down', async () => {
        server.reply('Shorter.', { changes: [{ field: 'description', before: DESCRIPTION, after: 'Forges.' }] })
        openEditor()
        press('Improve: Description')
        fireEvent.click(screen.getByRole('button', { name: 'Shorter' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Discard' }))
        expect(descriptionBox()).toHaveValue(DESCRIPTION)
        expect(screen.queryByRole('group', { name: /a suggestion from the copilot/i })).toBeNull()
    })

    it('never writes over what the author typed while it was answering', async () => {
        const answer = gate()
        server.reply('Done.', { changes: [conflict(CONFLICT)], until: answer.promise })
        openEditor()
        openRow('Pressure')
        press('Suggest: Active conflict')
        await waitFor(() => expect(server.asked).toHaveLength(1))
        type(screen.getByLabelText('Active conflict'), 'The river is drying up.')
        await answer.open()

        expect(screen.getByLabelText('Active conflict')).toHaveValue('The river is drying up.')
        const pending = within(await screen.findByRole('group', { name: /a suggestion from the copilot/i }))
        await pressWhenFree(() => pending.getByRole('button', { name: 'Accept' }))
        expect(screen.getByLabelText('Active conflict')).toHaveValue(CONFLICT)
    })

    it('says so when the reply has nothing for the field', async () => {
        server.reply('I would need to know more about the valley.')
        openEditor()
        openRow('Pressure')
        press('Suggest: Active conflict')
        expect(await screen.findByText('I have nothing for “Active conflict”. My answer is in the copilot.')).toBeInTheDocument()
        expect(screen.getByLabelText('Active conflict')).toHaveValue('')
    })

    it('asks for an account before it asks a model', () => {
        mocks.isAuthenticated = false
        openEditor()
        openRow('Pressure')
        press('Suggest: Active conflict')
        expect(mocks.openLoginModal).toHaveBeenCalledOnce()
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
    })
})

describe('a turn of the chat', () => {
    it('takes back only what the author has not touched since', async () => {
        server.reply('Made it older.', { changes: [
            { field: 'description', before: DESCRIPTION, after: 'A valley older than its forges.' },
            conflict(CONFLICT),
        ] })
        openEditor()
        const chat = await openChat()
        say(chat, 'Make it older')
        expect(await chat.findByText('It is in the form, not saved.', { exact: false })).toBeInTheDocument()
        type(descriptionBox(), 'A valley older than its forges, and colder.')

        await pressWhenFree(() => chat.getByRole('button', { name: 'Undo' }))
        expect(descriptionBox()).toHaveValue('A valley older than its forges, and colder.')
        expect(screen.getByLabelText('Active conflict')).toHaveValue('')
        expect(chat.getByText('Undone, except for “Description”: you changed it afterwards.')).toBeInTheDocument()
    })

    it('shows what it changed, before and after', async () => {
        server.reply('Shorter.', { changes: [{ field: 'description', before: DESCRIPTION, after: 'Forges that remember.' }] })
        openEditor()
        const chat = await openChat()
        say(chat, 'Shorten the description')
        await chat.findByText('Shorter.')
        await pressWhenFree(() => chat.getByRole('button', { name: 'See changes' }))
        const changes = within(screen.getByRole('dialog', { name: 'Changes in this turn' }))
        expect(changes.getByText(DESCRIPTION)).toBeInTheDocument()
        expect(changes.getByText('Forges that remember.')).toBeInTheDocument()
        fireEvent.click(changes.getByRole('button', { name: 'Undo this turn' }))
        expect(descriptionBox()).toHaveValue(DESCRIPTION)
    })

    it('fills what is missing in one turn, and asks for nothing that is already written', async () => {
        server.reply('Filled.', { changes: [{ field: 'category', before: null, after: [
            category('Conflict', { 'Active Conflict': CONFLICT }), category('Scenes', { 'Things to Do': 'Swear an oath.' }),
        ] }] })
        openEditor()
        const chat = await openChat()
        fireEvent.click(chat.getByRole('button', { name: 'Fill in what is missing' }))
        await waitFor(() => expect(screen.getByLabelText('Active conflict')).toHaveValue(CONFLICT))
        expect(screen.getByLabelText('Things to do')).toHaveValue('Swear an oath.')
        expect((server.asked[0].ask as { places: unknown[] }).places).toEqual([
            { category: 'Conflict', attribute: 'Active Conflict' }, { category: 'Factions', attribute: 'Ruling Power' },
            { category: 'Scenes', attribute: 'Things to Do' }, { category: 'Sensory', attribute: 'Sights' },
        ])
        expect(chat.getByText('I filled in 2 empty fields', { exact: false })).toBeInTheDocument()
    })

    it('offers categories to choose from: none goes in by itself, and one the author changed is not taken out', async () => {
        server.reply('Two that would help.', { changes: [{ field: 'category', before: null, after: [
            category('Oaths', { 'What they cost': 'A year of silence.' }), category('Tolls', { 'Who collects': 'The bridge wardens.' }),
        ] }] })
        openEditor()
        const chat = await openChat()
        fireEvent.click(chat.getByRole('button', { name: 'Suggest categories' }))
        await chat.findByRole('button', { name: 'Add: Oaths' })
        expect(screen.queryByRole('button', { name: 'Oaths' })).toBeNull()

        fireEvent.click(chat.getByRole('button', { name: 'Add: Oaths' }))
        expect(screen.getByDisplayValue('A year of silence.')).toBeInTheDocument()
        fireEvent.click(chat.getByRole('button', { name: 'Remove: Oaths' }))
        expect(screen.queryByDisplayValue('A year of silence.')).toBeNull()

        fireEvent.click(chat.getByRole('button', { name: 'Add: Tolls' }))
        type(screen.getByDisplayValue('The bridge wardens.'), 'Nobody, any more.')
        expect(chat.queryByRole('button', { name: 'Remove: Tolls' })).toBeNull()
        expect(chat.getByRole('button', { name: 'Open: Tolls' })).toBeInTheDocument()
    })

    it('settles the findings of a deep review one by one', async () => {
        server.reply('Two things.', { args: { review: [
            { category: 'Conflict', attribute: 'Active Conflict', note: 'Nothing is at stake yet.', value: CONFLICT },
            { field: 'description', note: 'It does not say who lives there.' },
            { category: 'Lore', note: 'This category repeats the description.' },
        ] } })
        server.reply('Sharper.', { changes: [{ field: 'description', before: DESCRIPTION, after: 'A valley of smiths.' }] })
        openEditor()
        const chat = await openChat()
        fireEvent.click(chat.getByRole('button', { name: 'Review' }))
        fireEvent.click(chat.getByRole('button', { name: 'Review in depth' }))
        const finding = async (text: string) => within((await chat.findByText(text)).closest('li')!)

        fireEvent.click((await finding('Nothing is at stake yet.')).getByRole('button'))
        expect(screen.getByLabelText('Active conflict')).toHaveValue(CONFLICT)
        expect((await finding('Nothing is at stake yet.')).queryByRole('button')).toBeNull()
        // One about a whole category only reads.
        expect((await finding('This category repeats the description.')).queryByRole('button')).toBeNull()

        fireEvent.click((await finding('It does not say who lives there.')).getByRole('button'))
        expect(await screen.findByRole('group', { name: /a suggestion from the copilot/i })).toHaveTextContent('smiths')
        expect(server.asked[1]).toMatchObject({ message: 'Fix “Description”: It does not say who lives there.' })
    })

    it('answers with one tap when the reply offers answers', async () => {
        server.reply('Colder or older?', { args: { quick_replies: ['Colder', 'Older'] } })
        server.reply('Colder it is.')
        openEditor()
        const chat = await openChat()
        say(chat, 'Change its mood')
        fireEvent.click(await chat.findByRole('button', { name: 'Colder' }))
        expect(await chat.findByText('Colder it is.')).toBeInTheDocument()
        expect(server.asked[1]).toMatchObject({ message: 'Colder' })
        // Answers to a message that is no longer the last one are gone.
        await waitFor(() => expect(chat.queryByRole('button', { name: 'Older' })).toBeNull())
    })
})

describe('the interview', () => {
    it('puts the author’s own words in the form, unmarked, and stops where the questions end', async () => {
        server.reply('A council of smiths.\nThe oldest fire.\nNobody, and that is the problem.')
        openEditor()
        const chat = await openChat()
        fireEvent.click(chat.getByRole('button', { name: 'Interview me' }))
        expect(chat.getByText('What is happening in Forge Valley right now that cannot wait?')).toBeInTheDocument()
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()

        say(chat, 'The forges are going out.')
        expect(screen.getByLabelText('Active conflict')).toHaveValue('The forges are going out.')
        expect(screen.queryByText('Written with AI')).toBeNull()

        // Ideas come from the model, and the chosen one is what the author says.
        expect(chat.getByText('Who is in charge?')).toBeInTheDocument()
        fireEvent.click(chat.getByRole('button', { name: 'Give me ideas' }))
        fireEvent.click(await chat.findByRole('button', { name: 'The oldest fire.' }))
        expect(server.asked[0]).toMatchObject({ ask: { kind: 'ideas', places: [{ category: 'Factions', attribute: 'Ruling Power' }] } })
        openRow('Powers')
        expect(screen.getByLabelText('Ruling power')).toHaveValue('The oldest fire.')

        fireEvent.click(chat.getByRole('button', { name: 'Skip' }))
        expect(chat.getByText('That is enough to play with.', { exact: false })).toHaveTextContent('“Pressure” and “Powers”')
    })

    it('takes the author to the field they would rather write in', async () => {
        openEditor()
        const chat = await openChat()
        fireEvent.click(chat.getByRole('button', { name: 'Interview me' }))
        fireEvent.click(chat.getByRole('button', { name: 'Something else…' }))
        // On a phone the copilot takes the whole screen: it gives way to the field.
        expect(screen.getByLabelText('Active conflict')).toHaveFocus()
        expect(screen.queryByRole('dialog', { name: 'Copilot' })).toBeNull()
        expect((await openChat()).getByText('Write it in the field “Active conflict” and we go on whenever you like.')).toBeInTheDocument()
    })
})

describe('a whole card', () => {
    const CARD = { name: 'Forge Valley', type: 'Dark fantasy', description: 'A valley of forges.', triggers: ['forge'] }

    it('asks for an account before writing it, and keeps the idea', async () => {
        mocks.isAuthenticated = false
        render(<WorldCreator />)
        type(screen.getByRole('textbox'), 'A valley of forges')
        press(/write the card/i)
        await waitFor(() => expect(mocks.openLoginModal).toHaveBeenCalled())
        expect(mocks.writeOpenCard).not.toHaveBeenCalled()
        expect(screen.getByRole('textbox')).toHaveValue('A valley of forges')
    })

    it('leaves what it had written when the author stops it, and undoes it whole', async () => {
        const write = openCardRequest(mocks.writeOpenCard, CARD)
        render(<WorldCreator />)
        const chat = await openChat()
        say(chat, 'A valley of forges')
        await waitFor(() => expect(mocks.writeOpenCard).toHaveBeenCalledOnce())
        act(() => write.preview(['name'], 'Forge Valley'))
        await waitFor(() => expect(nameBox()).toHaveValue('Forge Valley'))
        // The form says it is being written, and stops it from there.
        await act(async () => press(/^stop$/i))

        expect(write.options().signal?.aborted).toBe(true)
        expect(nameBox()).toHaveValue('Forge Valley')
        const after = await openChat()
        expect(after.getByText('I wrote part of the card', { exact: false })).toBeInTheDocument()
        // Whatever the request still brings no longer reaches the form.
        await act(async () => write.finish())
        expect(descriptionBox()).toHaveValue('')
        fireEvent.click(after.getByRole('button', { name: 'Undo' }))
        expect(nameBox()).toHaveValue('')
    })

    it('tries again with the same request when it did not answer', async () => {
        const write = openCardRequest(mocks.writeOpenCard, CARD)
        render(<WorldCreator />)
        const chat = await openChat()
        say(chat, 'A valley of forges')
        await waitFor(() => expect(mocks.writeOpenCard).toHaveBeenCalledOnce())
        const first = write.options()
        await act(async () => write.fail(new ApiError(0, 'offline')))

        fireEvent.click((await openChat()).getByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(mocks.writeOpenCard).toHaveBeenCalledTimes(2))
        expect(write.options()).toMatchObject({ requestId: first.requestId, idempotencyKey: first.idempotencyKey })
        await act(async () => write.finish())
        expect(descriptionBox()).toHaveValue('A valley of forges.')
    })

    it('ends with the creator: a late card goes nowhere', async () => {
        const write = openCardRequest(mocks.writeOpenCard, CARD)
        const view = render(<WorldCreator />)
        type(screen.getByRole('textbox'), 'A valley of forges')
        press(/write the card/i)
        await waitFor(() => expect(mocks.writeOpenCard).toHaveBeenCalledOnce())
        view.unmount()
        expect(write.options().signal?.aborted).toBe(true)
        await act(async () => write.finish())
        expect(mocks.setPage).not.toHaveBeenCalled()
        expect(mocks.createWorld).not.toHaveBeenCalled()
    })
})

describe('what stays after a reload', () => {
    it('brings back the marks, the receipts and the conversation of a card that is not saved', async () => {
        mocks.userHash = 'author-1'
        server.reply('I wrote a conflict.', { changes: [conflict(CONFLICT)] })
        const view = openEditor()
        openRow('Pressure')
        press('Suggest: Active conflict')
        await screen.findByText('Written with AI')
        // The tab keeps its copy right after the mark is on screen.
        await act(async () => {})

        const kept = Object.entries(sessionStorage) as [string, string][]
        view.unmount()
        for (const [key, value] of kept) sessionStorage.setItem(key, value)
        mocks.getAssistantConversation.mockResolvedValue({
            conversation: { conversation_id: 2, kind: 'card', card_type: 'world', card_id: null, title: 'Forge Valley' }, messages: server.messages, target: null, target_cas: null,
        })
        render(<WorldCreator />)
        openRow('Pressure')
        expect(screen.getByLabelText('Active conflict')).toHaveValue(CONFLICT)
        expect(screen.getByText('Written with AI')).toBeInTheDocument()
        const chat = await openChat()
        expect(await chat.findByText('I wrote a conflict.')).toBeInTheDocument()
        fireEvent.click(chat.getByRole('button', { name: 'Undo' }))
        expect(screen.getByLabelText('Active conflict')).toHaveValue('')
    })

    it('offers what a past conversation proposed, for the author to bring to this form', async () => {
        server.reply('A conflict for it.', { changes: [conflict(CONFLICT)] })
        const past = openEditor()
        openRow('Pressure')
        press('Suggest: Active conflict')
        await screen.findByText('Written with AI')
        past.unmount()

        mocks.listAssistantConversations.mockResolvedValue({ conversations: [{ conversation_id: 2, kind: 'card', card_type: 'world', card_id: null, title: 'Forge Valley' }] })
        mocks.getAssistantConversation.mockResolvedValue({
            conversation: { conversation_id: 2, kind: 'card', card_type: 'world', card_id: null, title: 'Forge Valley' }, messages: server.messages, target: null, target_cas: null,
        })
        openEditor()
        const chat = await openChat()
        fireEvent.click(chat.getByRole('button', { name: 'Conversations' }))
        fireEvent.click(await screen.findByRole('menuitem', { name: /forge valley/i }))
        expect(await chat.findByText('I suggested changes to “Active conflict”.')).toBeInTheDocument()
        expect(screen.queryByDisplayValue(CONFLICT)).toBeNull()
        fireEvent.click(chat.getByRole('button', { name: 'Take to the form' }))
        expect(screen.getByLabelText('Active conflict')).toHaveValue(CONFLICT)
    })
})
