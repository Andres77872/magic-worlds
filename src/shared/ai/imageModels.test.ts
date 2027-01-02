import { describe, expect, it, vi } from 'vitest'
import { gptProfile, imageList, kreaProfile, passedOverList, personalProfile, userList } from '@/features/imageProfiles/imageProfileFixtures'
import type { ImageProfileList } from '@/shared/types/imageProfile.types'
import { IMAGE_MODELS_FRESH_MS, createImageModelsStore, runnableImageModels } from './imageModels'

vi.mock('@/infrastructure/api', () => ({ apiService: {} }))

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

function setup(options: { read?: ReturnType<typeof vi.fn>; write?: ReturnType<typeof vi.fn>; account?: string | null } = {}) {
    const read = options.read ?? vi.fn().mockResolvedValue(userList)
    const write = options.write ?? vi.fn()
    const auth = session(options.account === undefined ? 'alice' : options.account)
    let now = 1_000_000
    const store = createImageModelsStore({ api: { getImageProfiles: read, setImagePreference: write } as never, session: auth, now: () => now })
    return { store, read, write, auth, advance: (ms: number) => { now += ms } }
}

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason: unknown) => void
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
}

describe('image model list', () => {
    it('is read once for any number of readers, and says how it stands meanwhile', async () => {
        const answer = deferred<ImageProfileList>()
        const { store, read } = setup({ read: vi.fn(() => answer.promise) })
        expect(store.getSnapshot()).toMatchObject({ status: 'idle', list: null, saving: false })

        const first = store.load()
        const second = store.load()
        expect(store.getSnapshot().status).toBe('loading')
        answer.resolve(userList)
        await Promise.all([first, second])

        expect(read).toHaveBeenCalledTimes(1)
        expect(store.getSnapshot()).toMatchObject({ status: 'ready', list: userList, accountKey: 'alice' })
    })

    it('is not asked for again while fresh, and is revalidated with the list it holds afterwards', async () => {
        const { store, read, advance } = setup()
        await store.load()
        advance(IMAGE_MODELS_FRESH_MS - 1)
        await store.load()
        expect(read).toHaveBeenCalledTimes(1)

        advance(1)
        await store.load()
        expect(read).toHaveBeenCalledTimes(2)
        // The held list goes with the request: the server answers 304 when nothing changed.
        expect(read.mock.calls[1][0]).toBe(userList)
    })

    it('asks again at once on refresh, and on the next read after something changed the models', async () => {
        const { store, read } = setup()
        await store.load()
        await store.refresh()
        expect(read).toHaveBeenCalledTimes(2)

        store.invalidate()
        // Nothing is showing the list: the next reader asks.
        expect(read).toHaveBeenCalledTimes(2)
        await store.load()
        expect(read).toHaveBeenCalledTimes(3)
    })

    it('revalidates right away when something changed the models while the list is on screen', async () => {
        const { store, read } = setup()
        const stop = store.subscribe(() => {})
        await store.load()
        store.invalidate()
        expect(read).toHaveBeenCalledTimes(2)
        stop()
    })

    it('keeps the held list when a later read fails', async () => {
        const read = vi.fn().mockResolvedValueOnce(userList).mockRejectedValueOnce(new Error('offline'))
        const { store } = setup({ read })
        await store.load()
        await store.refresh()
        expect(store.getSnapshot()).toMatchObject({ status: 'ready', list: userList })
    })

    it('tells a failed read from image generation being off', async () => {
        const failing = setup({ read: vi.fn().mockRejectedValue(new Error('offline')) })
        await failing.store.load()
        expect(failing.store.getSnapshot()).toMatchObject({ status: 'failed', list: null })

        const off = setup({ read: vi.fn().mockRejectedValue(Object.assign(new Error('off'), { status: 503 })) })
        await off.store.load()
        expect(off.store.getSnapshot()).toMatchObject({ status: 'unavailable', list: null })
    })

    it('gives the list to code about to generate: the one held, or the first read', async () => {
        const { store, read } = setup()
        expect(await store.current()).toBe(userList)
        expect(await store.current()).toBe(userList)
        expect(read).toHaveBeenCalledTimes(1)

        const failing = setup({ read: vi.fn().mockRejectedValue(new Error('offline')) })
        expect(await failing.store.current()).toBeNull()
    })

    it('reads nothing while signed out', async () => {
        const { store, read } = setup({ account: null })
        await store.load()
        expect(read).not.toHaveBeenCalled()
        expect(store.getSnapshot()).toMatchObject({ status: 'idle', list: null, accountKey: null })
    })

    it('drops the list when the account signs out, with nothing mounted, and drops an answer for the account that left', async () => {
        const answer = deferred<ImageProfileList>()
        const read = vi.fn().mockResolvedValueOnce(userList).mockImplementationOnce(() => answer.promise).mockResolvedValue(passedOverList)
        const { store, auth } = setup({ read })
        await store.load()
        auth.become(null)
        expect(store.getSnapshot()).toMatchObject({ status: 'idle', list: null, accountKey: null })

        auth.become('bob')
        const bobs = store.load()
        auth.become('carol')
        answer.resolve(userList)
        await bobs
        expect(store.getSnapshot().list).toBeNull()

        await store.load()
        expect(store.getSnapshot()).toMatchObject({ accountKey: 'carol', list: passedOverList })
    })
})

describe('image model default', () => {
    const saved = imageList(userList.items, { version: 'img-user-9', system: kreaProfile.profile_id, chosen: gptProfile.profile_id })

    it('shows the new default at once, and the server’s answer replaces it', async () => {
        const answer = deferred<ImageProfileList>()
        const { store, write } = setup({ write: vi.fn(() => answer.promise) })
        await store.load()

        const saving = store.setDefault(gptProfile.profile_id)
        expect(store.getSnapshot()).toMatchObject({ saving: true,
            list: { user_default_profile_id: gptProfile.profile_id, effective_default_profile_id: gptProfile.profile_id } })
        expect(write).toHaveBeenCalledWith(gptProfile.profile_id, userList.selection.preference_version)

        answer.resolve(saved)
        await saving
        expect(store.getSnapshot()).toMatchObject({ saving: false, list: saved })
    })

    it('follows the app’s model at once when the default is cleared', async () => {
        const answer = deferred<ImageProfileList>()
        const { store } = setup({ write: vi.fn(() => answer.promise) })
        await store.load()
        void store.setDefault(null).catch(() => {})
        expect(store.getSnapshot().list).toMatchObject({ user_default_profile_id: null, effective_default_profile_id: kreaProfile.profile_id })
        answer.reject(new Error('stop'))
    })

    it('shows the previous default again when the server refuses, and rejects with its reason', async () => {
        const refusal = Object.assign(new Error('gone'), { code: 'IMAGE_PROFILE_UNAVAILABLE' })
        const { store } = setup({ write: vi.fn().mockRejectedValue(refusal) })
        await store.load()

        await expect(store.setDefault(gptProfile.profile_id)).rejects.toBe(refusal)
        expect(store.getSnapshot()).toMatchObject({ saving: false, list: userList })
    })

    it('does not let a read that started before the save put the older list back', async () => {
        const slowRead = deferred<ImageProfileList>()
        const read = vi.fn().mockResolvedValueOnce(userList).mockImplementationOnce(() => slowRead.promise)
        const { store } = setup({ read, write: vi.fn().mockResolvedValue(saved) })
        await store.load()

        const reading = store.refresh()
        await store.setDefault(gptProfile.profile_id)
        slowRead.resolve(userList)
        await reading
        expect(store.getSnapshot().list).toBe(saved)
    })

    it('validates another change against the API before giving the list to generation', async () => {
        const { store, read } = setup()
        await store.load()
        read.mockResolvedValueOnce(saved)
        store.invalidate()
        expect(await store.current()).toBe(saved)
        expect(read).toHaveBeenCalledTimes(2)
        expect(read).toHaveBeenLastCalledWith(userList)
    })

    it('drops the answer to a save when the account changed meanwhile', async () => {
        const answer = deferred<ImageProfileList>()
        const { store, auth } = setup({ write: vi.fn(() => answer.promise) })
        await store.load()
        const saving = store.setDefault(gptProfile.profile_id)
        auth.become(null)
        answer.resolve(saved)
        await saving
        expect(store.getSnapshot()).toMatchObject({ list: null, saving: false })
    })
})

describe('runnable image models', () => {
    it('keeps the active, available ones', () => {
        expect(runnableImageModels(userList).map(profile => profile.profile_id))
            .toEqual([kreaProfile.profile_id, gptProfile.profile_id, personalProfile.profile_id])
        expect(runnableImageModels(null)).toEqual([])
    })
})
