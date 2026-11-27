/**
 * Story-only fakes for the R1 voice UI (never imported by the application).
 *
 *     beforeEach: (context) => installVoiceStoryApi(context.parameters.voiceApi)
 *
 * Every `apiService` method is shadowed by a local fake for the story's
 * lifetime: the voice reads answer from the shared fixtures, writes echo the
 * draft back, audio renders reject (Storybook plays no audio), and any other
 * call rejects, so a voice story never reaches an API. The returned function
 * restores the singleton.
 *
 * The shared voice data (`voiceStore`) reads only for a signed-in account, and
 * keeps what it read per account: each story signs a fresh story reader in, so
 * it reads its own fakes, and signs it out again on the way out.
 */
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import type {
    CatalogPage,
    CatalogQuery,
    CatalogVoice,
    PreviewTextItem,
    UserPreferences,
    UserPreferencesUpdate,
    VoiceCapabilities,
    VoiceContextQuery,
    VoicePreset,
    VoicePresetV2Write,
    VoicePreviewAllowance,
} from '@/shared'
import { CAPABILITIES_EL_PLUS, CATALOG_PAGE, PRESET_V2_USER, voiceContext } from '../fixtures'
import { STORY_USER_HASH } from './VoiceStoryProviders'

export interface VoiceStoryApiOptions {
    /** `'fail'`: the voice context carries no capabilities (the settings show their read-only state). */
    capabilities?: VoiceCapabilities | 'fail'
    /** `'fail'`: `GET /voices/context` fails; `'loading'`: it never answers. */
    context?: 'fail' | 'loading'
    /** The previews left that the voice context carries. */
    allowance?: VoicePreviewAllowance | null
    presets?: VoicePreset[]
    /** `'unavailable'`: the catalog answers 404; `'loading'`: it never answers. */
    catalog?: CatalogVoice[] | 'unavailable' | 'loading'
    /** Page size of the fake catalog, to show "Load more". */
    catalogPageSize?: number
    /**
     * `GET /user/me`'s membership (usage fields, `limits.voice_preview`): the preview
     * allowance, the credit label and the Studio usage strip. Unset, the read fails.
     */
    membership?: Record<string, unknown>
}

const STORY_PREVIEW_TEXTS: { items: PreviewTextItem[] } = {
    items: [
        { text_id: 'narration', kind: 'narration', text: 'The lanterns along the harbour flickered as the tide came in.' },
        { text_id: 'dialogue', kind: 'dialogue', text: '"Keep your voice down. The ferryman listens to everything."' },
        { text_id: 'thought', kind: 'thought', text: 'One more crossing, and the promise would finally be kept.' },
    ],
}

class StoryApiError extends Error {
    readonly status: number

    constructor(message: string, status: number) {
        super(message)
        this.status = status
    }
}

const never = () => new Promise<never>(() => {})

function storyCatalogPage(catalog: CatalogVoice[], filters: CatalogQuery, cursor: string | null | undefined, pageSize: number): CatalogPage {
    const q = (filters.q ?? '').trim().toLowerCase()
    const matches = catalog.filter((item) => (!q || item.display_name.toLowerCase().includes(q) || (item.description ?? '').toLowerCase().includes(q))
        && (!filters.provider || (item.provider ?? 'elevenlabs') === filters.provider)
        && (!filters.gender || item.gender === filters.gender)
        && (!filters.age || item.age === filters.age)
        && (filters.tags ?? []).every((tag) => item.tags.includes(tag)))
    const start = Number(cursor ?? 0) || 0
    const end = start + pageSize
    return { items: matches.slice(start, end), next_cursor: end < matches.length ? String(end) : null }
}

export function installVoiceStoryApi(options: VoiceStoryApiOptions = {}): () => void {
    const capabilities = options.capabilities ?? CAPABILITIES_EL_PLUS
    const catalog = options.catalog ?? CATALOG_PAGE
    const catalogItems = Array.isArray(catalog) ? catalog : []
    const pageSize = options.catalogPageSize ?? 24
    let presets = [...(options.presets ?? [])]
    let preferences: UserPreferences = {
        preferred_language: 'en',
        has_preference: true,
    }
    // A fresh reader each story: the voice data it held for the last story is not this one's.
    authSession.continueSignedOut()
    authSession.authenticate(STORY_USER_HASH, `story.${btoa(JSON.stringify({ project_hash: 'storybook' }))}.token`)
    const service = apiService as unknown as Record<string, unknown>
    const saved = new Map<string, PropertyDescriptor | undefined>()
    for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(apiService))) {
        if (key === 'constructor' || typeof service[key] !== 'function') continue
        saved.set(key, Object.getOwnPropertyDescriptor(apiService, key))
        Object.defineProperty(apiService, key, {
            configurable: true,
            writable: true,
            value: async () => { throw new StoryApiError(`The voice story has no fake for ${key}.`, 0) },
        })
    }
    const write = (body: VoicePresetV2Write, presetId: string): VoicePreset => ({
        ...PRESET_V2_USER,
        ...body,
        ...(body.provider === 'fish_audio' ? { schema_version: 3 as const, provider: 'fish_audio' as const, settings: null } : { schema_version: 2 as const, provider: 'elevenlabs' as const }),
        preset_id: presetId,
        voice_name: catalogItems.find((item) => item.voice_key === body.voice_key)?.display_name ?? PRESET_V2_USER.voice_name,
        is_global: false,
    })
    Object.assign(service, {
        withWorkspace: () => apiService,
        getVoiceContext: async (_held?: unknown, query: VoiceContextQuery = {}) => {
            if (options.context === 'loading') return never()
            if (options.context === 'fail') throw new StoryApiError('The voice context is not available.', 503)
            return voiceContext({
                capabilities: capabilities === 'fail' ? null : capabilities,
                saved: presets,
                catalog: catalogItems,
                voices: catalogItems.filter((item) => (query.keys ?? []).includes(item.voice_key)),
                previewTexts: { en: STORY_PREVIEW_TEXTS.items },
                allowance: options.allowance ?? null,
                preferredLanguage: preferences.preferred_language ?? null,
            })
        },
        getVoiceCapabilities: async () => {
            if (capabilities === 'fail') throw new StoryApiError('Voice capabilities are not available.', 404)
            return capabilities
        },
        listVoiceCatalog: (filters: CatalogQuery = {}, cursor?: string | null) => {
            if (catalog === 'loading') return never()
            if (catalog === 'unavailable') return Promise.reject(new StoryApiError('The voice catalog is not available.', 404))
            return Promise.resolve(storyCatalogPage(catalog, filters, cursor, pageSize))
        },
        createVoicePreset: async (body: VoicePresetV2Write) => {
            const row = write(body, `story-${presets.length + 1}`)
            presets = [row, ...presets]
            return row
        },
        updateVoicePreset: async (presetId: string, body: VoicePresetV2Write) => {
            const row = write(body, presetId)
            presets = presets.map((item) => (item.preset_id === presetId ? row : item))
            return row
        },
        deleteVoicePreset: async (presetId: string) => {
            presets = presets.filter((row) => row.preset_id !== presetId)
        },
        getUserProfile: async () => {
            if (!options.membership) throw new StoryApiError('The voice story has no profile.', 0)
            return { membership: options.membership }
        },
        getUserPreferences: async () => preferences,
        updateUserPreferences: async (body: UserPreferencesUpdate) => {
            preferences = { ...preferences, ...body }
            return preferences
        },
        previewVoice: async () => { throw new StoryApiError('Previews are not rendered in Storybook.', 503) },
        fetchProtectedMediaBlob: async () => { throw new StoryApiError('Samples are not played in Storybook.', 503) },
    })
    return () => {
        authSession.continueSignedOut()
        for (const [key, descriptor] of saved) {
            if (descriptor) Object.defineProperty(apiService, key, descriptor)
            else delete service[key]
        }
    }
}
