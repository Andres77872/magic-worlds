/**
 * What a voice preview plays, decided in one place for every screen.
 *
 * Before this module the studio and the picker each chose the preview
 * language by their own rule, and there were two rules for which sample to
 * play, so the same saved voice could sound different on two screens.
 *
 * Two questions, two functions:
 *
 * - `voiceSample`: the sample a row's play button plays. Within the chosen
 *   model, prefer the wanted language, then the primary, then the first it has.
 * - `previewPlan`: what "preview these settings" does. The language of the
 *   line that is read, and whether the server answers with the voice's own
 *   sample (free) or renders the line with the settings (counted against the
 *   day's previews, and past the free ones 1 credit).
 */
import { DEFAULT_FISH_MODEL, STORED_FISH_MODEL } from '@/shared/voice/speechAdapters'
import type { CatalogVoice, FishSpeechModel, VoiceEmotion, VoicePerformance, VoiceProvider, VoiceSettingsV2 } from '@/shared'
import { normalizeLanguage } from '@/app/i18n/languages'
import { acceptedLanguages } from './catalogBadges'
import { baseLanguageCode } from './languageCode'
import { previewLanguage } from './previewTexts'

export interface VoiceSampleChoice {
    url: string
    /** The language the sample was recorded in. */
    language: string
}

type CatalogLanguage = CatalogVoice['languages'][number]

function sampleOf(entry: CatalogLanguage, model?: FishSpeechModel): VoiceSampleChoice | null {
    const matchesDefault = !model || (entry.sample_model_id ?? STORED_FISH_MODEL) === model
    const url = (model && entry.sample_urls_by_model?.[model]) || (matchesDefault && entry.sample_url)
    return url ? { url, language: entry.language } : null
}

/** The sample a row's play button plays: in `language`, else in the voice's primary language, else its first. */
export function voiceSample(voice: CatalogVoice | null | undefined, language?: string | null, model?: FishSpeechModel): VoiceSampleChoice | null {
    if (!voice) return null
    const samples = voice.languages.map(entry => sampleOf(entry, model)).filter(sample => sample !== null)
    const wanted = baseLanguageCode(language)
    const primary = baseLanguageCode(voice.primary_language)
    return (wanted ? samples.find(entry => baseLanguageCode(entry.language) === wanted) : undefined)
        ?? samples.find(entry => baseLanguageCode(entry.language) === primary)
        ?? samples[0] ?? null
}

/**
 * The sample the server answers an untuned preview with (its "default settings" shortcut): the preview language's
 * sample, else the primary language's. Unlike `voiceSample` there is no "first one" fallback: for any other language
 * the server renders the line.
 */
function untunedSample(voice: CatalogVoice | null | undefined, language: string, model?: FishSpeechModel): VoiceSampleChoice | null {
    if (!voice) return null
    for (const code of [baseLanguageCode(language), baseLanguageCode(voice.primary_language)]) {
        if (!code) continue
        for (const entry of voice.languages) {
            if (baseLanguageCode(entry.language) !== code) continue
            const sample = sampleOf(entry, model)
            if (sample) return sample
        }
    }
    return null
}

/** The settings being auditioned. */
export interface PreviewVoice {
    provider?: VoiceProvider
    modelId?: FishSpeechModel | null
    settings?: VoiceSettingsV2 | null
    emotion?: VoiceEmotion | null
    performance?: VoicePerformance | null
}

/**
 * No emotion and no stored setting: the voice as the catalog has it (`settings: {}` and `null` alike, as the server
 * reads both as the defaults).
 */
export function isUntuned(settings: VoiceSettingsV2 | null | undefined, emotion: VoiceEmotion | null | undefined): boolean {
    return !emotion && !Object.values(settings ?? {}).some(value => typeof value === 'number' && Number.isFinite(value))
}

/** The voice's accepted languages that have preview lines, in its own order. */
export function previewLanguages(voice: CatalogVoice | null | undefined): string[] {
    if (!voice) return []
    const codes = acceptedLanguages(voice).map(code => normalizeLanguage(code)).filter((code): code is NonNullable<typeof code> => code !== null)
    return [...new Set<string>(codes)]
}

export interface PreviewPlanInput {
    voice: CatalogVoice | null | undefined
    recipe?: PreviewVoice | null
    /**
     * The languages asked for, most specific first: a language the person chose for this preview, the language of
     * the card or story the voice is for, the saved voice's own.
     */
    wanted?: readonly (string | null | undefined)[]
    /** The account's language. */
    preferred?: string | null
    /** The languages that can be offered at all (a model's own); default: every language the voice previews in. */
    offered?: readonly string[]
    /** When nothing else is known: the interface language. */
    fallback: string
}

export interface PreviewPlan {
    /** The language of the line that is read, and of the request. */
    language: string
    /** The voice's own sample when the server answers with it instead of rendering; null for a render. */
    sample: VoiceSampleChoice | null
    /** A free play: the sample, never counted. */
    free: boolean
}

/**
 * The plan for one preview. The language is the first of `wanted`, then the voice's primary language, then the
 * account's, that the voice has an accepted row for; a voice that speaks none of them previews in its first
 * accepted language. Before the catalog entry is known, the same order without the check.
 */
export function previewPlan({ voice, recipe = null, wanted = [], preferred = null, offered, fallback }: PreviewPlanInput): PreviewPlan {
    const candidates = [...wanted, voice?.primary_language, preferred]
        .map(code => baseLanguageCode(code))
        .filter((code): code is string => code !== null)
    let language: string
    if (!voice) {
        language = previewLanguage(candidates[0] ?? fallback)
    } else {
        const accepted = offered ?? previewLanguages(voice)
        language = previewLanguage(candidates.find(code => accepted.includes(code)) ?? accepted[0] ?? candidates[0] ?? fallback)
    }
    // A free sample must match the exact voice, language and Fish model being auditioned.
    const model = recipe?.provider === 'fish_audio' ? recipe.modelId ?? DEFAULT_FISH_MODEL : undefined
    const sample = !recipe?.performance && isUntuned(recipe?.settings, recipe?.emotion)
        ? untunedSample(voice, language, model) : null
    return { language, sample, free: sample !== null }
}
