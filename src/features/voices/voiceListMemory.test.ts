import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { clearVoiceListMemory, readVoiceListMemory, rememberVoiceList } from './voiceListMemory'

let account = 0
const signIn = () => authSession.authenticate(`usr-memory-${++account}`, 'memory-token')

beforeEach(() => {
    signIn()
    clearVoiceListMemory()
})

afterEach(() => clearVoiceListMemory())

describe('voice list memory', () => {
    it('reads a place never visited as empty', () => {
        expect(readVoiceListMemory('character')).toEqual({ side: null, filters: {}, languageTouched: false, recommended: false, scrollTop: 0 })
        expect(readVoiceListMemory(null)).toEqual(readVoiceListMemory(undefined))
    })

    it('keeps each place on its own, merging what is remembered', () => {
        rememberVoiceList('character', { side: 'all' })
        rememberVoiceList('character', { filters: { q: 'harbour', gender: 'female' }, languageTouched: true })
        rememberVoiceList('narrator', { side: 'saved', scrollTop: 240 })

        expect(readVoiceListMemory('character')).toEqual({
            side: 'all', filters: { q: 'harbour', gender: 'female' }, languageTouched: true, recommended: false, scrollTop: 0,
        })
        expect(readVoiceListMemory('narrator')).toMatchObject({ side: 'saved', scrollTop: 240, filters: {} })
        expect(readVoiceListMemory('call').side).toBeNull()
    })

    it('remembers nothing without a place', () => {
        rememberVoiceList(null, { side: 'all' })
        rememberVoiceList('', { side: 'all' })
        expect(readVoiceListMemory('').side).toBeNull()
    })

    it('forgets every place when the account changes', () => {
        rememberVoiceList('character', { side: 'all', filters: { q: 'tide' } })
        expect(readVoiceListMemory('character').side).toBe('all')

        signIn()
        expect(readVoiceListMemory('character')).toMatchObject({ side: null, filters: {} })
    })

    it('never hands out the shared empty entry for writing', () => {
        const empty = readVoiceListMemory('studio')
        rememberVoiceList('studio', { filters: { provider: 'fish_audio' } })
        expect(empty.filters).toEqual({})
        expect(readVoiceListMemory('other').filters).toEqual({})
    })
})
