import type { Mock } from 'vitest'
import type {
    AssistantChatMessage,
    AssistantConversation,
    AssistantKind,
    AssistantProposalChange,
    AssistantStreamEvent,
    AssistantTurnResponse,
} from '@/shared/types/assistant.types'
import type { LorebookProposal } from '@/shared/types/lorebook.types'

const SCOPES: Record<AssistantKind, Partial<AssistantConversation>> = {
    card: { card_type: 'world', card_id: null },
    lorebook: { lorebook_id: null },
    app: {},
    novel:{story_id:'story-1'},
}

/** An idle conversation of one kind, with that kind's scope fields. */
export function assistantConversationFixture(kind: AssistantKind, overrides: Partial<AssistantConversation> = {}): AssistantConversation {
    return { conversation_id: 2, kind, ...SCOPES[kind], active_request_id: null, ...overrides }
}

/**
 * Complete assistant result, including the frozen execution provenance. The
 * document kinds end with a tool message; `app` ends with the reply.
 */
export function assistantTurnFixture<K extends AssistantKind>(
    kind: K,
    requestId: string,
    overrides: Partial<AssistantTurnResponse<K>> = {},
): AssistantTurnResponse<K> {
    const conversation = overrides.conversation ?? assistantConversationFixture(kind)
    const base = { conversation_id: conversation.conversation_id, status: 'completed' as const, metadata: { request_id: requestId } }
    const user: AssistantChatMessage = overrides.user_message ?? { ...base, message_id: 20, sequence_no: 1, role: 'user', content: 'Generate it' }
    const core = {
        request_id: requestId,
        llm_execution: { execution_id: '11111111-1111-4111-8111-111111111111', profile_id: '22222222-2222-4222-8222-222222222222',
            revision_id: '33333333-3333-4333-8333-333333333333', resolution_source: 'system_default' as const, credential_mode: 'platform' as const, replayed: false },
        conversation,
        user_message: user,
    }
    if (kind === 'app' || kind === 'novel') {
        const assistant: AssistantChatMessage = overrides.assistant_message
            ?? { ...base, message_id: 21, sequence_no: 2, role: 'assistant', content: 'Done.', metadata: { request_id: requestId, usage: null } }
        return { ...core, assistant_message: assistant, messages: [user, assistant], ...overrides } as AssistantTurnResponse<K>
    }
    const tool_name = kind === 'card' ? 'mw_no_card_change' : 'mw_no_lorebook_change'
    const assistant: AssistantChatMessage = overrides.assistant_message ?? { ...base, message_id: 21, sequence_no: 2, role: 'assistant', content: 'Done.',
        tool_name, tool_calls: [{ id: 'call-test', type: 'function', function: { name: tool_name, arguments: '{"response":"Done."}' } }] }
    const documentOverrides = overrides as Partial<AssistantTurnResponse<'card' | 'lorebook'>>
    const tool: AssistantChatMessage = documentOverrides.tool_message
        ?? { ...base, message_id: 22, sequence_no: 3, role: 'tool', content: '{"applied_actions":[],"target_id":null}', tool_call_id: 'call-test', tool_name }
    return {
        ...core, assistant_message: assistant, tool_message: tool,
        messages: [user, assistant, tool], target: null, target_cas: null, applied_actions: [],
        ...overrides,
    } as AssistantTurnResponse<K>
}

/** The final event of a turn that proposes changes for the open form. Nothing is saved, so it has no target. */
export function proposalEvent(requestId: string, changes: AssistantProposalChange[], said = 'Done.'): AssistantStreamEvent<'card'> {
    const turn = assistantTurnFixture('card', requestId)
    const assistant = { ...turn.assistant_message, content: said }
    const tool = { ...turn.tool_message, content: JSON.stringify({ applied_actions: [], target_id: null, proposal: { changes } }) }
    return { type: 'final', ...turn, assistant_message: assistant, tool_message: tool, messages: [turn.user_message, assistant, tool], proposal: { changes } }
}

interface Scripted {
    said: string
    /** Held until this settles. */
    until?: Promise<unknown>
}

interface ScriptedReply extends Scripted {
    /** What it proposes. Without it the reply only talks. */
    changes?: AssistantProposalChange[]
    /** What the tool call carries besides its text: quick replies, a review, changes by attribute. */
    args?: Record<string, unknown>
}

interface ScriptedLoreReply extends Scripted {
    /** What it proposes. Without it the reply only talks. */
    changes?: LorebookProposal['changes']
}

/** How one kind of conversation writes a reply down. */
interface Written {
    tool_name: string
    args?: Record<string, unknown>
    result?: Record<string, unknown>
    event?: Record<string, unknown>
}

/**
 * A conversation about a document that keeps every turn, as the server does. Each
 * message is answered by the next reply in line, and `asked` has what was sent.
 */
function scriptedChat<R extends Scripted>(
    kind: 'card' | 'lorebook', streamAssistantMessage: Mock, write: (reply: R, requestId: string, body: Record<string, unknown>) => Written,
) {
    const messages: AssistantChatMessage[] = []
    const replies: R[] = []
    const asked: Record<string, unknown>[] = []
    streamAssistantMessage.mockImplementation(async (_id: number, body: { message: string }, onEvent: (event: unknown) => void, options: { requestId: string }) => {
        const sent = body as unknown as Record<string, unknown>
        asked.push(sent)
        const reply = replies.shift() ?? ({ said: 'Done.' } as R)
        await reply.until
        const { requestId } = options
        const { tool_name, args = {}, result = {}, event = {} } = write(reply, requestId, sent)
        const first = messages.length + 1
        const at = (offset: number) => ({ message_id: 100 + first + offset, sequence_no: first + offset, conversation_id: 2, status: 'completed' as const, metadata: { request_id: requestId } })
        const turn = assistantTurnFixture(kind, requestId, {
            user_message: { ...at(0), role: 'user', content: body.message },
            assistant_message: { ...at(1), role: 'assistant', content: reply.said, tool_name,
                tool_calls: [{ id: 'call-test', type: 'function', function: { name: tool_name, arguments: JSON.stringify({ response: reply.said, ...args }) } }] },
            tool_message: { ...at(2), role: 'tool', tool_call_id: 'call-test', tool_name,
                content: JSON.stringify({ applied_actions: [], target_id: null, ...result }) },
        })
        messages.push(turn.user_message, turn.assistant_message, turn.tool_message)
        onEvent({ type: 'final', ...turn, messages: [...messages], ...event })
    })
    return { asked, messages, reply: (said: string, rest: Omit<R, 'said'> = {} as Omit<R, 'said'>) => { replies.push({ said, ...rest } as R) } }
}

/** A card conversation. What a reply proposes comes with it and stays in its tool message. */
export function scriptedCardChat(streamAssistantMessage: Mock) {
    return scriptedChat<ScriptedReply>('card', streamAssistantMessage, ({ changes, args }) => {
        const proposal = changes ? { proposal: { changes } } : {}
        return { tool_name: changes ? 'mw_patch_card' : 'mw_no_card_change', args, result: proposal, event: proposal }
    })
}

/** A lorebook conversation. What a reply proposes is a record of its own, which `listLorebookProposals` reads. */
export function scriptedLoreChat(streamAssistantMessage: Mock, listLorebookProposals: Mock) {
    const proposals: LorebookProposal[] = []
    listLorebookProposals.mockImplementation(async () => [...proposals].reverse())
    const chat = scriptedChat<ScriptedLoreReply>('lorebook', streamAssistantMessage, ({ changes }, requestId, body) => {
        if (!changes) return { tool_name: 'mw_no_lorebook_change' }
        proposals.push({
            version: 1, request_id: requestId, book_id: (body.current as { id?: string } | null)?.id ?? null, base_stamp: (body.write_stamp as string) ?? null,
            draft_key: (body.draft_key as string) ?? null, draft_version: (body.draft_version as number) ?? null, review_hash: 'c'.repeat(64), changes, receipt: null,
        })
        return { tool_name: 'mw_propose_lorebook' }
    })
    return { ...chat, proposals }
}

/** A new entry as the server proposes it: every field, with its own defaults for what the reply left out. */
export function proposedEntry(id: string, title: string, fields: Record<string, unknown> = {}): LorebookProposal['changes'][number] {
    return {
        op: 'add', id, title, before: null,
        after: {
            title, entryType: 'other', content: '', keys: [], secondaryKeys: [], selectiveLogic: 'any', enabled: true, caseSensitive: false,
            matchWholeWords: true, regex: false, insertionOrder: 0, priority: 0, insertionPosition: 'before_context', tokenBudget: null, ...fields,
        },
    }
}
