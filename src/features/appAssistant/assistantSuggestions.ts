import type { LucideIcon } from 'lucide-react'
import { BookOpen, BookOpenText, Compass, FileText, Library, Mic, Swords, UserPlus } from 'lucide-react'
import type { KnowledgeSourceKey } from './appKnowledge'
import { isFeatureEnabled, type FrontendFeatureFlag } from '@/shared/featureFlags'

// Labels and editable starter messages are localized together.
export interface AppAssistantSuggestion {
    key: string
    icon: LucideIcon
    tone: 'ember' | 'arcane'
    /** Hidden when this source is unavailable in the build. */
    requires?: KnowledgeSourceKey
    feature?: FrontendFeatureFlag
}

export const APP_ASSISTANT_SUGGESTIONS: readonly AppAssistantSuggestion[] = [
    { key: 'tour', icon: Compass, tone: 'ember', requires: 'guide' },
    { key: 'library', icon: Library, tone: 'arcane', requires: 'library' },
    { key: 'adventure', icon: Swords, tone: 'ember', requires: 'library', feature: 'adventures' },
    { key: 'lorebooks', icon: BookOpen, tone: 'arcane', requires: 'lorebooks', feature: 'lorebooks' },
    { key: 'resources', icon: FileText, tone: 'arcane', requires: 'resources', feature: 'lorebookResources' },
    { key: 'novels', icon: BookOpenText, tone: 'arcane', requires: 'novels', feature: 'novels' },
    { key: 'voices', icon: Mic, tone: 'ember', requires: 'guide', feature: 'voices' },
]

export function availableAssistantSuggestions(sources: readonly KnowledgeSourceKey[], canCreate = false): AppAssistantSuggestion[] {
    const suggestions = APP_ASSISTANT_SUGGESTIONS.filter((suggestion) => (!suggestion.feature || isFeatureEnabled(suggestion.feature))
        && (!suggestion.requires || sources.includes(suggestion.requires)))
    if (canCreate && sources.includes('library')) suggestions.unshift({ key: 'create', icon: UserPlus, tone: 'arcane' })
    return suggestions
}
