import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AssistantBanner } from './AssistantBanner'
import { AssistantComposer } from './AssistantComposer'
import { AssistantHeader } from './AssistantHeader'
import { AssistantMessageList } from './AssistantMessageList'
import { AssistantShell } from './AssistantShell'
import { AssistantPendingTargetBanner } from './AssistantChatbot'
import { ConversationMenu } from './ConversationMenu'
import { SAMPLE_CONVERSATIONS, SAMPLE_CONVERSATION_TURNS } from './assistantFixtures'
import { ASSISTANT_SUGGESTIONS } from './suggestions'
import type { AssistantNotice, AssistantStatus, AssistantTurn } from './assistantModel'

/**
 * Static composition of the full assistant panel. The real `AssistantChatbot`
 * drives these exact pieces through the `useAssistant` hook (live SSE
 * streaming + API calls), which a story can't host — so this assembles the
 * same layout from the presentational parts to document the end-to-end look.
 */
function PanelComposition({
  initiallyOpen = true,
  turns = SAMPLE_CONVERSATION_TURNS,
  status = 'idle',
  streaming = false,
  notice = null,
  pendingCard = false,
  unavailable = false,
}: {
  initiallyOpen?: boolean
  turns?: AssistantTurn[]
  status?: AssistantStatus
  streaming?: boolean
  notice?: AssistantNotice | null
  pendingCard?: boolean
  unavailable?: boolean
}) {
  const [open, setOpen] = useState(initiallyOpen)
  const [message, setMessage] = useState('')
  const { t } = useTranslation()
  return (
    <AssistantShell open={open} onClose={() => setOpen(false)} onOpen={() => setOpen(true)} launcherLabel="Open card assistant" dialogLabel="Card assistant">
      <AssistantHeader
        cardTitle="The Vitrine Expanse"
        streaming={streaming}
        onClose={() => setOpen(false)}
        onNewChat={() => {}}
        newChatDisabled={streaming}
        menu={(
          <ConversationMenu
            conversations={SAMPLE_CONVERSATIONS}
            activeId={1}
            disabled={streaming}
            onSelect={() => {}}
            onNew={() => {}}
            onDelete={() => {}}
          />
        )}
      />
      {pendingCard && <AssistantPendingTargetBanner onApply={() => {}} onDismiss={() => {}} />}
      <AssistantMessageList
        turns={turns}
        status={status}
        suggestions={unavailable || message ? [] : ASSISTANT_SUGGESTIONS.world}
        onSuggestion={key => setMessage(t(key))}
        conversationKey={1}
      />
      {unavailable && <AssistantBanner notice={{ kind: 'info', message: 'This assistant is switched off on this server.' }} />}
      {notice && <AssistantBanner notice={notice} onRetry={() => {}} onReload={() => {}} onDismiss={() => {}} />}
      <AssistantComposer value={message} onValueChange={setMessage} streaming={streaming} disabled={unavailable} onSend={() => {}} onStop={() => {}} />
    </AssistantShell>
  )
}

const meta: Meta = {
  title: 'Creation/Assistant/Panel',
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The editor header opens the conversation beside the document or over it on narrow screens. Composed here statically from the assistant subcomponents; in the app, `AssistantChatbot` + `useAssistant` (with a card or lorebook adapter) add live SSE streaming, tool-call application, quick new-chat reset, and conversation management on top of this exact layout.',
      },
    },
  },
}

export default meta
type Story = StoryObj<typeof meta>

/** A settled session: history in the menu, applied-change badges, ready composer. */
export const FullPanel: Story = {
  render: () => <PanelComposition />,
}

/** First open on a fresh card — suggestion chips invite the first instruction. */
export const EmptyState: Story = {
  render: () => <PanelComposition turns={[]} />,
}

/** Mid-generation: the header avatar pulses, the dots stream, Send is Stop. */
export const StreamingReply: Story = {
  render: () => (
    <PanelComposition
      streaming
      status="streaming"
      turns={SAMPLE_CONVERSATION_TURNS.slice(0, 1)}
    />
  ),
}

/** After switching to an older conversation that carries a card snapshot. */
export const PendingCardSnapshot: Story = {
  render: () => <PanelComposition pendingCard />,
}

/** A retryable failure surfaced above the composer. */
export const WithErrorBanner: Story = {
  render: () => (
    <PanelComposition
      notice={{ kind: 'error', message: 'The assistant is briefly unavailable. Try again in a moment.', canRetry: true }}
    />
  ),
}

/** The server switched this assistant off (`503 ASSISTANT_DISABLED`): a quiet note, no suggestions, a disabled composer. */
export const Unavailable: Story = {
  render: () => <PanelComposition turns={[]} unavailable />,
}

export const HeaderLauncher: Story = {
  render: () => <PanelComposition initiallyOpen={false} turns={[]} />,
}
