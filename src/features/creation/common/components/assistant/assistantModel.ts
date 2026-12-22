/**
 * The assistant model shared by every assistant surface: the card creators'
 * and lorebook studio's floating panels and the `#/assistant` page. A kind
 * plugs into `useAssistant` through an adapter of pure functions; the hook owns
 * the conversation, streaming, CAS snapshot, and recovery state.
 */
import type { ReactNode } from 'react'
import type { LlmFeature } from '@/shared/types/llm.types'
import type { NovelAssistantTurnPreview } from '@/shared/types/storyAssistant.types'
import type { Lorebook } from '@/shared/types/lorebook.types'
import type {
    AssistantCardType,
    AssistantChatMessage,
    AssistantConversation,
    AssistantConversationScope,
    AssistantDocumentReference,
    AssistantKind,
    AssistantProposalChange,
    AssistantStreamEvent,
    AssistantTargetCas,
    AssistantTargetOf,
    AssistantTurnRequest,
    CopilotAsk,
} from '@/shared/types/assistant.types'
import type { AssistantTurnBase } from './appliedActions'

export type AssistantStatus = 'idle' | 'initializing' | 'switching' | 'streaming'

/** Ephemeral progress belongs to the running request. History uses the verified app_run instead. */
export interface AssistantActivity {
    current?: Extract<AssistantStreamEvent, { type: 'tool_progress' | 'progress' }>
    stopping?: boolean
    steps: Extract<AssistantStreamEvent, { type: 'tool_progress' }>[]
}

/**
 * Raised by an adapter (never by the server) when the prompt the reader reviewed
 * no longer describes its source or conversation: the turn is not sent until it
 * is reviewed again.
 */
export const ASSISTANT_REVIEW_STALE = 'ASSISTANT_REVIEW_STALE'

export interface AssistantNotice {
    kind: 'error' | 'info'
    message: string
    canRetry?: boolean
    canReload?: boolean
}

/** One visible chat turn (user or assistant) as the message list renders it. */
export interface AssistantTurn extends AssistantTurnBase {
    isStreaming: boolean
    isInterrupted: boolean
}

/** What each kind's surface hands the hook on every render. */
export interface AssistantBindings {
    novel:{storyId:string;title:string;preview:NovelAssistantTurnPreview|null}
    card: {
        cardType: AssistantCardType
        visualStudio?: boolean
        /** The saved card being edited; null while it is still a draft form. */
        targetId: string | null
        title: string
        /** The live form payload, including unsaved edits. */
        current: Record<string, unknown>
        /** Dirty editor content must stay local when the assistant saves a change. */
        savedOnly?: boolean
        /**
         * The reply's change comes back for the form on screen and the server writes
         * nothing: neither a new card nor the saved one. The form hears of it through
         * `onProposal`.
         */
        propose?: boolean
        /** What a turn that proposes reads beside the form. */
        sources?: AssistantDocumentReference[]
    }
    lorebook: {
        targetId: string | null
        title: string
        /** The book as the studio shows it, including unsaved edits. */
        current: Lorebook
        /** A reply's changes come back for the studio's draft, through `onProposal`. */
        propose: true
        /** What a turn reads beside the book. */
        sources?: AssistantDocumentReference[]
        /** The unsaved draft's identity and version, sent while the book has no saved id. */
        draftKey: string
        draftVersion: number
    }
    app: {
        locale: 'en' | 'es'
        /** Hash route the reader opened the assistant from. */
        page: string | null
        /** What the turn may read and edit. The server reads the saved content itself. */
        tools: import('@/shared/types/appAssistantTools.types').AppAssistantTools
    }
}

/** A completed turn that proposes: what it would change in the form on screen. */
export interface AssistantProposal {
    requestId: string
    /** What the surface sent along with the message that asked for it; undefined after a reload. */
    tag: unknown
    /** Null when the reply changes nothing. */
    changes: AssistantProposalChange[] | null
    reply: AssistantChatMessage
}

/** Where the conversation is, for what the editor puts beside its messages. */
export interface CopilotThread {
    /** A reply is on its way. */
    busy: boolean
    /** The conversation the panel had is on screen; false while it loads or changes. */
    ready: boolean
    conversationId: number | null
    /** The last message shown. */
    last: { id: number; sequence: number } | null
}

/** What the editor's own buttons can do in the chat. */
export interface CopilotChatHandle {
    openPanel: () => void
    /** The author's next word is a message: they go on typing in the box. */
    focus: () => void
    /** Settles when the turn ends, whatever came of it. */
    send: (text: string, options: { ask?: CopilotAsk; tag?: unknown }) => Promise<void>
    selectConversation: (id: number, options?: { quiet?: boolean }) => Promise<void>
}

/**
 * The editor beside a chat whose turns propose: it hears each proposal, and adds
 * to the thread what the messages alone do not say (what went into the form, its
 * own questions, its review).
 */
export interface CopilotChat {
    onHandle: (handle: CopilotChatHandle | null) => void
    onThread: (thread: CopilotThread) => void
    onProposal: (proposal: AssistantProposal) => void
    /** The author started a new chat. */
    onNewChat: () => void
    /** What the copilot says before the first message. */
    intro: ReactNode
    /** The shortcuts above the message box. */
    chips: ReactNode
    placeholder: string
    /**
     * The first word on a message the author typed: `true` when the editor took it (the answer
     * to its question), or why it cannot take it, which leaves the text in the box.
     */
    take: (text: string) => boolean | string
    /** The next message is for the editor itself, so it needs no key of a chat model. */
    takesNext: boolean
    /** The editor's own entries, each after the message it followed. */
    entries: readonly { id: string; after: { id: number; sequence: number } | null; node: ReactNode }[]
    /** What goes under a reply, inside its bubble. */
    footer: (turn: AssistantTurn) => ReactNode
    /** Work of the editor's own that the message box can stop, such as a whole card being written. */
    onStop?: () => void
    /** The activities this chat may ask a provider key for. */
    keyFeatures: readonly LlmFeature[]
}

/** Whether this binding's turns come back as proposals. */
export const proposesChanges = (binding: object): boolean => 'propose' in binding && binding.propose === true

/** The saved target as the server holds it, read right before a turn is sent. */
export interface AssistantBoundTarget<K extends AssistantKind> {
    target: AssistantTargetOf<K> | null
    cas: AssistantTargetCas
    /** The exact history head read beside this source snapshot. */
    conversation?: AssistantConversation
}

/** Per-kind behavior for `useAssistant`. Module-level constants of pure functions. */
export interface AssistantAdapter<K extends AssistantKind> {
    kind: K
    /**
     * `panel` opens on demand, lists its own scope and resumes the newest (or a
     * handed-off) conversation; `page` is always open, lists every assistant's
     * history and honours a deep link.
     */
    lifecycle: 'panel' | 'page'
    scope: (binding: AssistantBindings[K]) => AssistantConversationScope<K>
    /** Title for a conversation created by the first message. */
    title: (binding: AssistantBindings[K], firstMessage: string) => string
    /**
     * The turn body comes from a step the reader reviewed, so the hook cannot
     * build it again by itself: Retry is offered only for a retained request.
     */
    reviewed?: boolean
    /** The turn body; `bound` is set when the conversation edits a saved target, `ask` when a button of the editor sent it. */
    turnBody: (binding: AssistantBindings[K], message: string, bound: AssistantBoundTarget<K> | null, ask?: CopilotAsk) => AssistantTurnRequest<K>
}

export function conversationKey(conversation: { conversation_id: number } | null | undefined): number | null {
    return conversation?.conversation_id ?? null
}

/** The saved document a conversation is bound to (only one of the ids is ever set). */
export function conversationTargetId(conversation: AssistantConversation | null | undefined): string | null {
    return conversation?.card_id ?? conversation?.lorebook_id ?? conversation?.story_id ?? null
}

export function scopeTargetId(scope: AssistantConversationScope): string | null {
    if (scope.kind === 'card') return scope.card_id ?? null
    if (scope.kind === 'lorebook') return scope.lorebook_id ?? null
    if (scope.kind === 'novel') return scope.story_id
    return null
}
