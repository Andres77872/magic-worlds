import type { AssistantSourceSettings, NovelAssistantDraft } from '../persistence/assistantDraftJournal'
import type { StoryAssistantAction } from '@/shared/types/storyAssistant.types'

/**
 * The ordinary graph can answer or propose prose. Only recognize explicit output
 * formats that need a dedicated result (e.g. a summary with a Save action).
 * Never infer permission to read beyond the anchor or to apply a change.
 */
function requestedOutput(message: string): StoryAssistantAction | undefined {
    if (/^(?:resume|resúmeme|haz(?:me)? un resumen|dame un resumen|summari[sz]e|give me a summary|write a summary)\b/u.test(message))
        return { kind: 'summary' }
    if (/^(?:haz|escribe|redacta|crea|dame|propón|write|draft|create|give me|suggest)\b/u.test(message)) {
        if (/\b(?:contraportada|blurb)\b/u.test(message)) return { kind: 'copy', form: 'blurb' }
        if (/\b(?:sinopsis|synopsis)\b/u.test(message)) return { kind: 'copy', form: 'synopsis' }
        if (/\b(?:plan de capítulos|chapter plan)\b/u.test(message)) return { kind: 'outline', target: 'chapter_plan' }
        if (/\b(?:títulos|titles)\b/u.test(message)) return { kind: 'copy', form: 'titles' }
    }
}

/** Derive this turn only. The next message still starts from the editor's actual scope. */
export function conversationSettings(draft: Pick<NovelAssistantDraft, 'settings' | 'message' | 'preset' | 'refinement'>): AssistantSourceSettings {
    const { settings, message } = draft
    if (draft.preset || draft.refinement || settings.action || settings.task !== 'suggest') return settings
    const instruction = message.trim().toLowerCase().replace(/^(?:por favor|please)[, ]+/u, '')
    const action = requestedOutput(instruction)
    const chapter = settings.scope === 'scene' && /\b(?:este capítulo|el capítulo actual|this chapter|the current chapter)\b/u.test(instruction)
    return { ...settings, ...(chapter ? { scope: 'chapter' } : {}), ...(action ? { action, task: 'ask' } : {}) }
}
