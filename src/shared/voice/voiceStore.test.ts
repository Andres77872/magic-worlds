import { describe, expect, it, vi } from 'vitest'
import type { CatalogPage, CatalogVoice, SavedVoice, VoiceContext } from '@/shared/types'
import { builtinVoiceChoice } from '@/shared/ai/builtinSelection'
import { CATALOG_LISTS_KEPT, VOICE_DATA_FRESH_MS, catalogListKey, createVoiceStore, voiceScopeKey } from './voiceStore'

vi.mock('@/infrastructure/api', () => ({ apiService: {} }))

const key = (index: number) => `vk_${String(index).padStart(32, '0')}`

function voice(index: number, extra: Partial<CatalogVoice> = {}): CatalogVoice {
    return {
        voice_key: key(index), display_name: `Voice ${index}`, description: null, gender: null, age: null, accent: null,
        primary_language: 'en', languages: [], tags: [], house_voice: false, call_eligible: true, status: 'active',
        disable_at: null, locked: false, required_group: null, replacement: null, ...extra,
    }
}

function saved(index: number): SavedVoice {
    return {
        preset_id: `p${index}`, name: `Saved ${index}`, description: null, voice_key: key(index), voice_name: `Voice ${index}`,
        settings: null, emotion: null, language_code: null, is_global: false, schema_version: 2, provider: 'elevenlabs',
        voice: voice(index), usable: { narration: { ok: true }, call: { ok: true } },
    }
}

function context(version: string, extra: Partial<VoiceContext> = {}): VoiceContext {
    return { version, capabilities: null, saved: [saved(1)], voices: [], previewTexts: {}, allowance: null, preferredLanguage: null, ...extra }
}

function page(version: string, indexes: number[], next: string | null = null): CatalogPage {
    return { items: indexes.map(index => voice(index)), next_cursor: next, version }
}

/** A session the test moves between accounts. */
function session(accountKey: string | null = 'alice') {
    const listeners = new Set<() => void>()
    let state = { accountKey, sessionPhase: accountKey ? 'authenticated' : 'signed_out' }
    return {
        getSnapshot: () => state as never,
        subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
        become(next: string | null) {
            state = { accountKey: next, sessionPhase: next ? 'authenticated' : 'signed_out' }
            for (const listener of listeners) listener()
        },
    }
}

function setup(options: { getVoiceContext?: ReturnType<typeof vi.fn>; listVoiceCatalog?: ReturnType<typeof vi.fn> } = {}) {
    const getVoiceContext = options.getVoiceContext ?? vi.fn().mockResolvedValue(context('v1'))
    const listVoiceCatalog = options.listVoiceCatalog ?? vi.fn().mockResolvedValue(page('c1', [1, 2]))
    const scoped = { getVoiceContext: vi.fn().mockResolvedValue(context('call-1')), listVoiceCatalog: vi.fn().mockResolvedValue(page('call-c1', [1])) }
    const withWorkspace = vi.fn(() => scoped)
    const auth = session()
    let now = 1_000_000
    const store = createVoiceStore({ api: { getVoiceContext, listVoiceCatalog, withWorkspace } as never, session: auth, now: () => now })
    return { store, getVoiceContext, listVoiceCatalog, withWorkspace, scoped, auth, advance: (ms: number) => { now += ms } }
}

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason: unknown) => void
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
}

describe('voice context', () => {
    it('is read once for any number of screens, and says how it stands meanwhile', async () => {
        const answer = deferred<VoiceContext>()
        const { store, getVoiceContext } = setup({ getVoiceContext: vi.fn(() => answer.promise) })
        expect(store.context(null)).toMatchObject({ status: 'idle', context: null })

        const first = store.load()
        const second = store.load()
        expect(store.context(null)).toMatchObject({ status: 'loading', reading: true })
        answer.resolve(context('v1'))
        await Promise.all([first, second])

        expect(getVoiceContext).toHaveBeenCalledTimes(1)
        expect(store.context(null)).toMatchObject({ status: 'ready', reading: false, failed: false })
        expect(store.context(null).saved.map(entry => entry.preset_id)).toEqual(['p1'])
    })

    it('is not asked for again while fresh, and is revalidated with the context it holds afterwards', async () => {
        const { store, getVoiceContext, advance } = setup()
        await store.load()
        advance(VOICE_DATA_FRESH_MS - 1)
        await store.load()
        expect(getVoiceContext).toHaveBeenCalledTimes(1)

        advance(2)
        await store.load()
        expect(getVoiceContext).toHaveBeenCalledTimes(2)
        // The held context goes with the request: its version is the `If-None-Match`.
        expect(getVoiceContext.mock.calls[1][0]).toMatchObject({ version: 'v1' })
    })

    it('opening on a voice it already describes reads nothing', async () => {
        const { store, getVoiceContext } = setup()
        await store.load()
        // The saved voice's own voice came with the context.
        await store.load(null, [key(1)])
        expect(getVoiceContext).toHaveBeenCalledTimes(1)
        expect(store.context(null).voice(key(1))?.display_name).toBe('Voice 1')
    })

    it('asks once for a voice it has not seen, and never again for one the catalog does not have', async () => {
        const getVoiceContext = vi.fn()
            .mockResolvedValueOnce(context('v1'))
            .mockResolvedValueOnce(context('v2', { voices: [voice(7)] }))
        const { store } = setup({ getVoiceContext })
        await store.load()
        await store.load(null, [key(7), key(8)])
        expect(getVoiceContext).toHaveBeenCalledTimes(2)
        expect(getVoiceContext.mock.calls[1][1].keys.sort()).toEqual([key(7), key(8)])
        expect(store.context(null).voice(key(7))?.display_name).toBe('Voice 7')
        expect(store.context(null).voice(key(8))).toBeNull()

        await store.load(null, [key(7), key(8)])
        expect(getVoiceContext).toHaveBeenCalledTimes(2)
    })

    it('screens that mount together ask in one request, each for its own voices', async () => {
        const { store, getVoiceContext } = setup()
        // A picker and the list inside it, in the same commit.
        await Promise.all([store.load(null, [key(5)]), store.load(null, [key(5), key(6)])])
        expect(getVoiceContext).toHaveBeenCalledTimes(1)
        expect(getVoiceContext.mock.calls[0][1].keys.sort()).toEqual([key(5), key(6)])
    })

    it('keeps what it shows when a later read fails', async () => {
        const getVoiceContext = vi.fn().mockResolvedValueOnce(context('v1')).mockRejectedValueOnce(new Error('offline'))
        const { store } = setup({ getVoiceContext })
        await store.load()
        await store.refresh()
        expect(store.context(null)).toMatchObject({ status: 'ready', failed: true })
        expect(store.context(null).saved).toHaveLength(1)
    })

    it('a first read that fails says so, and a retry reads again', async () => {
        const getVoiceContext = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(context('v1'))
        const { store } = setup({ getVoiceContext })
        await store.load()
        expect(store.context(null)).toMatchObject({ status: 'failed', context: null })
        await store.refresh()
        expect(store.context(null).status).toBe('ready')
    })

    it('a change asks the server again for every scope on screen, at once', async () => {
        const { store, getVoiceContext } = setup()
        const release = store.watch(null)
        const unsubscribe = store.subscribe(() => {})
        await store.load()
        store.invalidate()
        await vi.waitFor(() => expect(getVoiceContext).toHaveBeenCalledTimes(2))
        release()
        unsubscribe()
    })

    it('a change made while a read is under way is not lost', async () => {
        const first = deferred<VoiceContext>()
        const getVoiceContext = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(context('v2'))
        const { store } = setup({ getVoiceContext })
        const reading = store.load()
        // The request is out; the change lands while it is in flight.
        await vi.waitFor(() => expect(getVoiceContext).toHaveBeenCalledTimes(1))
        store.invalidate()
        first.resolve(context('v1'))
        await reading
        // What landed began before the change: the next screen asks again.
        await store.load()
        expect(getVoiceContext).toHaveBeenCalledTimes(2)
        expect(store.context(null).context?.version).toBe('v2')
    })

    it('checks a new call’s language again and isolates the same chat number across two workspaces', async () => {
        const { store, scoped, withWorkspace } = setup()
        const first = { callSessionId: 7, workspaceId: 'ws-1' }
        const second = { callSessionId: 7, workspaceId: 'ws-2' }
        const release = store.watch(first)
        const answer = (language: string, ok: boolean) => context(language, { voices: [voice(3, {
            usable: { narration: { ok: true }, call: ok ? { ok } : { ok, code: 'language_unsupported' } },
        })] })
        scoped.getVoiceContext.mockResolvedValueOnce(answer('en', true)).mockResolvedValueOnce(answer('es', false))
            .mockResolvedValueOnce(answer('es', false))
        await store.load(first, [key(3)])
        await store.load(second, [key(3)])
        expect(store.context(first).voice(key(3))?.usable?.call.ok).toBe(true)
        expect(store.context(second).voice(key(3))?.usable?.call.ok).toBe(false)
        expect(withWorkspace).toHaveBeenCalledWith('ws-2')
        const releaseStep = store.watch(first)
        release()
        await store.load(first, [key(3)])
        expect(scoped.getVoiceContext).toHaveBeenCalledTimes(2)
        releaseStep()
        await Promise.resolve()
        const close = store.watch(first)
        await store.load(first, [key(3)])
        expect(scoped.getVoiceContext).toHaveBeenCalledTimes(3)
        expect(store.context(first).voice(key(3))?.usable?.call.code).toBe('language_unsupported')
        close()
    })

    it('drops an old verdict when an explicit refresh no longer returns that catalog voice', async () => {
        const { store, scoped } = setup()
        const scope = { callSessionId: 7, workspaceId: 'ws-1' }
        scoped.getVoiceContext.mockResolvedValueOnce(context('before', { voices: [voice(3)] }))
            .mockResolvedValueOnce(context('after'))
        await store.load(scope, [key(3)])
        expect(store.context(scope).voice(key(3))).not.toBeNull()
        await store.refresh(scope, [key(3)])
        expect(store.context(scope).voice(key(3))).toBeNull()
    })

    it('a call is read in the scope of its chat, through the chat\'s workspace', async () => {
        const { store, getVoiceContext, withWorkspace, scoped } = setup()
        const scope = { callSessionId: 7, workspaceId: 'ws-1' }
        await store.load(scope)
        expect(withWorkspace).toHaveBeenCalledWith('ws-1')
        expect(scoped.getVoiceContext).toHaveBeenCalledWith(undefined, { keys: [], callSessionId: 7 })
        expect(getVoiceContext).not.toHaveBeenCalled()
        expect(store.context(scope).context?.version).toBe('call-1')
        expect(store.context(null).context).toBeNull()
        expect(voiceScopeKey(scope)).not.toBe(voiceScopeKey(null))
    })

    it('belongs to one account: another account never sees it, and an answer for the old one is dropped', async () => {
        const slow = deferred<VoiceContext>()
        const getVoiceContext = vi.fn().mockResolvedValueOnce(context('alice')).mockReturnValueOnce(slow.promise).mockResolvedValue(context('bob'))
        const { store, auth, advance } = setup({ getVoiceContext })
        const release = store.watch(null)
        await store.load()
        advance(VOICE_DATA_FRESH_MS + 1)
        const stale = store.load()
        // The request leaves on the next microtask: let it go out as alice.
        await Promise.resolve()
        expect(getVoiceContext).toHaveBeenCalledTimes(2)

        auth.become('bob')
        expect(store.context(null).context).toBeNull()
        slow.resolve(context('alice-late'))
        await stale
        expect(store.context(null).context).toBeNull()

        await store.load()
        expect(store.context(null).context?.version).toBe('bob')
        release()
    })

    it('a read that had not left when the account changed is never sent', async () => {
        const getVoiceContext = vi.fn().mockResolvedValueOnce(context('alice')).mockResolvedValue(context('bob'))
        const { store, auth, advance } = setup({ getVoiceContext })
        const release = store.watch(null)
        await store.load()
        advance(VOICE_DATA_FRESH_MS + 1)
        const stale = store.load()

        // Still in the same task: the request has not gone out, and now it would go out as bob with what alice held.
        auth.become('bob')
        await stale
        expect(getVoiceContext).toHaveBeenCalledTimes(1)
        expect(store.context(null).context).toBeNull()

        await store.load()
        expect(getVoiceContext).toHaveBeenCalledTimes(2)
        expect(getVoiceContext).toHaveBeenLastCalledWith(undefined, expect.anything())
        expect(store.context(null).context?.version).toBe('bob')
        release()
    })

    it('reads nothing while signed out', async () => {
        const { store, getVoiceContext, auth } = setup()
        auth.become(null)
        await store.load()
        expect(getVoiceContext).not.toHaveBeenCalled()
    })
})

describe('catalog lists', () => {
    const list = { query: { language: 'en', limit: 24 } }

    it('a list is read once and keeps every page it loaded', async () => {
        const listVoiceCatalog = vi.fn()
            .mockResolvedValueOnce(page('c1', [1, 2], 'next'))
            .mockResolvedValueOnce(page('c2', [2, 3]))
        const { store } = setup({ listVoiceCatalog })
        await store.loadList(null, list)
        expect(store.list(null, list)).toMatchObject({ loaded: true, loading: false, nextCursor: 'next' })

        await store.loadMore(null, list)
        expect(store.list(null, list).items.map(item => item.voice_key)).toEqual([key(1), key(2), key(3)])
        expect(listVoiceCatalog.mock.calls[1][1]).toBe('next')

        // Shown again while fresh: nothing is read and nothing is lost.
        await store.loadList(null, list)
        expect(listVoiceCatalog).toHaveBeenCalledTimes(2)
        expect(store.list(null, list).items).toHaveLength(3)
    })

    it('an unchanged list keeps its pages when it is revalidated', async () => {
        const first = page('c1', [1, 2], 'next')
        const listVoiceCatalog = vi.fn()
            .mockResolvedValueOnce(first)
            .mockResolvedValueOnce(page('c2', [3]))
            // Not modified: the client answers with the page it was given.
            .mockImplementationOnce(async (_query, _cursor, options: { held?: CatalogPage }) => options.held)
        const { store, advance } = setup({ listVoiceCatalog })
        await store.loadList(null, list)
        await store.loadMore(null, list)
        advance(VOICE_DATA_FRESH_MS + 1)
        await store.loadList(null, list)

        expect(listVoiceCatalog.mock.calls[2][2]).toMatchObject({ held: first })
        expect(store.list(null, list).items).toHaveLength(3)
    })

    it('a list that changed starts again from its first page', async () => {
        const listVoiceCatalog = vi.fn()
            .mockResolvedValueOnce(page('c1', [1, 2], 'next'))
            .mockResolvedValueOnce(page('c2', [3]))
            .mockResolvedValueOnce(page('c3', [9]))
        const { store, advance } = setup({ listVoiceCatalog })
        await store.loadList(null, list)
        await store.loadMore(null, list)
        advance(VOICE_DATA_FRESH_MS + 1)
        await store.loadList(null, list)
        expect(store.list(null, list).items.map(item => item.voice_key)).toEqual([key(9)])
    })

    it('a failed first page says so; a failed "load more" keeps the rows', async () => {
        const listVoiceCatalog = vi.fn()
            .mockRejectedValueOnce(Object.assign(new Error('gone'), { status: 404 }))
            .mockResolvedValueOnce(page('c1', [1], 'next'))
            .mockRejectedValueOnce(new Error('offline'))
        const { store } = setup({ listVoiceCatalog })
        await store.loadList(null, list)
        expect(store.list(null, list)).toMatchObject({ error: 'unavailable', loaded: false })

        await store.retryList(null, list)
        await store.loadMore(null, list)
        expect(store.list(null, list)).toMatchObject({ error: null, moreFailed: true, nextCursor: 'next' })
        expect(store.list(null, list).items).toHaveLength(1)
    })

    it('a card that cannot be recommended for is its own error, and is read through the card\'s workspace', async () => {
        const { store, scoped, withWorkspace } = setup()
        scoped.listVoiceCatalog.mockRejectedValueOnce(Object.assign(new Error('nope'), { status: 422 }))
        const recommended = { query: { recommended_for: 'card-1', limit: 24 }, workspaceId: 'ws-9' }
        await store.loadList(null, recommended)
        expect(withWorkspace).toHaveBeenCalledWith('ws-9')
        expect(store.list(null, recommended).error).toBe('recommendation')
    })

    it('one list is one set of filters, whatever order they were written in', () => {
        expect(catalogListKey({ query: { language: 'en', q: 'a', tags: ['b', 'a'] } }))
            .toBe(catalogListKey({ query: { tags: ['a', 'b'], q: 'a', language: 'en', gender: undefined } }))
        expect(catalogListKey({ query: { language: 'en' } })).not.toBe(catalogListKey({ query: { language: 'es' } }))
    })

    it('keeps a bounded number of lists; one dropped is read again when it is shown', async () => {
        const listVoiceCatalog = vi.fn(async (query: { q?: string }) => page(`c-${query.q}`, [1]))
        const { store } = setup({ listVoiceCatalog })
        for (let index = 0; index <= CATALOG_LISTS_KEPT; index += 1) await store.loadList(null, { query: { q: `q${index}` } })
        expect(store.list(null, { query: { q: 'q0' } }).loaded).toBe(false)
        expect(store.list(null, { query: { q: `q${CATALOG_LISTS_KEPT}` } }).loaded).toBe(true)

        await store.loadList(null, { query: { q: 'q0' } })
        expect(store.list(null, { query: { q: 'q0' } }).loaded).toBe(true)
    })

    it('rows a list showed are known to the scope', async () => {
        const { store } = setup()
        await store.loadList(null, list)
        store.load()
        expect(store.context(null).voice(key(2))?.display_name).toBe('Voice 2')
    })
})

describe('platform voices by surface', () => {
    it('keeps unresolved playback pending and separates global presets from personal ones', () => {
        const item = voice(1, { usable: { narration: { ok: false, code: 'language_unsupported' },
            call: { ok: false, code: 'not_call_eligible' } } })
        expect(builtinVoiceChoice(item, 'call')).toMatchObject({ selectable: false, executable: false, problem: 'not_call_eligible' })
        expect(builtinVoiceChoice(item, 'narration')).toMatchObject({ pending: true, selectable: true, executable: false })
        expect(builtinVoiceChoice(voice(3), 'call')).toMatchObject({ pending: true, executable: false })
        expect(builtinVoiceChoice(saved(2), 'call')).toBeNull()
        expect(builtinVoiceChoice({ ...saved(2), is_global: true }, 'call')).toMatchObject({
            reference: { kind: 'voice', globalPresetId: 'p2', voiceKey: key(2) }, provider: 'elevenlabs',
            executable: true, payer: 'platform',
        })
    })
})
