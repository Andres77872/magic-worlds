import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// Recorded from the route (GET /llm/context) against a real database: a member with saved choices, and root.
import memberWire from '@/test/fixtures/aiContext.member.json'
import rootWire from '@/test/fixtures/aiContext.root.json'
import { parseAiContext } from './aiContext'
import { apiService } from './index'
import { authSession } from './authSession'

vi.mock('./baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))

type Wire = Record<string, unknown>
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value))
/** A deep copy of the recorded member document with one edit applied. */
function edited(change: (document: Wire & { activities: Wire[]; models: Wire[]; unfit: Record<string, Wire> }) => void): unknown {
    const document = copy(memberWire) as never
    change(document)
    return document
}
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

describe('the recorded documents', () => {
    it('parse to exactly what the server sent', () => {
        expect(parseAiContext(copy(memberWire))).toEqual(memberWire)
        expect(parseAiContext(copy(rootWire))).toEqual(rootWire)
    })

    it('binds public provider details to the registered primary model of a system profile only', () => {
        const doc = copy(memberWire)
        const platform = doc.models.find(model => model.scope === 'system' && model.main_model)!
        const offer = { provider_id: 'openrouter', provider_name: 'OpenRouter', model_id: platform.main_model,
            offering_id: 'a'.repeat(64), offering_revision: 'b'.repeat(64), payer: 'platform', credential_mode: 'platform', result: 'text' }
        const withOffer = (model: typeof platform, data: object) => ({ ...doc, selection_version: 2,
            models: doc.models.map(row => row === model ? { ...row, offer: data } : row) })
        const verified = withOffer(platform, offer)
        expect(parseAiContext(verified)).toEqual(verified)
        expect(() => parseAiContext({ ...verified, selection_version: 1 })).toThrow()
        for (const patch of [{ base_url: 'private' }, { model_id: 'other' }, { result: 'image' }, { payer: 'user' }]) {
            expect(() => parseAiContext(withOffer(platform, { ...offer, ...patch }))).toThrow()
        }
        const personal = doc.models.find(model => model.scope === 'user')!
        expect(() => parseAiContext(withOffer(personal, { ...offer, model_id: personal.main_model }))).toThrow()
    })

    it('carry what a picker needs without a second request', () => {
        const context = parseAiContext(copy(memberWire))
        expect(context.activities).toHaveLength(13)
        expect(context.policy).toBeUndefined()
        const byFeature = Object.fromEntries(context.activities.map(item => [item.feature, item]))
        expect(new Set(context.activities.flatMap(item => item.effective ? [item.effective.source] : [])))
            .toEqual(new Set(['user_feature', 'user_default', 'system_feature', 'system_default']))
        expect(byFeature.chat_adventure.pick.kind).toBe('profile')
        expect(byFeature.callbot.user_choice).toBe('app_models')
        expect(byFeature.image_prompt.user_choice).toBe('none')
        // The caller's default cannot write a card: the activity names the model it stopped on and what that model lacks.
        expect(byFeature.card_generation).toMatchObject({ effective: null, pick: { kind: 'inherit' },
            problem: { code: 'PROFILE_INCOMPATIBLE', role: 'primary', missing: ['json'], source: 'user_default' } })
        expect(byFeature.card_generation.problem?.profile_id).toBe(context.preferences.default_profile_id)
        const own = context.models.filter(item => item.scope === 'user')
        expect(own.map(item => item.credential_mode)).toEqual(['user_byok', 'user_byok'])
        expect(own.find(item => item.key_endpoint?.custom)?.key_endpoint?.label).toBe('models.example.com')
        expect(context.models.filter(item => item.scope === 'system').every(item => item.key_endpoint === null)).toBe(true)
        // A model that can run everything has no entry at all.
        expect(Object.keys(context.unfit).length).toBeLessThan(context.models.length)

        const root = parseAiContext(copy(rootWire))
        expect(root.policy?.unserved).toHaveLength(root.activities.filter(item => !item.effective).length)
        expect(root.policy?.unserved[0]).toEqual({ feature: 'card_generation', code: 'PROVIDER_MODEL_UNAVAILABLE', role: 'primary' })
        expect(root.policy?.feature_profiles.novel).toBeDefined()
    })
})

describe('what the parser refuses', () => {
    const cases: [string, (document: Parameters<Parameters<typeof edited>[0]>[0]) => void][] = [
        ['an unknown top-level key', document => { document.debug = true }],
        ['a missing section', document => { delete (document as Wire).unfit }],
        ['a version in another form', document => { document.version = '7' }],
        ['a private field on a model', document => { document.models[0].api_key = 'FAKE_KEY' }],
        ['a model without a name', document => { delete document.models[0].name }],
        ['an app model that takes a key', document => { document.models[0].credential_mode = 'user_byok' }],
        ['the same model twice', document => { document.models.push(copy(document.models[0])) }],
        ['an unknown choice rule', document => { document.activities[0].user_choice = 'everyone' }],
        ['an unknown group', document => { document.activities[0].group = 'misc' }],
        ['an activity with neither a model nor a reason', document => { document.activities[0].problem = null }],
        ['an activity with both', document => { document.activities[0].effective = copy(document.activities[2].effective) }],
        ['an activity running on a model the document does not list', document => {
            (document.activities[2].effective as Wire).profile_id = '99999999-9999-4999-8999-999999999999' }],
        ['a stored choice without a model', document => { document.activities[0].pick = { kind: 'profile' } }],
        ['an inherited choice that names a model', document => {
            document.activities[0].pick = { kind: 'inherit', profile_id: '99999999-9999-4999-8999-999999999999' } }],
        ['the app\'s choice stored with a model', document => {
            document.activities[0].pick = { kind: 'recommended', profile_id: document.models[0].profile_id } }],
        ['the app\'s choice stored for an activity that never follows a default', document => {
            (document.activities.find(item => item.user_choice === 'app_models') as Wire).pick = { kind: 'recommended' } }],
        ['a stored choice for an activity the app assigns', document => {
            const assigned = document.activities.find(item => item.user_choice === 'none') as Wire
            assigned.pick = { kind: 'profile', profile_id: document.models[0].profile_id } }],
        ['a refusal for a model the document does not list', document => {
            document.unfit['99999999-9999-4999-8999-999999999999'] = { novel: { code: 'PROFILE_INCOMPATIBLE' } } }],
        ['a refusal with an unknown capability', document => {
            (Object.values(document.unfit)[0] as Record<string, Wire>).card_generation = { code: 'PROFILE_INCOMPATIBLE', missing: ['telepathy'] } }],
        ['a refusal with extra detail', document => {
            (Object.values(document.unfit)[0] as Record<string, Wire>).card_generation = { code: 'PROFILE_INCOMPATIBLE', message: 'x' } }],
        ['a negative preferences version', document => { (document.preferences as Wire).row_version = -1 }],
        ['a policy that is not an object', document => { document.policy = null }],
    ]
    it.each(cases)('%s', (_name, change) => {
        expect(() => parseAiContext(edited(change))).toThrow(/^Invalid model context: /)
    })

    it.each([null, [], 'ctx', 7])('a document that is %j', value => {
        expect(() => parseAiContext(value)).toThrow('Invalid model context: document.')
    })
})

it('reads an activity set to the app\'s choice: a pick with no model of its own', () => {
    const document = edited(wire => {
        const novel = wire.activities.find(item => item.feature === 'novel') as Wire & { effective: Wire }
        novel.pick = { kind: 'recommended' }
        novel.effective = { ...novel.effective, profile_id: novel.recommended_profile_id, source: 'system_feature' }
    })
    const novel = parseAiContext(document).activities.find(item => item.feature === 'novel')!
    expect(novel.pick).toEqual({ kind: 'recommended' })
    expect(novel.effective).toMatchObject({ profile_id: novel.recommended_profile_id, source: 'system_feature' })
})

it('leaves out an activity this build does not know, wherever the document names it', () => {
    const root = copy(rootWire) as Wire & { activities: Wire[]; unfit: Record<string, Wire>; policy: Wire & { unserved: Wire[]; feature_profiles: Wire } }
    const model = Object.keys(root.unfit)[0]
    root.activities.push({ ...copy(root.activities[0]), feature: 'dream_weaver', name: 'Dream weaver', group: 'someday' })
    root.unfit[model].dream_weaver = { code: 'PROFILE_INCOMPATIBLE' }
    root.policy.feature_profiles.dream_weaver = model
    root.policy.unserved.push({ feature: 'dream_weaver', code: 'PROFILE_INCOMPATIBLE' })
    expect(parseAiContext(root)).toEqual(rootWire)
    // An own key named like a prototype member is data, and unknown data.
    const hostile = JSON.parse(JSON.stringify({ ...rootWire, unfit: {} })
        .replace('"unfit":{}', `"unfit":{"${model}":{"__proto__":{"code":"X"},"constructor":{"code":"X"}}}`))
    expect(Object.keys(hostile.unfit[model])).toEqual(['__proto__', 'constructor'])
    expect(parseAiContext(hostile).unfit[model]).toEqual({})
})

describe('the requests', () => {
    const fetchMock = vi.fn()
    beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); authSession.continueSignedOut(); authSession.authenticate('alice', 'FAKE_APP_TOKEN'); grantFixtureFeatures(true) })
    afterEach(() => { vi.unstubAllGlobals(); authSession.continueSignedOut() })
    const sent = (index = 0) => {
        const [url, config] = fetchMock.mock.calls[index]
        return { url: String(url), method: config.method, cache: config.cache, headers: new Headers(config.headers), body: config.body ? JSON.parse(config.body) : undefined }
    }

    it('reads the context once, then revalidates it with the version it holds', async () => {
        fetchMock.mockResolvedValueOnce(ok(memberWire))
        const first = await apiService.getAiContext()
        expect(first).toEqual(memberWire)
        expect(sent()).toMatchObject({ url: 'https://api.test.invalid/llm/context?selection_version=2', method: 'GET', cache: 'no-store' })
        expect(sent().headers.get('If-None-Match')).toBeNull()
        expect(sent().headers.get('Authorization')).toBe('Bearer FAKE_APP_TOKEN')

        // Unchanged: no body comes back, and the caller keeps the very document it had.
        fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }))
        expect(await apiService.getAiContext(first)).toBe(first)
        expect(sent(1).headers.get('If-None-Match')).toBe(`"${first.version}"`)

        // Changed: the new document replaces it.
        const next = { ...copy(memberWire), version: 'ctx-' + '0'.repeat(32) }
        fetchMock.mockResolvedValueOnce(ok(next))
        expect((await apiService.getAiContext(first)).version).toBe(next.version)
    })

    it('does not take a 304 it did not ask for, or a malformed document, as an answer', async () => {
        fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }))
        await expect(apiService.getAiContext()).rejects.toMatchObject({ status: 304 })
        fetchMock.mockResolvedValueOnce(ok({ ...copy(memberWire), secret: 'FAKE' }))
        await expect(apiService.getAiContext()).rejects.toThrow('Invalid model context: document.')
    })

    it('stores a choice per activity, for several at once, and as the default, each answered with the new context', async () => {
        const model = memberWire.models[0].profile_id
        fetchMock.mockImplementation(async () => ok(memberWire))

        expect(await apiService.pickAiModel('novel', model)).toEqual(memberWire)
        expect(sent(0)).toMatchObject({ url: 'https://api.test.invalid/user/llm/preferences/features/novel?selection_version=2', method: 'PUT', cache: 'no-store', body: { profile_id: model } })
        // No document version: a choice is one row.
        expect(sent(0).headers.get('If-Match')).toBeNull()

        await apiService.pickAiModel('novel', null)
        expect(sent(1)).toMatchObject({ url: 'https://api.test.invalid/user/llm/preferences/features/novel?selection_version=2', method: 'DELETE' })
        expect(sent(1).body).toBeUndefined(); expect(sent(1).headers.get('If-Match')).toBeNull()

        await apiService.pickAiModelFor(['chat_adventure', 'chat_character', 'chat_group'], model)
        expect(sent(2)).toMatchObject({ url: 'https://api.test.invalid/user/llm/preferences/features?selection_version=2', method: 'PUT',
            body: { features: ['chat_adventure', 'chat_character', 'chat_group'], profile_id: model } })
        await apiService.pickAiModelFor(['novel'], null)
        expect(sent(3).body).toEqual({ features: ['novel'], profile_id: null })

        await apiService.pickAiDefault(model)
        expect(sent(4)).toMatchObject({ url: 'https://api.test.invalid/user/llm/preferences/default?selection_version=2', method: 'PUT', body: { profile_id: model } })
        await apiService.pickAiDefault(null)
        expect(sent(5).body).toEqual({ profile_id: null })
    })

    it('sets activities to the app\'s choice with one write that names no model', async () => {
        fetchMock.mockImplementation(async () => ok(memberWire))

        expect(await apiService.pickAiRecommended(['novel'])).toEqual(memberWire)
        expect(sent(0)).toMatchObject({ url: 'https://api.test.invalid/user/llm/preferences/features/novel?selection_version=2', method: 'PUT', cache: 'no-store' })
        expect(sent(0).body).toEqual({ choice: 'recommended' })
        expect(sent(0).headers.get('If-Match')).toBeNull()

        await apiService.pickAiRecommended(['chat_adventure', 'chat_character'])
        expect(sent(1)).toMatchObject({ url: 'https://api.test.invalid/user/llm/preferences/features?selection_version=2', method: 'PUT' })
        expect(sent(1).body).toEqual({ features: ['chat_adventure', 'chat_character'], choice: 'recommended' })
        expect(fetchMock).toHaveBeenCalledTimes(2)

        // An activity that is switched off sends nothing, alone or among others.
        grantFixtureFeatures(false)
        fetchMock.mockClear()
        await expect(apiService.pickAiRecommended(['novel'])).rejects.toThrow()
        await expect(apiService.pickAiRecommended(['chat_group', 'novel'])).rejects.toThrow()
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('surfaces a refused choice with the server code and sends nothing for an activity that is switched off', async () => {
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail: { code: 'PROFILE_INCOMPATIBLE', feature: 'novel', role: 'primary' } }), { status: 422 }))
        await expect(apiService.pickAiModel('novel', memberWire.models[0].profile_id)).rejects.toMatchObject({ status: 422, code: 'PROFILE_INCOMPATIBLE' })
        grantFixtureFeatures(false)
        fetchMock.mockClear()
        await expect(apiService.pickAiModel('novel', null)).rejects.toThrow()
        await expect(apiService.pickAiModelFor(['chat_group', 'novel'], null)).rejects.toThrow()
        expect(fetchMock).not.toHaveBeenCalled()
    })
})
