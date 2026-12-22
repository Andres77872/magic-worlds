import type { VisualSuggestion } from '@/shared/types/characterVisual.types'
import { completeStudioIdea, readSuggestion, suggestionFromMessage } from '@/features/charaStudio/studioModel'
import { AssistantStudioButton, UseStudioReply } from '@/features/charaStudio/AssistantStudioButton'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Layers, X } from 'lucide-react'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { useNavigation } from '@/app/hooks'
import { Button, Field, IconButton, Input } from '@/ui/primitives'
import type { AssistantDocumentKind, AssistantTargetOf } from '@/shared/types/assistant.types'
import { KeyBar } from '@/features/llmProfiles/KeyBar'
import { ModelPicker } from '@/features/llmProfiles/ModelPicker'
import { useKeyGate } from '@/shared/ai/keyGate'
import { useMessageDraft } from './assistantSession'
import { AssistantBanner } from './AssistantBanner'
import { AssistantComposer } from './AssistantComposer'
import { AssistantHeader } from './AssistantHeader'
import { AssistantMessageList } from './AssistantMessageList'
import { AssistantShell } from './AssistantShell'
import { ConversationMenu } from './ConversationMenu'
import { takeAssistantConversation } from './assistantHandoff'
import { conversationKey, type AssistantAdapter, type AssistantBindings, type CopilotChat } from './assistantModel'
import { ASSISTANT_SUGGESTIONS } from './suggestions'
import { useAssistant, type AssistantTargetMeta } from './useAssistant'

export interface AssistantChatbotProps<K extends AssistantDocumentKind, T extends AssistantTargetOf<K> = AssistantTargetOf<K>> {
    adapter: AssistantAdapter<K>
    binding: AssistantBindings[K]
    /** Told of the saved target a direct turn left, for the editor to adopt. */
    onTarget?: (target: T, meta: AssistantTargetMeta) => void
    isAuthenticated: boolean
    onAuthRequired: () => void
    timeoutMs?: number
    /**
     * Workspace R1: the workspace the conversations belong to (a creator's captured
     * origin, the edited card's or lorebook's own workspace); default = committed.
     */
    workspaceId?: string | null
    /** Card kind only: the origin's initial collections for an unbound conversation's first card. */
    initialCollectionIds?: readonly string[]
    /** Archived workspace: past conversations stay readable; nothing new can be sent. */
    readOnly?: boolean
    evidence?: { text: string }
    launcherHost?: HTMLElement | null
    /** A column of the page for the open panel; see `AssistantShell`. */
    sideHost?: HTMLElement | null
    /** The end of that column's top row, for the panel's buttons; see `AssistantHeader`. */
    sideActionsHost?: HTMLElement | null
    /** The panel is there from the start, without being asked for; see `useAssistantColumn`. */
    startOpen?: boolean
    /** Told when the panel opens or closes, so the page can make room for it. */
    onOpenChange?: (open: boolean) => void
    /** Told when the author opens or closes it, which is how it starts the next time. */
    onOpenChoice?: (open: boolean) => void
    onStudio?: (idea: VisualSuggestion) => void
    studio?: {
        host: HTMLElement | null
        onClose: () => void
        onPrepare: (suggestion: VisualSuggestion) => void
        hasName: boolean
        onName: (name: string) => void
    }
    historicalVersion?: number | null
    dirty?: boolean
    /** False for a conversation that belongs to another unsaved document: the next message starts a new one. */
    canContinueConversation?: (conversationId: number) => boolean
    /**
     * The editor the replies propose to. It draws its own part of the thread: what each
     * turn did in the form, the shortcuts above the message box and its own questions.
     */
    copilot?: CopilotChat
}

/** What the panel is called without a copilot: the direct chat of Chara Studio and of an open card. */
const COPY = {
    fabLabel: 'creation.common.assistant.fabLabel',
    dialogLabel: 'creation.common.assistant.dialogLabel',
    title: 'creation.common.assistant.title',
    close: 'creation.common.assistant.close',
    snapshotLabel: 'creation.common.assistant.snapshotFallback',
    emptyTitle: 'creation.common.assistant.emptyTitle',
    composerPlaceholder: 'creation.common.assistant.composerPlaceholder',
}

/** Offers a switched-to conversation's saved snapshot for explicit application. */
export function AssistantPendingTargetBanner({
    snapshotLabel,
    dirty,
    onApply,
    onDismiss,
}: {
    snapshotLabel?: string
    dirty?: boolean
    onApply: () => void
    onDismiss: () => void
}) {
    const { t } = useTranslation()
    const label = snapshotLabel ?? t('creation.common.assistant.snapshotFallback')
    return (
        <div className="flex items-center gap-2 border-b border-parchment-50/[.08] bg-arcane-500/10 px-3.5 py-2">
            <Layers size={14} className="shrink-0 text-arcane-300" />
            <p className="min-w-0 flex-1 font-ui text-caption leading-snug text-parchment-200">
                {t('creation.common.assistant.pendingSnapshot', { label })}
                {dirty && ' ' + t('assistantChat.replaceLocal')}
            </p>
            <Button variant="secondary" size="sm" className="px-2.5 py-1.5" onClick={onApply}>
                {t('creation.common.assistant.applyToForm')}
            </Button>
            <IconButton label={t('creation.common.assistant.dismissSnapshot', { label })} size="sm" className="h-7 w-7" onClick={onDismiss}>
                <X size={14} />
            </IconButton>
        </div>
    )
}

/**
 * Contextual chat for the card creators and the lorebook studio. The hook
 * owns all conversation and streaming state; this component is purely layout.
 */
export function AssistantChatbot<K extends AssistantDocumentKind, T extends AssistantTargetOf<K> = AssistantTargetOf<K>>(
    props: AssistantChatbotProps<K, T>,
) {
    const { t } = useTranslation()
    const { currentHash, replaceHash } = useNavigation()
    const { selectedWorkspaceId } = useWorkspace()
    // A conversation handed over from the assistant page opens the panel on it, once.
    const [handoff] = useState(() => takeAssistantConversation(currentHash))
    const historical = props.historicalVersion != null
    const readOnly = Boolean(props.readOnly || historical)
    const binding = props.binding
    const persona = 'cardType' in binding && binding.cardType === 'character' && binding.current.role === 'persona'
    const { copilot } = props
    const assistant = useAssistant<K, T>({
        ...props,
        readOnly,
        // Beside a form, a new card starts its own chat: an older one was about another card.
        resumeNewest: copilot ? Boolean(binding.targetId) : !persona || Boolean(binding.targetId),
        binding: props.dirty && !copilot ? { ...props.binding, savedOnly: true } : props.binding,
        onProposal: copilot?.onProposal,
        initialConversationId: handoff?.conversationId ?? null,
    })
    const { kind } = props.adapter
    const streaming = assistant.status === 'streaming'
    const busy = assistant.status !== 'idle'
    const activeId = conversationKey(assistant.activeConversation)
    useEffect(() => {
        if (handoff && activeId === handoff.conversationId && takeAssistantConversation(currentHash)?.conversationId === activeId)
            replaceHash(handoff.hash)
    }, [handoff, activeId, currentHash, replaceHash])
    const scope = [props.workspaceId ?? selectedWorkspaceId, kind, 'cardType' in binding ? binding.cardType : null, persona]
    const temporary = useId()
    const document = binding.targetId ?? ('draftKey' in binding ? 'draft:' + binding.draftKey : 'draft:' + temporary)
    const draft = useMessageDraft(JSON.stringify(scope), activeId, streaming, document)
    const composer = useRef<HTMLTextAreaElement>(null)
    const prepared = useRef<typeof props.evidence>(undefined)
    useEffect(() => {
        const item = props.evidence
        if (!item || prepared.current === item || readOnly) return
        if (!assistant.open) { assistant.openPanel(); return }
        if (busy) return
        prepared.current = item
        draft.change([draft.value, item.text].filter(Boolean).join('\n\n'))
        composer.current?.focus()
    }, [props.evidence, assistant, readOnly, busy, draft])
    const { studio } = props
    const prepare = !readOnly && 'cardType' in binding && binding.cardType === 'character'
        ? studio?.onPrepare ?? props.onStudio : undefined
    const inlineHost = studio?.host
    const { openPanel, closePanel } = assistant
    const { onOpenChange, onOpenChoice, isAuthenticated } = props
    useEffect(() => {
        onOpenChange?.(assistant.open)
    }, [assistant.open, onOpenChange])
    const started = useRef(false)
    const startsOpen = Boolean(props.startOpen && isAuthenticated && !studio)
    useEffect(() => {
        if (!startsOpen || started.current) return
        started.current = true
        openPanel()
    }, [startsOpen, openPanel])
    const choose = (open: boolean) => {
        started.current = true
        if (isAuthenticated) onOpenChoice?.(open)
        if (open) openPanel()
        else closePanel()
    }
    useEffect(() => {
        if (inlineHost) openPanel()
    }, [inlineHost, openPanel])
    useEffect(() => {
        if (inlineHost) return closePanel
    }, [inlineHost, closePanel])
    const idea = studio && draft.value.trim() ? suggestionFromMessage(draft.value) : undefined
    const askName = !!idea && !studio?.hasName
    const examples = studio ? [
        { labelKey: 'charaStudio.idea', prompt: 'charaStudio.ideaPrompt' },
        { labelKey: 'charaStudio.poseIdea', prompt: 'charaStudio.posePrompt' },
        { labelKey: 'charaStudio.faceIdea', prompt: 'charaStudio.facePrompt' },
    ] : persona ? [
        { labelKey: 'assistantChat.personaIdea', prompt: 'assistantChat.personaIdea' },
        { labelKey: 'assistantChat.personaTrait', prompt: 'assistantChat.personaTrait' },
    ] : 'cardType' in binding ? ASSISTANT_SUGGESTIONS[binding.cardType].filter(suggestion => !binding.targetId || ![
        'assistantChat.prompts.create', 'assistantChat.prompts.createNew', 'assistantChat.prompts.invent',
    ].includes(suggestion.prompt)) : []
    const newChat = () => {
        if (activeId === null) draft.clear(null)
        setRefusal(null)
        assistant.newConversation()
        copilot?.onNewChat()
    }
    // Why the editor could not take what the author typed. The text goes back to the box.
    const [refusal, setRefusal] = useState<string | null>(null)
    const send = (text: string) => {
        if (readOnly) return
        const took = copilot?.take(text) ?? false
        setRefusal(typeof took === 'string' ? took : null)
        if (typeof took === 'string') draft.change(text)
        else if (!took) void assistant.send(text)
    }
    const feature = `${kind}_assistant` as const
    const keyGate = useKeyGate(feature)

    // The editor's buttons send through this chat, so they reach whatever it is doing when they are pressed.
    const latest = useRef(assistant)
    useLayoutEffect(() => { latest.current = assistant })
    const attach = useEffectEvent((attached: boolean) => copilot?.onHandle(attached ? {
        openPanel: () => latest.current.openPanel(),
        focus: () => composer.current?.focus(),
        send: (text, options) => latest.current.send(text, options),
        selectConversation: (id, options) => latest.current.selectConversation(id, options),
    } : null))
    const beside = Boolean(copilot)
    useEffect(() => {
        if (!beside) return
        attach(true)
        return () => attach(false)
    }, [beside])
    const lastTurn = assistant.turns[assistant.turns.length - 1]?.message
    const lastId = lastTurn?.message_id ?? null
    const lastSequence = lastTurn?.sequence_no ?? 0
    const threadReady = assistant.status === 'idle' || streaming
    const reportThread = useEffectEvent(() => copilot?.onThread({
        busy: streaming, ready: threadReady, conversationId: activeId, last: lastId === null ? null : { id: lastId, sequence: lastSequence },
    }))
    useEffect(() => {
        if (beside) reportThread()
    }, [beside, streaming, threadReady, activeId, lastId, lastSequence])

    return (
        <AssistantShell
            open={assistant.open}
            onOpen={() => choose(true)}
            launcherHost={props.launcherHost}
            inlineHost={inlineHost}
            sideHost={props.sideHost}
            onClose={() => choose(false)}
            launcherLabel={copilot ? t('creatorAids.openCopilot') : [t(COPY.fabLabel), persona ? t('assistantChat.persona') : null, binding.title].filter(Boolean).join(' · ')}
            closeLabel={copilot && t('creatorAids.closeCopilot')}
            dialogLabel={copilot ? t('creatorAids.copilot') : t(COPY.dialogLabel)}
        >
            <AssistantHeader
                title={copilot ? t('creatorAids.copilot') : studio ? t('charaStudio.guided') : persona ? t('assistantChat.persona') : t(COPY.title)}
                cardTitle={props.binding.title}
                streaming={streaming}
                onClose={studio?.onClose ?? (() => choose(false))}
                closeLabel={copilot ? t('creatorAids.closeCopilot') : t(COPY.close)}
                actionsHost={inlineHost === undefined && props.sideHost !== undefined ? props.sideActionsHost : undefined}
                onNewChat={newChat}
                newChatDisabled={busy}
                menu={(
                    <ConversationMenu
                        conversations={assistant.conversations}
                        activeId={conversationKey(assistant.activeConversation)}
                        disabled={busy}
                        onSelect={(id) => void assistant.selectConversation(id)}
                        onNew={newChat}
                        onDelete={readOnly ? undefined : async id => { if (await assistant.deleteConversation(id)) draft.clear(id) }}
                    />
                )}
            />

            <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-2">
                <ModelPicker feature={feature} disabled={busy || readOnly} />
                {!studio && prepare && !assistant.unavailable && <AssistantStudioButton
                    draft={draft.value} disabled={busy} onPrepare={prepare} />}
            </div>
            {historical && <p role="status" className="px-4 py-2 text-label text-ember-300">
                {t('assistantChat.historical', { version: props.historicalVersion })}
            </p>}
            {!readOnly && props.dirty && !copilot && <p role="status" className="px-4 pb-2 text-label text-ember-300">
                {t(binding.targetId ? 'assistantChat.localDraft' : 'assistantChat.unsaved')}
            </p>}
            {!readOnly && assistant.pendingTarget && (
                <AssistantPendingTargetBanner
                    dirty={props.dirty}
                    snapshotLabel={t(COPY.snapshotLabel)}
                    onApply={assistant.applyPendingTarget}
                    onDismiss={assistant.dismissPendingTarget}
                />
            )}

            <AssistantMessageList
                turns={assistant.turns}
                status={assistant.status}
                copilot={copilot}
                suggestions={assistant.unavailable || readOnly || draft.value ? [] : examples}
                onSuggestion={key => {
                    draft.change(t(key))
                    composer.current?.focus()
                }}
                conversationKey={conversationKey(assistant.activeConversation)}
                renderDetails={prepare && !assistant.unavailable ? (turn, next, previous) => {
                    const { message } = turn
                    if (turn.isStreaming || turn.isInterrupted || message.status !== 'completed') return null
                    // Prefer a checked tool suggestion to a duplicate shortcut for the same question.
                    if (message.role === 'user' && next?.message.role === 'assistant' && !next.isInterrupted
                        && !next.isStreaming && next.message.status === 'completed' && readSuggestion(next.message.tool_calls)) return null
                    const question = previous?.message.role === 'user' && previous.message.status === 'completed'
                        && previous.message.conversation_id === message.conversation_id ? previous.message.content : undefined
                    const action = message.role === 'assistant' ? completeStudioIdea(readSuggestion(message.tool_calls), question)
                        : message.role === 'user' ? suggestionFromMessage(message.content) : undefined
                    if (!action && Array.isArray(message.tool_calls) && message.tool_calls.length === 1
                        && message.tool_calls[0]?.type === 'function' && message.tool_calls[0].function?.name === 'mw_no_card_change') {
                        return <UseStudioReply previous={previous} reply={turn} disabled={busy} onPrepare={prepare} />
                    }
                    if (!action) return null
                    return <AssistantStudioButton disabled={busy} idea={action} onPrepare={prepare} />
                } : undefined}
                emptyTitle={studio ? t('charaStudio.design') : historical ? t('assistantChat.historyTitle') : persona ? t('assistantChat.personaTitle') : t(COPY.emptyTitle)}
                emptyDescription={t(studio ? 'charaStudio.designHelp' : historical ? 'assistantChat.historyOnly'
                    : persona ? 'assistantChat.personaHelp' : binding.targetId ? 'assistantChat.savedCard' : 'assistantChat.newCard')}
            />

            {assistant.unavailable && (
                <AssistantBanner notice={{ kind: 'info', message: t('creation.common.assistant.notices.unavailable') }} />
            )}
            {assistant.notice && (
                <AssistantBanner
                    notice={assistant.notice}
                    onRetry={readOnly ? undefined : assistant.retry}
                    onReload={() => void assistant.reloadConversation()}
                    onDismiss={assistant.clearNotice}
                />
            )}
            {refusal && <AssistantBanner notice={{ kind: 'info', message: refusal }} onDismiss={() => setRefusal(null)} />}
            {studio && !readOnly && draft.value.trim() && <div className="flex flex-wrap items-center gap-2 px-4 py-2">
                {askName && <div className="w-full space-y-2">
                    <Field label={t('charaStudio.emptyName')}>
                        <Input
                        onBlur={event => { if (event.target.value.trim()) studio.onName(event.target.value.trim()) }}
                        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
                    </Field>
                    <Button variant="secondary" size="sm" onClick={() => {
                        draft.change([draft.value, t('charaStudio.suggestPrompt')].join('\n'))
                        composer.current?.focus()
                    }}>{t('charaStudio.suggestName')}</Button>
                </div>}
                <Button size="sm" variant="arcane" disabled={busy || askName} onClick={() => studio.onPrepare(idea ?? { kind: 'portrait', instruction: draft.value.trim() })}>
                    {t('charaStudio.prepare', { label: t('charaStudio.' + (idea?.kind ?? 'portrait')), n: idea?.position ?? '' })}
                </Button>
            </div>}
            {/* The editor's shortcuts and the message box read as one block, as the thread's own end. */}
            <div className={copilot ? 'flex shrink-0 flex-col gap-2.5 px-3 pb-3 pt-2.5' : 'contents'}>
                {copilot && !readOnly && !assistant.unavailable && copilot.chips}
                <AssistantComposer
                    thread={activeId}
                    readOnly={readOnly}
                    inputRef={composer}
                    value={draft.value}
                    onValueChange={value => {
                        setRefusal(null)
                        draft.change(value)
                    }}
                    streaming={streaming || Boolean(copilot?.onStop)}
                    disabled={assistant.status === 'switching' || assistant.unavailable || readOnly}
                    placeholder={copilot?.placeholder ?? t(studio ? 'charaStudio.composer' : COPY.composerPlaceholder)}
                    onSend={send}
                    onStop={copilot?.onStop ?? assistant.stop}
                    gate={copilot?.takesNext ? () => true : keyGate.ensure}
                    bare={Boolean(copilot)}
                    notice={<KeyBar features={copilot?.keyFeatures ?? feature} className="mb-2" />}
                />
            </div>
        </AssistantShell>
    )
}
