import type { AssistantAdapter } from '@/features/creation/common/components/assistant/assistantModel'

const TITLE_MAX = 80

/** A conversation title from the opening question: first line, clipped. */
export function titleFromQuestion(text: string): string {
    const line = text.split('\n').find((part) => part.trim())?.trim() ?? ''
    return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1).trimEnd()}…` : line
}

/**
 * App chats remain unbound. A turn carries its tool policy: what it may read and,
 * at most, one explicit card/lorebook editing target. The server reads the saved
 * content and keeps the receipts; novels remain read-only.
 */
export const appAssistantAdapter: AssistantAdapter<'app'> = {
    kind: 'app',
    lifecycle: 'page',
    scope: () => ({ kind: 'app' }),
    title: (_binding, firstMessage) => titleFromQuestion(firstMessage),
    turnBody: (binding, message) => ({
        kind: 'app',
        message,
        locale: binding.locale,
        page: binding.page,
        tools: structuredClone(binding.tools),
    }),
}
