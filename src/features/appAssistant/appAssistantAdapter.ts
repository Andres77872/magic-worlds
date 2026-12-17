import type { AssistantAdapter } from '@/features/creation/common/components/assistant/assistantModel'

const TITLE_MAX = 80

/** A conversation title from the opening question: first line, clipped. */
export function titleFromQuestion(text: string): string {
    const line = text.split('\n').find((part) => part.trim())?.trim() ?? ''
    return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1).trimEnd()}…` : line
}

/** Each turn carries the current permissions. A saved action never binds the next request. */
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
