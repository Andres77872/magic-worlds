/** The copilot as an author uses it, beside a lorebook. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { WorkspaceTestProvider, createWorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import type { Lorebook } from '@/shared/types/lorebook.types'
import { memberContext } from '@/test/aiContextServer'
import { assistantConversationFixture, proposedEntry, scriptedLoreChat } from '@/test/assistantFixtures'
import { DEFAULT_LOREBOOK_SETTINGS, normalizeLorebookEntry } from '../lorebookTransforms'

const net = vi.hoisted(() => ({
    listAssistantConversations: vi.fn(), createAssistantConversation: vi.fn(), getAssistantConversation: vi.fn(), bindAssistantConversation: vi.fn(),
    streamAssistantMessage: vi.fn(), listLorebookProposals: vi.fn(), createLorebook: vi.fn(), saveLorebookDraft: vi.fn(), getAiContext: vi.fn(),
}))
vi.mock('@/infrastructure/api', async original => ({
    ...await original<typeof import('@/infrastructure/api')>(),
    apiService: { getAiContext: net.getAiContext, withWorkspace: () => net },
}))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, openLoginModal: vi.fn() }),
    useNavigation: () => ({ setPage: vi.fn(), currentHash: '#/lorebook', replaceHash: vi.fn() }),
    useData: () => ({
        editingLorebook: opened, lorebooks: [...(opened ? [opened] : []), tides], characters, setEditingLorebook: vi.fn(), setLorebooks: vi.fn(),
    }),
}))
vi.mock('@/features/llmProfiles/ModelPicker', () => ({ ModelPicker: () => null }))
vi.mock('./LorebookAttachPanel', () => ({ LorebookAttachPanel: () => <p>Where the book is used</p> }))
vi.mock('./ActivationPreviewPanel', () => ({ ActivationPreviewPanel: () => null }))
import { LorebookStudio } from './LorebookStudio'

const STAMP = 'a'.repeat(64)
const OATH = 'Every forge listens to the last oath sworn before it.'
const book: Lorebook = {
    id: 'book-1', name: 'The valley of embers', description: 'What the forges remember.', tags: [], enabled: true, settings: DEFAULT_LOREBOOK_SETTINGS,
    attachments: [], metadata: {}, writeStamp: STAMP, isDraft: false,
    entries: [
        normalizeLorebookEntry({ id: 'oath', title: 'The Broken Oath', content: OATH, keys: ['oath', 'embers'] }, 'book-1'),
        normalizeLorebookEntry({ id: 'bell', title: 'The Cold Bell', content: '', keys: [] }, 'book-1'),
    ],
}
const GATE = '00000000-0000-4000-8000-00000000000a'
const GUILD = '00000000-0000-4000-8000-00000000000b'
const gateEntry = proposedEntry(GATE, 'The Salt Gate', { entryType: 'place', content: 'It opens only at low tide.', keys: ['salt gate', 'low tide'] })
const guildEntry = proposedEntry(GUILD, 'The Smiths’ Guild', { entryType: 'faction', content: 'It keeps the count of every oath.', keys: ['guild'] })
const update = (id: string, title: string, field: string, before: unknown, after: unknown) => ({ op: 'update' as const, id, title, field, before, after })

const characters = ['Mara', 'Iven'].map((name) => ({ id: name.toLowerCase(), name, role: 'character', race: 'Human', description: 'A smith.', triggers: [] }))

const tides: Lorebook = { ...book, id: 'book-2', name: 'The book of tides' }

let opened: Lorebook | null
let server: ReturnType<typeof scriptedLoreChat>
const conversation = () => assistantConversationFixture('lorebook', { lorebook_id: opened?.id ?? null })

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
/** A button that waits for the copilot to finish what it is doing. */
async function pressWhenFree(find: () => HTMLElement) {
    await waitFor(() => expect(find()).toBeEnabled())
    fireEvent.click(find())
}
const panel = () => within(screen.getByRole('dialog', { name: 'Copilot' }))
const list = () => within(screen.getByRole('region', { name: 'Entries' }))
const row = (title: string) => list().getByRole('button', { name: new RegExp(title) })
const rows = () => list().queryAllByRole('listitem').length
const titleBox = () => screen.getByRole('textbox', { name: 'Title' })
const textBox = () => screen.getByRole('textbox', { name: 'Text the AI receives' })
const chip = (name: string) => panel().getAllByRole('button', { name })[0]

function open() {
    return render(<WorkspaceTestProvider state={createWorkspaceTestState({ api: net })}><LorebookStudio /></WorkspaceTestProvider>)
}
async function openChat() {
    open()
    press(/open the copilot/i)
    await waitFor(() => expect(chip('Suggest entries')).toBeEnabled())
}
function say(text: string) {
    fireEvent.change(panel().getByPlaceholderText(/^(Ask me for entries|Say what the book)/), { target: { value: text } })
    fireEvent.click(panel().getByRole('button', { name: /send message/i }))
}

beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    opened = book
    net.getAiContext.mockResolvedValue(memberContext())
    authSession.authenticate('author', 'fixture')
    setTestFeatureFlags({ lorebooks: true, lorebookResources: false })
    server = scriptedLoreChat(net.streamAssistantMessage, net.listLorebookProposals)
    net.listAssistantConversations.mockResolvedValue({ conversations: [] })
    net.createAssistantConversation.mockImplementation(async () => ({ conversation: conversation(), messages: [], target: null, target_cas: null }))
    net.getAssistantConversation.mockImplementation(async () => ({
        conversation: conversation(), messages: [...server.messages], target: opened,
        target_cas: opened && { revision: '2026-12-01T12:00:00', content_hash: 'd'.repeat(64) },
    }))
})
afterEach(() => authSession.continueSignedOut())

describe('entries the copilot suggests', () => {
    it('reads the book as it is on screen, and nothing goes in until the author adds it', async () => {
        server.reply('Here are two entries.', { changes: [gateEntry, guildEntry] })
        await openChat()
        fireEvent.change(textBox(), { target: { value: 'My own unsaved text.' } })
        fireEvent.click(chip('Suggest entries'))

        const add = await panel().findByRole('button', { name: 'Add: The Salt Gate' })
        expect(server.asked[0]).toMatchObject({ kind: 'lorebook', mode: 'propose', message: 'Suggest entries', write_stamp: STAMP, current: { id: 'book-1' } })
        expect((server.asked[0].current as Lorebook).entries[0]).toMatchObject({ id: 'oath', content: 'My own unsaved text.' })
        expect(panel().getByText('It opens only at low tide.')).toBeInTheDocument()
        expect(panel().getByText('low tide')).toBeInTheDocument()
        expect(rows()).toBe(2)

        fireEvent.click(add)
        // It goes into the draft and opens, so the author reads it where they will edit it.
        expect(rows()).toBe(3)
        expect(titleBox()).toHaveValue('The Salt Gate')
        expect(textBox()).toHaveValue('It opens only at low tide.')
        expect(screen.getByText('Written with AI')).toBeInTheDocument()
        expect(panel().getByText('In the draft')).toBeInTheDocument()
        expect(net.saveLorebookDraft).not.toHaveBeenCalled()

        fireEvent.click(panel().getByRole('button', { name: 'Undo: The Salt Gate' }))
        expect(rows()).toBe(2)
        expect(panel().getByRole('button', { name: 'Add: The Salt Gate' })).toBeInTheDocument()
    })

    it('adds the ones that are left, and an entry the author went on writing is no longer taken back from its card', async () => {
        server.reply('Three entries.', { changes: [gateEntry, guildEntry, proposedEntry('00000000-0000-4000-8000-00000000000c', 'The Tide', { content: 'Twice a day.', keys: ['tide'] })] })
        await openChat()
        fireEvent.click(chip('Suggest entries'))
        fireEvent.click(await panel().findByRole('button', { name: 'Discard: The Smiths’ Guild' }))
        expect(panel().getByText('Discarded.')).toBeInTheDocument()
        press('Add all 2')
        expect(rows()).toBe(4)
        expect(screen.queryByRole('button', { name: /^Add all/ })).toBeNull()

        fireEvent.click(panel().getByRole('button', { name: 'Bring it back: The Smiths’ Guild' }))
        expect(panel().getByRole('button', { name: 'Add: The Smiths’ Guild' })).toBeEnabled()

        fireEvent.change(textBox(), { target: { value: 'It opens when it wants to.' } })
        expect(panel().queryByRole('button', { name: 'Undo: The Salt Gate' })).toBeNull()
        expect(panel().getByRole('button', { name: 'Open: The Salt Gate' })).toBeInTheDocument()
        expect(screen.queryByText('Written with AI')).toBeNull()
    })

    it('takes an entry out only when the author says so, and puts it back where it was', async () => {
        const [oath] = book.entries
        server.reply('The oath repeats the bell.', { changes: [{ op: 'delete', id: 'oath', title: oath.title, before: { ...oath }, after: null }] })
        await openChat()
        say('Is there anything that repeats?')
        const remove = await panel().findByRole('button', { name: 'Remove: The Broken Oath' })
        expect(rows()).toBe(2)
        fireEvent.click(remove)
        expect(rows()).toBe(1)
        expect(panel().getByText('Out of the draft')).toBeInTheDocument()
        fireEvent.click(panel().getByRole('button', { name: 'Undo: The Broken Oath' }))
        expect(list().getAllByRole('listitem')[0]).toHaveTextContent('The Broken Oath')
        expect(textBox()).toHaveValue(OATH)
    })

    it('asks what an empty book is about before it suggests anything', async () => {
        opened = null
        server.reply('Two entries to start.', { changes: [gateEntry, guildEntry] })
        await openChat()
        fireEvent.click(chip('Suggest entries'))
        expect(panel().getByText(/What is the book about/)).toBeInTheDocument()
        expect(server.asked).toEqual([])
        say('A salt town that trades in oaths')
        await panel().findByRole('button', { name: 'Add: The Salt Gate' })
        expect(server.asked[0]).toMatchObject({
            message: 'Suggest entries. The book is about this: A salt town that trades in oaths', draft_key: expect.stringMatching(/^[0-9a-f-]{36}$/), current: null,
        })
    })

    it('starts from what the author’s cards say', async () => {
        server.reply('One entry.', { changes: [gateEntry] })
        open()
        press('New')
        fireEvent.click(screen.getByRole('menuitem', { name: /From a card/ }))
        const picker = () => within(screen.getByRole('dialog', { name: 'Which cards should I start from?' }))
        await waitFor(() => expect(picker().getByRole('button', { name: /Mara/ })).toBeInTheDocument())
        // The book itself is not a card, and there is nothing to suggest from without one.
        expect(picker().queryByText(book.name)).toBeNull()
        expect(picker().getByRole('button', { name: 'Suggest entries' })).toBeDisabled()

        // The question stays in the chat for an author who closes the picker.
        fireEvent.click(picker().getByRole('button', { name: 'Cancel' }))
        expect(panel().getByText('Choose a card and I will suggest entries from what it says.')).toBeInTheDocument()
        await pressWhenFree(() => panel().getByRole('button', { name: 'Choose a card' }))
        fireEvent.click(picker().getByRole('button', { name: /Mara/ }))
        fireEvent.click(picker().getByRole('button', { name: /Iven/ }))
        fireEvent.click(picker().getByRole('button', { name: 'Suggest entries' }))

        await panel().findByRole('button', { name: 'Add: The Salt Gate' })
        expect(server.asked[0]).toMatchObject({
            message: 'Suggest entries from what “Mara” and “Iven” say.',
            sources: ['mara', 'iven'].map((id) => ({ kind: 'card', card_type: 'character', card_id: id })),
        })
        expect(panel().queryByRole('button', { name: 'Choose a card' })).toBeNull()
        // What comes next reads them too, until the author takes them out.
        expect(panel().getByRole('button', { name: 'Stop reading “Mara”' })).toBeInTheDocument()
    })

    it('reads another book beside this one, and keeps it when the author starts from a card', async () => {
        server.reply('They agree.')
        await openChat()
        fireEvent.click(panel().getByRole('button', { name: 'Read other cards…' }))
        const picker = within(screen.getByRole('dialog', { name: 'What else should I read?' }))
        expect(picker.queryByText(book.name)).toBeNull()
        fireEvent.click(picker.getByRole('button', { name: /The book of tides/ }))
        fireEvent.click(picker.getByRole('button', { name: 'Use selection' }))
        say('Do they agree?')
        await panel().findByText('They agree.')
        expect(server.asked[0].sources).toEqual([{ kind: 'lorebook', lorebook_id: 'book-2' }])

        await waitFor(() => expect(chip('Suggest entries')).toBeEnabled())
        press('New')
        fireEvent.click(screen.getByRole('menuitem', { name: /From a card/ }))
        const cards = within(screen.getByRole('dialog', { name: 'Which cards should I start from?' }))
        expect(cards.queryByText('The book of tides')).toBeNull()
        fireEvent.click(cards.getByRole('button', { name: /Mara/ }))
        fireEvent.click(cards.getByRole('button', { name: 'Suggest entries' }))
        await waitFor(() => expect(server.asked).toHaveLength(2))
        expect(server.asked[1]).toMatchObject({
            message: 'Suggest entries from what “Mara” says.',
            sources: [{ kind: 'lorebook', lorebook_id: 'book-2' }, { kind: 'card', card_type: 'character', card_id: 'mara' }],
        })
    })

    it('starts from the «New» menu too', async () => {
        server.reply('One entry.', { changes: [gateEntry] })
        open()
        press('New')
        fireEvent.click(screen.getByRole('menuitem', { name: /Ask the copilot/ }))
        expect(await panel().findByRole('button', { name: 'Add: The Salt Gate' })).toBeInTheDocument()
    })
})

describe('changes to the entries that are there', () => {
    const BELL = 'A bell with no clapper that rings when somebody lies.'

    it('completes only what the open entry lacks, shows what it changed and leaves later edits alone', async () => {
        server.reply('Completed.', { changes: [
            update('bell', 'The Cold Bell', 'content', '', BELL),
            update('bell', 'The Cold Bell', 'keys', [], ['bell', 'cold bell']),
            update('oath', 'The Broken Oath', 'content', OATH, 'A longer oath.'),
        ] })
        await openChat()
        fireEvent.click(row('The Cold Bell'))
        fireEvent.click(chip('Complete this entry'))

        expect(await panel().findByText('In “The Cold Bell” I added: text and keywords.')).toBeInTheDocument()
        expect(server.asked[0]).toMatchObject({ message: 'Complete “The Cold Bell”' })
        expect(textBox()).toHaveValue(BELL)
        expect(screen.getByRole('button', { name: 'Remove cold bell' })).toBeInTheDocument()
        // Nobody asked for the other entry: it is said, not done.
        expect(panel().getByText(/text of “The Broken Oath”/)).toBeInTheDocument()
        fireEvent.click(row('The Broken Oath'))
        expect(textBox()).toHaveValue(OATH)

        press('See changes')
        const changes = within(screen.getByRole('dialog', { name: 'Changes in this turn' }))
        expect(changes.getByText('bell · cold bell')).toBeInTheDocument()
        fireEvent.click(changes.getAllByRole('button', { name: 'Close' })[0])

        fireEvent.click(row('The Cold Bell'))
        fireEvent.change(textBox(), { target: { value: `${BELL} Nobody dares to move it.` } })
        fireEvent.click(panel().getByRole('button', { name: 'Undo' }))
        expect(textBox()).toHaveValue(`${BELL} Nobody dares to move it.`)
        expect(screen.queryByRole('button', { name: 'Remove cold bell' })).toBeNull()
        expect(panel().getByText(/Undone/)).toHaveTextContent('text of “The Cold Bell”')
    })

    it('writes an empty text from its own button and takes it back from there', async () => {
        server.reply('Written.', { changes: [update('bell', 'The Cold Bell', 'content', '', BELL)] })
        open()
        fireEvent.click(row('The Cold Bell'))
        press('Write: Text the AI receives')
        await waitFor(() => expect(textBox()).toHaveValue(BELL))
        expect(server.asked[0]).toMatchObject({ message: 'Write the text of “The Cold Bell”.' })
        expect(screen.getByText('Written with AI')).toBeInTheDocument()
        await pressWhenFree(() => screen.getByRole('button', { name: 'Undo: Text the AI receives' }))
        expect(textBox()).toHaveValue('')
        expect(screen.queryByText('Written with AI')).toBeNull()
    })

    it('leaves a shorter text waiting in place of the one it is about, until the author decides', async () => {
        const SHORT = 'Every forge listens to its last oath.'
        server.reply('Shorter.', { changes: [update('oath', 'The Broken Oath', 'content', OATH, SHORT)] })
        server.reply('Shorter again.', { changes: [update('oath', 'The Broken Oath', 'content', OATH, SHORT)] })
        open()
        press('Shorten: Text the AI receives')
        const waiting = await screen.findByRole('group', { name: /a suggestion from the copilot/i })
        expect(waiting).toHaveTextContent('14 → 10 tokens')
        expect(screen.queryByRole('textbox', { name: 'Text the AI receives' })).toBeNull()
        await pressWhenFree(() => within(waiting).getByRole('button', { name: 'Discard' }))
        expect(textBox()).toHaveValue(OATH)

        await pressWhenFree(() => screen.getByRole('button', { name: 'Shorten: Text the AI receives' }))
        await pressWhenFree(() => screen.getByRole('button', { name: 'Accept' }))
        expect(textBox()).toHaveValue(SHORT)
    })

    it('leaves what the author wrote while the reply was on its way', async () => {
        let arrive!: () => void
        server.reply('Completed.', { until: new Promise<void>((resolve) => { arrive = resolve }), changes: [update('bell', 'The Cold Bell', 'content', '', BELL)] })
        await openChat()
        fireEvent.click(row('The Cold Bell'))
        fireEvent.click(chip('Complete this entry'))
        await waitFor(() => expect(server.asked).toHaveLength(1))
        fireEvent.change(textBox(), { target: { value: 'It hangs in the square.' } })
        await act(async () => arrive())
        await screen.findByRole('group', { name: /a suggestion from the copilot/i })
        expect(textBox()).toHaveValue('It hangs in the square.')
    })

    it('needs a title to know what to write about', async () => {
        open()
        press('New')
        fireEvent.click(screen.getByRole('menuitem', { name: 'Blank entry' }))
        press('Write: Text the AI receives')
        expect(await screen.findByText('Give the entry a title so the copilot knows what to write about.')).toBeInTheDocument()
        expect(net.streamAssistantMessage).not.toHaveBeenCalled()
    })
})

describe('the review by local rules', () => {
    it('settles each notice from its own line, without the model', async () => {
        opened = { ...book, entries: [
            normalizeLorebookEntry({ id: 'oath', title: 'The Broken Oath', content: OATH, keys: ['oath', 'ab'] }, 'book-1'),
            normalizeLorebookEntry({ id: 'bell', title: 'The Cold Bell', content: 'It rings.', keys: [], enabled: false }, 'book-1'),
        ] }
        await openChat()
        fireEvent.click(chip('Review the book'))
        expect(panel().getByRole('heading', { name: /^Review · 2 entries/ })).toBeInTheDocument()
        expect(panel().getByText(/the keyword “ab” is very short/)).toBeInTheDocument()

        fireEvent.click(panel().getByRole('button', { name: /^Remove it: / }))
        expect(panel().queryByText(/the keyword “ab” is very short/)).toBeNull()
        fireEvent.click(panel().getByRole('button', { name: /^Suggest keywords: / }))
        fireEvent.click(panel().getByRole('button', { name: /^Turn on: / }))
        expect(panel().getByText('Every entry has valid keywords.')).toBeInTheDocument()
        fireEvent.click(row('The Cold Bell'))
        expect(screen.getByRole('button', { name: 'Remove Cold Bell' })).toBeInTheDocument()

        fireEvent.click(panel().getByRole('button', { name: /^Attach it: / }))
        expect(screen.getByRole('tab', { name: /Where it is used/ })).toHaveAttribute('aria-selected', 'true')
        expect(net.streamAssistantMessage).not.toHaveBeenCalled()
    })
})

describe('what the studio keeps', () => {
    it('brings an unsaved book back with its suggestions after a reload', async () => {
        opened = null
        server.reply('Two entries.', { changes: [gateEntry, guildEntry] })
        const first = open()
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Salt and oaths' } })
        press(/open the copilot/i)
        await waitFor(() => expect(chip('Suggest entries')).toBeEnabled())
        fireEvent.click(chip('Suggest entries'))
        fireEvent.click(await panel().findByRole('button', { name: 'Add: The Salt Gate' }))
        first.unmount()

        net.listAssistantConversations.mockResolvedValue({ conversations: [conversation()] })
        open()
        expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Salt and oaths')
        expect(rows()).toBe(1)
        if (!screen.queryByRole('dialog', { name: 'Copilot' })) press(/open the copilot/i)
        expect(await panel().findByText('In the draft')).toBeInTheDocument()
        fireEvent.click(panel().getByRole('button', { name: 'Add: The Smiths’ Guild' }))
        expect(rows()).toBe(2)
        expect(net.createLorebook).not.toHaveBeenCalled()
    })

    it('keeps the server’s ids for what it adds and saves it with the rest of the draft', async () => {
        opened = { ...book, entries: [book.entries[0]] }
        server.reply('One entry.', { changes: [gateEntry] })
        await openChat()
        fireEvent.click(chip('Suggest entries'))
        fireEvent.click(await panel().findByRole('button', { name: 'Add: The Salt Gate' }))
        await waitFor(() => expect(chip('Suggest entries')).toBeEnabled())
        net.saveLorebookDraft.mockReturnValue(new Promise(() => {}))
        press('Save draft')
        await waitFor(() => expect(net.saveLorebookDraft).toHaveBeenCalledTimes(1))
        const [, payload, stamp] = net.saveLorebookDraft.mock.calls[0]
        expect(stamp).toBe(STAMP)
        expect(payload.entries).toEqual([
            expect.objectContaining({ id: 'oath' }),
            expect.objectContaining({ newEntryId: GATE, title: 'The Salt Gate', keys: ['salt gate', 'low tide'] }),
        ])
    })

    it('says when it could not read its own suggestion, and reads it again', async () => {
        server.reply('Two entries.', { changes: [gateEntry, guildEntry] })
        await openChat()
        const read = net.listLorebookProposals.getMockImplementation()!
        net.listLorebookProposals.mockRejectedValue(new Error('Offline'))
        fireEvent.click(chip('Suggest entries'))
        expect(await panel().findByText('I could not read my own suggestion.')).toBeInTheDocument()
        net.listLorebookProposals.mockImplementation(read)
        await pressWhenFree(() => panel().getByRole('button', { name: 'Try again' }))
        expect(await panel().findByRole('button', { name: 'Add: The Salt Gate' })).toBeInTheDocument()
    })

    it('offers what a conversation from another visit proposed, unless it is already in the book', async () => {
        server.reply('Two changes.', { changes: [gateEntry, update('oath', 'The Broken Oath', 'content', OATH, 'An older, longer oath.')] })
        const first = open()
        press(/open the copilot/i)
        await waitFor(() => expect(chip('Suggest entries')).toBeEnabled())
        say('Make the oath older and add its gate')
        await panel().findByText(/In “The Broken Oath” I changed: text/)
        first.unmount()
        sessionStorage.clear()

        net.listAssistantConversations.mockResolvedValue({ conversations: [conversation()] })
        open()
        press(/open the copilot/i)
        expect(await panel().findByText('I suggested 2 changes.')).toBeInTheDocument()
        expect(textBox()).toHaveValue(OATH)
        await pressWhenFree(() => panel().getByRole('button', { name: 'Take to the draft' }))
        expect(textBox()).toHaveValue('An older, longer oath.')
        fireEvent.click(panel().getByRole('button', { name: 'Add: The Salt Gate' }))
        expect(rows()).toBe(3)
    })
})
