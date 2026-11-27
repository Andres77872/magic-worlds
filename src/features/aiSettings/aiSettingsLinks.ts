/**
 * Where the AI settings page lives and which tab a link opens. The two pages
 * it replaced ("Models and profiles" at `#/models`, "Image models" at
 * `#/image-models`) still open it, on the tab that took their place.
 */
export type AiSettingsTab = 'text' | 'images' | 'voice' | 'keys'

export const AI_SETTINGS_TABS: readonly AiSettingsTab[] = ['text', 'images', 'voice', 'keys']

export function aiSettingsHash(tab: AiSettingsTab = 'text'): string {
    return tab === 'text' ? '#/ai-settings' : `#/ai-settings?tab=${tab}`
}

export function aiSettingsTabFromHash(hash: string): AiSettingsTab {
    const [path, query = ''] = hash.replace(/^#/, '').split('?')
    if (path === '/image-models') return 'images'
    const tab = new URLSearchParams(query).get('tab')
    return AI_SETTINGS_TABS.includes(tab as AiSettingsTab) ? tab as AiSettingsTab : 'text'
}
