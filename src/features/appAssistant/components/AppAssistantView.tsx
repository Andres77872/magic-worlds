/** The thread stays in the foreground. Sources, focus and permissions are optional. */
import type { MouseEvent, ReactNode } from 'react'
import { useMediaQuery } from '@/ui/primitives/useMediaQuery'
import { useMessageDraft } from '@/features/creation/common/components/assistant/assistantSession'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, History, LogIn, MessageSquarePlus, MessageSquareText, RefreshCw, SlidersHorizontal, Unplug } from 'lucide-react'
import { Button, Drawer, Eyebrow, Icon, IconButton, IconTile, Tag, cx } from '@/ui/primitives'
import { AssistantBanner } from '@/features/creation/common/components/assistant/AssistantBanner'
import { AssistantComposer } from '@/features/creation/common/components/assistant/AssistantComposer'
import { AssistantMessageList } from '@/features/creation/common/components/assistant/AssistantMessageList'
import {
    conversationTargetId,
    type AssistantActivity,
    type AssistantNotice,
    type AssistantStatus,
    type AssistantTurn,
} from '@/features/creation/common/components/assistant/assistantModel'
import type { AssistantConversation } from '@/shared/types/assistant.types'
import type { AppAssistantSuggestion } from '../assistantSuggestions'
import { ASSISTANT_TAG_ICONS, assistantTag, conversationLabel } from '../assistantTags'
import { AssistantConversationRail } from './AssistantConversationRail'
import { AssistantKnowledgePanel, type AssistantKnowledgePanelProps } from './AssistantKnowledgePanel'
import { isAppAssistantRun } from '@/infrastructure/api/appAssistantToolsContract'
import { AppAssistantRunDetails } from './AppAssistantRunDetails'
import { AppAssistantActivity } from './AppAssistantActivity'
import { AssistantStudioButton, UseStudioReply } from '@/features/charaStudio/AssistantStudioButton'
import { completeStudioIdea, suggestionFromMessage } from '@/features/charaStudio/studioModel'
import type { StudioProposal } from '@/shared/types/characterVisual.types'

export interface AppAssistantViewProps {
    signedIn: boolean
    onLogin: () => void
    status: AssistantStatus
    /** True once the history list has loaded (or failed). */
    historyReady: boolean
    /** Every assistant's conversations, newest first. */
    conversations: AssistantConversation[]
    activeConversation: AssistantConversation | null
    /** Live names of the cards and lorebooks the conversations edit, by id. */
    targetNames: ReadonlyMap<string, string>
    turns: AssistantTurn[]
    notice: AssistantNotice | null
    /** The server does not offer the assistant: explain instead of inviting a question. */
    unavailable?: boolean
    /** Workspace R1: the selected workspace is archived; history stays readable, nothing new is sent. */
    readOnly?: boolean
    /** Asks the server again (shown with the unavailable state). */
    onRecheck?: () => void
    suggestions: readonly AppAssistantSuggestion[]
    /** One-line summary of what the assistant can read ("12 cards · 3 lorebooks"). */
    knowledgeSummary: string
    knowledge: AssistantKnowledgePanelProps
    /** The model picker for the `app_assistant` feature (omitted in stories). */
    modelControl?: ReactNode
    /** The entry of a missing key, shown above the input, and the check made before a message is taken. */
    keyBar?: ReactNode
    sendGate?: () => true | Promise<boolean>
    draftScope?: string
    review?: ReactNode
    toolControl?: ReactNode
    sendDisabled?: boolean
    activity?: AssistantActivity
    onSend: (text: string) => void
    onStop: () => void
    /** Omitted while read-only: a retry would send the turn again. */
    onRetry?: () => void
    onReload: () => void
    onDismissNotice: () => void
    onNewConversation: () => void
    onSelectConversation: (id: number) => void
    onDeleteConversation: (id: number) => void
    /** Opens a card or lorebook conversation in its editor, where it can keep editing. */
    onContinueInEditor: (conversation: AssistantConversation) => void
    /** In-app links (`#/…`) inside replies; the page decides how each opens. */
    onNavigateLink: (href: string) => void
    onStudio?: (request: StudioProposal) => void
    studioAvailable?: boolean
    /** Drawers and modals owned by the page (focus picker, card preview). */
    overlays?: ReactNode
}

function SignedOutState({ onLogin }: { onLogin: () => void }) {
    const { t } = useTranslation()
    return (
        <div className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-5 py-16 text-center">
            <IconTile icon={MessageSquareText} tone="arcane" size="lg" />
            <Eyebrow tone="arcane">{t('appAssistant.eyebrow')}</Eyebrow>
            <h1 className="font-display text-h2 font-semibold text-parchment-50">{t('appAssistant.signedOut.title')}</h1>
            <p className="font-narrative text-narrative text-parchment-300">{t('appAssistant.signedOut.body')}</p>
            <Button variant="primary" iconLeft={<Icon icon={LogIn} size={16} />} onClick={onLogin}>
                {t('appAssistant.signedOut.login')}
            </Button>
        </div>
    )
}

function OfflineState({ checking, onRecheck }: { checking: boolean; onRecheck?: () => void }) {
    const { t } = useTranslation()
    return (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6 sm:py-12">
            <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
                <IconTile icon={Unplug} tone="arcane" size="lg" />
                <Eyebrow tone="arcane">{t('appAssistant.eyebrow')}</Eyebrow>
                <h2 className="font-display text-h2 font-semibold leading-tight text-parchment-50">{t('appAssistant.offline.title')}</h2>
                <p className="max-w-prose font-narrative text-narrative text-parchment-300">{t('appAssistant.offline.body')}</p>
                {onRecheck && (
                    <Button variant="secondary" iconLeft={<Icon icon={RefreshCw} size={16} />} disabled={checking} onClick={onRecheck}>
                        {t('appAssistant.offline.recheck')}
                    </Button>
                )}
            </div>
        </div>
    )
}

function Welcome({ suggestions, knowledgeSummary, disabled, onSend }: {
    suggestions: readonly AppAssistantSuggestion[]
    knowledgeSummary: string
    disabled: boolean
    onSend: (text: string) => void
}) {
    const { t } = useTranslation()
    return (
        <div className="@container min-h-0 flex-1 overflow-y-auto px-4 sm:px-6">
            <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center gap-3 py-6 text-center">
                <h2 className="font-display text-h2 font-semibold text-balance text-parchment-50">{t('appAssistant.welcome.title')}</h2>
                <p className="max-w-lg font-narrative text-roleplay text-balance text-parchment-200">{t('appAssistant.welcome.body')}</p>
                {knowledgeSummary && (
                    <p className="font-ui text-label text-balance text-arcane-300" data-testid="assistant-knowledge-summary">{knowledgeSummary}</p>
                )}
                <ul className="mt-3 grid w-full grid-cols-1 gap-2.5 text-left @lg:grid-cols-2">
                    {suggestions.map((suggestion) => (
                        <li key={suggestion.key}>
                            <button
                                type="button"
                                disabled={disabled}
                                onClick={() => onSend(t(`appAssistant.suggestions.${suggestion.key}.prompt`))}
                                className={cx(
                                    'group flex h-full w-full items-center gap-3 rounded-lg border border-line bg-surface-raised/70 p-3 text-left transition-colors',
                                    'hover:bg-surface-overlay disabled:pointer-events-none disabled:opacity-60',
                                    suggestion.tone === 'arcane' ? 'hover:border-arcane-500/50' : 'hover:border-ember-500/50',
                                )}
                            >
                                <Icon icon={suggestion.icon} className={cx('ml-1 shrink-0', suggestion.tone === 'arcane' ? 'text-arcane-300' : 'text-ember-400')} />
                                <span className="min-w-0">
                                    <span className="block font-ui text-label font-semibold text-parchment-50">{t(`appAssistant.suggestions.${suggestion.key}.label`)}</span>
                                    <span className="mt-0.5 block font-ui text-caption leading-snug text-parchment-300">{t(`appAssistant.suggestions.${suggestion.key}.hint`)}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    )
}

/** Replaces the composer for a card or lorebook conversation: it continues where it can apply changes. */
function EditorHandoff({ conversation, name, onContinue }: {
    conversation: AssistantConversation
    name: string | null
    onContinue: () => void
}) {
    const { t } = useTranslation()
    const tag = assistantTag(conversation)
    const bound = conversationTargetId(conversation) !== null
    return (
        <div className="flex flex-col gap-3 rounded-xl border border-parchment-50/10 bg-ink-700 p-4 shadow-md sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-start gap-3">
                <IconTile icon={ASSISTANT_TAG_ICONS[tag]} tone="ember" size="sm" />
                <div className="min-w-0">
                    <p className="font-ui text-label font-semibold text-parchment-50">
                        {t('appAssistant.handoff.title', { kind: t(`appAssistant.kinds.${tag}`) })}
                    </p>
                    <p className="mt-0.5 font-ui text-caption leading-relaxed text-parchment-300">
                        {conversation.kind==='novel'?t('appAssistant.handoff.novel'):bound && name ? t('appAssistant.handoff.bound', { name }) : t('appAssistant.handoff.draft')}
                    </p>
                </div>
            </div>
            <Button variant="primary" size="sm" className="shrink-0 self-end sm:self-auto" iconRight={<Icon icon={ArrowRight} size={16} />} onClick={onContinue}>
                {t('appAssistant.handoff.continue')}
            </Button>
        </div>
    )
}

export function AppAssistantView(props: AppAssistantViewProps) {
    const { t } = useTranslation()
    const [historyOpen, setHistoryOpen] = useState(false)
    const [contextOpen, setContextOpen] = useState(false)
    const streaming = props.status === 'streaming'
    const busy = props.status === 'streaming' || props.status === 'switching'
    const active = props.activeConversation
    const activeId = active?.conversation_id ?? null
    const draft = useMessageDraft(props.draftScope ?? 'app', activeId, streaming)
    const input = useRef<HTMLTextAreaElement>(null)
    const permanentHistory = useMediaQuery('(min-width: 1024px)')
    const newChat = () => {
        setHistoryOpen(false)
        if (activeId === null) draft.clear(null)
        props.onNewConversation()
    }
    const startMessage = (message: string) => {
        draft.change(message)
        input.current?.focus()
    }
    // Another assistant's conversation reads here and continues in its editor.
    const foreign = active !== null && active.kind !== 'app' ? active : null
    const activeTag = active ? assistantTag(active) : null
    const activeLabel = active ? conversationLabel(active, props.targetNames) : null
    const showWelcome = !props.turns.length && !busy && !foreign
    const offline = Boolean(props.unavailable)
    const studio = !props.readOnly && !foreign && !offline ? props.onStudio : undefined

    if (!props.signedIn) {
        return (
            <div className="flex min-h-0 flex-1 flex-col">
                <SignedOutState onLogin={props.onLogin} />
            </div>
        )
    }

    const rail = (
        <AssistantConversationRail
            conversations={props.conversations}
            targetNames={props.targetNames}
            activeId={activeId}
            busy={busy || offline}
            loading={!props.historyReady}
            onNew={newChat}
            onSelect={(id) => {
                setHistoryOpen(false)
                props.onSelectConversation(id)
            }}
            onDelete={props.readOnly ? undefined : props.onDeleteConversation}
        />
    )

    const context = (
        <div className="flex flex-col gap-5">
            <AssistantKnowledgePanel {...props.knowledge} disabled={props.knowledge.disabled || streaming} />
            {props.toolControl}
        </div>
    )

    // Replies link into the app with `#/…` hashes; route them in-app instead of
    // letting the browser jump (opens record previews in place). Links marked
    // for a new tab are the browser's to follow.
    const handleThreadClick = (event: MouseEvent<HTMLDivElement>) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        const anchor = (event.target as HTMLElement).closest('a')
        const href = anchor?.getAttribute('href')
        if (!href?.startsWith('#/') || anchor?.target === '_blank') return
        event.preventDefault()
        props.onNavigateLink(href)
    }

    return (
        <div className="flex min-h-0 flex-1 overflow-hidden">
            <aside
                aria-label={t('appAssistant.history.title')}
                className="hidden w-64 shrink-0 flex-col border-r border-parchment-50/[.08] bg-ink-900/40 px-3 py-4 lg:flex"
            >
                {rail}
            </aside>

            <section aria-label={t('appAssistant.title')} className="flex min-w-0 flex-1 flex-col overflow-y-auto">
                <header className="flex shrink-0 items-center gap-1.5 border-b border-line-faint px-2 py-2 sm:gap-3 sm:px-6 sm:py-3">
                    <IconButton label={t('appAssistant.history.open')} className="lg:hidden" onClick={() => setHistoryOpen(true)}>
                        <Icon icon={History} />
                    </IconButton>
                    <IconTile icon={MessageSquareText} size="sm" tone="arcane" className={cx('mr-1 sm:mr-0', streaming && 'animate-think')} />
                    <div className="min-w-0 flex-1">
                        <h1 className="truncate font-display text-h3 font-semibold text-parchment-50">{t('appAssistant.title')}</h1>
                        <p className="flex min-w-0 items-center gap-2 font-ui text-caption text-parchment-300">
                            {foreign && activeTag && (
                                <Tag className="shrink-0 gap-1">
                                    <Icon icon={ASSISTANT_TAG_ICONS[activeTag]} size={12} />
                                    {/* Narrow headers keep the room for the name; the icon still tags the kind. */}
                                    <span className="sr-only sm:not-sr-only">{t(`appAssistant.kinds.${activeTag}`)}</span>
                                </Tag>
                            )}
                            <span className="truncate">
                                {active ? activeLabel ?? t('appAssistant.history.untitled') : t('appAssistant.newConversation')}
                            </span>
                        </p>
                    </div>
                    <IconButton label={t('appAssistant.history.newChat')} disabled={busy || offline} className="lg:hidden" onClick={newChat}>
                        <Icon icon={MessageSquarePlus} />
                    </IconButton>
                    {!foreign && <Button variant="ghost" size="sm" className="min-h-11" aria-label={t('appAssistant.knowledge.open')}
                        aria-haspopup="dialog" iconLeft={<Icon icon={SlidersHorizontal} size={16} />} onClick={() => setContextOpen(true)}>
                        <span className="hidden sm:inline">{t('assistantChat.context')}</span>
                        {props.knowledge.focus.length > 0 && <span>{props.knowledge.focus.length}</span>}
                    </Button>}
                </header>

                {!foreign && <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-1 px-3 py-2 sm:px-4">
                    {props.modelControl}
                    {studio && <AssistantStudioButton disabled={busy || !!props.sendDisabled} draft={draft.value}
                        onPrepare={suggestion => props.studioAvailable ? studio({ ref: null, suggestion }) : setContextOpen(true)} />}
                    {props.knowledge.focus.map(ref => (
                        <Button key={ref.kind + ref.id} variant="ghost" size="sm" disabled={streaming}
                            aria-label={t('appAssistant.focus.remove', { name: ref.name })} onClick={() => props.knowledge.onRemoveFocus(ref)}>
                            <span className="max-w-40 truncate">{ref.name}</span> ×
                        </Button>
                    ))}
                </div>}
                <div className="flex min-h-0 flex-1 flex-col" onClickCapture={handleThreadClick}>
                    {offline && showWelcome ? (
                        <OfflineState checking={props.status === 'initializing'} onRecheck={props.onRecheck} />
                    ) : showWelcome ? (
                        <Welcome
                            suggestions={draft.value ? [] : props.suggestions}
                            knowledgeSummary={props.knowledgeSummary}
                            disabled={busy || Boolean(props.readOnly || props.sendDisabled)}
                            onSend={startMessage}
                        />
                    ) : (
                        <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
                            <AssistantMessageList
                                turns={props.turns}
                                status={props.status}
                                suggestions={[]}
                                onSuggestion={startMessage}
                                conversationKey={activeId}
                                renderActivity={pending => <AppAssistantActivity pending={pending} activity={props.activity} />}
                                renderDetails={(turn, next, previous) => {
                                    const run = turn.message.metadata?.app_run
                                    const valid = isAppAssistantRun(run, undefined, turn.message.content) ? run : undefined
                                    const ready = studio && props.studioAvailable && !turn.isInterrupted && !turn.isStreaming
                                        && turn.message.status === 'completed'
                                    const reply = next?.message.metadata?.app_run
                                    const paired = ready && turn.message.role === 'user' && next?.message.role === 'assistant'
                                        && !next.isInterrupted && !next.isStreaming && next.message.status === 'completed'
                                        && isAppAssistantRun(reply, undefined, next.message.content) ? reply : undefined
                                    if (paired?.studio) return null
                                    const question = previous?.message.role === 'user' && previous.message.status === 'completed'
                                        && previous.message.conversation_id === turn.message.conversation_id ? previous.message.content : undefined
                                    const idea = ready && turn.message.role === 'user' ? suggestionFromMessage(turn.message.content)
                                        : ready && turn.message.role === 'assistant' ? completeStudioIdea(valid?.studio?.suggestion, question) : undefined
                                    const target = valid?.studio?.ref ?? paired?.actions[0]?.ref
                                    return <>
                                        {valid && <AppAssistantRunDetails run={valid} />}
                                        {studio && ready && valid && !valid.studio && !valid.actions.length &&
                                            <UseStudioReply previous={previous} reply={turn} disabled={busy || !!props.sendDisabled}
                                                onPrepare={suggestion => studio({ suggestion, ref: null })} />}
                                        {studio && idea && <AssistantStudioButton disabled={busy || !!props.sendDisabled}
                                            idea={idea} onPrepare={suggestion => studio({ suggestion,
                                                ref: target?.kind === 'character' || target?.kind === 'persona'
                                                    ? { kind: target.kind, id: target.id } : null })} />}
                                    </>
                                }}
                            />
                        </div>
                    )}
                </div>

                <div className="mx-auto w-full max-w-3xl shrink-0 px-3 pt-1 pb-2 sm:px-4 sm:pb-3">
                    {props.notice && (
                        <div className="mb-2 overflow-hidden rounded-lg">
                            <AssistantBanner
                                notice={props.notice}
                                onRetry={props.onRetry}
                                onReload={props.onReload}
                                onDismiss={props.onDismissNotice}
                            />
                        </div>
                    )}
                    {foreign ? (
                        <EditorHandoff
                            conversation={foreign}
                            name={activeLabel}
                            onContinue={() => props.onContinueInEditor(foreign)}
                        />
                    ) : (
                        <>
                            {props.review}
                            <AssistantComposer
                                thread={activeId}
                                readOnly={props.readOnly}
                                inputRef={input}
                                value={draft.value}
                                onValueChange={draft.change}
                                bare
                                streaming={streaming}
                                stopping={props.activity?.stopping}
                                disabled={props.status === 'switching' || offline || Boolean(props.readOnly) || props.sendDisabled}
                                placeholder={offline ? t('appAssistant.notices.unavailable')
                                    : t(streaming ? 'appAssistant.followUpPlaceholder' : 'appAssistant.composerPlaceholder')}
                                onSend={props.onSend}
                                onStop={props.onStop}
                                gate={props.sendGate}
                                notice={props.keyBar}
                            />
                            <p className="mt-2 text-center font-ui text-caption text-balance text-parchment-400">{t('appAssistant.disclaimer')}</p>
                        </>
                    )}
                </div>
            </section>

            <Drawer
                open={historyOpen && !permanentHistory}
                onClose={() => setHistoryOpen(false)}
                size="sm"
                eyebrow={t('appAssistant.eyebrow')}
                title={t('appAssistant.history.title')}
                icon={<Icon icon={History} size={18} />}
            >
                <div className="flex h-full min-h-[60vh] flex-col">{rail}</div>
            </Drawer>
            <Drawer
                open={contextOpen}
                onClose={() => setContextOpen(false)}
                size="md"
                eyebrow={t('appAssistant.eyebrow')}
                title={t('appAssistant.knowledge.title')}
                icon={<Icon icon={SlidersHorizontal} size={18} />}
            >
                {studio && !props.studioAvailable && <p role="status" className="mb-4 text-label text-ember-300">
                    {t('charaStudio.assistant.permissions')}
                </p>}
                {context}
            </Drawer>

            {props.overlays}
        </div>
    )
}
