import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { createWorkspaceTestState, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { SessionContinuity } from './SessionContinuity'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@/app/hooks', () => ({ useAuth: () => ({ userHash:'a' }), useNavigation: () => ({}), useData: () => ({ lorebooks:[] }) }))

const state = { revision: 2, facts: [], muted: [], policy: { history: 'current', includePersona: false } }

it('reads only the response that was opened and confirms a fact against its revision', async () => {
    const replyLore = vi.fn().mockResolvedValue({ state: 'legacy', total: 0, decision: null })
    const sessionLore = vi.fn().mockResolvedValue(state)
    const workspace = createWorkspaceTestState({ api: { sessionLore, replyLore } })
    const view = (id: number) => <WorkspaceTestProvider state={workspace}>
        <SessionContinuity family="character-chats" sessionId={13} messageId={id} readOnly={false} />
    </WorkspaceTestProvider>
    const { rerender } = render(view(42))
    expect(replyLore).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('lorePlan.trace'))
    await screen.findByText('lorePlan.legacy')
    expect(replyLore).toHaveBeenCalledWith('character-chats', 13, 42, 0)
    fireEvent.click(screen.getByText('lorePlan.sourceFact'))
    for (const [key, value] of Object.entries({ subject: 'Seal', property: 'keeper', value: 'Eve' })) {
        fireEvent.change(screen.getByLabelText('lorePlan.' + key), { target: { value } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'lorePlan.add' }))
    await waitFor(() => expect(sessionLore).toHaveBeenCalledWith('character-chats', 13, expect.objectContaining({
        op: 'fact', revision: 2, sourceMessageId: 42, subject: 'Seal', property: 'keeper', value: 'Eve', requestId: expect.any(String),
    })))
    rerender(view(88))
    await waitFor(() => expect(replyLore).toHaveBeenCalledWith('character-chats', 13, 88, 0))
})

it('keeps archived sessions readable without offering mutations', async () => {
    const api = { sessionLore: vi.fn().mockResolvedValue({ ...state, facts: [
        { id:'fact', status:'active', value:'Harbor', subject:'Ship', property:'place', audience:'fact' },
    ] }) }
    render(<WorkspaceTestProvider state={createWorkspaceTestState({ api })}>
        <SessionContinuity family="adventure-sessions" sessionId={8} readOnly />
    </WorkspaceTestProvider>)
    fireEvent.click(screen.getByText('lorePlan.continuity'))
    expect(await screen.findByText('Harbor')).toBeVisible()
    expect(screen.queryByText('lorePlan.add')).toBeNull()
    expect(screen.queryByText('lorePlan.undo')).toBeNull()
    expect(screen.queryByText('lorePlan.toBook')).toBeNull()
})

it('always applies session memory and changes only which messages lore reads', async () => {
    const sessionLore = vi.fn().mockResolvedValue(state)
    render(<WorkspaceTestProvider state={createWorkspaceTestState({ api: { sessionLore } })}>
        <SessionContinuity family="character-chats" sessionId={5} readOnly={false} />
    </WorkspaceTestProvider>)
    fireEvent.click(screen.getByText('lorePlan.continuity'))
    expect(await screen.findByText('lorePlan.includePersona')).toBeVisible()
    fireEvent.click(screen.getByRole('switch', { name: 'lorePlan.includePersona' }))
    await waitFor(() => expect(sessionLore).toHaveBeenCalledWith('character-chats', 5, expect.objectContaining({
        op: 'policy', revision: 2, policy: { history: 'current', includePersona: true },
    })))
})
