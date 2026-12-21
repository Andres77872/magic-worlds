import { fireEvent, render, screen, within } from '@testing-library/react'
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
    previewLoreActivation: vi.fn(),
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
vi.mock('./LorebookAttachPanel', () => ({ LorebookAttachPanel: () => null }))
vi.mock('./ActivationPreviewPanel', () => ({ ActivationPreviewPanel: () => null }))
import { LorebookStudio } from './LorebookStudio'
import { LoreEntryTable } from './LoreEntryTable'

const entry = (id: string, fields: Record<string, unknown>) => normalizeLorebookEntry({ id, ...fields }, 'book-1')
const market = entry('market', { title: 'Glass Market', entryType: 'place', content: 'A bazaar under the bridge.', keys: ['glass market'] })
const guild = entry('guild', { title: 'Harbor guild', entryType: 'faction', content: 'They tax every ship.', keys: ['guild'] })
const blank = entry('blank', { title: '', entryType: 'other', content: '', keys: [] })
const saved = (changes: Partial<Lorebook> = {}): Lorebook => ({ id: 'book-1', name: 'Harbor', description: '', tags: [], enabled: true,
    settings: DEFAULT_LOREBOOK_SETTINGS, entries: [market, guild], metadata: {}, writeStamp: 'a'.repeat(64), isDraft: false,
    attachments: [normalizeLorebookAttachment({ id: 'link-1', lorebookId: 'book-1', targetKind: 'global' })], ...changes })
let opened: Lorebook | null

const open = () => render(<WorkspaceTestProvider state={createWorkspaceTestState({ api: net })}><LorebookStudio /></WorkspaceTestProvider>)
const title = () => screen.getByRole('textbox', { name: 'Title' })
const pick = (name: string) => screen.getByRole('checkbox', { name: `Select ${name}` })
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

it('makes entries from a pasted text, one per heading, after the author checks what will be created', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Several from a text…' }))
    const dialog = screen.getByRole('dialog', { name: 'Several entries from a text' })
    expect(within(dialog).getByText('Paste a text to see its entries here.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Nothing to add' })).toBeDisabled()

    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Paste your text' }), {
        target: { value: 'Notes for the table.\n\n# The Lantern Inn\nWarm beds by the docks.\n\n# Night watch\nIt patrols the piers.' },
    })
    // A paragraph without a title has no keywords to activate it, so it starts unchecked.
    expect(within(dialog).getByRole('checkbox', { name: 'Create Paragraph without a title' })).not.toBeChecked()
    expect(within(dialog).getByRole('checkbox', { name: 'Create The Lantern Inn' })).toBeChecked()
    expect(within(dialog).getByText('Lantern Inn')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Create Night watch' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add 1 entry' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('1 entry added')).toBeInTheDocument()
    // The new entry opens, with its text and the keywords its title suggests.
    expect(title()).toHaveValue('The Lantern Inn')
    expect(screen.getByRole('textbox', { name: 'Text the AI receives' })).toHaveValue('Warm beds by the docks.')
    expect(screen.getByRole('button', { name: /^Active The Lantern Inn/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: 'Remove Lantern Inn' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Inn' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Night watch/ })).toBeNull()
})

it('offers the text import where a book has no entries yet', () => {
    opened = saved({ entries: [] })
    open()
    fireEvent.click(screen.getAllByRole('button', { name: 'Several from a text…' })[0])
    expect(screen.getByRole('dialog', { name: 'Several entries from a text' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
})

it('duplicates an entry right after it and opens the copy', () => {
    open()
    fireEvent.click(entryAction('Duplicate'))
    expect(title()).toHaveValue('Glass Market (copy)')
    expect(screen.getByRole('textbox', { name: 'Text the AI receives' })).toHaveValue('A bazaar under the bridge.')
    expect(screen.getByRole('heading', { name: 'Places · 2' })).toBeInTheDocument()
    const copy = screen.getByRole('button', { name: /^Active Glass Market \(copy\)/ })
    expect(copy).toHaveAttribute('aria-current', 'true')

    // The copy is its own entry: editing it leaves the original as it was.
    fireEvent.change(title(), { target: { value: 'Silver Market' } })
    fireEvent.click(screen.getByRole('button', { name: /^Active Glass Market/ }))
    expect(title()).toHaveValue('Glass Market')
    expect(screen.getByRole('button', { name: /^Active Silver Market/ })).toBeInTheDocument()
})

it('turns several entries off and on, and deletes them after asking', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.getByText('0 selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Turn off' })).toBeDisabled()

    fireEvent.click(pick('Glass Market'))
    fireEvent.click(pick('Harbor guild'))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }))
    expect(pick('Glass Market').closest('label')).toHaveTextContent(/^Off Glass Market/)
    expect(pick('Harbor guild').closest('label')).toHaveTextContent(/^Off Harbor guild/)
    expect(screen.getByRole('switch', { name: 'Active' })).not.toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }))
    expect(pick('Glass Market').closest('label')).toHaveTextContent(/^Active Glass Market/)

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Delete 2 entries? This removes them from your draft. Save to change the library book.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep' }))
    expect(pick('Glass Market')).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    expect(screen.queryByRole('checkbox', { name: /^Select / })).toBeNull()
    // Nothing is left to select: the list is back to how it was.
    expect(screen.getByText('0 entries')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull()
})

it('selects every entry shown, and deletes blank entries without asking', () => {
    opened = saved({ entries: [market, guild, blank] })
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bazaar' } })
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
    expect(pick('Glass Market')).toBeChecked()
    expect(pick('Harbor guild')).not.toBeChecked()

    fireEvent.click(pick('Glass Market'))
    fireEvent.click(pick('Untitled entry'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Select Untitled entry' })).toBeNull()
    expect(pick('Glass Market')).not.toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByRole('button', { name: /^Active Glass Market/ })).toBeInTheDocument()
})

it('offers neither New nor Select in a read-only workspace', () => {
    render(<LoreEntryTable entries={[market, guild]} readOnly onSelect={vi.fn()} onAdd={vi.fn()} onAddFromText={vi.fn()}
        onSetEnabled={vi.fn()} onDeleteMany={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'New' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Active Glass Market/ })).toBeEnabled()
})
