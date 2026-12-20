import { useTranslation } from 'react-i18next'
import { Palette } from 'lucide-react'
import { Button, Icon } from '@/ui/primitives'
import type { VisualSuggestion } from '@/shared'
import type { AssistantTurn } from '@/features/creation/common/components/assistant/assistantModel'
import { figureNumberKey, studioIdea, suggestionFromMessage } from './studioModel'

interface Props {
    draft?: string
    idea?: VisualSuggestion
    disabled: boolean
    onPrepare: (idea: VisualSuggestion) => void
}

/** For older agents the author can explicitly copy a reply into the editable
 * field. Only the author's question suggests an operation and a position. */
export function UseStudioReply({ previous, reply, disabled, onPrepare }: Pick<Props, 'disabled' | 'onPrepare'> & {
    previous?: AssistantTurn
    reply: AssistantTurn
}) {
    const { t } = useTranslation()
    if (!previous || previous.message.role !== 'user' || previous.message.status !== 'completed'
        || previous.message.conversation_id !== reply.message.conversation_id
        || reply.message.role !== 'assistant' || reply.isInterrupted || reply.isStreaming
        || reply.message.status !== 'completed' || !reply.message.content.trim()) return null
    const idea = suggestionFromMessage(previous.message.content)
    if (!idea) return null
    return <Button size="sm" variant="secondary" disabled={disabled} className="min-h-10 whitespace-normal"
        iconLeft={<Icon icon={Palette} size={16} className="text-arcane-300" />}
        onClick={() => onPrepare({ ...idea, instruction: reply.message.content })}>
        {t('charaStudio.assistant.useReply')}
    </Button>
}

/** A user-initiated draft or a validated tool suggestion. Never parse the assistant's prose. */
export function AssistantStudioButton({ idea, draft, disabled, onPrepare }: Props) {
    const { t } = useTranslation()
    const label = idea?.position ? t('charaStudio.' + figureNumberKey(idea.kind), { n: idea.position })
        : idea ? t('charaStudio.' + idea.kind) : ''
    return <Button size="sm" variant={idea ? 'arcane' : 'secondary'} disabled={disabled} aria-haspopup="dialog"
        className="min-h-10 whitespace-normal" iconLeft={<Icon icon={Palette} size={16} className="text-arcane-300" />}
        onClick={() => onPrepare(idea ?? studioIdea(draft ?? ''))}>
        {idea ? t('charaStudio.prepare', { label, n: '' }).trim()
            : t('charaStudio.title')}
    </Button>
}
