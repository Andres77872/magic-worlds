import i18next from 'i18next'
import { llmProfilesEn, llmProfilesEs } from '@/app/i18n/locales/llmProfiles'
import { expect, it } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import { LLM_RECOVERY_CODES, llmRecoveryCode, llmRecoveryMessage } from './llmRecovery'

it('explains a request refused for lack of credits instead of a generic failure', () => {
    const t = i18next.t.bind(i18next)
    const refused = new ApiError(402, 'CREDIT_DAY_EXHAUSTED', { code: 'CREDIT_DAY_EXHAUSTED', retryable: false })
    expect(llmRecoveryMessage(refused, t)).toBe('This request exceeds your remaining daily limit. Try again after midnight UTC.')
    expect(llmRecoveryMessage(new ApiError(500, 'boom', { code: 'SOMETHING_ELSE', retryable: false }), t)).toBeNull()
})

it.each(['en', 'es'])('localizes older media refusals without exposing billing details (%s)', language => {
    const t = i18next.getFixedT(language)
    const message = llmRecoveryMessage({ code: 'credit_day_exhausted' }, t)
    expect(message).toBe(t('llmProfiles.recovery.CREDIT_DAY_EXHAUSTED'))
    expect(message).not.toMatch(/cr[eé]dit/i)
    expect(llmRecoveryMessage({ code: 'insufficient_credits' }, t)).toBe(t('llmProfiles.recovery.CREDIT_SOURCE_INSUFFICIENT'))
})

it('explains limits and model refusals the server sends before a request runs', () => {
    const t = i18next.t.bind(i18next)
    const message = (code: string, status: number) => llmRecoveryMessage(new ApiError(status, code, { code, retryable: false }), t)
    expect(message('BYOK_DAILY_CAPACITY_EXHAUSTED', 429)).toContain('00:00 UTC')
    expect(message('LLM_EXECUTION_CAPACITY_EXHAUSTED', 429)).toContain('Wait for one to finish')
    expect(message('PROVIDER_MODEL_UNAVAILABLE', 422)).toContain('Choose another model')
})

it('explains blocked key transport in EN/ES without exposing arbitrary error details', () => {
    const error = Object.assign(new Error('PRIVATE_ERROR_CANARY'), { code: 'LLM_CREDENTIAL_HTTPS_REQUIRED' })
    expect(llmRecoveryCode(error)).toBe('LLM_CREDENTIAL_HTTPS_REQUIRED')
    expect(llmRecoveryMessage(error, i18next.t.bind(i18next))).toBe(llmProfilesEn.recovery.LLM_CREDENTIAL_HTTPS_REQUIRED)
    expect(llmProfilesEs.recovery.LLM_CREDENTIAL_HTTPS_REQUIRED).toContain('HTTPS')
    expect(llmProfilesEs.recovery.LLM_CREDENTIAL_HTTPS_REQUIRED).toContain('localhost')
    expect(llmRecoveryMessage(new Error('PRIVATE_ERROR_CANARY'), i18next.t.bind(i18next))).toBeNull()
})

it('has copy in every language for each code, so no known failure falls back to a generic message', () => {
    const en = llmProfilesEn.recovery as Record<string, string>, es = llmProfilesEs.recovery as Record<string, string>
    expect(new Set(LLM_RECOVERY_CODES).size).toBe(LLM_RECOVERY_CODES.length)
    for (const code of LLM_RECOVERY_CODES) {
        expect(en[code], code).toBeTruthy()
        expect(es[code], code).toBeTruthy()
        expect(es[code], code).not.toBe(en[code])
    }
    expect(Object.keys(en).sort()).toEqual([...LLM_RECOVERY_CODES].sort())
    expect(Object.keys(es).sort()).toEqual([...LLM_RECOVERY_CODES].sort())
})

it('tells the user what to change when a request passes a size or time limit', () => {
    const t = i18next.t.bind(i18next)
    const message = (code: string, status: number) => llmRecoveryMessage(new ApiError(status, code, { code, retryable: false }), t)
    // The profile's own input budget, as the executor counted it: raise it or send less.
    expect(message('EXECUTION_INPUT_LIMIT_EXCEEDED', 413)).toContain('max input tokens')
    expect(message('EXECUTION_MESSAGE_LIMIT_EXCEEDED', 413)).toContain('max messages')
    expect(message('PROVIDER_CONTEXT_EXCEEDED', 413)).toContain('larger than the model accepts')
    expect(message('PROVIDER_TIMEOUT', 504)).toContain('time limit')
    expect(message('LLM_EXECUTION_UPSTREAM_REJECTED', 422)).toBe(llmProfilesEn.recovery.LLM_EXECUTION_UPSTREAM_REJECTED)
})

it('explains the refusals a chat socket sends for the conversation itself, in EN and ES', () => {
    const t = i18next.t.bind(i18next)
    // The socket sends these with the fixed text "Chat execution failed."; each has its own copy.
    const chat = ['CHAT_CONVERSATION_BUSY', 'CHAT_CONTEXT_STALE', 'CHAT_TURN_LEASE_LOST', 'CHAT_RETRY_CONFLICT',
        'CHAT_RESPONSE_CONTRACT_INVALID', 'CHAT_EXECUTION_RECORD_INVALID', 'CHAT_CANCEL_RECONCILIATION_FAILED']
    for (const code of chat) {
        const frame = { category: 'conflict', code, requestId: 'request-1' }
        expect(llmRecoveryMessage(frame, t), code).toBe((llmProfilesEn.recovery as Record<string, string>)[code])
        expect((llmProfilesEs.recovery as Record<string, string>)[code], code).toBeTruthy()
    }
    expect(llmRecoveryMessage({ code: 'CHAT_CONVERSATION_BUSY' }, t)).toContain('Wait for')
    expect(llmRecoveryMessage({ code: 'CHAT_CONTEXT_STALE' }, t)).toContain('Reload')
    expect(llmRecoveryMessage({ code: 'CHAT_CANCEL_RECONCILIATION_FAILED' }, t)).toContain('Reload')
})
