/** Optional UI preferences must not prevent reading a public page in a restricted browser.
 * Credentials and unsaved work have separate storage and failure handling.
 */
export function readPreference(key: string): string | null {
    try {
        return window.localStorage.getItem(key)
    } catch {
        return null
    }
}

export function writePreference(key: string, value: string | null): void {
    try {
        if (value === null) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, value)
    } catch {
        // The UI still has the current preference in memory.
    }
}
