/** The review of the changes the general assistant proposed for a lorebook. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { ApiError } from '@/infrastructure/api'
import { WorkspaceTestProvider, createWorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import type { Lorebook, LorebookProposal } from '@/shared/types/lorebook.types'
import { DEFAULT_LOREBOOK_SETTINGS } from '../lorebookTransforms'

const net = vi.hoisted(() => ({
    listLorebookProposals: vi.fn(), reviewLoreSelection: vi.fn(), applyLorebookProposal: vi.fn(), getLorebookDraft: vi.fn(),
}))
vi.mock('@/infrastructure/api', async original => ({
    ...await original<typeof import('@/infrastructure/api')>(),
    apiService: { withWorkspace: () => net },
}))
import { LorebookProposals } from './LorebookProposals'

const CONVERSATION = 5
const head: Lorebook = {
    id: 'book-1', name: 'First harbor', description: '', tags: [], enabled: true, settings: DEFAULT_LOREBOOK_SETTINGS,
    entries: [], attachments: [], metadata: {}, writeStamp: 'b'.repeat(64), isDraft: false,
}
const rename = { field: 'name', before: 'Harbor', after: 'First harbor' }
const removal = { op: 'delete' as const, id: 'entry-2', title: 'Harbor guild', before: { title: 'Harbor guild', entryType: 'faction', content: 'It runs the docks.', keys: ['guild'] }, after: null }
const proposal = (...changes: LorebookProposal['changes']): LorebookProposal => ({
    version: 1, request_id: 'one', base_stamp: 'a'.repeat(64), book_id: 'book-1', draft_key: null, draft_version: null,
    review_hash: 'c'.repeat(64), receipt: null, changes,
})
const receipt = { book_id: 'book-1', write_stamp: head.writeStamp!, review_hash: 'c'.repeat(64) }
const onApplied = vi.fn()

function open(canApply = true) {
    return render(
        <WorkspaceTestProvider state={createWorkspaceTestState({ api: net })}>
            <LorebookProposals conversationId={CONVERSATION} revision="1" disabled={false} canApply={canApply} onApplied={onApplied} />
        </WorkspaceTestProvider>,
    )
}
const review = async (name: RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const dialog = () => within(screen.getByRole('dialog'))
const apply = () => dialog().getByRole('button', { name: 'Apply reviewed changes' })

beforeEach(() => {
    vi.resetAllMocks()
    authSession.authenticate('author', 'fixture')
    net.getLorebookDraft.mockResolvedValue(head)
    net.applyLorebookProposal.mockResolvedValue(receipt)
})
afterEach(() => authSession.continueSignedOut())

it('reads each change side by side, asks before it deletes and hands back the book the server holds', async () => {
    net.listLorebookProposals.mockResolvedValue([proposal(removal)])
    open()
    await review(/Review Harbor guild/)
    expect(dialog().getByText('Deleted entry')).toBeInTheDocument()
    expect(dialog().getByText('It runs the docks.')).toBeInTheDocument()
    expect(dialog().getByText('guild')).toBeInTheDocument()
    expect(apply()).toBeDisabled()
    fireEvent.click(dialog().getByRole('switch', { name: 'Confirm the listed entry deletions' }))
    fireEvent.click(apply())
    await waitFor(() => expect(onApplied).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: head.name, writeStamp: head.writeStamp })))
    expect(net.applyLorebookProposal).toHaveBeenCalledWith(CONVERSATION, expect.objectContaining({ request_id: 'one' }), true)
    // What was applied can be read again, not applied again.
    await review(/Applied: Harbor guild/)
    expect(dialog().queryByRole('button', { name: 'Apply reviewed changes' })).toBeNull()
})

it('checks a part of the changes before applying it, and leaves out the rest', async () => {
    const two = proposal(rename, removal)
    const selected = { operation_ids: [0], selection_hash: 'b'.repeat(64) }
    net.listLorebookProposals.mockResolvedValue([two])
    net.reviewLoreSelection.mockResolvedValue(selected)
    net.applyLorebookProposal.mockResolvedValue({ ...receipt, ...selected })
    open()
    await review(/Review name/)
    fireEvent.click(dialog().getByRole('switch', { name: 'Include: Harbor guild' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Review selection' }))
    await waitFor(() => expect(apply()).toBeEnabled())
    expect(net.reviewLoreSelection).toHaveBeenCalledWith(CONVERSATION, two, [0])
    expect(dialog().queryByText('Harbor guild')).toBeNull()
    fireEvent.click(apply())
    await waitFor(() => expect(net.applyLorebookProposal).toHaveBeenCalledWith(CONVERSATION, two, false, selected))
})

it('reads the saved book again when only that failed, without applying twice', async () => {
    net.listLorebookProposals.mockResolvedValue([proposal(rename)])
    net.getLorebookDraft.mockRejectedValueOnce(new Error('Offline'))
    open()
    await review(/Review name/)
    fireEvent.click(apply())
    expect(await screen.findByRole('alert')).toHaveTextContent('The changes were applied')
    expect(onApplied).not.toHaveBeenCalled()
    fireEvent.click(dialog().getByRole('button', { name: 'Load saved book' }))
    await waitFor(() => expect(onApplied).toHaveBeenCalledTimes(1))
    expect(net.applyLorebookProposal).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
})

it('says so when the book moved on, and waits for permission to edit', async () => {
    net.listLorebookProposals.mockResolvedValue([proposal(rename)])
    net.applyLorebookProposal.mockRejectedValue(new ApiError(409, 'changed', { code: 'LOREBOOK_PROPOSAL_CHANGED' }))
    const { unmount } = open()
    await review(/Review name/)
    fireEvent.click(apply())
    expect(await screen.findByRole('alert')).toHaveTextContent('The saved book changed after this proposal')
    unmount()

    open(false)
    await review(/Review name/)
    expect(apply()).toBeDisabled()
    expect(dialog().getByRole('status')).toHaveTextContent('let the assistant edit lorebooks')
})

it('does not hand a late result to a different signed-in author', async () => {
    let finish!: (value: unknown) => void
    net.applyLorebookProposal.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    net.listLorebookProposals.mockResolvedValue([proposal(rename)])
    open()
    await review(/Review name/)
    fireEvent.click(apply())
    await waitFor(() => expect(net.applyLorebookProposal).toHaveBeenCalled())
    await act(async () => {
        authSession.authenticate('another author', 'different session')
        finish(receipt)
    })
    expect(net.getLorebookDraft).not.toHaveBeenCalled()
    expect(onApplied).not.toHaveBeenCalled()
})
