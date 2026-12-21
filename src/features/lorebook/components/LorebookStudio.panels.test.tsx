import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { WorkspaceTestProvider, createWorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import { memberContext } from '@/test/aiContextServer'
import { DEFAULT_LOREBOOK_SETTINGS, normalizeLorebookAttachment, normalizeLorebookEntry } from '../lorebookTransforms'
import type { Lorebook } from '@/shared/types/lorebook.types'

const net = vi.hoisted(() => ({
    listAssistantConversations: vi.fn(), listLorebookProposals: vi.fn(), getAiContext: vi.fn(),
    getLorebookDraft: vi.fn(), saveLorebookDraft: vi.fn(), createLorebook: vi.fn(), getLorebookByDraft: vi.fn(),
}))
vi.mock('@/infrastructure/api', async original => ({
    ...await original<typeof import('@/infrastructure/api')>(),
    apiService: { getAiContext: net.getAiContext, withWorkspace: () => net },
}))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, openLoginModal: vi.fn() }),
    useNavigation: () => ({ setPage: vi.fn(), currentHash: '#/lorebook', replaceHash: vi.fn() }),
    useData: () => ({ editingLorebook: opened, lorebooks: [], setEditingLorebook: vi.fn(), setLorebooks: vi.fn() }),
}))
vi.mock('@/features/llmProfiles/ModelPicker', () => ({ ModelPicker: () => null }))
vi.mock('./LorebookAttachPanel', () => ({ LorebookAttachPanel: () => <p>Attachments of the book</p> }))
vi.mock('./ActivationPreviewPanel', () => ({ ActivationPreviewPanel: () => null }))
import { LorebookStudio } from './LorebookStudio'

const entry = (id: string, fields: Record<string, unknown>) => normalizeLorebookEntry({ id, ...fields }, 'book-1')
const market = entry('market', { title: 'Glass Market', entryType: 'place', content: 'A bazaar under the bridge.', keys: ['glass market'] })
const guild = entry('guild', { title: 'Harbor guild', entryType: 'faction', content: 'They tax every ship.', keys: ['guild', 'gm'] })
const curfew = entry('curfew', { title: 'Curfew', entryType: 'rule', content: '', keys: [] })
const attached = normalizeLorebookAttachment({ id: 'link-1', lorebookId: 'book-1', targetKind: 'global' })
const saved = (changes: Partial<Lorebook> = {}): Lorebook => ({ id: 'book-1', name: 'Harbor', description: '', tags: [], enabled: true,
    settings: DEFAULT_LOREBOOK_SETTINGS, entries: [market, guild], attachments: [attached], metadata: {}, writeStamp: 'a'.repeat(64),
    isDraft: false, ...changes })
let opened: Lorebook | null

const open = () => render(<WorkspaceTestProvider state={createWorkspaceTestState({ api: net })}><LorebookStudio /></WorkspaceTestProvider>)
/** A row of the entry list: its state, its title, then what it weighs and its keywords. */
const row = (title: string) => screen.getByRole('button', { name: new RegExp(`^(Active|Off) ${title}`) })
const title = () => screen.getByRole('textbox', { name: 'Title' })
const tab = (name: RegExp) => screen.getByRole('tab', { name })
/** An action of the «⋯» menu of the open entry. */
const entryAction = (label: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'More actions for this entry' }))
    return screen.getByRole('menuitem', { name: label })
}

beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    opened = saved()
    net.getAiContext.mockResolvedValue(memberContext())
    net.listAssistantConversations.mockResolvedValue({ conversations: [] })
    net.listLorebookProposals.mockResolvedValue([])
    authSession.authenticate('author', 'fixture')
    setTestFeatureFlags({ lorebooks: true, lorebookResources: false })
})
afterEach(() => authSession.continueSignedOut())

it('lists the entries by type and edits the one picked beside the list', () => {
    open()
    expect(tab(/^Entries/)).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: 'Places · 1' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Factions · 1' })).toBeInTheDocument()
    // The first entry is open; no page of its own, no drawer.
    expect(row('Glass Market')).toHaveAttribute('aria-current', 'true')
    expect(title()).toHaveValue('Glass Market')

    fireEvent.click(row('Harbor guild'))
    expect(title()).toHaveValue('Harbor guild')
    expect(row('Harbor guild')).toHaveAttribute('aria-current', 'true')
    expect(row('Glass Market')).not.toHaveAttribute('aria-current')

    // A search finds what is in the text, and a group with nothing found goes away.
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bazaar' } })
    expect(row('Glass Market')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Active Harbor guild/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Factions · 1' })).toBeNull()

    // Only with notices keeps the entries that have something to fix.
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Only with notices' }))
    expect(row('Harbor guild')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Active Glass Market/ })).toBeNull()
})

it('keeps what every entry needs on screen and folds the rest behind a one-line summary', () => {
    open()
    expect(screen.getByRole('textbox', { name: 'Text the AI receives' })).toHaveValue('A bazaar under the bridge.')
    expect(screen.getByRole('textbox', { name: 'It activates when the chat mentions' })).toBeInTheDocument()

    const options = screen.getByRole('button', { name: 'Activation options' })
    expect(options).toHaveAttribute('aria-expanded', 'false')
    expect(options).toHaveAccessibleDescription('Any keyword · whole words')
    expect(screen.queryByRole('checkbox', { name: 'Whole words' })).toBeNull()

    fireEvent.click(options)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Whole words' }))
    fireEvent.click(options)
    expect(options).toHaveAccessibleDescription('Any keyword · also inside other words')

    // The rows stay as the author left them from one entry to the next.
    fireEvent.click(options)
    fireEvent.click(row('Harbor guild'))
    expect(screen.getByRole('button', { name: 'Activation options' })).toHaveAttribute('aria-expanded', 'true')
})

it('shows a notice beside the field it is about, with its fix', () => {
    open()
    fireEvent.click(row('Harbor guild'))
    expect(row('Harbor guild')).toHaveAccessibleName(/Has issues/)
    expect(screen.getByText('“gm” is very short and will fire on almost any text.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove the keyword gm' }))
    expect(screen.queryByText(/is very short/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove gm' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove guild' })).toBeInTheDocument()
    expect(row('Harbor guild')).not.toHaveAccessibleName(/Has issues/)
    expect(screen.getByText('No issues')).toBeInTheDocument()
})

it('offers the keywords the title suggests, one click each', () => {
    opened = saved({ entries: [market, curfew] })
    open()
    fireEvent.click(row('Curfew'))
    expect(row('Curfew')).toHaveAccessibleName(/Has issues/)
    expect(screen.getByText('Without keywords this entry never activates.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add the keyword Curfew' }))
    expect(screen.queryByText('Without keywords this entry never activates.')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add the keyword Curfew' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove Curfew' })).toBeInTheDocument()
})

it('leads from the issue count to each place that has a notice, opening the row that holds it', () => {
    const pact = entry('pact', { title: 'Pact', entryType: 'rule', content: 'Signed in salt.', keys: ['pact'], selectiveLogic: 'and_any' })
    opened = saved({ entries: [market, pact] })
    open()
    expect(row('Glass Market')).toHaveAttribute('aria-current', 'true')
    // Folded, the row says what is wrong in place of its summary.
    const next = screen.getByRole('button', { name: '1 issue' })

    fireEvent.click(next)
    expect(title()).toHaveValue('Pact')
    expect(screen.getByRole('button', { name: 'Activation options' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('This condition needs at least one extra word.')).toBeInTheDocument()

    // A value of the book that cannot be saved is a place too, under Settings.
    fireEvent.click(tab(/^Settings/))
    const budget = screen.getByRole('spinbutton', { name: 'How much text from this book fits in each reply' })
    fireEvent.change(budget, { target: { value: '0' } })
    expect(screen.getByText('Use a whole budget from 1 to 2147483647.')).toBeInTheDocument()
    expect(tab(/^Settings/)).toHaveAccessibleName(/has something to fix/)

    fireEvent.click(screen.getByRole('button', { name: '2 issues' }))
    expect(tab(/^Entries/)).toHaveAttribute('aria-selected', 'true')
    expect(title()).toHaveValue('Pact')
    fireEvent.click(screen.getByRole('button', { name: '2 issues' }))
    expect(tab(/^Settings/)).toHaveAttribute('aria-selected', 'true')
    expect(budget).toHaveFocus()
})

it('says in the folded row what is wrong inside it', () => {
    const pact = entry('pact', { title: 'Pact', entryType: 'rule', content: 'Signed in salt.', keys: ['pact'], selectiveLogic: 'and_any' })
    opened = saved({ entries: [pact] })
    open()
    expect(screen.getByRole('button', { name: 'Activation options' })).toHaveAccessibleDescription('This condition needs at least one extra word.')
})

it('states what a new entry still needs as hints, and takes it off the list when deleted', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Blank entry' }))
    expect(title()).toHaveValue('')
    expect(screen.getByRole('heading', { name: 'Other · 1' })).toBeInTheDocument()
    expect(screen.getByText('Give the entry a title of up to 255 characters, with no spaces at either end.')).toBeInTheDocument()

    // An entry nobody wrote in goes without asking.
    fireEvent.click(entryAction('Delete this entry'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Other · 1' })).toBeNull()
    expect(title()).toHaveValue('Glass Market')
})

it('marks the tab of a saved book attached nowhere, where that is chosen', () => {
    opened = saved({ attachments: [] })
    open()
    expect(tab(/^Where it is used/)).toHaveAccessibleName(/not attached anywhere yet/)

    fireEvent.click(tab(/^Where it is used/))
    expect(tab(/^Where it is used/)).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Attachments of the book')).toBeVisible()
})

it('does not warn about attachments on an attached book or on one not saved yet', () => {
    const attachedBook = open()
    expect(screen.queryByText(/not attached anywhere yet/)).toBeNull()
    expect(tab(/^Where it is used/)).toHaveAccessibleName(/^Where it is used\s*1$/)
    attachedBook.unmount()

    opened = null
    open()
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('')
    expect(screen.queryByText(/not attached anywhere yet/)).toBeNull()
    expect(tab(/^Where it is used/)).toHaveAccessibleName('Where it is used')
})
