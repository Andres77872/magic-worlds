import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'
import { i18n } from '@/app/i18n'
import { featureFlagRuntime } from '@/shared/featureFlagRuntime'
import { installMockBrowserMedia, resetMockBrowserMedia } from '../test-utils/mockMediaStream'

// HTTP in Vitest belongs to the test's transport double. A local DEV instance may be running.
const fetchResource = globalThis.fetch
globalThis.fetch = async (input, init) => {
    const address = typeof input === 'string' ? input : 'url' in input ? input.url : input.href
    const { protocol } = new URL(address, document.baseURI)
    if (protocol === 'http:' || protocol === 'https:') {
        return Response.json({
            detail: { code: 'TEST_HTTP_UNHANDLED', message: 'No test handler for this HTTP request' },
        }, { status: 404 })
    }
    return fetchResource(input, init)
}

// In production non-default locales are lazy-loaded as separate chunks; tests
// that render Spanish (via i18n.cloneInstance({ lng: 'es' })) need the resources
// present in the shared store synchronously, so preload them once here.
await i18n.loadLanguages(['en', 'es'])

// jsdom ships neither observer, and components that watch their own box
// (CardGrid, PlaylistDock) construct one on mount. Assign them directly rather
// than via vi.stubGlobal: a suite calling vi.unstubAllGlobals() in its own
// afterEach would otherwise strip the setup-level stub and break every test
// after the first.
class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
        return []
    }
}

globalThis.IntersectionObserver ??= NoopObserver as unknown as typeof IntersectionObserver
globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver

// jsdom has no focused browsing context. Model the normal foreground tab by default;
// focus-sensitive tests can override this method and dispatch focus/blur events.
Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true })

beforeEach(() => {
    featureFlagRuntime.setOwner(null, null)
    installMockBrowserMedia()
})

afterEach(() => {
    cleanup()
    featureFlagRuntime.setOwner(null, null)
    resetMockBrowserMedia()
})
