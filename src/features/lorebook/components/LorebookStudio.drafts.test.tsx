import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { ApiError } from '@/infrastructure/api'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { WorkspaceTestProvider, createWorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import { memberContext } from '@/test/aiContextServer'
import { parseLinkedEditorId } from '@/features/gallery/galleryLinks'
import { DEFAULT_LOREBOOK_SETTINGS } from '../lorebookTransforms'
import type { Lorebook } from '@/shared/types/lorebook.types'

const net = vi.hoisted(() => ({
    listAssistantConversations: vi.fn(), listLorebookProposals: vi.fn(), getAiContext: vi.fn(),
    getLorebook: vi.fn(), getLorebookDraft: vi.fn(), saveLorebookDraft: vi.fn(), discardLorebookDraft: vi.fn(),
    publishLorebookDraft: vi.fn(), createLorebook: vi.fn(), getLorebookByDraft: vi.fn(),
}))
const data = vi.hoisted(() => ({ setEditingLorebook: vi.fn(), setLorebooks: vi.fn(), replaceHash: vi.fn() }))
vi.mock('@/infrastructure/api', async original => ({
    ...await original<typeof import('@/infrastructure/api')>(),
    apiService: { getAiContext: net.getAiContext, withWorkspace: () => net },
}))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, openLoginModal: vi.fn() }),
    useNavigation: () => ({ setPage: vi.fn(), currentHash: '#/lorebook', replaceHash: data.replaceHash }),
    useData: () => ({ editingLorebook: opened, lorebooks: [opened], ...data }),
}))
vi.mock('@/features/llmProfiles/ModelPicker', () => ({ ModelPicker: () => null }))
vi.mock('./LorebookAttachPanel', () => ({ LorebookAttachPanel: () => null }))
vi.mock('./ActivationPreviewPanel', () => ({ ActivationPreviewPanel: () => null }))
import { LorebookStudio } from './LorebookStudio'

const stamp = (c: string) => c.repeat(64)
const published: Lorebook = { id: 'book-1', name: 'Harbor', description: 'Original description', tags: [], enabled: true,
    settings: DEFAULT_LOREBOOK_SETTINGS, entries: [], attachments: [], metadata: {}, writeStamp: stamp('a'),
    isDraft: false, hasDraft: false, baseStamp: stamp('a'), publishedStamp: stamp('a') }
const drafted = (changes: Partial<Lorebook>): Lorebook => ({ ...published, writeStamp: stamp('e'), isDraft: true, hasDraft: true,
    draftUpdatedAt: '2026-12-18T10:00:00', ...changes })
let opened: Lorebook

function open() {
    return render(<WorkspaceTestProvider state={createWorkspaceTestState({ api: net })}><LorebookStudio /></WorkspaceTestProvider>)
}
const name = () => screen.getByRole('textbox', { name: 'Name' })
/** The description and the tags of a book sit under its Settings tab. */
const description = () => {
    const settings = screen.getByRole('tab', { name: 'Settings' })
    if (settings.getAttribute('aria-selected') !== 'true') fireEvent.click(settings)
    return screen.getByRole('textbox', { name: 'Description' })
}
const button = (label: string) => screen.getByRole('button', { name: label })
/** An action of the «⋯» menu in the bar. */
const menuAction = (label: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    return screen.getByRole('menuitem', { name: label })
}

beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    opened = published
    net.getAiContext.mockResolvedValue(memberContext())
    net.listAssistantConversations.mockResolvedValue({ conversations: [] })
    net.listLorebookProposals.mockResolvedValue([])
    authSession.authenticate('author', 'fixture')
    setTestFeatureFlags({ lorebooks: true, lorebookResources: false })
})
afterEach(() => authSession.continueSignedOut())

it('puts the id of a saved book in the address, so the editor can be reopened from its link', async () => {
    open()
    await waitFor(() => expect(data.replaceHash).toHaveBeenCalled())
    expect(parseLinkedEditorId('lorebook', data.replaceHash.mock.lastCall![0])).toBe('book-1')
})

it('opens the draft of a library book and saves edits to it until the author publishes', async () => {
    opened = { ...published, isDraft: undefined, hasDraft: true }
    net.getLorebookDraft.mockResolvedValue(drafted({ name: 'Harbor draft' }))
    open()
    await waitFor(() => expect(name()).toHaveValue('Harbor draft'))
    expect(net.getLorebookDraft).toHaveBeenCalledWith('book-1')
    expect(screen.getByText(/Chats and new snapshots use the published lorebook until you publish/)).toBeInTheDocument()

    fireEvent.change(description(), { target: { value: 'Drafted description' } })
    expect(button('Publish')).toBeDisabled()
    net.saveLorebookDraft.mockResolvedValue(drafted({ name: 'Harbor draft', description: 'Drafted description', writeStamp: stamp('f') }))
    fireEvent.click(button('Save draft'))
    await waitFor(() => expect(button('Publish')).toBeEnabled())
    expect(net.saveLorebookDraft).toHaveBeenCalledWith('book-1', expect.objectContaining({ description: 'Drafted description' }), stamp('e'))

    net.publishLorebookDraft.mockResolvedValue({ ...published, name: 'Harbor draft', description: 'Drafted description', writeStamp: stamp('c'),
        baseStamp: stamp('c'), publishedStamp: stamp('c') })
    fireEvent.click(button('Publish'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull())
    expect(net.publishLorebookDraft).toHaveBeenCalledWith('book-1', stamp('f'))
    expect(name()).toHaveValue('Harbor draft')
    expect(button('Save draft')).toBeEnabled()
    expect(data.setEditingLorebook).toHaveBeenLastCalledWith(expect.objectContaining({ hasDraft: false, writeStamp: stamp('c') }))
})

it('keeps Save and Publish available after comparing with the same saved draft and closing', async () => {
    opened = drafted({ name: 'Harbor draft' })
    net.getLorebookDraft.mockResolvedValue(drafted({ name: 'Harbor draft' }))
    open()
    fireEvent.click(menuAction('Compare latest saved version'))
    const dialog = await screen.findByRole('dialog', { name: 'Compare latest saved version' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(button('Save draft')).toBeEnabled()
    expect(button('Publish')).toBeEnabled()
    expect(screen.queryByText(/A saved version is available/)).toBeNull()
})

it('still asks for a choice after closing a comparison with a draft saved elsewhere', async () => {
    opened = drafted({ name: 'Harbor draft' })
    net.getLorebookDraft.mockResolvedValue(drafted({ name: 'Renamed in another tab', writeStamp: stamp('f') }))
    open()
    fireEvent.click(menuAction('Compare latest saved version'))
    const dialog = await screen.findByRole('dialog', { name: 'Compare latest saved version' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(button('Save draft')).toBeDisabled()
    expect(screen.getByText(/A saved version is available/)).toBeInTheDocument()
})

it('reopens a draft with unsaved edits ready to save: the library’s published book is not a newer version', async () => {
    // The library lists the published lorebook; the editor works on its draft.
    opened = { ...published, isDraft: undefined, hasDraft: true }
    const saved = drafted({ name: 'Harbor draft' })
    net.getLorebookDraft.mockResolvedValue(saved)
    const first = open()
    await waitFor(() => expect(name()).toHaveValue('Harbor draft'))
    fireEvent.change(description(), { target: { value: 'Typed, not saved' } })
    first.unmount()

    open()
    expect(description()).toHaveValue('Typed, not saved')
    await waitFor(() => expect(net.getLorebookDraft).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(button('Save draft')).toBeEnabled())
    expect(screen.queryByText(/A saved version is available/)).toBeNull()
    net.saveLorebookDraft.mockResolvedValue(drafted({ name: 'Harbor draft', description: 'Typed, not saved', writeStamp: stamp('f') }))
    fireEvent.click(button('Save draft'))
    await waitFor(() => expect(button('Publish')).toBeEnabled())
    expect(net.saveLorebookDraft).toHaveBeenCalledWith('book-1', expect.objectContaining({ description: 'Typed, not saved' }), stamp('e'))
})

it('stages a draft saved elsewhere when unsaved edits are reopened', async () => {
    opened = { ...published, isDraft: undefined, hasDraft: true }
    net.getLorebookDraft.mockResolvedValueOnce(drafted({ name: 'Harbor draft' }))
    const first = open()
    await waitFor(() => expect(name()).toHaveValue('Harbor draft'))
    fireEvent.change(description(), { target: { value: 'Typed, not saved' } })
    first.unmount()

    net.getLorebookDraft.mockResolvedValue(drafted({ name: 'Renamed in another tab', writeStamp: stamp('f') }))
    open()
    expect(await screen.findByText(/A saved version is available/)).toBeInTheDocument()
    expect(description()).toHaveValue('Typed, not saved')
    expect(button('Save draft')).toBeDisabled()
})

it('discards the draft and its unsaved edits after confirmation, reopening the published book', async () => {
    opened = drafted({ name: 'Harbor draft' })
    net.discardLorebookDraft.mockResolvedValue({ lorebookId: 'book-1', discarded: true, hasDraft: false })
    net.getLorebookDraft.mockResolvedValue(published)
    open()
    fireEvent.change(description(), { target: { value: 'Unsaved' } })
    fireEvent.click(menuAction('Discard draft'))
    const dialog = await screen.findByRole('dialog')
    expect(net.discardLorebookDraft).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard draft' }))
    await waitFor(() => expect(name()).toHaveValue('Harbor'))
    expect(net.discardLorebookDraft).toHaveBeenCalledWith('book-1', stamp('e'))
    expect(description()).toHaveValue('Original description')
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull()
})

it('brings a stale draft up to date with a three-way merge before it can be published', async () => {
    // A story changed the published description after the draft renamed the book.
    const start = { ...published, writeStamp: stamp('1') }
    opened = drafted({ name: 'Harbor draft', baseStamp: stamp('1'), publishedStamp: stamp('2'), draftBase: start })
    net.getLorebook.mockResolvedValue({ ...published, description: 'Written by a story', writeStamp: stamp('2') })
    net.saveLorebookDraft.mockResolvedValue(drafted({ name: 'Harbor draft', description: 'Written by a story', writeStamp: stamp('d'),
        baseStamp: stamp('2'), publishedStamp: stamp('2') }))
    open()
    const notice = screen.getByTestId('lorebook-stale-draft')
    expect(button('Publish')).toBeDisabled()
    fireEvent.click(within(notice).getByRole('button', { name: 'Update draft' }))
    await waitFor(() => expect(screen.queryByTestId('lorebook-stale-draft')).toBeNull())
    expect(net.saveLorebookDraft).toHaveBeenCalledWith('book-1',
        expect.objectContaining({ name: 'Harbor draft', description: 'Written by a story' }), stamp('e'), stamp('2'))
    expect(description()).toHaveValue('Written by a story')
    expect(button('Publish')).toBeEnabled()
})

it('asks before a stale draft overwrites a field the published book also changed', async () => {
    const start = { ...published, writeStamp: stamp('1') }
    opened = drafted({ description: 'Mine', baseStamp: stamp('1'), publishedStamp: stamp('2'), draftBase: start })
    net.getLorebook.mockResolvedValue({ ...published, description: 'Theirs', writeStamp: stamp('2') })
    net.saveLorebookDraft.mockResolvedValue(drafted({ description: 'Mine', writeStamp: stamp('d'), baseStamp: stamp('2'), publishedStamp: stamp('2') }))
    open()
    fireEvent.click(button('Update draft'))
    const dialog = await screen.findByRole('dialog')
    expect(net.saveLorebookDraft).not.toHaveBeenCalled()
    expect(within(dialog).getByText(/Theirs/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep my draft' }))
    await waitFor(() => expect(screen.queryByTestId('lorebook-stale-draft')).toBeNull())
    expect(net.saveLorebookDraft).toHaveBeenCalledWith('book-1', expect.objectContaining({ description: 'Mine' }), stamp('e'), stamp('2'))
})

it('reopens the draft when publishing finds the published book changed meanwhile', async () => {
    opened = drafted({ name: 'Harbor draft', baseStamp: stamp('a'), publishedStamp: stamp('a') })
    net.publishLorebookDraft.mockRejectedValue(new ApiError(409, 'Stale', { code: 'LOREBOOK_DRAFT_STALE' }))
    net.getLorebookDraft.mockResolvedValue(drafted({ name: 'Harbor draft', baseStamp: stamp('a'), publishedStamp: stamp('2'),
        draftBase: published }))
    open()
    await act(async () => { fireEvent.click(button('Publish')) })
    expect(await screen.findByTestId('lorebook-stale-draft')).toBeInTheDocument()
    expect(button('Publish')).toBeDisabled()
})
