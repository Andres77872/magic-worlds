import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

export const AssistantDock = createContext<HTMLDivElement | null>(null)

// The router owns this in-memory journal. A different login gets a new journal.
// Never persist questions, model credentials or document snapshots here.
export function createMessageDrafts(owner: string | null = null) {
    const drafts = new Map<string, string>()
    const listeners = new Set<() => void>()
    return {
        owner,
        subscribe(listener: () => void) {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
        },
        read: (key: string) => drafts.get(key) ?? '',
        write(key: string, value: string) {
            if (value) drafts.set(key, value)
            else drafts.delete(key)
            listeners.forEach(notify => notify())
        },
    }
}

export const AssistantDrafts = createContext<ReturnType<typeof createMessageDrafts> | null>(null)

export function useMessageDraft(scope: string, conversation: number | null, streaming: boolean, document?: string | null) {
    const owner = useContext(AssistantDrafts)
    const [local] = useState(createMessageDrafts)
    const store = owner ?? local
    const key = (id: number | null) => JSON.stringify([scope, document, id])
    const current = key(conversation)
    const previous = useRef({ store, scope, document, conversation, key: current })
    useLayoutEffect(() => {
        const before = previous.current
        previous.current = { store, scope, document, conversation, key: current }
        if (before.scope !== scope || before.store !== store || before.key === current || conversation == null) return
        // A first send can create the thread, then its document, while the author types a follow-up.
        const assignedThread = streaming && before.conversation == null && before.document === document
        const assignedDocument = before.conversation === conversation && before.document?.startsWith('draft:') && document && !document.startsWith('draft:')
        if (!assignedThread && !assignedDocument) return
        const followUp = store.read(before.key)
        if (!followUp || store.read(current)) return
        store.write(current, followUp)
        store.write(before.key, '')
    }, [store, scope, document, conversation, current, streaming])
    const value = useSyncExternalStore(store.subscribe, () => store.read(current))
    return {
        value,
        change: (text: string) => store.write(current, text),
        clear: (id: number | null) => store.write(key(id), ''),
    }
}
