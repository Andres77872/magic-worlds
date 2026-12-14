import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { memo, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleAlert, CircleStop, Phone } from 'lucide-react'
import type { ChatNarratorIdentity, ChatResponseSegment, ForwardOption, TurnEntry } from '../../../shared'
import { DialogueBubble } from '@/ui/components/common/DialogueBubble'
import { Badge, cx, Icon } from '@/ui/primitives'
import type { TriggerMatcher } from '@/features/lorebook'
import { formatApiTime } from '@/utils/time'
import { segmentsToPlainText } from '@/utils/chatSegments'
import { callTurnDisplay, isCallReply, isCallTurn, turnVoiceSessionId } from '../utils/callTurnMarkup'
import { ChatAvatar } from './ChatAvatar'
import { ChatMessage } from './ChatMessage'
import { ChatActions } from './ChatActions'
import { ReplyVersionSwitcher } from './ReplyVersionSwitcher'
import type { ReplyVersions } from '../utils/chatTurnVisibility'
import { ForwardOptions } from './ForwardOptions'
import { EditMode } from './EditMode'
import { ChatTurnImages } from './ChatTurnImages'
import type { ChatTurnImagesView } from '../hooks/useChatImages'
import { TurnNarration } from './TurnNarration'
import type { VoiceRefreshTarget } from './NarrationVoiceNotes'
import { UnsavedReplyNotice, type UnsavedReplyNoticeProps } from './UnsavedReplyNotice'

// Extend TurnEntry with the live-only fields the chat panel adds while streaming
interface ExtendedTurnEntry extends TurnEntry {
    forwardOptions?: ForwardOption[]
    segments?: ChatResponseSegment[]
    isStreaming?: boolean
    narratorIdentity?: ChatNarratorIdentity | null
}

interface ChatTurnProps {
    turn: ExtendedTurnEntry
    onForwardOptionClick: (message: string) => void
    onRegenerateClick?: (turnId: string) => void
    onDeleteClick?: (turnId: string) => void
    onConfirmDeleteClick?: (turnId: string) => void
    onCancelDeleteClick?: () => void
    onEditClick?: (turnId: string, newContent: string) => void
    /** Omitted while narration cannot be requested (a read-only workspace): stored clips still play. */
    onRequestNarration?: (assistantMessageId?: number, turnId?: string) => void
    /** Opens the age and terms attestation when narration is refused for it (D26); same ids as `onRequestNarration`, to retry once. */
    onAttestNarration?: (assistantMessageId?: number, turnId?: string) => void
    /** The server switched narration off (`capabilities.status`, 09 §7): the narrate control is disabled with copy; stored clips still play. */
    narrationUnavailable?: boolean
    /** Label for the AI speaker (e.g. "Game Master" or a character's name). */
    aiLabel?: string
    /** Render the suggested-replies (forwardOptions) row (`ChatSessionConfig.showForwardOptions`). */
    showForwardOptions?: boolean
    /** Render per-turn generated scene images (`ChatSessionConfig.showImages`). */
    showImage?: boolean
    /**
     * This reply's scene images (`useChatImages`), one view per assistant
     * message; actions come from `ChatImageActionsContext`.
     */
    images?: ChatTurnImagesView
    /** Hide mutating turn actions while the session is busy. */
    actionsDisabled?: boolean
    confirmingDelete?: boolean
    deleting?: boolean
    /** Session-lore matcher passed to ChatMessage for inline trigger marking. */
    loreMatcher?: TriggerMatcher | null
    persona?: { name: string; image_url?: string | null }
    /** The single AI character of a 1:1 chat: its portrait replaces the GM glyph. */
    aiSpeaker?: { id: string; name: string; imageUrl?: string | null }
    /** Stored versions of the latest reply; with a selector, the player can switch between them. */
    versions?: ReplyVersions
    onSelectVersion?: (turnId: string) => void
    /** Separate from `actionsDisabled` so a switch in flight keeps focus on its button. */
    versionsDisabled?: boolean
    /** "Voice replaced" refresh for a cast speaker (R1); passed through to TurnNarration. */
    onRefreshVoice?: (target: VoiceRefreshTarget) => Promise<unknown>
    /** "Voice replaced" action for the narrator; passed through to TurnNarration. */
    onEditNarratorVoice?: () => void
    refreshDisabled?: boolean
    /** Told when this turn's narration starts or stops playing (stable callback; keyed by turn id). */
    onNarrationPlayingChange?: (turnId: string, playing: boolean) => void
    /** Open the saved voice-call transcript for this turn's call session. */
    onOpenCallTranscript?: (voiceSessionId: string) => void
    /**
     * A failed or stopped reply that kept the text the reader saw. Its row is
     * out of the model's context; narration, scene images and versions need a
     * completed reply on the server, and an edit would drop the kept text. So
     * the text is marked incomplete and only copy and delete are offered; the
     * notice under it says how it ended (and, at the tail, offers Try again).
     */
    incomplete?: Omit<UnsavedReplyNoticeProps, 'aiLabel' | 'kept'>
}

// Memoized: the panel re-renders on every streaming delta and composer
// keystroke — untouched turns keep their object identity and must not re-run
// their markdown rendering.
export const ChatTurn = memo(function ChatTurn({ turn, onForwardOptionClick, onRegenerateClick, onDeleteClick, onConfirmDeleteClick, onCancelDeleteClick, onEditClick, onRequestNarration, onAttestNarration, narrationUnavailable = false, aiLabel, showForwardOptions = true, showImage = true, images, actionsDisabled = false, confirmingDelete = false, deleting = false, loreMatcher, aiSpeaker, persona, versions, onSelectVersion, versionsDisabled = false, onRefreshVoice, onEditNarratorVoice, refreshDisabled, onNarrationPlayingChange, onOpenCallTranscript, incomplete }: ChatTurnProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const resolvedAiLabel = aiLabel ?? t('interaction.chat.gameMaster')
    const isUser = turn.type === 'user'
    const [isEditing, setIsEditing] = useState(false)
    const editButtonRef = useRef<HTMLButtonElement>(null)
    const callReply = isCallReply(turn)
    const callTurn = isCallTurn(turn)
    const callSessionId = turnVoiceSessionId(turn)
    // An incomplete reply is never edited, regenerated, narrated or illustrated.
    const isIncomplete = Boolean(incomplete)

    const handleEditStart = () => {
        if (callTurn) return
        setIsEditing(true)
    }

    const closeEditor = () => {
        setIsEditing(false)
        // The action row re-mounts when the inline editor closes.
        requestAnimationFrame(() => editButtonRef.current?.focus())
    }

    const handleEditSave = (content: string) => {
        if (onEditClick && content.trim() !== readableContent.trim()) {
            onEditClick(turn.id, content.trim())
        }
        closeEditor()
    }

    const hasNarration = Boolean(turn.ttsUrl || turn.ttsAssets?.length || turn.ttsSegments?.length)
    // D23: a call reply shows, and copies, without speech markup; any other turn passes its own content and segments.
    // Structured roleplay uses the same localized projection for copy and edit.
    const display = useMemo(() => callTurnDisplay(turn), [turn])
    const readableContent = display.segments?.length ? segmentsToPlainText(display.segments, t) : display.content

    const speaker = isUser ? t('interaction.chat.player') : turn.narratorIdentity?.name || resolvedAiLabel

    return (
        <article className="@container mb-2 last:mb-0 sm:mb-4" aria-label={speaker} data-testid={isIncomplete ? 'partial-reply' : undefined}>
            <div className={cx('flex min-w-0 flex-col gap-1', isUser ? 'ml-auto max-w-xl items-end' : 'max-w-2xl items-start')}>
                <DialogueBubble
                    speaker={speaker}
                    isUser={isUser}
                    editing={isEditing}
                    avatar={<ChatAvatar isUser={isUser} persona={persona} aiName={aiSpeaker?.name} aiImageUrl={aiSpeaker?.imageUrl} thinking={turn.isStreaming} />}
                    metadata={<>
                        {incomplete && (
                            <Badge tone="neutral" icon={<Icon icon={incomplete.reason === 'stopped' ? CircleStop : CircleAlert} size={11} />}>
                                {t('interaction.chat.incomplete')}
                            </Badge>
                        )}
                        {callTurn && (
                            callSessionId && onOpenCallTranscript ? (
                                <button
                                    type="button"
                                    onClick={() => onOpenCallTranscript(callSessionId)}
                                    className="inline-flex min-h-6 shrink-0 items-center rounded-full pointer-coarse:min-h-11 focus:outline-none focus-visible:ring-2 focus-visible:ring-arcane-400"
                                    title={t('interaction.chat.viewCallTranscript')}
                                    data-testid="chat-turn-call-badge"
                                >
                                    <Badge tone="arcane" icon={<Icon icon={Phone} size={11} />}>
                                        {t('interaction.chat.callBadge')}
                                    </Badge>
                                </button>
                            ) : (
                                <Badge tone="arcane" icon={<Icon icon={Phone} size={11} />} data-testid="chat-turn-call-badge">
                                    {t('interaction.chat.callBadge')}
                                </Badge>
                            )
                        )}
                        <time dateTime={turn.timestamp} className="text-caption tabular-nums text-parchment-300">
                            {formatApiTime(turn.timestamp)}
                        </time>
                    </>}
                >
                    {isEditing ? (
                        <EditMode
                            key={turn.id}
                            initialContent={readableContent}
                            isUser={isUser}
                            onSave={handleEditSave}
                            onCancel={closeEditor}
                        />
                    ) : (
                        <ChatMessage content={readableContent} isUser={isUser} isStreaming={turn.isStreaming} segments={display.segments} narratorIdentity={turn.narratorIdentity} aiLabel={resolvedAiLabel} loreMatcher={loreMatcher} soloSpeakerId={aiSpeaker?.id} />
                    )}
                </DialogueBubble>

                {!isUser && !isEditing && showImage && !isIncomplete && (
                    <ChatTurnImages
                        messageId={turn.assistantMessageId}
                        images={images}
                        hasPrompt={Boolean(turn.imagePrompt)}
                        streaming={turn.isStreaming}
                    />
                )}
                {incomplete && <UnsavedReplyNotice {...incomplete} aiLabel={resolvedAiLabel} kept />}

                {/* Utilities follow their content, leaving the speaker line and prose quiet.
                    Keep them visible for keyboard, touch, and first-time readers. */}
                {!isEditing && (
                    <div className={cx('flex max-w-full flex-wrap items-center gap-0.5', isUser ? 'justify-end pr-[44px] @sm:pr-12' : 'pl-[44px] @sm:pl-12')}>
                        {versions && onSelectVersion && versions.ids.length > 1 && !isIncomplete && (
                            <ReplyVersionSwitcher
                                index={versions.index}
                                count={versions.ids.length}
                                disabled={versionsDisabled || turn.isStreaming}
                                onSelect={(index) => onSelectVersion(versions.ids[index])}
                            />
                        )}
                        {isVoicesFeatureEnabled() && !isUser && !isIncomplete && (callReply ? hasNarration : (onRequestNarration || hasNarration)) && (
                            <TurnNarration
                                mode={callReply ? 'call' : 'narration'}
                                status={turn.ttsStatus}
                                url={turn.ttsUrl ?? turn.ttsAssets?.[0]?.url}
                                segments={turn.ttsSegments}
                                error={turn.ttsError}
                                canRequest={!callReply && Boolean(onRequestNarration) && !turn.isStreaming && Boolean(turn.assistantMessageId || turn.turnId)}
                                onRequest={() => onRequestNarration?.(turn.assistantMessageId, turn.turnId)}
                                onAttest={onAttestNarration ? () => onAttestNarration(turn.assistantMessageId, turn.turnId) : undefined}
                                unavailable={narrationUnavailable}
                                onRefreshVoice={onRefreshVoice}
                                onEditNarratorVoice={onEditNarratorVoice}
                                refreshDisabled={refreshDisabled}
                                onPlayingChange={onNarrationPlayingChange ? (playing) => onNarrationPlayingChange(turn.id, playing) : undefined}
                            />
                        )}
                        <ChatActions
                            turnId={turn.id}
                            isUser={isUser}
                            isEditing={isEditing}
                            isStreaming={turn.isStreaming}
                            actionsDisabled={actionsDisabled}
                            messageContent={readableContent}
                            editButtonRef={editButtonRef}
                            onEditClick={!callTurn && !isIncomplete && onEditClick ? handleEditStart : undefined}
                            onRegenerateClick={isIncomplete ? undefined : onRegenerateClick}
                            onDeleteClick={onDeleteClick}
                            confirmingDelete={confirmingDelete}
                            deleting={deleting}
                            onConfirmDelete={() => onConfirmDeleteClick?.(turn.id)}
                            onCancelDelete={onCancelDeleteClick}
                        />
                    </div>
                )}

                {showForwardOptions && !isIncomplete && (
                    <ForwardOptions
                        options={turn.forwardOptions}
                        onOptionClick={onForwardOptionClick}
                    />
                )}
            </div>
        </article>
    )
})

