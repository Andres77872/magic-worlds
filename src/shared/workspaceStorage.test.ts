import { describe, expect, it } from 'vitest'
import { accountStorageKey, apiStorageOrigin, ASSISTANT_FOCUS_STORAGE_BASE, workspaceStorageKey } from './workspaceStorage'

const ORIGIN = 'https://api.example.test'
const DEFAULT_ID = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b'
const OTHER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const focusKey = (workspaceId: string, userHash = 'user-a') =>
    workspaceStorageKey(ASSISTANT_FOCUS_STORAGE_BASE, { apiOrigin: ORIGIN, userHash, workspaceId })

describe('workspace storage keys', () => {
    it('keys by API origin + userHash (+ workspace), never by the transient accountKey', () => {
        expect(apiStorageOrigin('http://localhost:8010/api/')).toBe('http://localhost:8010')
        expect(focusKey(DEFAULT_ID)).toBe(`magic-worlds-assistant-focus::https%3A%2F%2Fapi.example.test::user-a::${DEFAULT_ID}`)
        expect(focusKey(DEFAULT_ID)).not.toBe(focusKey(OTHER_ID))
        expect(focusKey(DEFAULT_ID)).not.toBe(focusKey(DEFAULT_ID, 'user-b'))
        expect(workspaceStorageKey('x', { apiOrigin: 'https://other.test', userHash: 'user-a', workspaceId: DEFAULT_ID }))
            .not.toBe(workspaceStorageKey('x', { apiOrigin: ORIGIN, userHash: 'user-a', workspaceId: DEFAULT_ID }))
        expect(accountStorageKey('last', { apiOrigin: ORIGIN, userHash: 'user-a' })).toBe('last::https%3A%2F%2Fapi.example.test::user-a')
    })
})
