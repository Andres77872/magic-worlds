/** Where the AI settings page lives and which tab a link opens. */
export type AiSettingsTab = 'text' | 'images' | 'voice' | 'keys'

export const AI_SETTINGS_TABS: readonly AiSettingsTab[] = ['text', 'images', 'voice', 'keys']

export function aiSettingsHash(tab: AiSettingsTab = 'text'): string {
    return tab === 'text' ? '#/ai-settings' : `#/ai-settings?tab=${tab}`
}

export function aiSettingsTabFromHash(hash: string): AiSettingsTab {
    const tab = new URLSearchParams(hash.split('?')[1] ?? '').get('tab')
    return AI_SETTINGS_TABS.includes(tab as AiSettingsTab) ? tab as AiSettingsTab : 'text'
}
