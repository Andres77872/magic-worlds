import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { ModelPicker } from '@/features/llmProfiles/ModelPicker'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { pretendModelApi } from '@/shared/ai/pretendModelServer'
import { builtinText } from '@/test/fixtures/builtinText'
import { describe, expect, it, vi } from 'vitest'
import { I18nextProvider } from 'react-i18next'
import { i18n } from '@/app/i18n'
import type { AssistantTurn } from '@/features/creation/common/components/assistant/assistantModel'
import { AssistantLinkContext } from '@/features/creation/common/components/assistant/assistantLinkContext'
import { APP_ASSISTANT_SUGGESTIONS } from '../assistantSuggestions'
import { savedRun } from '../appAssistantTools.fixtures'
import { AppAssistantView, type AppAssistantViewProps } from './AppAssistantView'
import { AssistantReplyLink } from './AssistantReplyLink'

function turn(id: number, role: 'user' | 'assistant', content: string): AssistantTurn {
    return {
        message: { message_id: id, conversation_id: 3, sequence_no: id, role, status: 'completed', content },
        appliedChanges: [],
        isStreaming: false,
        isInterrupted: false,
    }
}

function props(overrides: Partial<AppAssistantViewProps> = {}): AppAssistantViewProps {
    return {
        signedIn: true,
        onLogin: vi.fn(),
        status: 'idle',
        historyReady: true,
        conversations: [{ conversation_id: 3, kind: 'app', title: 'Lore check', updated_at: '2026-10-10T09:00:00Z' }],
        activeConversation: null,
        targetNames: new Map(),
        turns: [],
        notice: null,
        suggestions: APP_ASSISTANT_SUGGESTIONS,
        knowledgeSummary: '12 cards · 3 lorebooks',
        knowledge: {
            sources: ['guide', 'library', 'lorebooks'],
            counts: { guide: 11, library: 12, lorebooks: 3, resources: 0, novels: 0 },
            enabled: new Set(['guide', 'library']),
            onToggle: vi.fn(),
            focus: [{ kind: 'lorebook', id: 'l1', name: 'Saltmarsh lore' }],
            focusLimit: 6,
            onAddFocus: vi.fn(),
            onRemoveFocus: vi.fn(),
        },
        onSend: vi.fn(),
        onStop: vi.fn(),
        onRetry: vi.fn(),
        onReload: vi.fn(),
        onDismissNotice: vi.fn(),
        onNewConversation: vi.fn(),
        onSelectConversation: vi.fn(),
        onDeleteConversation: vi.fn(),
        onContinueInEditor: vi.fn(),
        onNavigateLink: vi.fn(),
        ...overrides,
    }
}

describe('AppAssistantView', () => {
    it('prepares an unsent studio request without a model call and offers an identified suggestion from history', () => {
        const onStudio = vi.fn()
        const studio = { ref: { kind: 'persona', id: 'mara' }, suggestion: {
            kind: 'expressions', operation: 'regenerate', instruction: 'Eight new expressions.',
        } }
        const answer = turn(2, 'assistant', 'Review the set.')
        answer.message.metadata = { app_run: { ...savedRun, actions: [], answer: answer.message.content, studio } }
        const view = props({ onStudio, studioAvailable: true, turns: [turn(1, 'user', 'Regenerate all 8 expressions'), answer] })
        const { rerender } = render(<AppAssistantView {...view} />)
        const input = screen.getByRole('textbox')
        const question = 'Cambia la pose 3'
        fireEvent.change(input, { target: { value: question } })
        fireEvent.click(screen.getByRole('button', { name: 'Chara Studio' }))
        expect(onStudio).toHaveBeenCalledWith({ ref: null, suggestion: { kind: 'poses', position: 3, instruction: question } })
        fireEvent.click(screen.getByRole('button', { name: 'Prepare Expressions' }))
        expect(onStudio).toHaveBeenLastCalledWith(studio)
        expect(input).toHaveValue(question)
        expect(view.onSend).not.toHaveBeenCalled()
        const plain = turn(2, 'assistant', savedRun.answer)
        plain.message.metadata = { app_run: { ...savedRun, actions: [] } }
        rerender(<AppAssistantView {...view} turns={[turn(1, 'user', 'Change pose 2'), plain]} />)
        fireEvent.click(screen.getByRole('button', { name: 'Use reply as art direction' }))
        expect(onStudio).toHaveBeenLastCalledWith({ ref: null, suggestion: { position: 2, kind: 'poses', instruction: savedRun.answer } })
        rerender(<AppAssistantView {...view} turns={[{ ...answer, isInterrupted: true }]} />)
        expect(screen.queryByRole('button', { name: 'Prepare Expressions' })).toBeNull()
        rerender(<AppAssistantView {...view} studioAvailable={false} />)
        expect(screen.queryByRole('button', { name: 'Prepare Expressions' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Chara Studio' }))
        expect(screen.getByText(i18n.t('charaStudio.assistant.permissions'))).toBeVisible()
        expect(onStudio).toHaveBeenCalledTimes(3)
        const short = { ref: studio.ref, suggestion: { kind: 'expressions', instruction: 'Subtle blush.' } }
        const legacy = turn(2, 'assistant', savedRun.answer)
        legacy.message.metadata = { app_run: { ...savedRun, actions: [], studio: short } }
        rerender(<AppAssistantView {...view} turns={[turn(1, 'user', 'Regenerate all 8 expressions'), legacy]} />)
        fireEvent.click(screen.getByRole('button', { name: 'Prepare Expressions' }))
        expect(onStudio).toHaveBeenLastCalledWith({ ...short, suggestion: { ...short.suggestion, operation: 'regenerate' } })
        rerender(<AppAssistantView {...view} readOnly />)
        expect(screen.queryByRole('button', { name: 'Chara Studio' })).toBeNull()
    })
    it('invites a signed-out reader to log in', () => {
        const view = props({ signedIn: false })
        render(<AppAssistantView {...view} />)
        expect(screen.getByRole('heading', { name: 'Your guide to Reverie' })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Sign in to chat' }))
        expect(view.onLogin).toHaveBeenCalled()
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })

    it('greets with what it can read and drafts a starter question in the reader’s language', () => {
        const view = props()
        render(<AppAssistantView {...view} />)
        expect(screen.getByTestId('assistant-knowledge-summary')).toHaveTextContent('12 cards · 3 lorebooks')
        fireEvent.click(screen.getByRole('button', { name: /Summarize my library/ }))
        expect(view.onSend).not.toHaveBeenCalled()
        expect(screen.getByRole('textbox')).toHaveFocus()
        fireEvent.click(screen.getByRole('button', { name: /send message/i }))
        expect(view.onSend).toHaveBeenCalledWith(expect.stringMatching(/^Summarize my library: /))
    })

    it('retains the next question when the first message acquires an id, isolated by thread and workspace', () => {
        const view = props({ draftScope: 'author/workspace' })
        const active = { conversation_id: 4, kind: 'app' as const, title: 'New world' }
        const { rerender } = render(<AppAssistantView {...view} status="streaming" />)
        const input = () => screen.getByRole('textbox')
        fireEvent.change(input(), { target: { value: 'And the islands?' } })
        rerender(<AppAssistantView {...view} status="streaming" activeConversation={active} />)
        expect(input()).toHaveValue('And the islands?')
        rerender(<AppAssistantView {...view} activeConversation={{ ...active, conversation_id: 8 }} />)
        expect(input()).toHaveValue('')
        rerender(<AppAssistantView {...view} draftScope="author/other" activeConversation={active} />)
        expect(input()).toHaveValue('')
        rerender(<AppAssistantView {...view} activeConversation={active} />)
        expect(input()).toHaveValue('And the islands?')
        expect(view.onSend).not.toHaveBeenCalled()
    })

    it('keeps the history readable but sends nothing while the workspace is archived', () => {
        const view = props({
            readOnly: true,
            activeConversation: { conversation_id: 3, kind: 'app', title: 'Lore check' },
            turns: [turn(1, 'user', 'Where is my lore?'), turn(2, 'assistant', 'In Saltmarsh lore.')],
        })
        render(<AppAssistantView {...view} />)
        expect(screen.getByText('In Saltmarsh lore.')).toBeInTheDocument()
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'And the keeper?' } })
        expect(screen.getByRole('button', { name: /send message/i })).toBeDisabled()
        fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' })
        expect(view.onSend).not.toHaveBeenCalled()
        expect(screen.getAllByRole('button', { name: /Lore check/ }).length).toBeGreaterThan(0)
        expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
    })

    it('sends a request to search chats through the usual composer', () => {
        const question = 'Revisa los chats donde se mencione a Kai'
        const sendGate = vi.fn(() => true as const)
        const view = props({ sendGate })
        render(<AppAssistantView {...view} />)
        const input = screen.getByRole('textbox')
        fireEvent.change(input, { target: { value: question } })
        fireEvent.keyDown(input, { key: 'Enter' })

        expect(sendGate).toHaveBeenCalledTimes(1)
        expect(view.onSend).toHaveBeenCalledExactlyOnceWith(question)
        expect(input).toHaveValue('')
    })

    it('announces only the current reply and reserves the partial-text notice for a real interruption', () => {
        const history = [turn(1, 'user', 'Hi'), turn(2, 'assistant', 'Hello'), turn(3, 'user', 'Summarize my library')]
        const message = i18n.t('llmProfiles.recovery.TOOL_CONNECTION_UNAVAILABLE')
        const view = props({ turns: history, notice: { kind: 'error', message, canRetry: true } })
        const { rerender } = render(<AppAssistantView {...view} />)
        expect(screen.getAllByText(message)).toHaveLength(1)
        expect(screen.queryByText(i18n.t('streaming.replyCompleted'))).not.toBeInTheDocument()
        expect(screen.queryByText(i18n.t('streaming.interrupted'))).not.toBeInTheDocument()
        const failed = turn(4, 'assistant', 'Assistant turn failed.')
        failed.message.status = 'failed'
        rerender(<AppAssistantView {...view} notice={null} turns={[...history, failed]} />)
        expect(screen.queryByText(i18n.t('streaming.interrupted'))).not.toBeInTheDocument()
        const partial = { ...failed, isInterrupted: true, message: { ...failed.message, content: 'The library contains' } }
        rerender(<AppAssistantView {...view} turns={[...history, partial]} />)
        expect(screen.getByText('The library contains')).toBeVisible()
        expect(screen.getAllByRole('status').some(node => node.textContent === i18n.t('streaming.interrupted'))).toBe(true)
    })

    it('shows work in the thread before reply text and keeps the detail available while writing', () => {
        const question = turn(1, 'user', 'What could I add to my library?')
        const view = props({ status: 'streaming', turns: [question] })
        const { rerender } = render(<AppAssistantView {...view} />)
        expect(screen.getByText('Thinking')).toBeVisible()
        const search = { type: 'tool_progress' as const, tool: 'mw_search_content', step: 1 }
        const first = { ...search, response: 'Listing characters' }
        const second = { ...search, step: 2, response: 'Listing worlds' }
        rerender(<AppAssistantView {...view} activity={{ current: search, steps: [search] }} />)
        expect(screen.getByText('Searching your library', { selector: '[role="status"]' })).toBeVisible()
        expect(screen.queryByText('Thinking')).not.toBeInTheDocument()
        rerender(<AppAssistantView {...view} activity={{ current: second, steps: [first, second] }} />)
        const steps = screen.getByText('Listing worlds', { selector: '[role="status"]' })
        expect(steps).toBeVisible()
        expect(screen.getByText('Listing characters')).not.toBeVisible()
        fireEvent.click(steps)
        expect(screen.getByText('Listing characters')).toBeVisible()

        const reviewing = { current: { type: 'progress' as const, stage: 'generating' as const }, steps: [first, second] }
        rerender(<AppAssistantView {...view} activity={reviewing} />)
        expect(screen.getByText('Reviewing results')).toBeVisible()
        expect(screen.getByText('Listing characters')).toBeVisible()
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'What about items?' } })
        const writing = { ...turn(2, 'assistant', 'Your library'), isStreaming: true }
        rerender(<AppAssistantView {...view} activity={reviewing} turns={[question, writing]} />)
        expect(screen.getByText('Your library')).toBeVisible()
        expect(screen.queryByText('Reviewing results')).not.toBeInTheDocument()
        expect(screen.getByText('Listing characters')).toBeVisible()

        rerender(<AppAssistantView {...view} activity={{ ...reviewing, stopping: true }} turns={[question, writing]} />)
        expect(screen.getByRole('button', { name: 'Stopping response…' })).toBeDisabled()
        expect(screen.getByText('Stopping response…')).toBeVisible()

        const answer = turn(3, 'assistant', 'Your library could use another world.')
        answer.message.metadata = { app_run: { ...savedRun, answer: answer.message.content, actions: [], maps: [], evidence: [],
            steps: [{ tool: first.tool, response: first.response }, { tool: second.tool, response: second.response }] } }
        rerender(<AppAssistantView {...view} status="idle" turns={[question, answer]} />)
        expect(screen.getByText(answer.message.content)).toBeVisible()
        expect(screen.getByText('Tool activity')).toBeVisible()
        expect(screen.getByText('Listing characters')).not.toBeVisible()
        expect(screen.getByRole('textbox')).toHaveValue('What about items?')
        expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled()
    })

    it('collapses consecutive identical search descriptions in both the live disclosure and history', () => {
        const question = turn(1, 'user', 'que tarjetas tengo?')
        const steps = Array.from({ length: 5 }, (_, index) => ({
            type: 'tool_progress' as const, step: index + 1, tool: 'mw_search_content', response: 'Buscando tus tarjetas',
        }))
        const view = props({ status: 'streaming', turns: [question], activity: {
            current: { type: 'progress', stage: 'generating' }, steps,
        } })
        const spanish = i18n.cloneInstance({ lng: 'es' })
        const show = (p: AppAssistantViewProps) => <I18nextProvider i18n={spanish}><AppAssistantView {...p} /></I18nextProvider>
        const { rerender } = render(show(view))
        fireEvent.click(screen.getByText('Revisando resultados'))
        expect(screen.getByText('Buscando tus tarjetas')).toBeVisible()
        expect(screen.getByText('5 consultas')).toBeVisible()

        const reply = turn(2, 'assistant', 'Aquí tienes tus tarjetas.')
        reply.message.metadata = { app_run: { ...savedRun, answer: reply.message.content, actions: [], maps: [], evidence: [],
            steps: steps.map(({ tool, response }) => ({ tool, response })) } }
        rerender(show({ ...view, status: 'idle', activity: undefined, turns: [question, reply] }))
        expect(screen.getByText('5 consultas')).not.toBeVisible()
        fireEvent.click(screen.getByText('Actividad de herramientas'))
        expect(screen.getByText('Buscando tus tarjetas')).toBeVisible()
        expect(screen.getByText('5 consultas')).toBeVisible()
    })

    it('shows a real search count while waiting for the reply and omits activity for a direct reply', () => {
        const question = turn(1, 'user', 'What cards do I have?')
        const steps = [{ type: 'tool_progress' as const, step: 1, tool: 'mw_search_content', response: 'Listing cards' }]
        const view = props({ status: 'streaming', turns: [question] })
        const review = (result_count: number) => <AppAssistantView {...view}
            activity={{ current: { type: 'progress', stage: 'generating', result_count }, steps }} />
        const { rerender } = render(review(11))
        expect(screen.getByText('Reviewing 11 results')).toBeVisible()
        rerender(review(1))
        expect(screen.getByText('Reviewing one result')).toBeVisible()
        rerender(review(0))
        expect(screen.getByText('No matches in this search')).toBeVisible()

        const reply = turn(2, 'assistant', 'Hello!')
        reply.message.metadata = { app_run: { ...savedRun, answer: 'Hello!', actions: [], maps: [], evidence: [], steps: [] } }
        rerender(<AppAssistantView {...view} status="idle" turns={[turn(1, 'user', 'Hi'), reply]} />)
        expect(screen.getByText('Hello!')).toBeVisible()
        expect(screen.queryByText('Tool activity')).not.toBeInTheDocument()
    })

    it('uses a localized label while an edit is pending, even if its response claims it was saved', () => {
        const edit = { type: 'tool_progress' as const, tool: 'mw_patch_card', step: 1, response: 'The archivist was saved.' }
        const view = props({ status: 'streaming', turns: [turn(1, 'user', 'Edita la tarjeta')], activity: { current: edit, steps: [edit] } })
        render(<I18nextProvider i18n={i18n.cloneInstance({ lng: 'es' })}><AppAssistantView {...view} /></I18nextProvider>)
        expect(screen.getByText('Preparando cambios en la tarjeta')).toBeVisible()
        expect(screen.queryByText(edit.response)).not.toBeInTheDocument()
        expect(screen.queryByText(edit.tool)).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Detener respuesta' }))
        expect(view.onStop).toHaveBeenCalledOnce()
    })

    it('shows elapsed time only for longer waits, without announcing every tick or restarting on a tool call', () => {
        vi.useFakeTimers()
        try {
            const view = props({ status: 'streaming', turns: [turn(1, 'user', 'Review my chats')] })
            const { rerender } = render(<AppAssistantView {...view} />)
            act(() => vi.advanceTimersByTime(4000))
            expect(screen.queryByText('4s')).not.toBeInTheDocument()
            const tool = { type: 'tool_progress' as const, tool: 'mw_search_conversations', step: 1 }
            rerender(<AppAssistantView {...view} activity={{ current: tool, steps: [tool] }} />)
            act(() => vi.advanceTimersByTime(2000))
            expect(screen.getByText('6s')).toHaveAttribute('aria-hidden', 'true')
            const preamble = { ...turn(2, 'assistant', 'Let me check.'), isStreaming: true }
            rerender(<AppAssistantView {...view} turns={[...view.turns, preamble]} />)
            expect(screen.queryByText('6s')).not.toBeInTheDocument()
            rerender(<AppAssistantView {...view} activity={{ current: tool, steps: [tool] }} />)
            act(() => vi.advanceTimersByTime(1000))
            expect(screen.getByText('7s')).toBeVisible()
            rerender(<AppAssistantView {...view} status="idle" notice={{ kind: 'error', message: 'Connection lost' }} />)
            expect(screen.getByRole('alert')).toHaveTextContent('Connection lost')
            expect(screen.queryByText('7s')).not.toBeInTheDocument()
            expect(screen.queryByText('Searching conversations')).not.toBeInTheDocument()
        } finally {
            vi.useRealTimers()
        }
    })

    it('routes in-app links from replies through the page instead of the browser', () => {
        const view = props({
            activeConversation: { conversation_id: 3, kind: 'app', title: 'Lore check' },
            turns: [turn(1, 'user', 'Where is my lore?'), turn(2, 'assistant', 'Open [Saltmarsh lore](#/lorebook?lorebook=l1) or [the web](https://example.com).')],
        })
        render(<AppAssistantView {...view} />)
        const internal = screen.getByRole('link', { name: 'Saltmarsh lore' })
        expect(fireEvent.click(internal)).toBe(false)
        expect(view.onNavigateLink).toHaveBeenCalledWith('#/lorebook?lorebook=l1')

        fireEvent.click(screen.getByRole('link', { name: 'the web' }))
        expect(view.onNavigateLink).toHaveBeenCalledTimes(1)
    })

    it('leaves links meant for a new tab to the browser', () => {
        const view = props({
            activeConversation: { conversation_id: 3, kind: 'app', title: 'Lore check' },
            turns: [turn(1, 'user', 'What next?'), turn(2, 'assistant', 'Start from [Create world](#/world) or browse [Items](#/library?card_type=item).')],
        })
        render(
            <AssistantLinkContext.Provider value={AssistantReplyLink}>
                <AppAssistantView {...view} />
            </AssistantLinkContext.Provider>,
        )
        const create = screen.getByRole('link', { name: 'Create world' })
        expect(create).toHaveAttribute('target', '_blank')
        expect(create).toHaveAttribute('rel', 'noopener noreferrer')
        // jsdom cannot open tabs: stop the browser's own follow after the thread has had its say.
        create.addEventListener('click', (event) => event.preventDefault())
        fireEvent.click(create)
        expect(view.onNavigateLink).not.toHaveBeenCalled()
    })

    it('lists conversations and switches between them', () => {
        const view = props()
        render(<AppAssistantView {...view} />)
        const history = screen.getByRole('complementary', { name: 'Conversations' })
        fireEvent.click(within(history).getByRole('button', { name: /^Lore check/ }))
        expect(view.onSelectConversation).toHaveBeenCalledWith(3)
        fireEvent.click(within(history).getByRole('button', { name: 'New chat' }))
        expect(view.onNewConversation).toHaveBeenCalled()
    })

    it('tags every assistant’s conversation and filters the history by kind', () => {
        const view = props({
            conversations: [
                { conversation_id: 3, kind: 'app', title: 'Lore check', updated_at: '2026-10-10T09:00:00Z' },
                { conversation_id: 7, kind: 'card', card_type: 'character', card_id: 'c1', title: 'Untitled character', updated_at: '2026-10-09T09:00:00Z' },
                { conversation_id: 6, kind: 'lorebook', lorebook_id: 'l1', title: 'Saltmarsh lore', updated_at: '2026-10-08T09:00:00Z' },
            ],
            targetNames: new Map([['c1', 'Mira Vell']]),
        })
        render(<AppAssistantView {...view} />)
        const history = screen.getByRole('complementary', { name: 'Conversations' })
        const rows = () => within(history).getAllByRole('listitem').map((row) => row.textContent)
        // The live card name replaces the draft title the conversation started with.
        expect(rows()).toEqual([
            expect.stringMatching(/^Lore check.*Guide/),
            expect.stringMatching(/^Mira Vell.*Character/),
            expect.stringMatching(/^Saltmarsh lore.*Lorebook/),
        ])

        const filter = within(history).getByRole('combobox', { name: 'Show conversations from' })
        expect(filter).toHaveTextContent('All assistants')
        fireEvent.click(filter)
        expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['All assistants', 'Guide', 'Character', 'Lorebook'])
        fireEvent.click(screen.getByRole('option', { name: 'Character' }))
        expect(filter).toHaveTextContent('Character')
        expect(rows()).toEqual([expect.stringMatching(/^Mira Vell/)])
        fireEvent.click(filter)
        fireEvent.click(screen.getByRole('option', { name: 'All assistants' }))
        expect(rows()).toHaveLength(3)
    })

    it('hides the filters while the history holds a single assistant', () => {
        render(<AppAssistantView {...props()} />)
        const history = screen.getByRole('complementary', { name: 'Conversations' })
        expect(within(history).queryByRole('combobox')).not.toBeInTheDocument()
    })

    it('reads a card conversation and hands it to its editor instead of the composer', () => {
        const card = { conversation_id: 7, kind: 'card' as const, card_type: 'character' as const, card_id: 'c1', title: 'Untitled character' }
        const view = props({
            conversations: [card],
            activeConversation: card,
            targetNames: new Map([['c1', 'Mira Vell']]),
            turns: [turn(1, 'user', 'Make her an archivist.'), turn(2, 'assistant', 'Done.')],
        })
        render(<AppAssistantView {...view} />)
        const thread = screen.getByRole('region', { name: 'General assistant' })
        expect(within(thread).getByRole('banner')).toHaveTextContent('CharacterMira Vell')
        expect(within(thread).getByText('Make her an archivist.')).toBeInTheDocument()
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
        expect(within(thread).getByText('Character assistant')).toBeInTheDocument()
        expect(within(thread).getByText(/This conversation edits “Mira Vell”/)).toBeInTheDocument()

        fireEvent.click(within(thread).getByRole('button', { name: 'Continue in editor' }))
        expect(view.onContinueInEditor).toHaveBeenCalledWith(card)
    })

    it('continues a conversation that started on an unsaved draft in a new draft', () => {
        const draft = { conversation_id: 5, kind: 'lorebook' as const, lorebook_id: null, title: 'Untitled lorebook' }
        render(<AppAssistantView {...props({ conversations: [draft], activeConversation: draft, turns: [turn(1, 'user', 'Start a lorebook.')] })} />)
        expect(screen.getByText('Lorebook assistant')).toBeInTheDocument()
        expect(screen.getByText(/started on an unsaved draft/)).toBeInTheDocument()
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })

    it('shows what reaches the model and lets the reader toggle sources and focus', () => {
        const view = props()
        render(<AppAssistantView {...view} />)
        expect(screen.queryByRole('switch')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Show what the assistant knows' }))
        const panel = screen.getByRole('dialog', { name: 'What the assistant knows' })
        expect(within(panel).getByText('3 lorebooks')).toBeInTheDocument()

        const lorebooks = within(panel).getByRole('switch', { name: 'Include Lorebooks' })
        expect(lorebooks).toHaveAttribute('aria-checked', 'false')
        fireEvent.click(lorebooks)
        expect(view.knowledge.onToggle).toHaveBeenCalledWith('lorebooks', true)

        fireEvent.click(within(panel).getByRole('button', { name: 'Remove Saltmarsh lore from focus' }))
        expect(view.knowledge.onRemoveFocus).toHaveBeenCalledWith(expect.objectContaining({ kind: 'lorebook', id: 'l1' }))
    })

    it('explains a server without the assistant instead of inviting questions', () => {
        const onRecheck = vi.fn()
        const view = props({ unavailable: true, onRecheck, modelControl: null })
        render(<AppAssistantView {...view} />)
        expect(screen.getByRole('heading', { name: 'The assistant is not switched on here yet' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /Summarize my library/ })).not.toBeInTheDocument()
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()

        const composer = screen.getByRole('textbox', { name: 'The assistant is not available on this server yet.' })
        fireEvent.change(composer, { target: { value: 'Hello?' } })
        fireEvent.keyDown(composer, { key: 'Enter' })
        expect(view.onSend).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
        expect(onRecheck).toHaveBeenCalled()
    })

    it('surfaces a notice with retry above the composer', () => {
        const view = props({ notice: { kind: 'error', message: 'Model overloaded', canRetry: true } })
        render(<AppAssistantView {...view} />)
        expect(screen.getByRole('alert')).toHaveTextContent('Model overloaded')
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
        expect(view.onRetry).toHaveBeenCalled()
    })
})

it('changes the app assistant model without changing sources, focused cards or the question', async () => {
    authSession.authenticate('writer', 'FAKE_TOKEN')
    setAllTestFeatureFlags(true)
    const server = pretendModelApi(builtinText())
    const read = vi.spyOn(apiService, 'getAiContext').mockImplementation(server.api.getAiContext)
    const write = vi.spyOn(apiService, 'pickAiModel').mockImplementation(server.api.pickAiModel)
    try {
        const view = props({ modelControl: <ModelPicker feature="app_assistant" /> })
        render(<AppAssistantView {...view} />)
        const prompt = 'Find this scene without modifying the sources'
        fireEvent.change(screen.getByRole('textbox'), { target: { value: prompt } })
        fireEvent.click(await screen.findByRole('button', { name: /^Model for .*Lyra/ }))
        fireEvent.click(screen.getByRole('option', { name: /Atlas.*Northern Star/ }))
        expect(await screen.findByRole('button', { name: /^Model for .*Atlas.*Northern Star/ })).toBeInTheDocument()
        expect(write).toHaveBeenCalledExactlyOnceWith('app_assistant', server.document().models[1].profile_id)
        expect(view.knowledge?.onToggle).not.toHaveBeenCalled()
        expect(view.knowledge?.onRemoveFocus).not.toHaveBeenCalled()
        expect(screen.getByRole('textbox')).toHaveValue(prompt)
        expect(view.onSend).not.toHaveBeenCalled()
    } finally {
        read.mockRestore()
        write.mockRestore()
        act(() => authSession.continueSignedOut())
    }
})
