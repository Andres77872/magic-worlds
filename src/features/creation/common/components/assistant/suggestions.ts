import type { AssistantCardType } from '@/shared/types/assistant.types'

export interface AssistantSuggestion {
    /** i18n key for the chip label (UI copy); resolved with t() at the call site. */
    labelKey: string
    /** Localized prompt key in editors, or starter ID in Story Studio. */
    prompt: string
}

/** Starter prompts shown in the empty state; clicking one only fills the composer. */
export const ASSISTANT_SUGGESTIONS: Record<AssistantCardType, AssistantSuggestion[]> = {
    character: [
        {
            labelKey: 'creation.common.suggestions.character.createNew',
            prompt: 'assistantChat.prompts.createNew',
        },
        {
            labelKey: 'creation.common.suggestions.character.writeGreeting',
            prompt: 'assistantChat.prompts.writeGreeting',
        },
        {
            labelKey: 'creation.common.suggestions.character.addQuirks',
            prompt: 'assistantChat.prompts.addQuirks',
        },
    ],
    world: [
        {
            labelKey: 'creation.common.suggestions.world.invent',
            prompt: 'assistantChat.prompts.invent',
        },
        {
            labelKey: 'creation.common.suggestions.world.deepen',
            prompt: 'assistantChat.prompts.deepen',
        },
        {
            labelKey: 'creation.common.suggestions.world.suggestTriggers',
            prompt: 'assistantChat.prompts.suggestTriggers',
        },
    ],
    adventure_template: [
        {
            labelKey: 'creation.common.suggestions.adventure_template.pitchHook',
            prompt: 'assistantChat.prompts.pitchHook',
        },
        {
            labelKey: 'creation.common.suggestions.adventure_template.raiseStakes',
            prompt: 'assistantChat.prompts.raiseStakes',
        },
        {
            labelKey: 'creation.common.suggestions.adventure_template.draftScenes',
            prompt: 'assistantChat.prompts.draftScenes',
        },
    ],
    item: [
        {
            labelKey: 'creation.common.suggestions.item.create',
            prompt: 'assistantChat.prompts.create',
        },
        {
            labelKey: 'creation.common.suggestions.item.balance',
            prompt: 'assistantChat.prompts.balance',
        },
        {
            labelKey: 'creation.common.suggestions.item.addLore',
            prompt: 'assistantChat.prompts.addLore',
        },
    ],
}

export const LOREBOOK_ASSISTANT_SUGGESTIONS: AssistantSuggestion[] = [
    {
        labelKey: 'creation.common.suggestions.lorebook.createNew',
        prompt: 'assistantChat.prompts.createBook',
    },
    {
        labelKey: 'creation.common.suggestions.lorebook.addEntries',
        prompt: 'assistantChat.prompts.addEntries',
    },
    {
        labelKey: 'creation.common.suggestions.lorebook.tightenKeys',
        prompt: 'assistantChat.prompts.tightenKeys',
    },
]
