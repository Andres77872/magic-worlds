import type { TFunction } from 'i18next'
import { ASSISTANT_ACTION_TASKS } from '@/infrastructure/api/storyAssistantContextContract'
import type { StoryAssistantActionKind } from '@/shared/types/storyAssistant.types'
import type { AssistantSuggestion } from '@/features/creation/common/components/assistant/suggestions'
import { withoutAction, type AssistantSourceSettings } from '../persistence/assistantDraftJournal'
import { assistantActionMessage, defaultAssistantAction } from './assistantActions'

/** What the empty assistant offers first: two questions in the author's own words, then three named actions. */
const STARTERS: readonly ({ id: string; action: StoryAssistantActionKind } | { id: string; action?: undefined })[] = [
    { id: 'continuity' }, { id: 'critique' }, { id: 'line_edit', action: 'line_edit' }, { id: 'brainstorm', action: 'brainstorm' }, { id: 'summary', action: 'summary' },
]

/** The empty-state chips. `prompt` carries the starter's id; `applyAssistantStarter` turns it into the draft. */
export const ASSISTANT_STARTERS: AssistantSuggestion[] = STARTERS.map(({ id }) => ({ labelKey: 'novelEditor.assistant.starters.' + id, prompt: id }))

/** The message and choices a starter fills in. Nothing is sent: the author reads it, edits it and sends it. */
export function applyAssistantStarter(t: TFunction, id: string, settings: AssistantSourceSettings): { settings: AssistantSourceSettings; message: string } | null {
    const starter = STARTERS.find(item => item.id === id)
    if (!starter) return null
    if (!starter.action) return { settings: { ...withoutAction(settings), task: 'suggest' }, message: t('novelEditor.assistant.starterMessages.' + id) }
    const action = defaultAssistantAction(starter.action)
    return { settings: { ...settings, task: ASSISTANT_ACTION_TASKS[action.kind], action }, message: assistantActionMessage(t, action) }
}
