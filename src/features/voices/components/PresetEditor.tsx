/**
 * The saved-voice editor (R1-FE-02, D12, D13, D18; 05 §5, 09 §4): a voice and
 * the settings it is saved with.
 *
 * - Name (required, at most 255: the column's size) and description.
 * - Base voice: chosen in the one voice list (`VoiceList`, its catalog side,
 *   remembered as `editor`). Its language is shown read-only (no language
 *   select, D13; AC-E4): "Primary language: {language} · {accent}" with labels
 *   (an accent without a label is left out), the language-scope note and the
 *   story-language note. Its badges add `not_tested_language` when the saved
 *   voice's language (its `language_code`, else the preferred language) has
 *   no accepted row (05 §5.5), and the 05 §7.8 owner prompts: "Switch to
 *   {replacement}" swaps the draft's voice and keeps its settings and emotion;
 *   "Choose a voice" / "Pick another" open the list.
 * - Settings: stability and similarity from the preview surface, and an
 *   emotion (hidden where the surface has none). "Use voice defaults" stores
 *   no settings. A stored value outside the write ranges is shown clamped and
 *   flagged with what the save stores (AC-E2); only the save clamps it. While
 *   the capabilities are still being read, the controls show a placeholder.
 * - Preview: what it plays is the preview plan (`previewPlan`), the rule every
 *   screen uses. With no settings and no emotion the ▶ plays the voice's free
 *   sample; otherwise, or when the voice has none, a metered render. Language
 *   chips offer the voice's other accepted languages; the default is the saved
 *   voice's `language_code`, then the voice's primary language, then the
 *   preferred language (05 §5.5, D17). Past the free renders (AC-P5, 05 §6.3)
 *   the button reads "Preview voice · 1 credit"; the page's one confirmation
 *   asks once a session. The fixed text carries its language (`lang`, 05 §10).
 * - The preview goes through the page's controller (key `editor`): one clip on
 *   the page at a time, one credit dialog. A change after a preview keeps the
 *   clip where it is and says it was made before the change ("changed — play
 *   again"); nothing is removed and added back.
 * - Save sends the V2 body (EP-3): create and copy POST; edit PUTs to the
 *   saved voice's own `preset_id`. Every write marks the shared voice data
 *   stale (`voiceStore.invalidate()`), so every list shows it. A refused write
 *   (`voice_not_eligible`, `voice_plan_locked`, …) shows inline and keeps the
 *   draft; one refusing the voice itself also shows at the base-voice field,
 *   wired to it with `aria-describedby`, until another voice is chosen (AC-E6,
 *   05 §7.4; `voiceFieldErrorKey`, as in the character editor).
 * - Preview errors carry their 05 §6.4 action: "Not enough credits" links to
 *   the membership page (in a new tab, so the draft survives); a 409
 *   `voice_unavailable` offers "Pick another voice", which opens the list.
 * - The drawer title names the saved voice, and closing it (Cancel, ×, Escape,
 *   the scrim) with unsaved changes asks before discarding them (05 §10 Modals).
 */
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AudioLines, Headphones, Loader2, PenLine, Play, SlidersHorizontal, Square, WandSparkles } from 'lucide-react'
import { apiService } from '@/infrastructure/api'
import type {
    CatalogVoice,
    PreviewTextId,
    StoredCharacterVoice,
    VoiceCapabilities,
    VoiceEmotion,
    VoicePreset,
    VoicePresetV2Write,
    VoiceSettingsV2,
    VoicePerformance,
    FishSpeechModel,
} from '@/shared'
import { surfaceCapabilitiesFor } from '@/shared/voice'
import { useVoiceContext, voiceStore } from '@/shared/voice/voiceStore'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { Avatar, Button, Callout, Chip, Drawer, Field, Icon, Input, SectionHeader, Select, Textarea, type SelectOption } from '@/ui/primitives'
import {
    accentKey,
    baseVoiceBadges,
    catalogAccent,
    draftChanged,
    editorTitle,
    emotionLabel,
    editorSeed,
    EMPTY_SEED,
    isVoiceEmotion,
    presetLanguage,
    VOICE_EMOTIONS,
    type PresetEditorSeed,
    type PresetEditorMode,
} from '../presetRows'
import { EnsurePreviewController } from '../PreviewControllerProvider'
import { playSignature } from '../previewControllerContext'
import { previewLanguages as voicePreviewLanguages, previewPlan } from '../previewPlan'
import { previewLanguage, previewTextSet } from '../previewTexts'
import { normalizeSettingsForWrite } from '../voiceSettings'
import { usePreview } from '../usePreview'
import type { VoicePreviewInput } from '../useVoicePreview'
import { voiceFromCatalog } from '../voiceFromCatalog'
import { voiceFieldErrorKey } from '../voiceFieldError'
import { voiceWriteErrorMessage } from '../voiceWriteError'
import { PreviewAllowanceHint, PreviewProblemNotice } from './PreviewAllowanceHint'
import { PreviewTextChooser } from './PreviewTextChooser'
import { PreviewTranscript, PreviewPlayer } from './PreviewPlayer'
import { VoiceSettingsControls } from './VoiceSettingsControls'
import { VoiceBadges, languageLabel } from './VoiceBadges'
import { VoiceList } from './VoiceList'
import { VoiceOwnerPrompts, type VoiceReplacement } from './VoiceOwnerPrompts'
import { VoicePerformancePanel } from './VoicePerformancePanel'

/** The `voice_presets.name` column holds 255 characters; the server refuses a longer name. */
export const PRESET_NAME_LIMIT = 255
/** The server's bound on a saved voice's description (`voice_presets.description`). */
export const PRESET_DESCRIPTION_LIMIT = 2_000

/** The page's controller key of the editor's preview. */
export const EDITOR_PREVIEW_KEY = 'editor'

export interface PresetEditorToast {
    tone: 'success' | 'error'
    title: string
    message?: string
}

interface PresetEditorProps {
    open: boolean
    mode: PresetEditorMode
    /** The edited or copied saved voice; null for a new one. */
    source: VoicePreset | null
    /** A voice chosen in the catalog starts a new saved voice on it. */
    initialVoice?: CatalogVoice
    capabilities: VoiceCapabilities | null
    /** The capabilities are still being read: the settings show a placeholder instead of their read-only form. */
    capabilitiesLoading?: boolean
    /** Re-read the capabilities when they failed (the settings show read-only). */
    onRetryCapabilities?: () => void
    /** Open on the voice list (a "Choose a voice" / "Pick another" prompt on the Studio card). */
    pickVoiceOnOpen?: boolean
    /** The signed-in account: the one-time credit confirmation is remembered per account (05 §6.3). */
    userHash?: string | null
    onClose: () => void
    onSaved: (row: VoicePreset | null) => void
    notify: (toast: PresetEditorToast) => void
}

/** The write controls: the preview surface's ranges. */
function writeControls(capabilities: VoiceCapabilities | null) {
    return surfaceCapabilitiesFor(capabilities, 'preview', 'standard')?.controls ?? []
}

const EMOTION_NONE = ''

function ControlsPlaceholder() {
    return (
        <div aria-hidden="true" className="flex flex-col gap-4" data-testid="recipe-controls-loading">
            {[0, 1].map((index) => (
                <div key={index} className="flex flex-col gap-2">
                    <span className="h-4 w-1/4 rounded-sm bg-ink-600" />
                    <span className="h-2 w-full rounded-full bg-ink-600" />
                </div>
            ))}
        </div>
    )
}

export function PresetEditor(props: PresetEditorProps) {
    return (
        <EnsurePreviewController enabled={props.open} userHash={props.userHash ?? null}>
            <SavedVoiceEditor {...props} />
        </EnsurePreviewController>
    )
}

function SavedVoiceEditor({ open, mode, source, initialVoice, capabilities, capabilitiesLoading = false, onRetryCapabilities, pickVoiceOnOpen = false, userHash = null, onClose, onSaved, notify }: PresetEditorProps) {
    const { t, i18n } = useTranslation()
    const [name, setName] = useState('')
    const [description, setDescription] = useState('')
    const [voiceKey, setVoiceKey] = useState<string | null>(null)
    const [voiceName, setVoiceName] = useState<string | null>(null)
    const [picked, setPicked] = useState<CatalogVoice | null>(null)
    const [settings, setSettings] = useState<VoiceSettingsV2 | null>(null)
    const providerDrafts = useRef<Partial<Record<'elevenlabs' | 'fish_audio', VoiceSettingsV2 | null>>>({})
    const [emotion, setEmotion] = useState<VoiceEmotion | null>(null)
    const [performance, setPerformance] = useState<VoicePerformance | null>(null)
    const [modelId, setModelId] = useState<FishSpeechModel>('drama-3')
    const [textId, setTextId] = useState<PreviewTextId>('narration')
    /** A preview language chip the person chose; null follows the default (05 §5.5). */
    const [chosenLanguage, setChosenLanguage] = useState<string | null>(null)
    // Open on the list only without a voice (or when asked): the list reads the catalog as it mounts.
    const [pickerOpen, setPickerOpen] = useState(() => pickVoiceOnOpen || (!initialVoice && !editorSeed(mode, source, t).voiceKey))
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    /** A save refused for the voice itself (05 §7.4): the copy key and the voice it refused. */
    const [voiceFieldError, setVoiceFieldError] = useState<{ key: string; voiceKey: string | null } | null>(null)
    const voiceFieldErrorId = useId()
    const baseVoiceRef = useRef<HTMLElement>(null)
    /** What the drawer opened with: closing with other values asks first (05 §10). */
    const [seed, setSeed] = useState<PresetEditorSeed>(EMPTY_SEED)
    const [confirmDiscard, setConfirmDiscard] = useState(false)

    const preview = usePreview(EDITOR_PREVIEW_KEY)
    const resetPreview = preview.reset

    // Re-seed the form each time the drawer opens (a prop → state sync on open).
    useEffect(() => {
        /* eslint-disable react-hooks/set-state-in-effect */
        resetPreview()
        setConfirmDiscard(false)
        if (!open) return
        const selected = mode === 'create' ? initialVoice : undefined
        const next = selected ? { ...editorSeed(mode, source, t), name: selected.display_name,
            voiceKey: selected.voice_key, voiceName: selected.display_name } : editorSeed(mode, source, t)
        setSeed(next)
        setName(next.name)
        setDescription(next.description)
        setVoiceKey(next.voiceKey)
        setVoiceName(next.voiceName)
        providerDrafts.current = {}
        setPicked(selected ?? null)
        setSettings(next.settings)
        setEmotion(next.emotion)
        setPerformance(source?.provider === 'fish_audio' ? source.performance ?? null : null)
        setModelId(source?.provider === 'fish_audio' ? source.model_id ?? 'drama-3' : selected?.provider === 'fish_audio' && !selected.languages.some(entry => entry.model_ids?.includes('drama-3')) ? 's2.1-pro' : 'drama-3')
        setPickerOpen(!next.voiceKey || pickVoiceOnOpen)
        setTextId('narration')
        setChosenLanguage(null)
        setError(null)
        setVoiceFieldError(null)
        /* eslint-enable react-hooks/set-state-in-effect */
        // Seeded on open only; a later read of the capabilities or the context never resets the draft.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, mode, source, initialVoice, t])

    // The shared voice data: the voice's catalog entry, the preview lines and the account's language.
    const voiceData = useVoiceContext({ enabled: open, keys: [voiceKey] })
    const item = voiceKey ? (picked?.voice_key === voiceKey ? picked : voiceData.voice(voiceKey)) : null

    const provider = item ? (item.provider ?? 'elevenlabs') : source?.provider ?? 'elevenlabs'
    const fish = provider === 'fish_audio'
    const models = (capabilities?.providers?.find(entry => entry.provider === provider)?.models ?? [])
        .filter(entry => !fish || !item || item.languages.some(language => language.model_ids?.includes(entry.model_id)))
    const model = models.find(entry => entry.model_id === (fish ? modelId : 'eleven_v4'))
    const surface = surfaceCapabilitiesFor(capabilities, 'preview', 'standard', provider)
    const controls = fish ? [] : writeControls(capabilities)
    const recipeAvailable = provider === 'elevenlabs' || (Boolean(model) && surface?.healthy === true && (!settings || Object.keys(settings).length === 0))
    const emotionVisible = fish ? surface?.healthy === true && surface.supports_emotion : surface ? surface.supports_emotion : true

    const preferredLanguage = voiceData.context?.preferredLanguage ?? null
    const appLanguage = previewLanguage(i18n.resolvedLanguage ?? i18n.language)
    // Chips offer the voice's accepted languages only (on a Fish voice, the ones its model speaks).
    const languages = voicePreviewLanguages(item).filter(language => !fish || item?.languages.some(entry => entry.language === language && entry.model_ids?.includes(modelId)))
    const plan = previewPlan({
        voice: item,
        recipe: { provider, modelId: fish ? modelId : null, settings: fish ? null : settings, emotion, performance: fish ? performance : null },
        wanted: [chosenLanguage, source?.language_code],
        preferred: preferredLanguage,
        offered: languages,
        fallback: appLanguage,
    })
    const texts = previewTextSet(voiceData.context?.previewTexts, plan.language)
    const language = texts.language
    const checkedLanguage = source ? presetLanguage(source, preferredLanguage) : language
    const fixedText = texts.texts[textId]
    const previewInput: Omit<VoicePreviewInput, 'key'> | null = voiceKey ? {
        provider,
        ...(fish ? { modelId } : {}),
        ...(fish && performance ? { performance } : {}),
        voiceKey,
        settings: fish ? null : normalizeSettingsForWrite(settings, controls),
        emotion,
        textId,
        language,
    } : null
    const clip = preview.clip
    // The clip on screen is of earlier settings: it stays, and says so.
    const changed = clip !== null && (!previewInput || clip.signature !== playSignature(previewInput, plan))
    const playing = preview.loading

    const nameOverLimit = name.trim().length > PRESET_NAME_LIMIT
    const descriptionOverLimit = description.length > PRESET_DESCRIPTION_LIMIT
    const canSave = name.trim().length > 0 && Boolean(voiceKey) && !nameOverLimit && !descriptionOverLimit && !saving && recipeAvailable
    const dirty = draftChanged(seed, { name, description, voiceKey, settings, emotion }) || modelId !== (source?.provider === 'fish_audio' ? source.model_id ?? 'drama-3' : 'drama-3') || JSON.stringify(performance) !== JSON.stringify(source?.provider === 'fish_audio' ? source.performance ?? null : null)
    // AC-P5: a metered render past the free ones costs 1 credit (the voice's sample never does).
    const costsCredit = !plan.free && preview.nextCostsCredit

    /** Cancel, ×, Escape and the scrim: ask before dropping unsaved changes (05 §10 Modals). */
    const requestClose = () => {
        if (saving) return
        if (dirty) {
            setConfirmDiscard(true)
            return
        }
        onClose()
    }

    const discardChanges = () => {
        setConfirmDiscard(false)
        onClose()
    }

    const chooseVoice = (next: CatalogVoice) => {
        if (next.provider === 'fish_audio' && !next.languages.some(entry => entry.model_ids?.includes(modelId))) {
            setModelId(next.languages.some(entry => entry.model_ids?.includes('drama-3')) ? 'drama-3' : 's2.1-pro')
        }
        if ((next.provider ?? 'elevenlabs') !== provider) {
            providerDrafts.current[provider] = settings
            setSettings(providerDrafts.current[next.provider ?? 'elevenlabs'] ?? null)
        }
        setPicked(next)
        setVoiceKey(next.voice_key)
        setVoiceName(next.display_name)
        // A blank draft starts named after its voice, as one opened from the catalog does.
        if (!name.trim()) setName(next.display_name)
        setPickerOpen(false)
        setChosenLanguage(null)
    }

    // 05 §7.8: the replacement of a leaving voice, keeping the draft's settings and emotion.
    const switchToReplacement = (replacement: VoiceReplacement) => {
        setPicked(null)
        setVoiceKey(replacement.voice_key)
        setVoiceName(replacement.display_name)
        setChosenLanguage(null)
    }

    const changeEmotion = (value: string) => setEmotion(isVoiceEmotion(value) ? value : null)

    const handlePreview = () => {
        if (!previewInput || !recipeAvailable) return
        if (preview.loading) {
            preview.stop()
            return
        }
        preview.play(previewInput, plan, { title: item?.display_name ?? voiceName })
    }

    const handleSave = async () => {
        if (!canSave || !voiceKey) return
        setSaving(true)
        setError(null)
        setVoiceFieldError(null)
        const write: VoicePresetV2Write = {
            ...(fish ? { schema_version: 3 as const, provider: 'fish_audio' as const } : {}),
            ...(fish ? { model_id: modelId } : {}),
            ...(fish && (performance || (source?.provider === 'fish_audio' && source.performance)) ? { performance } : {}),
            name: name.trim(),
            description: description.trim() || null,
            voice_key: voiceKey,
            settings: fish ? null : normalizeSettingsForWrite(settings, controls),
            emotion,
        }
        try {
            // An edit keeps the saved voice's own id; create and copy make a new one.
            const row = mode === 'edit' && source
                ? await apiService.updateVoicePreset(source.preset_id, write)
                : await apiService.createVoicePreset(write)
            // Every list of saved voices reads again (the picker, the studio, the settings page).
            voiceStore.invalidate()
            notify({ tone: 'success', title: t('voices.studio.v2.saved'), message: write.name })
            onSaved(row ?? null)
            onClose()
        } catch (failure) {
            // The draft stays as typed; the refusal explains what to change.
            setError(voiceWriteErrorMessage(failure, t) ?? t('voices.studio.v2.saveFailed'))
            // AC-E6 / 05 §7.4: a refused voice also shows at the base-voice field.
            const fieldKey = voiceFieldErrorKey(failure)
            if (fieldKey) setVoiceFieldError({ key: fieldKey, voiceKey: write.voice_key })
        } finally {
            setSaving(false)
        }
    }

    const emotionOptions: SelectOption[] = [
        { value: EMOTION_NONE, label: t('voices.recipe.emotionNone') },
        ...VOICE_EMOTIONS.map((value) => ({ value, label: emotionLabel(value, t) })),
    ]
    const baseBadges = item ? baseVoiceBadges(item, checkedLanguage) : []

    // AC-E4: labels, never raw slugs; an accent without a label is left out (the accent taxonomy is deferred).
    const primaryLanguage = item ? languageLabel(item.primary_language, i18n.language) : ''
    const accent = item ? accentKey(catalogAccent(item)) : null
    const languageLine = accent && i18n.exists(accent)
        ? t('voices.recipe.languageLabel', { language: primaryLanguage, accent: t(accent) })
        : t('voices.recipe.languageLabelNoAccent', { language: primaryLanguage })

    const title = editorTitle(mode, source, t)
    // Shown until another voice is chosen (the character editor's rule).
    const voiceFieldErrorShown = voiceFieldError && voiceFieldError.voiceKey === voiceKey ? voiceFieldError.key : null
    // The voice in use, as the list marks it.
    const currentVoice: StoredCharacterVoice | null = voiceKey
        ? voiceFromCatalog({ voice_key: voiceKey, display_name: item?.display_name || voiceName || t('voices.display.fallbackName'), provider })
        : null

    /** 05 §6.4 "Pick another voice": open the list and bring the base-voice field into view. */
    const pickAnotherVoice = () => {
        setPickerOpen(true)
        baseVoiceRef.current?.scrollIntoView?.({ block: 'nearest' })
        baseVoiceRef.current?.focus({ preventScroll: true })
    }

    return (
        <>
        {/*
          The dialog comes before the drawer: when "Discard changes" closes both at once, the
          drawer's layer cleanup runs last and returns focus to what opened it (05 §10). The
          Modal portals to <body> only when it opens, so it still paints above the drawer.
        */}
        <ConfirmDialog
            visible={open && confirmDiscard}
            title={t('voices.studio.v2.discardTitle')}
            message={mode === 'create' || !source
                ? t('voices.studio.v2.discardMessageNew')
                : t('voices.studio.v2.discardMessage', { name: seed.name || source.name })}
            confirmLabel={t('voices.studio.v2.discardConfirm')}
            cancelLabel={t('voices.studio.v2.keepEditing')}
            variant="danger"
            onConfirm={discardChanges}
            onCancel={() => setConfirmDiscard(false)}
        />
        <Drawer
            open={open}
            onClose={requestClose}
            size="lg"
            eyebrow={t('voices.editor.eyebrow')}
            icon={<Icon icon={AudioLines} size={18} className="text-ember-400" />}
            title={title}
            footer={
                <>
                    <Button variant="ghost" onClick={requestClose}>
                        {t('common.cancel')}
                    </Button>
                    <Button
                        variant="primary"
                        onClick={() => void handleSave()}
                        disabled={!canSave}
                        iconLeft={<Icon icon={saving ? Loader2 : WandSparkles} size={15} className={saving ? 'animate-spin' : undefined} />}
                    >
                        {t('voices.studio.v2.save')}
                    </Button>
                </>
            }
        >
            <div className="flex flex-col gap-6" data-testid="preset-editor-v2">
                <p className="font-ui text-body text-parchment-300">{t('voices.studio.v2.editorHelp')}</p>
                {error && (
                    <Callout tone="danger" role="alert">
                        {error}
                    </Callout>
                )}

                {/* What → how → hear it → save as: the voice first, its name last (it starts as the voice's). */}
                <section
                    ref={baseVoiceRef}
                    tabIndex={-1}
                    aria-label={t('voices.studio.v2.baseVoice')}
                    aria-describedby={voiceFieldErrorShown ? voiceFieldErrorId : undefined}
                    className="flex flex-col gap-3"
                >
                    <SectionHeader as="h3" icon={AudioLines} title={t('voices.studio.v2.baseVoice')}
                        // Closes the list on the voice already chosen; named apart from the drawer's own Cancel.
                        right={voiceKey && pickerOpen ? (
                            <Button variant="ghost" size="sm" onClick={() => setPickerOpen(false)}>
                                {t('voices.studio.v2.keepVoice')}
                            </Button>
                        ) : undefined} />
                    {voiceFieldErrorShown && (
                        <p id={voiceFieldErrorId} className="font-ui text-caption text-blood-500" data-testid="voice-field-error">
                            {t(voiceFieldErrorShown)}
                        </p>
                    )}
                    {voiceKey && !pickerOpen ? (
                        <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-line-faint bg-surface-raised p-3" data-testid="preset-base-voice">
                            <div className="flex min-w-0 items-start gap-3">
                                <Avatar name={item?.display_name || voiceName || t('voices.display.fallbackName')} size={40} />
                                <div className="flex min-w-0 flex-col gap-1">
                                    <p className="break-words font-ui text-body font-semibold text-parchment-50">{item?.display_name || voiceName || t('voices.display.fallbackName')}</p>
                                    {item && (
                                        <p className="font-ui text-caption text-parchment-300" data-testid="preset-voice-language">
                                            {languageLine}
                                        </p>
                                    )}
                                    {fish && <><p className="text-caption text-parchment-300">{t('voices.providers.fishInfo')}</p><p className="text-caption text-fg-muted">{t('voices.providers.processing')}</p></>}
                                    {source && provider !== source.provider && <p className="text-caption text-parchment-300">{t('voices.providers.changed')}</p>}
                                    {!recipeAvailable && <Callout tone="warning">{t('voices.providers.unavailable')}</Callout>}
                                    {item && (
                                        <VoiceBadges
                                            badges={baseBadges}
                                            context={{ date: item.disable_at, minPlan: item.min_plan, language: checkedLanguage }}
                                        />
                                    )}
                                    {item && (
                                        <VoiceOwnerPrompts
                                            key={item.voice_key}
                                            badges={baseBadges}
                                            replacement={item.replacement}
                                            onSwitch={switchToReplacement}
                                            onChoose={() => setPickerOpen(true)}
                                        />
                                    )}
                                    {item && <p className="font-ui text-caption text-fg-muted">{t('voices.notice.language_scope')}</p>}
                                    <p className="font-ui text-caption text-fg-muted">{t('voices.recipe.languageNote')}</p>
                                </div>
                            </div>
                            <Button
                                variant="secondary"
                                size="sm"
                                aria-describedby={voiceFieldErrorShown ? voiceFieldErrorId : undefined}
                                onClick={() => setPickerOpen(true)}
                            >
                                {t('voices.studio.v2.changeVoice')}
                            </Button>
                        </div>
                    ) : (
                        <VoiceList
                            active={open && pickerOpen}
                            sides="voices"
                            surface="narration"
                            memoryKey="editor"
                            allLanguagesInitially={mode === 'create'}
                            currentVoice={currentVoice}
                            slotClassName="bg-ink-700"
                            slotInset="drawerSection"
                            onPick={(pick) => {
                                if (pick.kind === 'voice') chooseVoice(pick.item)
                            }}
                        />
                    )}
                </section>

                <div className="flex flex-col gap-4 border-t border-line-faint pt-5">
                    <SectionHeader as="h3" icon={SlidersHorizontal} title={t('voices.studio.v2.sections.delivery')} />
                    {fish && <Field label={t('voices.recipe.model')}>
                        <Select value={modelId} options={models.filter(entry => entry.surfaces.includes('preview')).map(entry => ({ value: entry.model_id, label: entry.label }))}
                            onChange={value => setModelId(value as FishSpeechModel)} />
                    </Field>}
                    {provider === 'elevenlabs' && <p className="font-ui text-caption text-fg-muted">{t('voices.recipe.elevenModel')}</p>}
                    {capabilities === null && capabilitiesLoading ? (
                        <ControlsPlaceholder />
                    ) : (
                        <VoiceSettingsControls
                            surface={fish && !recipeAvailable ? null : surface}
                            settings={settings}
                            onChange={setSettings}
                            onRetry={onRetryCapabilities}
                            // AC-E2: the controls flag every value the save below clamps, hidden ones included.
                            writeControls={controls}
                        />
                    )}
                    {emotionVisible && (model?.supports_emotion ?? true) && (
                        <Field label={t('voices.recipe.emotion')} helper={fish ? t('voices.providers.emotionHint') : undefined}>
                            <Select options={emotionOptions} value={emotion ?? EMOTION_NONE} onChange={changeEmotion} />
                        </Field>
                    )}
                    <p className="font-ui text-caption text-fg-muted" data-testid="thought-note">
                        {t(fish ? 'voices.providers.thoughtHint' : 'voices.recipe.thoughtNote')}
                    </p>
                </div>

                <div className="flex flex-col gap-4 border-t border-line-faint pt-5">
                    <SectionHeader as="h3" icon={Headphones} title={t('voices.studio.v2.sections.listen')} />
                    <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
                        {languages.length > 1 && (
                            <div className="flex flex-col gap-2">
                                {/* The group carries the same name; the visible label is not read twice. */}
                                <p aria-hidden="true" className="font-ui text-label font-semibold text-fg">{t('voices.recipe.previewLanguage')}</p>
                                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('voices.recipe.previewLanguage')}>
                                    {languages.map((code) => (
                                        <Chip key={code} active={language === code} aria-pressed={language === code} onClick={() => setChosenLanguage(code)}>
                                            {languageLabel(code, i18n.language)}
                                        </Chip>
                                    ))}
                                </div>
                            </div>
                        )}
                        <PreviewTextChooser value={textId} onChange={setTextId} />
                    </div>
                    {fish && voiceKey && model?.supports_direction && <VoicePerformancePanel key={modelId} modelId={modelId} scopedDelivery={model.supports_scoped_delivery} voiceKey={voiceKey} language={language} emotion={emotion} value={performance} onChange={setPerformance} userHash={userHash} />}
                    <div className="flex flex-wrap items-center gap-3">
                        <Button
                            variant="secondary"
                            size="sm"
                            disabled={!voiceKey || !recipeAvailable}
                            iconLeft={<Icon icon={playing ? Square : Play} size={14} />}
                            onClick={handlePreview}
                        >
                            {playing
                                ? t('voices.preview.stop')
                                : costsCredit
                                  ? `${t('voices.editor.previewVoice')} · ${t('voices.preview.costsCredit')}`
                                  : t('voices.editor.previewVoice')}
                        </Button>
                        {playing && <Icon icon={Loader2} size={14} className="animate-spin text-fg-muted" />}
                        {plan.free
                            ? !clip && <p className="font-ui text-caption text-fg-muted">{t('voices.preview.freeSample')}</p>
                            : <PreviewAllowanceHint previewsLeft={preview.previewsLeft} loading={preview.loading} />}
                    </div>
                    {preview.sampleError && <p role="alert" className="font-ui text-caption text-blood-300">{preview.sampleError}</p>}
                    <PreviewProblemNotice problem={preview.problem} onPickVoice={pickAnotherVoice} membershipInNewTab />
                    {clip ? (
                        <PreviewPlayer src={clip.src} volume={clip.volume} title={t('voices.editor.previewTitle')}
                            // The voice's own recording reads no fixed line: the player says it is the free sample.
                            transcript={clip.kind === 'sample' ? null : clip.text ?? previewTextSet(voiceData.context?.previewTexts, clip.language).texts[clip.textId ?? 'narration']}
                            lang={clip.language} />
                    ) : !plan.free ? (
                        <PreviewTranscript text={fixedText} lang={language} />
                    ) : null}
                    {changed && (
                        <p role="status" className="font-ui text-caption text-amber-500" data-testid="preview-changed">{t('voices.studio.v2.previewChanged')}</p>
                    )}
                </div>

                <div className="flex flex-col gap-4 border-t border-line-faint pt-5">
                    <SectionHeader as="h3" icon={PenLine} title={t('voices.studio.v2.sections.details')} />
                    <Field label={t('voices.editor.nameLabel')} error={nameOverLimit ? t('voices.editor.nameTooLong') : undefined}>
                        <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={PRESET_NAME_LIMIT} placeholder={t('voices.editor.namePlaceholder')} />
                    </Field>
                    <Field
                        label={t('voices.editor.descriptionLabel')}
                        error={descriptionOverLimit ? t('voices.editor.descriptionTooLong') : undefined}
                        helper={t('voices.editor.descriptionHelper')}
                    >
                        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={PRESET_DESCRIPTION_LIMIT} placeholder={t('voices.editor.descriptionPlaceholder')} />
                    </Field>
                </div>
            </div>
        </Drawer>
        </>
    )
}
