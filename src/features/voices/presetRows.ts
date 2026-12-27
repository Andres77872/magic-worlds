/**
 * Saved-voice helpers for Voice Studio (R1-FE-02, 09 §1.3, EP-4): what a saved
 * voice offers, how the editor is seeded from it, which badges its card shows
 * and what its preview auditions. One of the account's own is edited in place;
 * a recommended one (the app's, `is_global`) is copied.
 *
 * What a preview plays (its language, and whether it is the voice's free
 * sample) is `previewPlan`'s, for every screen.
 */
import { STORED_FISH_MODEL } from '@/shared/voice/speechAdapters'
import type { TFunction } from 'i18next'
import type { CatalogVoice, VoiceBadgeKey, VoiceEmotion, VoicePreset, VoiceSettingsV2 } from '@/shared'
import { isEffectiveVoice } from '@/shared/voice'
import { catalogBadges, speaksLanguage } from './catalogBadges'
import type { PreviewVoice } from './previewPlan'

export type PresetEditorMode = 'create' | 'edit' | 'duplicate'

/** What the editor starts from. */
export interface PresetEditorSeed {
    name: string
    description: string
    voiceKey: string | null
    voiceName: string | null
    settings: VoiceSettingsV2 | null
    emotion: VoiceEmotion | null
}

export const EMPTY_SEED: PresetEditorSeed = {
    name: '',
    description: '',
    voiceKey: null,
    voiceName: null,
    settings: null,
    emotion: null,
}

/** The seven emotions a V2 recipe can carry, in menu order (after "None"). */
export const VOICE_EMOTIONS: readonly VoiceEmotion[] = ['calm', 'happy', 'sad', 'angry', 'fearful', 'disgusted', 'surprised']

const EMOTIONS: ReadonlySet<string> = new Set(VOICE_EMOTIONS)

export function isVoiceEmotion(value: unknown): value is VoiceEmotion {
    return typeof value === 'string' && EMOTIONS.has(value)
}

/** Emotion copy, shared with the admin console (the same seven values). */
export function emotionLabel(emotion: VoiceEmotion, t: TFunction): string {
    return t(`admin.voices.emotion.${emotion}`)
}

/** The editor mode a row's main action opens: a user row is edited, a global row duplicated. */
export function editorModeFor(row: VoicePreset): PresetEditorMode {
    return row.is_global ? 'duplicate' : 'edit'
}

/** The editor's starting values. Duplicates are renamed "{{name}} (copy)". */
export function editorSeed(mode: PresetEditorMode, row: VoicePreset | null, t: TFunction): PresetEditorSeed {
    if (!row || mode === 'create') return EMPTY_SEED
    const name = mode === 'duplicate' ? t('voices.studio.v2.duplicateName', { name: row.name }) : row.name
    return {
        name,
        description: row.description ?? '',
        voiceKey: row.voice_key ?? null,
        voiceName: row.voice_name ?? null,
        settings: row.settings ?? null,
        emotion: isVoiceEmotion(row.emotion) ? row.emotion : null,
    }
}

/** What the catalog says of a voice in use (05 §7.7 Studio column): leaving, retired, needs re-selection, locked. */
export function catalogStateBadges(item: CatalogVoice): VoiceBadgeKey[] {
    const badges: VoiceBadgeKey[] = []
    if (item.status === 'deprecating' || item.disable_at) badges.push('leaving')
    if (item.status === 'removed') badges.push('retired')
    if (item.status === 'blocked' || item.status === 'hidden') badges.push('needs_reselect')
    if (item.locked) badges.push('locked')
    return badges
}

/**
 * A card's badges: the projection's own (when the BFF sent one), then what the
 * catalog lookup says of the voice (leaving with its date, retired, needs
 * re-selection, locked), then `not_tested_language` when the preset's language
 * has no accepted row for the voice (05 §5.5, §7.7; derived here because the
 * BFF does not emit it).
 */
export function presetRowBadges(row: VoicePreset, item: CatalogVoice | null | undefined, language: string | null = null): VoiceBadgeKey[] {
    const badges: VoiceBadgeKey[] = []
    const projection = row.effective_voice
    if (isEffectiveVoice(projection)) badges.push(...projection.badges)
    if (item) {
        badges.push(...catalogStateBadges(item))
        if (!speaksLanguage(item, language)) badges.push('not_tested_language')
    }
    return [...new Set(badges)]
}

/** The preset editor's base-voice badges: the current-row catalog badges plus its state (05 §7.7). */
export function baseVoiceBadges(item: CatalogVoice, language: string | null = null): VoiceBadgeKey[] {
    return [...new Set([...catalogBadges(item, { isCurrent: true, language }), ...catalogStateBadges(item)])]
}

/**
 * The language a saved voice is checked against for `not_tested_language`: its
 * own `language_code` when stored, else the account's preferred language (05 §5.5).
 */
export function presetLanguage(row: VoicePreset | null | undefined, preferredLanguage: string | null): string | null {
    return (row?.language_code ?? '').trim() || preferredLanguage || null
}

/** What a saved voice's preview auditions (`previewPlan`'s recipe): its provider, model, settings, emotion and direction. */
export function savedVoicePreview(row: VoicePreset): PreviewVoice {
    return row.provider === 'fish_audio'
        ? { provider: 'fish_audio', modelId: row.model_id ?? STORED_FISH_MODEL, settings: null, emotion: row.emotion ?? null, performance: row.performance ?? null }
        : { provider: 'elevenlabs', settings: row.settings ?? null, emotion: row.emotion ?? null }
}

/**
 * The editor drawer's title (05 §10 Modals: it states the saved voice's name):
 * the edited or copied one's name; a new one has none yet.
 */
export function editorTitle(mode: PresetEditorMode, row: VoicePreset | null, t: TFunction): string {
    const name = row?.name?.trim()
    if (!name || mode === 'create') return t('voices.editor.newTitle')
    if (mode === 'duplicate') return t('voices.studio.v2.duplicateTitle', { name })
    return t('voices.studio.v2.editTitle', { name })
}

function sameSettings(a: VoiceSettingsV2 | null, b: VoiceSettingsV2 | null): boolean {
    const left = (a ?? {}) as Record<string, unknown>
    const right = (b ?? {}) as Record<string, unknown>
    if ((a === null) !== (b === null)) return false
    const keys = new Set([...Object.keys(left), ...Object.keys(right)])
    return [...keys].every((key) => left[key] === right[key])
}

/**
 * The draft differs from what the editor opened with (05 §10 Modals: closing
 * then asks first). Only what a save writes counts: name, description, voice,
 * settings and emotion; the preview text and language do not.
 */
export function draftChanged(seed: PresetEditorSeed, draft: Omit<PresetEditorSeed, 'voiceName'>): boolean {
    return seed.name !== draft.name
        || seed.description !== draft.description
        || seed.voiceKey !== draft.voiceKey
        || seed.emotion !== draft.emotion
        || !sameSettings(seed.settings, draft.settings)
}

/** A catalog accent as an i18n key (`voices.recipe.accent.<slug>`), or null for none. */
export function accentKey(accent: string | null | undefined): string | null {
    const slug = (accent ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    return slug ? `voices.recipe.accent.${slug}` : null
}

/** The voice's accent: its own, else the accent of its primary-language row. */
export function catalogAccent(item: CatalogVoice): string | null {
    return item.accent || item.languages.find((entry) => entry.language === item.primary_language)?.accent || null
}
