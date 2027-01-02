import { describe, expect, it, vi } from 'vitest'
import { musicModelList, sketchModel, songModel, withMusicChoice } from '@/features/musicModels/musicModelFixtures'
import type { ThemeSongModelList } from '@/shared/types/media.types'
import { MUSIC_MODELS_FRESH_MS, createMusicModelsStore, selectedMusicModel } from './musicModels'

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
    const read = options.read ?? vi.fn().mockResolvedValue(musicModelList)
    const write = options.write ?? vi.fn(async (alias: string | null) => alias === null ? musicModelList : withMusicChoice(alias))
    const auth = session(options.account === undefined ? 'alice' : options.account)
    let now = 1_000_000
    const store = createMusicModelsStore({ api: { getThemeSongModels: read, setThemeSongPreference: write } as never, session: auth, now: () => now })
    return { store, read, write, auth, advance: (ms: number) => { now += ms } }
}

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason: unknown) => void
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
}

describe('music model list', () => {
    it('is read once for any number of readers, and says how it stands meanwhile', async () => {
        const answer = deferred<ThemeSongModelList>()
        const { store, read } = setup({ read: vi.fn(() => answer.promise) })
        expect(store.getSnapshot()).toMatchObject({ status: 'idle', list: null, saving: false })

        const first = store.load()
        const second = store.load()
        expect(store.getSnapshot().status).toBe('loading')
        answer.resolve(musicModelList)
        await Promise.all([first, second])

        expect(read).toHaveBeenCalledTimes(1)
        expect(store.getSnapshot()).toMatchObject({ status: 'ready', list: musicModelList, accountKey: 'alice' })
        expect(selectedMusicModel(store.getSnapshot().list)).toBe(songModel)
    })

    it('is not asked for again while fresh, and is afterwards', async () => {
        const { store, read, advance } = setup()
        await store.load()
        advance(MUSIC_MODELS_FRESH_MS - 1)
        await store.load()
        expect(read).toHaveBeenCalledTimes(1)

        advance(1)
        await store.load()
        expect(read).toHaveBeenCalledTimes(2)
        await store.refresh()
        expect(read).toHaveBeenCalledTimes(3)
    })

    it('tells a failed read from theme songs being off, and a retry recovers', async () => {
        const read = vi.fn()
            .mockRejectedValueOnce(new Error('offline'))
            .mockRejectedValueOnce(Object.assign(new Error('off'), { status: 503 }))
            .mockResolvedValueOnce(musicModelList)
        const { store } = setup({ read })

        await store.load()
        expect(store.getSnapshot()).toMatchObject({ status: 'failed', list: null })
        await store.refresh()
        expect(store.getSnapshot()).toMatchObject({ status: 'unavailable', list: null })
        await store.refresh()
        expect(store.getSnapshot()).toMatchObject({ status: 'ready', list: musicModelList })
    })

    it('reads nothing while signed out, and drops the list when the account changes', async () => {
        const signedOut = setup({ account: null })
        await signedOut.store.load()
        expect(signedOut.read).not.toHaveBeenCalled()

        const { store, read, auth } = setup()
        await store.load()
        auth.become('bob')
        expect(store.getSnapshot()).toMatchObject({ accountKey: 'bob', list: null })
        await store.load()
        expect(read).toHaveBeenCalledTimes(2)
        auth.become(null)
        expect(store.getSnapshot()).toMatchObject({ accountKey: null, list: null, status: 'idle' })
    })

    it('drops an answer that belongs to the account before', async () => {
        const answer = deferred<ThemeSongModelList>()
        const { store, auth } = setup({ read: vi.fn(() => answer.promise) })
        const reading = store.load()
        auth.become('bob')
        answer.resolve(withMusicChoice(sketchModel.alias))
        await reading
        expect(store.getSnapshot().list).toBeNull()
    })
})

describe('choosing a music model', () => {
    it('shows the choice at once, and keeps the server’s answer', async () => {
        const answer = deferred<ThemeSongModelList>()
        const { store, write } = setup({ write: vi.fn(() => answer.promise) })
        await store.load()

        const saving = store.choose(sketchModel.alias)
        expect(store.getSnapshot()).toMatchObject({ saving: true, list: { selected_alias: sketchModel.alias } })
        expect(write).toHaveBeenCalledWith(sketchModel.alias, musicModelList.selection.preference_version)

        answer.resolve(withMusicChoice(sketchModel.alias))
        await saving
        expect(store.getSnapshot()).toMatchObject({ saving: false, list: withMusicChoice(sketchModel.alias) })
    })

    it('forgets the choice with null, which reads as the default', async () => {
        const { store, write } = setup({ read: vi.fn().mockResolvedValue(withMusicChoice(sketchModel.alias)) })
        await store.load()
        const saving = store.choose(null)
        expect(store.getSnapshot().list?.selected_alias).toBe(musicModelList.default_alias)
        await saving
        expect(write).toHaveBeenCalledWith(null, withMusicChoice(sketchModel.alias).selection.preference_version)
        expect(store.getSnapshot().list?.selected_alias).toBe(musicModelList.default_alias)
    })

    it('shows the server’s choice again when one is not saved, and rejects with the reason', async () => {
        const refused = Object.assign(new Error('This music model is not offered.'), { status: 422, code: 'theme_song_model_not_offered' })
        const read = vi.fn().mockResolvedValue(musicModelList)
        const { store } = setup({ read, write: vi.fn().mockRejectedValue(refused) })
        await store.load()

        await expect(store.choose(sketchModel.alias)).rejects.toBe(refused)
        expect(store.getSnapshot()).toMatchObject({ saving: false, list: { selected_alias: songModel.alias } })
        // Read again, so what is shown is what the server holds.
        await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2))
    })

    it('keeps the latest choice visible while committing in order', async () => {
        const first = deferred<ThemeSongModelList>()
        const second = deferred<ThemeSongModelList>()
        const write = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
        const { store } = setup({ write })
        await store.load()

        const one = store.choose(sketchModel.alias)
        const two = store.choose(songModel.alias)
        expect(write).toHaveBeenCalledTimes(1)
        expect(store.getSnapshot().list?.selected_alias).toBe(songModel.alias)
        first.resolve(withMusicChoice(sketchModel.alias))
        await one
        expect(write).toHaveBeenCalledTimes(2)
        expect(store.getSnapshot().list?.selected_alias).toBe(songModel.alias)
        second.resolve(withMusicChoice(songModel.alias))
        await two
        expect(store.getSnapshot()).toMatchObject({ saving: false, list: { selected_alias: songModel.alias } })
    })

    it('does not let a read that began before a choice put the older list back', async () => {
        const stale = deferred<ThemeSongModelList>()
        const read = vi.fn().mockResolvedValueOnce(musicModelList).mockReturnValueOnce(stale.promise)
        const { store } = setup({ read })
        await store.load()

        const reading = store.refresh()
        await store.choose(sketchModel.alias)
        stale.resolve(musicModelList)
        await reading
        expect(store.getSnapshot().list?.selected_alias).toBe(sketchModel.alias)
    })
})
