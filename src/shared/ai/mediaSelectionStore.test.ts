import { describe, expect, it, vi } from 'vitest'
import { createMediaSelectionStore } from './mediaSelectionStore'

interface List {
    chosen: string | null
    selection?: { preference_version: string }
}

function deferred<T>() {
    let resolve!: (value: T) => void
    const promise = new Promise<T>(send => { resolve = send })
    return { resolve, promise }
}

function harness() {
    let accountKey = 'alice'
    let authEpoch = 1
    const listeners = new Set<() => void>()
    const initial = { chosen: null, selection: { preference_version: 'initial' } }
    let server: List = initial
    const gate = deferred<boolean>()
    const read = vi.fn(async () => server)
    const write = vi.fn(async (chosen: string | null, expected?: string) => {
        if (expected !== server.selection?.preference_version) throw Object.assign(new Error('conflict'), { status: 409, code: 'PREFERENCE_CHANGED' })
        if (chosen === 'first' && !await gate.promise) throw new Error('rejected')
        server = { chosen, selection: { preference_version: chosen ?? 'initial' } }
        return server
    })
    let notify!: () => void
    const publish = vi.fn()
    const store = createMediaSelectionStore<List>({
        now: () => 0, sync: { publish, listen(fn) { notify = fn } },
        session: {
            getSnapshot: () => ({ sessionPhase: 'authenticated', accountKey, authEpoch }),
            subscribe: fn => { listeners.add(fn); return () => { listeners.delete(fn) } },
        },
        intent: list => list.chosen, destination: (_, value) => value,
        read, write, preview: (list, chosen) => ({ ...list, chosen }),
    })
    return { initial, server: () => server, store, read, write, gate, publish, notify,
        elsewhere(value: string) { server = { chosen: value, selection: { preference_version: value } } },
        login() { authEpoch += 1; listeners.forEach(fn => fn()) },
        changeUser() { accountKey = 'bob'; listeners.forEach(fn => fn()) } }
}

describe('ordered media preferences', () => {
    it('keeps the intent shown across saves and gives the next write the committed version', async () => {
        const { initial, store, write, server, gate } = harness()
        await store.load()
        const first = store.choose('first')
        const second = store.choose('second')
        expect(write).toHaveBeenCalledTimes(1)
        expect(store.getSnapshot()).toMatchObject({ saving: true, confirmed: initial, list: { chosen: 'second' } })
        expect(await store.current()).toBeNull()
        gate.resolve(true)
        await Promise.all([first, second])
        expect(write.mock.calls).toEqual([['first', 'initial'], ['second', 'first']])
        expect(server().chosen).toBe('second')
        expect(store.getSnapshot()).toMatchObject({ saving: false, confirmed: server(), list: server() })
    })

    it('reprojects B over A and restores the last *visible* confirmation on undo', async () => {
        const { store, gate, initial, server, write, publish } = harness()
        const finish = deferred<boolean>()
        const save = write.getMockImplementation()!
        write.mockImplementation(async (value, base) => {
            if (value === 'second') await finish.promise
            return save(value, base)
        })
        await store.load()
        const report = vi.fn()
        const first = store.pick('first', { onSaved: report })
        const second = store.pick('second', { onSaved: report })
        gate.resolve(true)
        expect(await first).toBeUndefined()
        expect(store.getSnapshot()).toMatchObject({
            confirmed: { chosen: 'first' }, list: { chosen: 'second' }, saving: true,
        })
        expect(report).not.toHaveBeenCalled()
        finish.resolve(true)
        expect(await second).toBe(true)
        expect(report).toHaveBeenCalledExactlyOnceWith('second', null)
        const undo = store.getSnapshot().notice!.undo!
        undo()
        await vi.waitFor(() => expect(store.getSnapshot().saving).toBe(false))
        expect(server()).toEqual(initial)
        expect(write.mock.calls).toEqual([['first', 'initial'], ['second', 'first'], [null, 'second']])
        expect(publish.mock.calls).toEqual([[], [], []])
        expect(store.getSnapshot().notice).toBeUndefined()
        undo()
        expect(write).toHaveBeenCalledTimes(3)
    })

    it('continues with the last valid selection after an unambiguous refusal of the first', async () => {
        const { store, write, server, read } = harness()
        await store.load()
        write.mockRejectedValueOnce(Object.assign(new Error('retired'), { status: 422 }))
        const attempts = [store.pick('first'), store.pick('second')]
        expect(await Promise.all(attempts)).toEqual([undefined, true])
        expect(write.mock.calls).toEqual([['first', 'initial'], ['second', 'initial']])
        expect(read).toHaveBeenCalledOnce()
        expect(server().chosen).toBe('second')
        expect(store.getSnapshot().notice).toMatchObject({ kind: 'saved', value: 'second', previous: null })
    })

    it('retains the committed A when B fails and only reports B', async () => {
        const { store, gate, write, server, read } = harness()
        const save = write.getMockImplementation()!
        write.mockImplementationOnce(save).mockRejectedValueOnce(Object.assign(new Error('gone'), { status: 422 }))
        await store.load()
        const report = vi.fn()
        const fail = vi.fn()
        const first = store.pick('first', { onSaved: report, onNotSaved: fail })
        const second = store.pick('second', { onSaved: report, onNotSaved: fail })
        gate.resolve(true)
        expect(await Promise.all([first, second])).toEqual([undefined, undefined])
        expect(report).not.toHaveBeenCalled()
        expect(fail).toHaveBeenCalledOnce()
        expect(read).toHaveBeenCalledTimes(2)
        expect(server().chosen).toBe('first')
        expect(store.getSnapshot()).toMatchObject({ saving: false, list: server(), notice: { kind: 'failed' } })
        store.getSnapshot().notice!.reapply!()
        await vi.waitFor(() => expect(store.getSnapshot().notice?.kind).toBe('saved'))
        expect(server().chosen).toBe('second')
        expect(write).toHaveBeenLastCalledWith('second', 'first')
    })

    it('drops queued work and late responses at an account boundary', async () => {
        const { store, changeUser, write, gate } = harness()
        await store.load()
        const first = store.choose('first')
        const queued = store.choose('second')
        changeUser()
        gate.resolve(true)
        await Promise.all([first, queued])
        expect(write).toHaveBeenCalledTimes(1)
        expect(store.getSnapshot()).toMatchObject({ accountKey: 'bob', list: null, saving: false })
    })

    it('keeps the confirmed selection and does one fresh read on a rejected sequence', async () => {
        const { initial, store, write, read, gate } = harness()
        await store.load()
        const attempts = Promise.allSettled([store.choose('first'), store.choose('second')])
        gate.resolve(false)
        const result = await attempts
        expect(result.map(outcome => outcome.status)).toEqual(['rejected', 'rejected'])
        expect(write).toHaveBeenCalledTimes(1)
        expect(read).toHaveBeenCalledTimes(2)
        expect(store.getSnapshot()).toMatchObject({ list: initial, saving: false })
    })

    it('requires an explicit reapplication after competing writes, including the first insert', async () => {
        const { store, server, write, read, elsewhere } = harness()
        await store.load()
        elsewhere('external')
        const onSaved = vi.fn()
        const a = store.pick('first', { onSaved })
        const b = store.pick('second', { onSaved })
        expect(await Promise.all([a, b])).toEqual([undefined, undefined])
        expect(onSaved).not.toHaveBeenCalled()
        expect(read).toHaveBeenCalledTimes(2)
        expect(store.getSnapshot()).toMatchObject({ list: server(), notice: { kind: 'conflict', value: 'second' } })
        expect(write.mock.calls).toEqual([['first', 'initial']])
        store.getSnapshot().notice!.reapply!()
        await vi.waitFor(() => expect(store.getSnapshot().notice?.kind).toBe('saved'))
        expect(write.mock.calls).toEqual([['first', 'initial'], ['second', 'external']])
        expect(server().chosen).toBe('second')
        const oldUndo = store.getSnapshot().notice!.undo!
        elsewhere('changed')
        await store.refresh()
        oldUndo()
        expect(store.getSnapshot().notice).toBeUndefined()
        expect(write).toHaveBeenCalledTimes(2)
        expect(server().chosen).toBe('changed')
    })

    it('rereads an uncertain result once and does not attribute it to the user or replay the queue', async () => {
        const { store, read, write, elsewhere, server } = harness()
        await store.load()
        write.mockImplementationOnce(async () => { elsewhere('first'); throw new TypeError('connection lost') })
        const announced = vi.fn()
        await Promise.all([store.pick('first', { onSaved: announced }), store.pick('second', { onSaved: announced })])
        expect(read).toHaveBeenCalledTimes(2)
        expect(announced).not.toHaveBeenCalled()
        expect(store.getSnapshot()).toMatchObject({ list: server(), notice: { kind: 'conflict', value: 'second' } })
        expect(write).toHaveBeenCalledTimes(1)
        expect(server().chosen).toBe('first')
    })

    it('invalidates an in-flight save on a tab signal and never trusts the signal as a choice', async () => {
        const { store, read, notify, gate, write } = harness()
        await store.load()
        const report = vi.fn()
        const saving = store.pick('first', { onSaved: report })
        notify()
        read.mockResolvedValue({ chosen: 'other', selection: { preference_version: 'other' } })
        gate.resolve(true)
        expect(await saving).toBeUndefined()
        expect(report).not.toHaveBeenCalled()
        expect(write).toHaveBeenCalledTimes(1)
        expect(store.getSnapshot()).toMatchObject({ list: { chosen: 'other' }, notice: { kind: 'conflict' } })
        expect(read).toHaveBeenCalledTimes(2)
    })

    it('retires an in-flight edit and undo when the same user starts another login', async () => {
        const { store, login, write, gate } = harness()
        await store.load()
        await store.pick('second')
        const undo = store.getSnapshot().notice!.undo!
        const first = store.pick('first')
        const queued = store.pick('queued')
        login()
        gate.resolve(true)
        expect(await Promise.all([first, queued])).toEqual([undefined, undefined])
        undo()
        expect(write.mock.calls).toEqual([['second', 'initial'], ['first', 'second']])
        expect(store.getSnapshot()).toMatchObject({ list: null, saving: false })
    })

    it('does not let a refresh discard the selected contract or an old read undo an invalidation', async () => {
        const { initial, store, read } = harness()
        const stop = store.subscribe(() => {})
        await store.load()
        read.mockResolvedValueOnce({ chosen: 'unguarded' })
        await store.refresh()
        expect(store.getSnapshot()).toMatchObject({ list: initial, refreshFailed: true })
        const old = deferred<List>()
        const current = { chosen: 'current', selection: { preference_version: 'new' } }
        read.mockReturnValueOnce(old.promise).mockResolvedValueOnce(current)
        const early = store.refresh()
        store.invalidate()
        await store.load()
        old.resolve(initial)
        await early
        expect(store.getSnapshot()).toMatchObject({ list: current, refreshFailed: false })
        stop()
    })
})
