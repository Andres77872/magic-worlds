import { API_BASE_URL } from '@/infrastructure/api/baseUrl'
import { apiStorageOrigin, workspaceStorageKey } from '@/shared/workspaceStorage'
import type { Lorebook } from '@/shared/types/lorebook.types'
import { generateUUID } from '@/utils/uuid'
import { pageHash } from '@/features/gallery/galleryLinks'
import { takeAssistantConversation } from '@/features/creation/common/components/assistant/assistantHandoff'

// A tab can have multiple unfinished books. The hash identifies one; an
// explicit conversation handoff finds its author-owned draft, never a turn snapshot.
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const root = pageHash('lorebook')
export function newLorebookDraftHash() { return `${root}?new=1` }
/** A cloned tab can start at the same version. Independent edits must never
 * make its draft eligible for a proposal from the other tab. */
export function newDraftVersion(): number {
    const [hi, lo] = crypto.getRandomValues(new Uint32Array(2))
    return (hi & 0xfffff) * 0x100000000 + lo
}
export function draftStorageScope(userHash: string | null, workspaceId: string | null) {
    return userHash && workspaceId ? workspaceStorageKey('magic-worlds:lorebook-editor:v1',
        { apiOrigin: apiStorageOrigin(API_BASE_URL), userHash, workspaceId }) : null
}

export type PendingCreation = 'save' | 'apply' | 'lookup' | null

interface Checkpoint {
    key: string
    version: number
    draft: Lorebook
    base: Lorebook
    dirty: boolean
    pendingCreate: PendingCreation
    submitted: Lorebook | null
    conversationId: number | null
    selectedId?: string
    chipInputs: Record<string, string>
    /** What the copilot did and said about this draft. It checks its own copy when it takes it back. */
    copilot?: unknown
}

function read(scope: string | null, key: string | null): Checkpoint | null {
    if (!scope || !key || !UUID.test(key)) return null
    try {
        const raw = sessionStorage.getItem(`${scope}:draft:${key}`)
        if (!raw) return null
        const item = JSON.parse(raw)
        const book = (b: Lorebook | null) => !!b && typeof b.id === 'string' && typeof b.name === 'string'
            && !!b.settings && Array.isArray(b.tags) && Array.isArray(b.entries) && Array.isArray(b.attachments)
            && b.entries.every(e => e && typeof e.id === 'string' && typeof e.title === 'string' && typeof e.content === 'string'
                && Array.isArray(e.keys) && Array.isArray(e.secondaryKeys))
        if (item.base === 'draft') item.base = item.draft
        if (item.submitted === 'draft') item.submitted = item.draft
        return item.key === key && Number.isSafeInteger(item.version) && item.version >= 0
            && (item.conversationId === null || Number.isSafeInteger(item.conversationId) && item.conversationId > 0)
            && book(item.draft) && book(item.base) && item.base.id === item.draft.id
            && item.chipInputs && typeof item.chipInputs === 'object' && !Array.isArray(item.chipInputs)
            && Object.entries(item.chipInputs).every(([key, text]) => typeof text === 'string'
                && (key === 'tags' || /^(keys|secondaryKeys):.+$/.test(key)))
            && (item.submitted === null || book(item.submitted)) && typeof item.dirty === 'boolean'
            && [null, 'save', 'apply', 'lookup'].includes(item.pendingCreate) ? item : null
    } catch { return null }
}

export function openLorebookDraft(scope: string | null, hash: string, editing: Lorebook | null, blank: () => Lorebook): Checkpoint {
    const params = new URLSearchParams(hash.split('?')[1])
    const explicit = params.get('draft'), chat = takeAssistantConversation(hash)?.conversationId
    let key = explicit && UUID.test(explicit) ? explicit : null
    const fresh = params.get('new') === '1'
    if (scope && !fresh && !key && !editing?.id && !params.has('lorebook')) {
        try {
            if (chat) key = localStorage.getItem(`${scope}:chat:${chat}`)
            else key = sessionStorage.getItem(`${scope}:active`)
        } catch { /* A fresh tab still has an identity in its URL. */ }
    }
    if (scope && !key && !fresh && editing?.id) {
        try { key = sessionStorage.getItem(`${scope}:book:${editing.id}`) } catch { /* storage unavailable */ }
    }
    const found = read(scope, key)
    if (found && (explicit || !editing?.id || found.draft.id === editing.id)) return found
    const draft = fresh || explicit ? blank() : editing ?? blank()
    const known = key && UUID.test(key) ? key : null
    // A second tab may know the identity but not own a copy of the draft.
    // Probe for a committed book and don't match a version from the other tab.
    return { key: known ?? generateUUID(), version: known ? newDraftVersion() : 0, draft, base: draft,
        dirty: false, pendingCreate: known && !draft.id ? 'lookup' : null, submitted: null,
        conversationId: chat ?? null, chipInputs: {} }
}

export function saveLorebookDraft(scope: string | null, state: Checkpoint) {
    if (!scope) return false
    try {
        sessionStorage.setItem(`${scope}:draft:${state.key}`, JSON.stringify({ ...state,
            base: state.base === state.draft ? 'draft' : state.base,
            submitted: state.submitted === state.draft ? 'draft' : state.submitted,
        }))
        if (state.draft.id) sessionStorage.setItem(`${scope}:book:${state.draft.id}`, state.key)
        else sessionStorage.setItem(`${scope}:active`, state.key)
        // Only opaque pointers leave the tab. The authored draft is tab-local.
        if (state.conversationId && !chatOwnsAnotherDraft(scope, state.conversationId, state.key))
            localStorage.setItem(`${scope}:chat:${state.conversationId}`, state.key)
        return true
    } catch { return false }
}

export function finishLorebookDraft(scope: string | null, key: string) {
    if (!scope) return
    try {
        const id = read(scope, key)?.draft.id
        if (id && sessionStorage.getItem(`${scope}:book:${id}`) === key) sessionStorage.removeItem(`${scope}:book:${id}`)
        sessionStorage.removeItem(`${scope}:draft:${key}`)
        if (sessionStorage.getItem(`${scope}:active`) === key) sessionStorage.removeItem(`${scope}:active`)
        // The independent chat -> key pointer stays valid: the chat may
        // still be unbound after a manual first save.
    } catch { /* A completed draft does not require storage. */ }
}

export function chatOwnsAnotherDraft(scope: string | null, chat: number, key: string) {
    try {
        const existing = scope && localStorage.getItem(`${scope}:chat:${chat}`)
        return Boolean(existing && existing !== key)
    } catch { return false }
}
