import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { ApiError } from '@/infrastructure/api'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { WorkspaceTestProvider, createWorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import { memberContext } from '@/test/aiContextServer'
import { DEFAULT_LOREBOOK_SETTINGS } from '../lorebookTransforms'
import type { Lorebook } from '@/shared/types/lorebook.types'

const net = vi.hoisted(() => ({
    listAssistantConversations: vi.fn(), listLorebookProposals: vi.fn(), getAiContext: vi.fn(),
    getLorebook: vi.fn(), getLorebookDraft: vi.fn(), saveLorebookDraft: vi.fn(), discardLorebookDraft: vi.fn(),
    publishLorebookDraft: vi.fn(), createLorebook: vi.fn(), getLorebookByDraft: vi.fn(),
}))
const data = vi.hoisted(() => ({ setEditingLorebook: vi.fn(), setLorebooks: vi.fn() }))
vi.mock('@/infrastructure/api', async original => ({
    ...await original<typeof import('@/infrastructure/api')>(),
    apiService: { getAiContext: net.getAiContext, withWorkspace: () => net },
}))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, openLoginModal: vi.fn() }),
    useNavigation: () => ({ setPage: vi.fn(), currentHash: '#/lorebook', replaceHash: vi.fn() }),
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
const description = () => screen.getByRole('textbox', { name: 'Description' })
const button = (label: string) => screen.getByRole('button', { name: label })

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

it('discards the draft and its unsaved edits after confirmation, reopening the published book', async () => {
    opened = drafted({ name: 'Harbor draft' })
    net.discardLorebookDraft.mockResolvedValue({ lorebookId: 'book-1', discarded: true, hasDraft: false })
    net.getLorebookDraft.mockResolvedValue(published)
    open()
    fireEvent.change(description(), { target: { value: 'Unsaved' } })
    fireEvent.click(button('Discard draft'))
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
