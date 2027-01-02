/** Tabs only announce that a document needs a fresh read. Never share a choice,
 * account, credential, or response. Each receiver uses its own signed-in API. */
export interface SelectionSync {
    listen(invalidate: () => void): void
    publish(): void
}

/** One channel for each singleton store, for the lifetime of this tab. */
export function mediaSelectionSync(document: 'image' | 'music' | 'voice'): SelectionSync {
    const key = 'magic_worlds:refresh:' + document
    let channel: BroadcastChannel | undefined
    return {
        listen(invalidate) {
            try {
                channel = new window.BroadcastChannel(key)
                channel.onmessage = event => { if (event.data === 'refresh') invalidate() }
            } catch { /* A storage event also works in browsers without channels. */ }
            window.addEventListener('storage', event => {
                if (event.key === key && event.newValue) invalidate()
            })
        },
        publish() {
            try {
                if (channel) {
                    channel.postMessage('refresh')
                    return
                }
            } catch { /* Prefer a storage pulse to dropping the notification. */ }
            try {
                localStorage.setItem(key, String(Math.random()))
                localStorage.removeItem(key)
            } catch { /* The server still checks the precondition of every v2 write. */ }
        },
    }
}
