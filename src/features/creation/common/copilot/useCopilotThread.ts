/**
 * What an editor's copilot keeps of the chat beside it: which conversation it is
 * about, what the editor itself said in it, and the one request that runs at a
 * time. The card creators and the lorebook studio share it; what a reply does to
 * the document is up to each.
 */
import { useRef, useState } from 'react'
import { ensureModelKey } from '@/shared/ai/keyGate'
import type { CopilotAsk } from '@/shared/types/assistant.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import { makeRequestId } from '@/utils/uuid'
import type { CopilotChatHandle, CopilotThread } from '../components/assistant/assistantModel'
import type { LogAnchor } from './copilotLog'

const NO_THREAD: CopilotThread = { busy: false, ready: false, conversationId: null, last: null }

/** Something the editor said in the chat, after the message it followed. */
export type ThreadEntry<Body> = Body & { id: string; after: LogAnchor | null }

export interface CopilotThreadOptions<Body> {
    /** The activity its messages run on, for the key a provider may ask for. */
    feature: LlmFeature
    readOnly: boolean
    /** Work of the editor's own is running: a request waits for it. */
    blocked: boolean
    isAuthenticated: boolean
    onAuthRequired: () => void
    /** The author went on to something else: what was asked of them no longer waits for an answer. */
    close: (log: readonly ThreadEntry<Body>[]) => ThreadEntry<Body>[]
}

export function useCopilotThread<Body extends object, Run>({
    feature, readOnly, blocked, isAuthenticated, onAuthRequired, close,
}: CopilotThreadOptions<Body>) {
    const chat = useRef<CopilotChatHandle | null>(null)
    const [thread, setThread] = useState<CopilotThread>(NO_THREAD)
    const threadNow = useRef<CopilotThread>(NO_THREAD)
    const [log, setLog] = useState<ThreadEntry<Body>[]>([])
    const [running, setRunning] = useState<Run | null>(null)
    /** Whether the request that runs got a reply, to tell a turn that answered from one that failed. */
    const answered = useRef(false)
    /** The conversation about this document. The chat goes back to it when it is on the page again: after a reload, or when another view gives way to the form. */
    const [conversationId, setConversation] = useState<number | null>(null)
    const conversationNow = useRef<number | null>(null)
    const busy = blocked || thread.busy || running !== null

    const follow = (id: number | null) => {
        conversationNow.current = id
        setConversation(id)
    }
    const onHandle = (handle: CopilotChatHandle | null) => {
        chat.current = handle
        if (!handle) {
            threadNow.current = NO_THREAD
            setThread(NO_THREAD)
        } else if (conversationNow.current !== null) void handle.selectConversation(conversationNow.current, { quiet: true })
    }
    return {
        thread,
        log,
        setLog,
        running,
        busy,
        conversationId,
        /** Says something in the chat, after the last message. */
        push: (...entries: Body[]) =>
            setLog((prev) => [
                ...close(prev),
                ...entries.map((entry) => ({ ...entry, id: makeRequestId('mw-copilot'), after: threadNow.current.last })),
            ]),
        /** Sends what a button asks for, as a message the author can read in the chat. `keep`: what the editor had asked still waits. */
        request: async (run: Run, text: string, { ask, keep = false }: { ask?: CopilotAsk; keep?: boolean } = {}) => {
            if (busy || readOnly) return
            if (!isAuthenticated) return onAuthRequired()
            if (!keep) setLog(close)
            setRunning(run)
            answered.current = false
            try {
                if (!(await ensureModelKey(feature))) return
                await chat.current?.send(text, { ...(ask ? { ask } : {}), tag: run })
                // What went wrong is told in the chat, with a way to try again.
                if (!answered.current) chat.current?.openPanel()
            } finally {
                setRunning(null)
            }
        },
        gotReply: () => {
            answered.current = true
        },
        openPanel: () => chat.current?.openPanel(),
        focus: () => chat.current?.focus(),
        onHandle,
        onThread: (next: CopilotThread) => {
            const before = threadNow.current
            threadNow.current = next
            setThread(next)
            if (next.conversationId === before.conversationId) return
            // Another conversation is on screen: what the editor had said belongs to the one before.
            if (before.conversationId !== null) setLog([])
            if (next.conversationId !== null || before.conversationId !== null) follow(next.conversationId)
        },
        onNewChat: () => {
            follow(null)
            setLog([])
        },
        /** Goes back to what the tab had kept of an unsaved document. */
        restore: (kept: { conversationId: number | null; log: ThreadEntry<Body>[] }) => {
            setLog(kept.log)
            if (kept.conversationId === null) return
            follow(kept.conversationId)
            if (chat.current) onHandle(chat.current)
        },
    }
}
