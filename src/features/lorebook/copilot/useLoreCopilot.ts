/**
 * The copilot of the lorebook studio: what the author asks for, what goes into
 * the draft and how to take it back.
 *
 * The model proposes and the draft decides. Every reply is compared with the
 * draft as it is when it arrives, so what the author wrote meanwhile stands, and
 * each turn is remembered so it can be read and undone. Nothing here saves the
 * book. A reply says what it would change in a record of its own, which is read
 * right after it, so a request ends when its changes have settled.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { FocusRef } from '@/features/appAssistant/appKnowledge'
import type { Lorebook, LorebookEntry, LorebookProposal } from '@/shared'
import type { AssistantProposal, CopilotChat, CopilotThread } from '@/features/creation/common/components/assistant/assistantModel'
import { quotedList } from '@/features/creation/common/copilot/copilotWords'
import { useCopilotSources, type CopilotSources } from '@/features/creation/common/copilot/useCopilotSources'
import { useCopilotThread, type ThreadEntry } from '@/features/creation/common/copilot/useCopilotThread'
import { isBlankEntry } from '../lorebookDraft'
import type { LorebookChange } from '../lorebookChanges'
import { addProposed, readLore, removedEntry, restoreEntry, writeLore } from './loreEdits'
import {
    changeOffer,
    dismissedLore,
    settleLore,
    takenBackLore,
    takenLore,
    undoLore,
    waitingText,
    withLoreTurn,
    writtenText,
    type LoreOffer,
    type LoreRun,
    type LoreTurn,
} from './loreLedger'
import { entryName } from './loreWords'

/** The tool a reply calls when it proposes changes. */
export const PROPOSES = 'mw_propose_lorebook'

/** What the copilot says in the chat on its own, without a model. Plain data, so an unsaved book brings it back after a reload. */
export type LoreLogBody =
    | { kind: 'author' | 'copilot'; text: string }
    /** The review by local rules, read from the book as it is now. */
    | { kind: 'review' }
    /** «What is it about?»: the next message is the answer, and it asks for entries. */
    | { kind: 'about'; done?: boolean }
    /** «Choose a card»: its entries come from what the author chooses. */
    | { kind: 'card'; done?: boolean }

export type LoreLogEntry = ThreadEntry<LoreLogBody>

const isOpenQuestion = (entry: LoreLogEntry) => entry.kind === 'about' && !entry.done
const closeQuestions = (log: readonly LoreLogEntry[]): LoreLogEntry[] =>
    log.map((entry) => ((entry.kind === 'about' || entry.kind === 'card') && !entry.done ? { ...entry, done: true } : entry))

/** What an unsaved book keeps of its copilot in the tab. */
export interface LoreMemory {
    turns: LoreTurn[]
    log: LoreLogEntry[]
    sources?: CopilotSources['memory']
}

const isMemory = (value: unknown): value is LoreMemory =>
    typeof value === 'object' && value !== null && Array.isArray((value as LoreMemory).turns) && Array.isArray((value as LoreMemory).log)

export interface LoreCopilotOptions {
    /** The book as the studio holds it now. */
    draft: Lorebook
    /** Changes the draft, as the author's own edits do. */
    edit: (update: (book: Lorebook) => Lorebook) => void
    /** Takes entries out of the draft, as the studio does when the author deletes them. */
    remove: (entries: readonly string[]) => void
    /** Opens an entry in the editor. `focus` also takes the author to its text. */
    show: (entry: string, options?: { focus?: boolean }) => void
    /** Reads what the replies of a conversation proposed. */
    readProposals: (conversationId: number) => Promise<LorebookProposal[]>
    /** Nothing can be written now: an archived workspace. */
    readOnly: boolean
    /** The workspace the book is in. */
    workspaceId: string | null | undefined
    isAuthenticated: boolean
    onAuthRequired: () => void
    /** Tells the author something about the book when the chat may not be on screen. */
    onNotice: (message: string) => void
}

/** The copilot in the text of the entry that is open. */
export interface EntryCopilot {
    /** The text is the copilot's, and the author has not changed it. */
    written: boolean
    /** Puts back what the text said before. Missing when there is nothing to go back to. */
    onUndo?: () => void
    /** Another version waiting for the author. `asked`: about the text that is still there, so it takes its place. */
    waiting: { after: string; asked: boolean; onAccept: () => void; onDiscard: () => void } | null
    /** It is being written now. */
    writing: boolean
    /** Something else is running, or nothing can be written. */
    disabled: boolean
    onWrite: () => void
    onShorten: () => void
}

export interface LoreCopilot {
    draft: Lorebook
    readOnly: boolean
    /** Something is running: another request waits for it. */
    busy: boolean
    turns: readonly LoreTurn[]
    log: readonly LoreLogEntry[]
    thread: CopilotThread
    /** What it reads beside the book. */
    sources: CopilotSources
    /** The reply whose changes are on their way. */
    reading: string | null
    /** Replies whose changes could not be read. */
    unread: ReadonlySet<string>
    /** What each reply of this conversation proposed, by its request. */
    proposals: ReadonlyMap<string, LorebookProposal>
    text: (entry: LorebookEntry) => EntryCopilot
    // — the book —
    /** There is something in the book to propose from. */
    started: boolean
    propose: () => void
    /** Asks which cards the book should start from. */
    startFromCard: () => void
    /** Proposes entries from what these cards say. */
    proposeFrom: (cards: FocusRef[]) => void
    complete: (entry: LorebookEntry) => void
    shorten: (entry: LorebookEntry) => void
    review: () => void
    deepReview: () => void
    /** The copilot asked what the book is about and the answer has not come. */
    asking: boolean
    openPanel: () => void
    show: LoreCopilotOptions['show']
    // — what a turn offers —
    add: (turn: string, changes: readonly LorebookChange[]) => void
    takeOut: (turn: string, offer: LoreOffer) => void
    putBack: (turn: string, offer: LoreOffer) => void
    drop: (turn: string, offer: LoreOffer, dropped: boolean) => void
    // — what a turn changed —
    accept: (turn: string, changes: readonly LorebookChange[]) => void
    discard: (turn: string, changes: readonly LorebookChange[]) => void
    undo: (turn: string) => void
    /** Takes to the draft what a past turn proposed. */
    bringIn: (request: string) => void
    /** Reads again the changes of a reply that could not be read. */
    readAgain: (request: string) => void
    // — the chat —
    onHandle: CopilotChat['onHandle']
    onThread: CopilotChat['onThread']
    onProposal: (proposal: AssistantProposal) => void
    onNewChat: () => void
    take: (text: string) => boolean
    // — the tab's own copy —
    conversationId: number | null
    memory: LoreMemory
    restore: (conversationId: number | null, memory: unknown) => void
}

const isRun = (value: unknown): value is LoreRun => typeof value === 'object' && value !== null && 'kind' in value

const byRequest = (found: readonly LorebookProposal[]) => new Map(found.map((proposal) => [proposal.request_id, proposal]))

export function useLoreCopilot({
    draft, edit, remove, show, readProposals, readOnly, workspaceId, isAuthenticated, onAuthRequired, onNotice,
}: LoreCopilotOptions): LoreCopilot {
    const { t } = useTranslation()
    const now = useRef(draft)
    useLayoutEffect(() => { now.current = draft })
    const mounted = useRef(false)
    useEffect(() => {
        mounted.current = true
        return () => { mounted.current = false }
    }, [])

    const [turns, setTurns] = useState<LoreTurn[]>([])
    const [reading, setReading] = useState<{ id: string; run: LoreRun } | null>(null)
    const [unread, setUnread] = useState<ReadonlyMap<string, { run: LoreRun; conversation: number }>>(new Map())
    const [proposals, setProposals] = useState<ReadonlyMap<string, LorebookProposal>>(new Map())
    /** The conversation those proposals belong to. */
    const readFrom = useRef<number | null>(null)
    const talk = useCopilotThread<LoreLogBody, LoreRun>({
        feature: 'lorebook_assistant', readOnly, blocked: reading !== null, isAuthenticated, onAuthRequired, close: closeQuestions,
    })
    const { thread, log, push, running, busy, request, conversationId } = talk
    const sources = useCopilotSources({ own: draft.id || null, workspaceId, isAuthenticated })
    const current = running ?? reading?.run ?? null

    const update = (id: string, change: (turn: LoreTurn) => LoreTurn) =>
        setTurns((prev) => prev.map((turn) => (turn.id === id ? change(turn) : turn)))

    // ----- what a reply changes -----

    const settle = (id: string, run: LoreRun, changes: readonly LorebookChange[]) => {
        const turn = settleLore(id, run, changes, now.current)
        if (turn.written.length > 0) edit((book) => writeLore(book, turn.written))
        setTurns((prev) => withLoreTurn(prev, turn))
        return turn
    }
    /** The text or the keywords of one entry were asked for, and the reply has nothing for it. */
    const nothingFor = (run: LoreRun) => {
        if (!('entry' in run)) return
        const entry = now.current.entries.find((item) => item.id === run.entry)
        if (entry) onNotice(t('copilot.field.nothing', { field: entryName(entry, t) }))
    }
    const read = async (id: string, run: LoreRun, conversation: number) => {
        setReading({ id, run })
        setUnread((prev) => new Map([...prev].filter(([request]) => request !== id)))
        try {
            const found = byRequest(await readProposals(conversation))
            if (!mounted.current) return
            const proposal = found.get(id)
            if (!proposal) throw new Error('The reply has no record of its changes.')
            readFrom.current = conversation
            setProposals(found)
            const turn = settle(id, run, proposal.changes)
            if (turn.written.length + turn.waiting.length === 0) nothingFor(run)
        } catch {
            if (mounted.current) setUnread((prev) => new Map(prev).set(id, { run, conversation }))
        } finally {
            if (mounted.current) setReading(null)
        }
    }
    // A conversation from before, on screen again: what its replies proposed can still be read and brought in.
    const quiet = thread.ready && !thread.busy && reading === null
    useEffect(() => {
        if (conversationId === null || !quiet || readFrom.current === conversationId) return
        let live = true
        readFrom.current = conversationId
        readProposals(conversationId).then(
            (found) => { if (live) setProposals(byRequest(found)) },
            () => { if (live) readFrom.current = null },
        )
        return () => { live = false }
    }, [conversationId, quiet, readProposals])

    // ----- what the author asks for -----

    const nameOf = (entry: LorebookEntry) =>
        (entry.title.trim() || entry.content.trim() ? entryName(entry, t) : t('copilot.lorebook.say.this'))
    const started = Boolean(draft.name.trim() || draft.description?.trim() || draft.entries.some((entry) => !isBlankEntry(entry)))
    const propose = () => {
        if (started) return void request({ kind: 'propose' }, t('copilot.lorebook.say.propose'))
        push({ kind: 'author', text: t('copilot.lorebook.say.propose') }, { kind: 'about' })
        talk.focus()
    }
    const startFromCard = () => {
        if (!isAuthenticated) return onAuthRequired()
        push({ kind: 'card' })
        talk.openPanel()
        sources.pick('start')
    }
    const proposeFrom = (cards: FocusRef[]) => {
        const names = cards.flatMap(({ kind, id }) =>
            (kind === 'lorebook' ? [] : sources.candidates.filter((item) => item.kind === kind && item.id === id).map(({ name }) => name)))
        // What is asked for next already reads them.
        flushSync(() => sources.choose(cards))
        void request({ kind: 'propose' }, t('copilot.lorebook.say.proposeFrom', { count: names.length, cards: quotedList(names, t) }))
    }
    const write = (entry: LorebookEntry) => {
        if (!entry.title.trim()) return onNotice(t('copilot.lorebook.writeTitle'))
        void request({ kind: 'write', entry: entry.id }, t('copilot.lorebook.say.write', { entry: nameOf(entry) }))
    }
    const shorten = (entry: LorebookEntry) =>
        void request({ kind: 'shorten', entry: entry.id }, t('copilot.lorebook.say.shorten', { entry: nameOf(entry) }))
    const complete = (entry: LorebookEntry) => {
        const text = t('copilot.lorebook.say.complete', { entry: nameOf(entry) })
        const nothing = entry.content.trim() && entry.keys.length > 0
        if (entry.title.trim() && !nothing) return void request({ kind: 'complete', entry: entry.id }, text)
        push({ kind: 'author', text }, { kind: 'copilot', text: t(nothing ? 'copilot.lorebook.complete.nothing' : 'copilot.lorebook.complete.title') })
    }
    const asking = log.some(isOpenQuestion)

    const accept = (id: string, changes: readonly LorebookChange[]) => {
        const fresh = changes.flatMap((change) => {
            const value = readLore(now.current, change)
            return value === undefined ? [] : [{ ...change, before: value }]
        })
        edit((book) => writeLore(book, fresh))
        update(id, (turn) => takenLore(turn, fresh))
    }
    const discard = (id: string, changes: readonly LorebookChange[]) => update(id, (turn) => dismissedLore(turn, changes))

    return {
        draft,
        readOnly,
        busy,
        turns,
        log,
        thread,
        sources,
        reading: reading?.id ?? null,
        unread: new Set(unread.keys()),
        proposals,
        text: (entry) => {
            const written = writtenText(turns, entry.id, draft)
            const waiting = waitingText(turns, entry.id)
            const back = written?.change
            return {
                written: written !== null,
                onUndo: written && back ? () => {
                    edit((book) => writeLore(book, [{ ...back, before: back.after, after: back.before }]))
                    update(written.turn.id, (turn) => takenBackLore(turn, [back]))
                } : undefined,
                waiting: waiting && {
                    after: String(waiting.change.after ?? ''),
                    asked: waiting.turn.run.kind === 'shorten' && waiting.change.before === entry.content,
                    onAccept: () => accept(waiting.turn.id, [waiting.change]),
                    onDiscard: () => discard(waiting.turn.id, [waiting.change]),
                },
                writing: current !== null && 'entry' in current && current.entry === entry.id && (current.kind !== 'complete' || !entry.content.trim()),
                disabled: readOnly || busy,
                onWrite: () => write(entry),
                onShorten: () => shorten(entry),
            }
        },
        started,
        propose,
        startFromCard,
        proposeFrom,
        complete,
        shorten,
        review: () => push({ kind: 'author', text: t('copilot.lorebook.say.review') }, { kind: 'review' }),
        deepReview: () => void request({ kind: 'review' }, t('copilot.lorebook.say.deepReview')),
        asking,
        openPanel: talk.openPanel,
        show,
        add: (id, changes) => {
            const fresh = changes.filter((change) => !now.current.entries.some((entry) => entry.id === change.id))
            if (fresh.length === 0) return
            edit((book) => addProposed(book, fresh))
            update(id, (turn) => fresh.reduce((next, change) => changeOffer(next, change.id!, { dropped: false }), turn))
            show(fresh[0].id!)
        },
        takeOut: (id, { change }) => {
            const removed = removedEntry(now.current, change.id!)
            if (!removed) return
            remove([change.id!])
            // An entry the copilot proposed goes back to be offered; one it would remove can be put back.
            if (change.op === 'delete') update(id, (turn) => changeOffer(turn, change.id!, { removed, dropped: false }))
        },
        putBack: (id, { change, removed }) => {
            if (!removed) return
            edit((book) => restoreEntry(book, removed))
            update(id, (turn) => changeOffer(turn, change.id!, { removed: undefined }))
            show(change.id!)
        },
        drop: (id, { change }, dropped) => update(id, (turn) => changeOffer(turn, change.id!, { dropped })),
        accept,
        discard,
        undo: (id) => {
            const turn = turns.find((item) => item.id === id)
            if (!turn || turn.undone) return
            const { changes, kept } = undoLore(turn, now.current)
            edit((book) => writeLore(book, changes))
            update(id, (item) => ({ ...item, undone: { kept } }))
        },
        bringIn: (id) => {
            const proposal = proposals.get(id)
            if (proposal) settle(id, { kind: 'chat' }, proposal.changes)
        },
        readAgain: (id) => {
            const lost = unread.get(id)
            if (lost && !busy) void read(id, lost.run, lost.conversation)
        },
        onHandle: talk.onHandle,
        onThread: talk.onThread,
        onProposal: ({ requestId, tag, reply }) => {
            const run: LoreRun = isRun(tag) ? tag : { kind: 'chat' }
            talk.gotReply()
            if (reply.tool_name === PROPOSES) void read(requestId, run, reply.conversation_id)
            else nothingFor(run)
        },
        onNewChat: talk.onNewChat,
        take: (text) => {
            if (!asking) return false
            void request({ kind: 'propose' }, t('copilot.lorebook.say.proposeAbout', { about: text }))
            return true
        },
        conversationId,
        memory: { turns, log, sources: sources.memory },
        restore: (conversation, memory) => {
            const kept: LoreMemory = isMemory(memory) ? memory : { turns: [], log: [] }
            setTurns(kept.turns)
            sources.restore(kept.sources)
            talk.restore({ conversationId: conversation, log: kept.log })
        },
    }
}
