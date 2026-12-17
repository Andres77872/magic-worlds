import { describe, expect, it } from 'vitest'
import { toCatalogPage, toCatalogVoice, toVoiceUsable, catalogQueryString } from './voiceCatalog'
import { toVoiceContext, voiceContextQueryString } from './voiceContextWire'

const KEY = `vk_${'a'.repeat(32)}`
const OTHER = `vk_${'b'.repeat(32)}`

const item = (voiceKey: string, extra: Record<string, unknown> = {}) => ({ voice_key: voiceKey, display_name: 'Marcus', languages: [], ...extra })

describe('usable', () => {
    it('reads both surfaces, the reason and the voice heard instead', () => {
        expect(toVoiceUsable({
            narration: { ok: true },
            call: { ok: false, code: 'not_call_eligible', plays_as: { voice_key: OTHER, display_name: 'Ada' } },
        })).toEqual({
            narration: { ok: true },
            call: { ok: false, code: 'not_call_eligible', plays_as: { voice_key: OTHER, display_name: 'Ada' } },
        })
    })

    it('is absent unless both surfaces are answered: the client never guesses', () => {
        expect(toVoiceUsable(undefined)).toBeUndefined()
        expect(toVoiceUsable({ narration: { ok: true } })).toBeUndefined()
        expect(toVoiceUsable({ narration: { ok: 'yes' }, call: { ok: true } })).toBeUndefined()
    })

    it('rides on a catalog row and a page carries its version', () => {
        const usable = { narration: { ok: true }, call: { ok: false, code: 'voice_group_locked' } }
        expect(toCatalogVoice(item(KEY, { usable }))?.usable).toEqual(usable)
        expect(toCatalogVoice(item(KEY))).not.toHaveProperty('usable')
        expect(toCatalogPage({ items: [item(KEY)], next_cursor: 'c', version: 'vcat-1' })).toMatchObject({ next_cursor: 'c', version: 'vcat-1' })
    })
})

describe('voice context', () => {
    const body = {
        version: 'vctx-1',
        capabilities: { providers: [] },
        saved: [
            { preset_id: 'p1', name: 'Gravel', voice_key: KEY, voice_name: 'Marcus', provider: 'elevenlabs', schema_version: 2,
                voice: item(KEY), usable: { narration: { ok: true }, call: { ok: false, code: 'not_call_eligible' } } },
            { preset_id: 'p2', name: 'Gone', voice_key: OTHER, voice_name: 'Old', voice: null },
            { name: 'no id', voice_key: KEY },
        ],
        voices: [item(OTHER), { display_name: 'no key' }],
        preview_texts: { version: 'pt-1', languages: { en: [{ text_id: 'narration', kind: 'narration', text: 'Rain.' }], es: 'bad' } },
        allowance: { previews_left: 20, free_previews_left: 3 },
        preferred_language: 'es-MX',
    }

    it('reads every part, dropping what is malformed', () => {
        const context = toVoiceContext(body)!
        expect(context.version).toBe('vctx-1')
        expect(context.saved.map(entry => entry.preset_id)).toEqual(['p1', 'p2'])
        expect(context.saved[0].voice?.display_name).toBe('Marcus')
        expect(context.saved[0].usable?.call).toEqual({ ok: false, code: 'not_call_eligible' })
        expect(context.saved[1].voice).toBeNull()
        expect(context.saved[1]).not.toHaveProperty('usable')
        expect(context.voices.map(entry => entry.voice_key)).toEqual([OTHER])
        expect(Object.keys(context.previewTexts)).toEqual(['en'])
        expect(context.allowance).toEqual({ previewsLeft: 20, freePreviewsLeft: 3 })
        expect(context.preferredLanguage).toBe('es')
    })

    it('tolerates missing parts, and refuses a body it could not revalidate', () => {
        expect(toVoiceContext({ version: 'v' })).toMatchObject({ saved: [], voices: [], previewTexts: {}, allowance: null, preferredLanguage: null })
        expect(toVoiceContext({ version: 'v', allowance: { previews_left: 4 } })?.allowance).toEqual({ previewsLeft: 4, freePreviewsLeft: null })
        expect(toVoiceContext({ saved: [] })).toBeNull()
        expect(toVoiceContext(null)).toBeNull()
    })
})

describe('query strings', () => {
    it('one set of voices is one URL, with the chat a call would start in', () => {
        expect(voiceContextQueryString()).toBe('')
        expect(voiceContextQueryString({ keys: [OTHER, KEY, KEY, ''] })).toBe(`?keys=${KEY}%2C${OTHER}`)
        expect(voiceContextQueryString({ callSessionId: 7 })).toBe('?call_session_id=7')
        expect(voiceContextQueryString({ callSessionId: 0 })).toBe('')
    })

    it('refuses more voices than one request may name instead of leaving some out', () => {
        const many = Array.from({ length: 101 }, (_, index) => `vk_${String(index).padStart(32, '0')}`)
        expect(() => voiceContextQueryString({ keys: many })).toThrow(RangeError)
    })

    it('the catalog names the chat too', () => {
        expect(catalogQueryString({ language: 'en' }, null, 7)).toBe('?language=en&call_session_id=7')
        expect(catalogQueryString({ language: 'en' })).toBe('?language=en')
    })
})
