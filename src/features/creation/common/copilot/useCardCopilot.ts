/**
 * The copilot of a card creator: what the author asks for, what goes into the
 * form and how to take it back.
 *
 * The model proposes and the form decides. Every reply is compared with the form
 * as it is when it arrives, so what the author wrote meanwhile stands, and each
 * turn is remembered so it can be read and undone. Nothing here saves the card.
 *
 * One request runs at a time: a turn of the chat, a button of a field or a whole
 * card being written.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { AI_CARD_CLIENT_TIMEOUT_MS, AI_CARD_DESCRIPTION_MAX_CHARS, AI_CARD_DESCRIPTION_MIN_CHARS, type AiCardRequestOptions } from '@/shared'
import { ensureModelKey } from '@/shared/ai/keyGate'
import type { AiOpenCard, AiOpenForm } from '@/shared/types/aiCard.types'
import type { AssistantCardType, AssistantProposalChange, CopilotAsk } from '@/shared/types/assistant.types'
import { makeRequestId } from '@/utils/uuid'
import { aiErrorCopy } from '../components/aiErrorCopy'
import type { AssistantProposal, CopilotChat, CopilotThread } from '../components/assistant/assistantModel'
import { openCardDocument } from '../components/assistant/cardAssistantAdapter'
import { attemptAfter, attemptFor, plainIdea, type CardAttempt } from './cardAttempt'
import { editsOf, isAttribute, isBlank, readPlace, reversed, sameValue, samePlace, type CardDocument, type CardEdit, type CardPlace } from './cardEdits'
import { partialCard, startCardWriting, type PreviewPiece } from './cardWriting'
import type { CopilotForm } from './copilotForm'
import { COPILOT_KINDS, fillPlaces } from './copilotKinds'
import {
    chosen,
    dismissed,
    settleTurn,
    taken,
    takenBack,
    unchosen,
    undoEdits,
    waitingAt,
    withTurn,
    writtenAt,
    type CopilotRun,
    type CopilotTarget,
    type CopilotTurn,
    type RewriteHow,
} from './copilotLedger'
import { closePrompts, currentRound, nextQuestion, openPrompt, questionById, type CopilotLogEntry, type NewLogEntry } from './copilotLog'
import { removesOnPurpose } from './copilotReply'
import { quotedList } from './copilotWords'
import { useCopilotSources, type CopilotSources } from './useCopilotSources'
import { useCopilotThread } from './useCopilotThread'

/** How often a card being written reaches the form. Each step redraws the whole editor, so it is slower than the screen's own pace. */
const LIVE_STEP_MS = 110

/** What an unsaved card keeps of its copilot in the tab. */
export interface CopilotMemory {
    conversationId: number | null
    turns: CopilotTurn[]
    log: CopilotLogEntry[]
    sources?: CopilotSources['memory']
}

export interface CardCopilotOptions {
    form: CopilotForm
    /** The card being edited, when it is a saved one, and the workspace it is in. */
    cardId: string | null
    workspaceId: string | null | undefined
    /** Nothing can be written now: an archived workspace, an older version of the card. */
    readOnly: boolean
    isAuthenticated: boolean
    onAuthRequired: () => void
    /** Writes a whole card for an open form, in the workspace the card belongs to. */
    writeCard: (cardType: AssistantCardType, idea: string, form: AiOpenForm, options: AiCardRequestOptions) => Promise<AiOpenCard>
    /** Tells the author something about the form when the chat may not be on screen. */
    onNotice: (message: string) => void
}

export interface CopilotFieldState {
    /** What it says is the copilot's, and the author has not changed it. */
    written: boolean
    /** Another version, waiting for the author. */
    waiting: { turn: string; edit: CardEdit; asked: boolean } | null
    /** It is being written now. */
    busy: boolean
}

export interface CardCopilot {
    form: CopilotForm
    /** The card as the form holds it now. */
    card: CardDocument
    readOnly: boolean
    /** Something is running: another request waits for it. */
    busy: boolean
    /** A whole card is going into the form. */
    writing: { id: string } | null
    turns: readonly CopilotTurn[]
    log: readonly CopilotLogEntry[]
    thread: CopilotThread
    /** What it reads beside the card. */
    sources: CopilotSources
    // — a field —
    field: (place: CardPlace) => CopilotFieldState
    suggest: (place: CardPlace) => void
    improve: (place: CardPlace, how: RewriteHow, hint?: string) => void
    another: (turn: string, place: CardPlace) => void
    accept: (turn: string, edits: readonly CardEdit[]) => void
    discard: (turn: string, places: readonly CardPlace[]) => void
    undoField: (place: CardPlace) => void
    /** Puts a finished text in a blank place, or leaves it waiting in a written one. */
    offer: (place: CardPlace, value: unknown) => void
    // — the card —
    /** Nothing is written yet, so the next message is the idea for the whole card. */
    blank: boolean
    /** The idea of the last card asked for on the creator's entry, for an author who goes back to it. */
    idea: string
    create: (idea: string, options?: AiCardRequestOptions) => Promise<void>
    retry: (entry: string) => void
    stop: () => void
    askForCard: () => void
    fill: () => void
    review: () => void
    deepReview: () => void
    proposeCategories: () => void
    addCategory: (turn: string, edits: readonly CardEdit[]) => void
    removeCategory: (turn: string, name: string, edits: readonly CardEdit[]) => void
    undo: (turn: string) => void
    /** Takes to the form what a past turn proposed. */
    bringIn: (requestId: string, changes: readonly AssistantProposalChange[]) => void
    /** Takes to the form what changed in the saved draft meanwhile. Where the author wrote since, the other version waits. */
    join: (before: CardDocument, now: CardDocument) => void
    // — the interview —
    interview: () => void
    answer: (text: string) => void
    askForIdeas: () => void
    answerByHand: () => void
    skipQuestion: () => void
    // — the chat —
    onHandle: CopilotChat['onHandle']
    onThread: CopilotChat['onThread']
    onProposal: (proposal: AssistantProposal) => void
    onNewChat: () => void
    take: (text: string) => boolean | string
    ask: (text: string) => void
    // — the tab's own copy —
    memory: CopilotMemory
    restore: (memory: unknown) => void
}

const isRun = (value: unknown): value is CopilotRun => typeof value === 'object' && value !== null && 'kind' in value

const isMemory = (value: unknown): value is CopilotMemory =>
    typeof value === 'object' && value !== null && Array.isArray((value as CopilotMemory).turns) && Array.isArray((value as CopilotMemory).log)

/** A place as the server names it. */
const asked = (place: CardPlace) => (isAttribute(place) ? { category: place.category, attribute: place.attribute } : { field: place.field })

export function useCardCopilot({ form, cardId, workspaceId, readOnly, isAuthenticated, onAuthRequired, writeCard, onNotice }: CardCopilotOptions): CardCopilot {
    const { t, i18n } = useTranslation()
    const kind = COPILOT_KINDS[form.cardType]
    const latest = useRef(form)
    useLayoutEffect(() => { latest.current = form })

    const [turns, setTurns] = useState<CopilotTurn[]>([])
    const [writing, setWriting] = useState<{ id: string } | null>(null)
    const [asking, setAsking] = useState('')
    const attempt = useRef<CardAttempt | null>(null)
    const writer = useRef<AbortController | null>(null)
    const talk = useCopilotThread<NewLogEntry, CopilotRun>({
        feature: 'card_assistant', readOnly, blocked: writing !== null, isAuthenticated, onAuthRequired, close: closePrompts,
    })
    const { thread, log, setLog, push, running, busy } = talk
    const sources = useCopilotSources({ own: cardId, workspaceId, isAuthenticated })
    useEffect(() => () => writer.current?.abort(new DOMException('Creator closed', 'AbortError')), [])

    const card = form.read()

    const target = (): CopilotTarget => {
        const now = latest.current
        return { card: now.read(), accepts: now.accepts, hasCategory: now.hasCategory }
    }
    /** What goes in a field needs the form on screen: the creator's entry gives way to it. */
    const openForm = () => {
        if (latest.current.enter) flushSync(latest.current.enter)
    }
    const update = (id: string, change: (turn: CopilotTurn) => CopilotTurn) =>
        setTurns((prev) => prev.map((turn) => (turn.id === id ? change(turn) : turn)))
    const newCategories = (edits: readonly CardEdit[]) => [...new Set(edits
        .flatMap(({ place }) => (isAttribute(place) && !latest.current.hasCategory(place.category) ? [place.category.trim()] : [])))]

    // ----- a turn of the chat -----

    const settle = (id: string, run: CopilotRun, changes: readonly AssistantProposalChange[], removals = false) => {
        const { edits, omitted } = editsOf(changes)
        if (edits.length > 0 || omitted.length > 0) openForm()
        const turn = settleTurn(id, run, { edits, omitted, removals }, target())
        latest.current.write(turn.written)
        setTurns((prev) => withTurn(prev, turn))
        return turn
    }

    // The ideas answer the question that is open; anything else leaves it behind.
    const request = (run: CopilotRun, text: string, ask?: CopilotAsk) => talk.request(run, text, { ask, keep: run.kind === 'ideas' })

    const onProposal = ({ requestId, tag, changes, reply }: AssistantProposal) => {
        const run: CopilotRun = isRun(tag) ? tag : { kind: 'chat' }
        talk.gotReply()
        const turn = settle(requestId, run, changes ?? [], Boolean(reply && removesOnPurpose(reply)))
        const place = run.kind === 'rewrite' ? run.place : run.kind === 'fill' && run.one ? run.places[0] : null
        if (place && ![...turn.written, ...turn.waiting].some((edit) => samePlace(edit.place, place))) {
            onNotice(t('copilot.field.nothing', { field: latest.current.label(place) }))
        }
    }

    // ----- a field -----

    const suggest = (place: CardPlace) => {
        latest.current.show(place, { focus: false })
        void request({ kind: 'fill', places: [place], one: true }, t('copilot.say.write', { field: form.label(place) }),
            { kind: 'write', places: [asked(place)] })
    }
    const improve = (place: CardPlace, how: RewriteHow, hint?: string) => {
        latest.current.show(place, { focus: false })
        const said = hint ? (how === 'sharper' ? 'sharper' : 'fix') : how === 'sharper' ? 'improve' : how
        void request({ kind: 'rewrite', place, how }, t(`copilot.say.${said}`, { field: form.label(place), hint }),
            { kind: 'write', places: [asked(place)] })
    }
    const another = (id: string, place: CardPlace) => {
        const waiting = turns.find((turn) => turn.id === id)
        const edit = waiting?.waiting.find((item) => samePlace(item.place, place))
        if (!waiting || !edit) return
        const rejected = Array.isArray(edit.after) ? edit.after.join('\n') : String(edit.after ?? '')
        const run: CopilotRun = { kind: 'rewrite', place, how: waiting.run.kind === 'rewrite' ? waiting.run.how : 'improve' }
        void request(run, t('copilot.say.another', { field: form.label(place) }), { kind: 'write', places: [{ ...asked(place), rejected }] })
    }
    const accept = (id: string, edits: readonly CardEdit[]) => {
        openForm()
        const now = latest.current.read()
        const fresh = edits.map((edit) => ({ ...edit, before: readPlace(now, edit.place) ?? null }))
        const started = newCategories(fresh)
        latest.current.write(fresh)
        update(id, (turn) => taken(turn, fresh, started))
    }
    const undoField = (place: CardPlace) => {
        const found = writtenAt(turns, place, latest.current.read())
        if (!found) return
        latest.current.write([reversed(found.edit)], found.turn.started)
        update(found.turn.id, (turn) => takenBack(turn, [place]))
    }
    const offer = (place: CardPlace, value: unknown) => {
        const now = readPlace(latest.current.read(), place)
        const run: CopilotRun = isBlank(now) ? { kind: 'fill', places: [place], one: true } : { kind: 'rewrite', place, how: 'improve' }
        const turn = settleTurn(makeRequestId('mw-copilot'), run, { edits: [{ place, before: now ?? null, after: value }] }, target())
        latest.current.write(turn.written)
        setTurns((prev) => withTurn(prev, turn))
        // It is one of several lines in the chat: its row opens and the author goes on down the list.
        latest.current.show(place, { focus: false })
    }

    // ----- a whole card -----

    const isWhole = (now: CardDocument) =>
        !isBlank(now.name) && fillPlaces(form.cardType, form.persona).every((place) => !isBlank(readPlace(now, place)))
    const ideaProblem = (idea: string): string | null => {
        const noun = t(`streaming.nouns.${kind.key}`)
        if (!idea) return t('creation.common.aiGenerate.validation.empty', { min: AI_CARD_DESCRIPTION_MIN_CHARS, noun })
        if (idea.length < AI_CARD_DESCRIPTION_MIN_CHARS) return t('creation.common.aiGenerate.validation.tooShort', { min: AI_CARD_DESCRIPTION_MIN_CHARS })
        if (idea.length > AI_CARD_DESCRIPTION_MAX_CHARS) return t('creation.common.aiGenerate.validation.tooLong', { max: AI_CARD_DESCRIPTION_MAX_CHARS })
        return null
    }

    /** What is asked for now, and the request it goes by: the same one while the idea, the form and what is read stay the same. */
    const ask = (idea: string) => {
        const current = openCardDocument(latest.current.read())
        const reads = sources.references
        attempt.current = attemptFor(attempt.current, JSON.stringify([idea, current, reads]))
        return { current, reads, own: attempt.current }
    }

    /**
     * Writes the card into the form as it arrives. `fromEntry`: asked for on the creator's
     * entry, whose panel stays, and tells what went wrong, until there is something to show.
     */
    const write = async (idea: string, options: AiCardRequestOptions, fromEntry: boolean) => {
        const locale = i18n.resolvedLanguage === 'es' ? 'es' : 'en'
        const { current, reads, own } = ask(idea)
        const request = options.requestId && options.idempotencyKey ? { ...own, requestId: options.requestId, idempotencyKey: options.idempotencyKey, llm: options.llm } : own
        const id = request.requestId
        const controller = new AbortController()
        // The entry's panel leaves the screen once the form opens; only the author's own stop ends the run.
        options.signal?.addEventListener('abort', () => {
            if ((options.signal?.reason as DOMException | undefined)?.message === 'Stopped by user') controller.abort(options.signal?.reason)
        })
        writer.current = controller
        const run = startCardWriting(kind.card)
        const pieces = new Map<string, PreviewPiece>()
        let timer: ReturnType<typeof setTimeout> | undefined
        let shown = !fromEntry
        const show = () => {
            if (shown) return
            shown = true
            openForm()
            push({ kind: 'author', text: idea }, { kind: 'card', turn: id })
        }
        const step = () => {
            clearTimeout(timer)
            timer = undefined
            if (writer.current !== controller || pieces.size === 0) return
            latest.current.write(run.next(partialCard(pieces.values()), target()))
        }
        /** What the run leaves in the form, if anything. */
        const keep = (partial: boolean) => {
            const turn = run.turn(id, partial)
            if (turn.written.length > 0) setTurns((prev) => withTurn(prev, turn))
            return turn.written.length > 0
        }
        setWriting({ id })
        try {
            const whole = await Promise.race([
                writeCard(form.cardType, idea, { current, locale, ...(reads ? { sources: reads } : {}) }, {
                    ...options, requestId: id, idempotencyKey: request.idempotencyKey, signal: controller.signal,
                    timeoutMs: options.timeoutMs ?? AI_CARD_CLIENT_TIMEOUT_MS, ...(request.llm ? { llm: request.llm } : {}),
                    onEvent: (event) => {
                        if (controller.signal.aborted) return
                        options.onEvent?.(event)
                        if (event.type !== 'preview') return
                        pieces.set(JSON.stringify(event.path), event)
                        if (shown) timer ??= setTimeout(step, LIVE_STEP_MS)
                        else {
                            show()
                            step()
                        }
                    },
                }),
                // A stop ends the run here and now, whatever the request still does on its way out.
                new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(controller.signal.reason as Error), { once: true })),
            ])
            clearTimeout(timer)
            show()
            latest.current.write(run.finish(whole, target()), run.started())
            attempt.current = null
            if (!keep(false)) push({ kind: 'copilot', text: t('copilot.card.full') })
        } catch (error) {
            const closed = writer.current !== controller || (controller.signal.aborted && (error as DOMException).message === 'Creator closed')
            if (closed) return
            step()
            if (own === request) attempt.current = attemptAfter(own, error)
            const kept = keep(true)
            // Nothing reached the form: the entry is still there to say why.
            if (!shown) throw error
            if (!kept) setLog((prev) => prev.filter((entry) => entry.kind !== 'card' || entry.turn !== id))
            if (controller.signal.aborted) {
                if (!kept) push({ kind: 'copilot', text: t('copilot.card.stopped') })
                return
            }
            const message = aiErrorCopy(error, t(`streaming.nouns.${kind.key}`), t)
            push({ kind: 'failed', idea, message })
            onNotice(message)
        } finally {
            clearTimeout(timer)
            if (writer.current === controller) {
                writer.current = null
                setWriting(null)
            }
        }
    }

    const create = async (text: string, options: AiCardRequestOptions = {}) => {
        if (!isAuthenticated) {
            onAuthRequired()
            throw new Error(t('streaming.loginRequired'))
        }
        if (busy || readOnly || writer.current) return
        const idea = plainIdea(text)
        setAsking(text)
        // Back on the entry with another idea: what the copilot wrote for the one before gives way, what the author wrote stays.
        for (const turn of turns) {
            if (turn.run.kind !== 'card' || turn.undone) continue
            const { edits, kept } = undoEdits(turn, latest.current.read())
            latest.current.write(edits, turn.started)
            update(turn.id, (item) => ({ ...item, undone: { kept } }))
        }
        if (isWhole(latest.current.read())) {
            openForm()
            onNotice(t('copilot.card.full'))
            return
        }
        await write(idea, options, true)
    }

    const createFromChat = async (idea: string) => {
        push({ kind: 'author', text: idea })
        if (isWhole(latest.current.read())) return push({ kind: 'copilot', text: t('copilot.card.full') })
        if (!(await ensureModelKey('card_generation'))) return push({ kind: 'failed', idea, message: t('copilot.card.noKey') })
        if (writer.current) return
        const { own } = ask(idea)
        openForm()
        push({ kind: 'card', turn: own.requestId })
        await write(idea, {}, false)
    }

    // ----- the interview -----

    /** Goes on after a question: writes down what the author said and asks the next one, or closes. */
    const goOn = (said: string, reply?: string) => {
        const round = currentRound(log)
        const current = round[round.length - 1]
        if (!current) return
        const written = [...round.filter((entry) => entry.answered), ...(reply === undefined ? [] : [current])]
            .flatMap((entry) => questionById(form.cardType, entry.question) ?? [])
        const next = nextQuestion(form.cardType, latest.current.read(), round.map((entry) => entry.question))
        const rows = [...new Set(written.flatMap(({ place }) => latest.current.rowTitle(place) ?? latest.current.label(place)))]
        setLog((prev) => prev.map((entry) => (entry.id === current.id && entry.kind === 'question'
            ? { ...entry, done: true, answered: reply !== undefined } : entry)))
        push({ kind: 'author', text: said }, next ? { kind: 'question', question: next.id } : {
            kind: 'copilot',
            text: rows.length > 0 ? t('copilot.interview.end', { rows: quotedList(rows, t) }) : t('copilot.interview.nothing'),
        })
    }
    const interview = () => {
        const first = nextQuestion(form.cardType, card)
        const said: NewLogEntry = { kind: 'author', text: t('copilot.say.interview') }
        if (first) {
            push(said, { kind: 'question', question: first.id })
            talk.focus()
            return
        }
        push(said, {
            kind: 'copilot',
            text: t('copilot.interview.answered', { fields: quotedList(kind.interview.map(({ place }) => form.label(place)), t) }),
        })
    }
    const answer = (text: string) => {
        const prompt = openPrompt(log)
        const question = prompt?.kind === 'question' ? questionById(form.cardType, prompt.question) : undefined
        if (!question) return
        openForm()
        // The author's own words: they go in as they are, and the field is not marked as the copilot's.
        latest.current.write([{ place: question.place, before: null, after: text }])
        goOn(text, text)
    }

    // ----- what the author asks for in the chat -----

    const fill = () => {
        const places = fillPlaces(form.cardType, form.persona).filter((place) => isBlank(readPlace(card, place)))
        if (places.length === 0) return push({ kind: 'author', text: t('copilot.say.fill') }, { kind: 'copilot', text: t('copilot.fill.nothing') })
        void request({ kind: 'fill', places }, t('copilot.say.fill'), { kind: 'write', places: places.map(asked) })
    }
    const blank = isBlank(card.category) && kind.card.every((field) => isBlank(card[field]))
    const take = (text: string): boolean | string => {
        const prompt = openPrompt(log)
        if (prompt?.kind === 'question') {
            answer(text)
            return true
        }
        if (prompt?.kind !== 'idea' && !blank) {
            setLog(closePrompts)
            return false
        }
        const idea = plainIdea(text)
        const problem = ideaProblem(idea)
        if (problem) return problem
        void createFromChat(idea)
        return true
    }

    return {
        form,
        card,
        readOnly,
        busy,
        writing,
        turns,
        log,
        thread,
        sources,
        field: (place) => {
            const waiting = waitingAt(turns, place)
            return {
                written: writtenAt(turns, place, card) !== null,
                waiting: waiting && {
                    turn: waiting.turn.id,
                    edit: waiting.edit,
                    // Asked for, and about the text that is still there: it takes its place. Otherwise it waits below.
                    asked: waiting.turn.run.kind === 'rewrite' && sameValue(readPlace(card, place), waiting.edit.before),
                },
                busy: running?.kind === 'rewrite' ? samePlace(running.place, place)
                    : running?.kind === 'fill' && running.places.some((item) => samePlace(item, place)),
            }
        },
        suggest,
        improve,
        another,
        accept,
        discard: (id, places) => update(id, (turn) => dismissed(turn, places)),
        undoField,
        offer,
        blank,
        idea: asking,
        create,
        retry: (id) => {
            const entry = log.find((item) => item.id === id)
            if (entry?.kind !== 'failed' || busy) return
            setLog((prev) => prev.filter((item) => item.id !== id))
            void createFromChat(entry.idea)
        },
        stop: () => writer.current?.abort(new DOMException('Stopped by user', 'AbortError')),
        askForCard: () => {
            push({ kind: 'author', text: t('copilot.say.card') }, { kind: 'idea' })
            talk.focus()
        },
        fill,
        review: () => push({ kind: 'author', text: t('copilot.say.review') }, { kind: 'review' }),
        deepReview: () => void request({ kind: 'review' }, t('copilot.say.deepReview'), { kind: 'review' }),
        proposeCategories: () => void request({ kind: 'categories' }, t('copilot.say.categories'), { kind: 'categories' }),
        addCategory: (id, edits) => {
            latest.current.write(edits)
            update(id, (turn) => chosen(turn, edits))
            latest.current.show(edits[0].place, { focus: false })
        },
        removeCategory: (id, name, edits) => {
            latest.current.write(edits.map((edit) => ({ ...edit, after: null })), [name])
            update(id, (turn) => unchosen(turn, edits.map((edit) => edit.place)))
        },
        undo: (id) => {
            const turn = turns.find((item) => item.id === id)
            if (!turn || turn.undone) return
            const { edits, kept } = undoEdits(turn, latest.current.read())
            latest.current.write(edits, turn.started)
            update(id, (item) => ({ ...item, undone: { kept } }))
        },
        bringIn: (id, changes) => void settle(id, { kind: 'chat' }, changes),
        join: (before, now) => {
            const moved = Object.keys({ ...before, ...now })
                .filter((field) => (field === 'category' || form.accepts({ field })) && !sameValue(before[field], now[field]))
                .map((field) => ({ field, before: before[field] ?? null, after: now[field] ?? null }))
            settle(makeRequestId('app'), { kind: 'app' }, moved, true)
        },
        interview,
        answer,
        askForIdeas: () => {
            const prompt = openPrompt(log)
            const question = prompt?.kind === 'question' ? questionById(form.cardType, prompt.question) : undefined
            if (question) {
                void request({ kind: 'ideas', place: question.place }, t('copilot.say.ideas', { field: form.label(question.place) }),
                    { kind: 'ideas', places: [asked(question.place)] })
            }
        },
        answerByHand: () => {
            const prompt = openPrompt(log)
            const question = prompt?.kind === 'question' ? questionById(form.cardType, prompt.question) : undefined
            if (!question) return
            push({ kind: 'author', text: t('copilot.interview.byHand') },
                { kind: 'copilot', text: t('copilot.interview.byHandReply', { field: form.label(question.place) }) })
            openForm()
            latest.current.show(question.place)
        },
        skipQuestion: () => goOn(t('copilot.interview.skip')),
        onHandle: talk.onHandle,
        onThread: talk.onThread,
        onProposal,
        onNewChat: talk.onNewChat,
        take,
        ask: (text) => void request({ kind: 'chat' }, text),
        memory: { conversationId: talk.conversationId, turns, log, sources: sources.memory },
        restore: (memory) => {
            if (!isMemory(memory)) return
            setTurns(memory.turns)
            sources.restore(memory.sources)
            talk.restore({ conversationId: typeof memory.conversationId === 'number' ? memory.conversationId : null, log: memory.log })
        },
    }
}
