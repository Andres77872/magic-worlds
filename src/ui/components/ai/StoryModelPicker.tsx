/**
 * The model picker on a context held in the story, for stories and visual review only: nothing is read from
 * or saved to a server. A pick is applied the way the shared store predicts it.
 */
import { useState } from 'react'
import { toPick, withPendingPicks, type ModelContextSnapshot } from '@/shared/ai/modelContext'
import { readChatModelChoice, readModelChoice } from '@/shared/ai/useModelChoice'
import type { AiContext, AiPick } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import { ModelPickerView, type ModelPickerChatKind, type ModelPickerViewProps } from './ModelPickerView'
import { storyContext } from './modelPickerFixtures'

export interface StoryModelPickerProps extends Omit<ModelPickerViewProps, 'choice' | 'scope'> {
    feature: LlmFeature
    context?: AiContext | null
    /** Overrides of the store's state: offline, saving, a failed read. */
    state?: Partial<ModelContextSnapshot>
    /**
     * The control belongs to one chat: `keeps` is the model the chat holds for itself when the story opens (none
     * by default), and the foot of the panel asks whether a pick is for this chat or for all of its kind.
     */
    chat?: { kind: ModelPickerChatKind; keeps?: string | null }
}

export function StoryModelPicker({ feature, context = storyContext, state, chat, ...props }: StoryModelPickerProps) {
    const [picks, setPicks] = useState<ReadonlyMap<LlmFeature, AiPick>>(new Map())
    const [kept, setKept] = useState<string | null>(chat?.keeps ?? null)
    const snapshot: ModelContextSnapshot = {
        accountKey: 'story', context: context && withPendingPicks(context, picks), status: context ? 'ready' : 'loading',
        offline: false, saving: new Set(), ...state,
    }
    const store = (pick: AiPick) => { setPicks(new Map(picks).set(feature, pick)); return Promise.resolve() }
    const activity = { ...readModelChoice(snapshot, feature), select: (profileId: string) => store(toPick(profileId)),
        reset: () => store(toPick(null)), followApp: () => store({ kind: 'recommended' }), retry: () => {} }
    if (!chat) return <ModelPickerView {...props} choice={activity} />
    const keep = (profileId: string | null) => { setKept(profileId); return Promise.resolve() }
    const here = readChatModelChoice(snapshot, feature, { status: 'known', llmProfileId: kept, imageProfileId: null, savingLlm: false, savingImage: false })
    return <ModelPickerView {...props} choice={{ ...here, select: keep, reset: () => keep(null), retry: () => {} }}
        scope={{ kind: chat.kind, all: activity }} />
}
