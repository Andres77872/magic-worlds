import type { AssistantAdapter } from '@/features/creation/common/components/assistant/assistantModel'

const TITLE_MAX = 80

/** A conversation title from the opening question: first line, clipped. */
export function titleFromQuestion(text: string): string {
    const line = text.split('\n').find((part) => part.trim())?.trim() ?? ''
    return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1).trimEnd()}…` : line
}

/**
 * App chats remain unbound. A turn can carry one explicit card/lorebook editing
 * target, with backend-owned reads and receipts; novels remain read-only.
 */
export const appAssistantAdapter: AssistantAdapter<'app'> = {
    kind: 'app',
    lifecycle: 'page',
    scope: () => ({ kind: 'app' }),
    title: (_binding, firstMessage) => titleFromQuestion(firstMessage),
    turnBody: (binding, message) => ({
        kind: 'app',
        message,
        // Only a text reply carries the client's digest; a tools turn reads saved content on the server.
        ...(binding.tools?.enabled ? {} : { context: binding.context }),
        locale: binding.locale,
        page: binding.page,
        ...(binding.tools ? { tools: structuredClone(binding.tools) } : {}),
    }),
}
