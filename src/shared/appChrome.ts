/**
 * App chrome visibility — a page can ask the shell to step aside (the novel
 * studio's focus mode hides the navigation rail and the mobile top bar so only
 * the manuscript is left).
 *
 * A module-level store rather than a provider: one page owns the request at a
 * time, the shell only reads it, and the request must not survive that page.
 * Requests are counted, so a late cleanup from a previous owner cannot bring
 * the chrome back while another owner still wants it hidden.
 */
import { useEffect, useSyncExternalStore } from 'react'

let requests = 0
const listeners = new Set<() => void>()

function emit() {
    for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}

function snapshot() {
    return requests > 0
}

/** True while some page has asked for the navigation chrome to be hidden. */
export function useAppChromeHidden(): boolean {
    return useSyncExternalStore(subscribe, snapshot, () => false)
}

/** Hides the app's navigation chrome while `hidden` is true and this component is mounted. */
export function useHideAppChrome(hidden: boolean): void {
    useEffect(() => {
        if (!hidden) return
        requests += 1
        emit()
        return () => {
            requests -= 1
            emit()
        }
    }, [hidden])
}
