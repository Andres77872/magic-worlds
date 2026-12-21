import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * Character creator — a guided "Creator Studio": create mode opens on a
 * template gallery (starting shapes + empty card), then a two-pane editor of
 * role-adaptive guided fields that serialize into the unchanged API payload.
 * Edit hydration, media generation, and the card assistant flows are preserved
 * from the original creator.
 */

import type { FormEvent, KeyboardEvent } from 'react'
import { lazy, Suspense, useId, useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { AudioLines, Bot, Drama, Palette, Plus, UserCircle } from 'lucide-react'
import type { Character, EffectiveVoice, StoredCharacterVoice, VisualSuggestion } from '@/shared'
import type { CharacterRole } from '@/shared/types/character.types'
import { isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { hasAssignedVoice, isEffectiveVoice, keepStoredVoice, readEffectiveVoice, voiceDisplayName } from '@/shared/voice'
import { VoicePicker } from '@/features/voices'
import { CardVoiceOwnerPrompts } from '@/features/voices/components/CardVoiceOwnerPrompts'
import { EffectiveVoiceLabel } from '@/features/voices/components/EffectiveVoiceLabel'
import { VoiceFieldSample } from '@/features/voices/components/VoiceFieldSample'
import { useLeavingVoice } from '@/features/voices/hooks/useLeavingVoice'
import { storedVoiceLanguage } from '@/shared/voice/storedVoiceLanguage'
import { voiceFieldErrorKey } from '@/features/voices/voiceFieldError'
import { voiceWriteErrorMessage } from '@/features/voices/voiceWriteError'
import { useNavigation, useData, useAuth } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { ApiError } from '@/infrastructure/api'
import { readCardOrganization } from '@/infrastructure/api/workspaceContract'
import type { CharacterCardResponse } from '@/shared/types/aiCard.types'
import type { OrganizationWarning } from '@/shared/types/workspace.types'
import type { AttributeCategory } from '@/ui/components/common/AttributeList'
import { Button, Chip, Eyebrow, Icon, Select, SuggestInput, SwitchRow, type SelectOption } from '@/ui/primitives'
import {
    CreatorStudio,
    StudioSection,
    StudioSectionNav,
    StudioPreviewDock,
    SuggestedAttributes,
    CreatorField,
    CreatorInput,
    CreatorTextarea,
    AttributeManager,
    AssistantChatbot,
    cardAssistantAdapter,
    SavedCardGenerator,
    MediaStudioSection,
    GeneratedDraftNotice,
    TriggersField,
    FormActions,
    CardDraftControls,
    HistoricalVersionBanner,
    QualityHint,
    TriggerHints,
    CreationDestination,
    OrganizationWarningNotice,
    ReadOnlyFieldset,
    type StudioNavItem,
    type AttributePreset,
} from '../../common/components'
import type { AssistantTargetMeta } from '../../common/components/assistant/useAssistant'
import {
    GuidedSection,
    UseExampleLink,
    useCardDraft,
    isDraftChanged,
    useCardEditorRoute,
    useCreatorWorkspace,
    useDirtyPayload,
    useGuidedCard,
    workspaceSaveErrorKey,
    type CardTemplate,
} from '../../common/engine'
import { useEditorImageChoice } from '@/features/imageProfiles/useImageGenerationProfile'
import { voiceSaveErrorKey } from '../../common/engine/useCreatorWorkspace'
import { buildCardEditHash, charaStudioHash, isPersonaCreatorHash } from '@/features/gallery/galleryLinks'
import { useUnsavedChangesGuard } from '@/shared/hooks'
import { ConfirmDialog, LoadingSpinner } from '@/ui/components'
import { Toast } from '@/ui/primitives/Toast'
import { CreatorIntro, TemplateGallery } from '../../common/templates'
import { getCharacterFields, getCharacterSections, getRaceOptions } from '../fields'
import { CHARACTER_TEMPLATES } from '../templates'
import { CharacterPreviewCard } from './CharacterPreviewCard'
import { CharacterVisualPanel } from './CharacterVisualPanel'
import type { AssistantCharacter } from '@/features/charaStudio/AssistantStudioDialog'
import type { Identity } from '@/features/charaStudio/studioModel'
import { useCharacterVisual } from '../useCharacterVisual'

const CharaStudio = lazy(() => import('@/features/charaStudio/CharaStudio'))
const AssistantStudioDialog = lazy(() => import('@/features/charaStudio/AssistantStudioDialog'))
const FORM_ID = 'character-form'

// Ghost example text seeds the user's own content (description/greeting/direction)
// and is model-facing flavor — left untranslated by design.
const DESCRIPTION_GHOST: Record<CharacterRole, string> = {
    character:
        'A scarred firesmith with ash-gray braids who talks to her forge like an old friend. Generous with strangers, ruthless with cheats, incapable of leaving a broken thing unmended.',
    persona: 'More or less me: curious, a little guarded, braver in writing than in person.',
}

const GREETING_GHOST =
    '*looks up from the forge, sparks dying* Well met, traveler. Mind the coals — and tell me who sent you.'

const DIRECTION_GHOST: Record<CharacterRole, string> = {
    character:
        "Speak in short, warm sentences. Never reveal the vault's location. Call the player 'stranger' until they earn a name.",
    persona: 'Address me directly. Never summarize my feelings back to me — show me the scene and wait.',
}

// Stat preset keys are saved-card data (round-trip with the attribute payload), not UI copy.
const STAT_PRESETS: AttributePreset[] = [
    { key: 'Strength' },
    { key: 'Agility' },
    { key: 'Intelligence' },
    { key: 'Charisma' },
    { key: 'Constitution' },
    { key: 'Wisdom' },
]

/** Map the AI/persisted card response into the local Character edit shape. */
function toCharacter(card: CharacterCardResponse): Character {
    return {
        id: card.id || card.uuid || '',
        name: card.name ?? '',
        role: card.role === 'persona' ? 'persona' : 'character',
        is_default_persona: Boolean(card.is_default_persona),
        default_persona_id: card.role !== 'persona' && typeof card.default_persona_id === 'string' ? card.default_persona_id : null,
        race: card.race ?? '',
        description: card.description ?? '',
        greeting: card.greeting,
        system_instructions: card.system_instructions,
        stats: {},
        category: card.category ?? undefined,
        triggers: card.triggers ?? [],
        image_url: card.image_url,
        theme_song_url: card.theme_song_url,
        // Server-owned placement (read-only): keeps edits in the card's own workspace.
        ...(readCardOrganization(card.organization) ? { organization: readCardOrganization(card.organization) } : {}),
    }
}

/** A committed workspace switch starts a fresh form and assistant (document 08: reset local origin forms). */
export function CharacterCreator() {
    useFeatureFlags()
    const { workspaceEpoch } = useWorkspace()
    return <CharacterCreatorForm key={workspaceEpoch} />
}

function CharacterCreatorForm() {
    useFeatureFlags()
    const { t } = useTranslation()
    const { goBack, cardEdit, replaceHash, currentPage, currentHash, setPage } = useNavigation()
    const inStudio = currentPage === 'chara-studio'
    const byChat = inStudio && new URLSearchParams(currentHash?.split('?')[1]).get('view') === 'chat'
    const [studioHost, setStudioHost] = useState<HTMLDivElement | null>(null)
    const [suggestion, setSuggestion] = useState<VisualSuggestion>()
    const [studioDirty, setStudioDirty] = useState(false)
    const returnTo = useRef<{ node: HTMLElement | null; scroll: number } | null>(null)
    const savedHash = (id: string) => inStudio ? charaStudioHash(id, byChat) : buildCardEditHash('character', id)
    const { editingCharacter, setEditingCharacter, loadData, characters = [] } = useData()
    const { isAuthenticated, openLoginModal } = useAuth()
    // Workspace R1: new cards save to the captured origin; existing ones stay in their own workspace.
    const creator = useCreatorWorkspace(editingCharacter)
    const studioModel = useEditorImageChoice(creator.cardWorkspaceId)
    const routeHasId = cardEdit?.cardType === 'character' && Boolean(cardEdit.cardId)

    // One minimal default category; users add attributes here or create more groups.
    // `id`/`name` are saved-card data; the description is display copy.
    const defaultCategories = useMemo<AttributeCategory[]>(
        () => [{ id: 'stats', name: 'Stats', type: 'stat', description: t('creation.character.statsCategory.description') }],
        [t],
    )

    const [name, setName] = useState(editingCharacter?.name ?? '')
    // A new card opened from the Library's New › Persona starts with the persona role.
    const [role, setRole] = useState<CharacterRole>(() => (editingCharacter
        ? editingCharacter.role === 'persona'
        : isPersonaCreatorHash()) ? 'persona' : 'character')
    const [isDefaultPersona, setIsDefaultPersona] = useState(Boolean(editingCharacter?.is_default_persona))
    const [defaultPersonaId, setDefaultPersonaId] = useState(editingCharacter?.default_persona_id ?? '')
    const [race, setRace] = useState(editingCharacter?.race ?? '')
    const [description, setDescription] = useState(editingCharacter?.description ?? '')
    const [greeting, setGreeting] = useState(editingCharacter?.greeting ?? '')
    const [systemInstructions, setSystemInstructions] = useState(editingCharacter?.system_instructions ?? '')
    const [triggers, setTriggers] = useState<string[]>(editingCharacter?.triggers ?? [])
    const [imageUrl, setImageUrl] = useState<string | undefined>(editingCharacter?.image_url)
    const [themeSongUrl, setThemeSongUrl] = useState<string | undefined>(editingCharacter?.theme_song_url)
    // The stored voice as loaded: re-sent untouched on save unless the user picks again (D32).
    const [voice, setVoice] = useState<StoredCharacterVoice | null>(editingCharacter?.voice ?? null)
    // What the stored voice plays as (D35, read-only): never sent back; a re-pick drops it.
    const [effectiveVoice, setEffectiveVoice] = useState<EffectiveVoice | null>(editingCharacter?.effective_voice ?? null)
    const [voicePickerOpen, setVoicePickerOpen] = useState(false)
    const voicesEnabled = isVoicesFeatureEnabled()
    // Card id resolved at save time, so theme persistence never races `editingCharacter` state.
    const savedIdRef = useRef<string | null>(editingCharacter?.id ?? null)
    const [assistantHost, setAssistantHost] = useState<HTMLDivElement | null>(null)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [touched, setTouched] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    // 05 §7.4: a save refused for the picked voice (422) also shows on the voice field, for that voice only.
    const [voiceFieldError, setVoiceFieldError] = useState<{ key: string; voice: StoredCharacterVoice | null } | null>(null)
    const voiceFieldErrorId = useId()
    const [assistantApplied, setAssistantApplied] = useState(false)
    // Requested initial collections deleted while a generated card was saved (normally empty).
    const [organizationWarnings, setOrganizationWarnings] = useState<OrganizationWarning[]>([])
    // undefined = template gallery (create mode); a pick (or null = empty/skip) shows the form.
    const [template, setTemplate] = useState<CardTemplate | null | undefined>(editingCharacter ? null : undefined)
    // Personas rarely need a greeting — it starts dormant for them until added.
    const [greetingRevealed, setGreetingRevealed] = useState(false)

    const characterFields = useMemo(() => getCharacterFields(role, t), [role, t])
    const sections = useMemo(() => getCharacterSections(role, t), [role, t])
    const raceOptions = useMemo(() => getRaceOptions(t), [t])
    const defaultPersonaOptions = useMemo<SelectOption[]>(() => {
        const personaCards = characters.filter((character) => character.role === 'persona')
        const options: SelectOption[] = [
            {
                value: '',
                label: t('creation.character.role.defaultPersonaGlobal'),
                description: t('creation.character.role.defaultPersonaGlobalDescription'),
            },
            ...personaCards.map((character) => ({
                value: character.id,
                label: character.name || t('creation.character.untitled'),
                description: character.race || undefined,
            })),
        ]
        if (defaultPersonaId && !personaCards.some((character) => character.id === defaultPersonaId)) {
            options.push({
                value: defaultPersonaId,
                label: t('creation.character.role.defaultPersonaUnavailable'),
                description: defaultPersonaId,
                disabled: true,
            })
        }
        return options
    }, [characters, defaultPersonaId, t])

    const guided = useGuidedCard({
        fields: characterFields,
        defaults: defaultCategories,
        entity: editingCharacter,
        role,
    })

    // Per-field blur tracking gives early feedback; submit (`touched`) still
    // flags every untouched required field at once.
    const [touchedFields, setTouchedFields] = useState<{ name?: boolean; race?: boolean }>({})
    const markFieldTouched = (field: 'name' | 'race') =>
        setTouchedFields((prev) => (prev[field] ? prev : { ...prev, [field]: true }))

    const nameError = (touched || touchedFields.name) && !name.trim() ? t('creation.character.validation.nameRequired') : undefined
    const raceError = (touched || touchedFields.race) && !race.trim() ? t('creation.character.validation.raceRequired') : undefined

    const statKeys = useMemo(
        () => (guided.attributes['stats'] || []).map((row) => row.key.toLowerCase()),
        [guided.attributes],
    )

    const navItems = useMemo<StudioNavItem[]>(() => {
        const ordered =
            role === 'persona'
                ? [sections.identity, sections.portrayal, sections.drives, sections.boundaries, sections.ties, sections.voice, sections.traits, sections.triggers]
                : [sections.identity, sections.portrayal, sections.drives, sections.voice, sections.ties, sections.traits, sections.triggers]
        return ordered.map((section) => ({ id: section.id, label: String(section.title), icon: section.icon! }))
    }, [role, sections])

    /** Re-seed the form fields from a card body (published, draft, or restored version). */
    const hydrateFromCardBody = (card: CharacterCardResponse) => {
        setName(card.name ?? '')
        setRole(card.role === 'persona' ? 'persona' : 'character')
        setIsDefaultPersona(Boolean(card.is_default_persona))
        setDefaultPersonaId(card.role !== 'persona' && typeof card.default_persona_id === 'string' ? card.default_persona_id : '')
        setRace(card.race ?? '')
        setDescription(card.description ?? '')
        setGreeting(card.greeting ?? '')
        setSystemInstructions(card.system_instructions ?? '')
        setTriggers(card.triggers ?? [])
        setImageUrl(card.image_url)
        setThemeSongUrl(card.theme_song_url)
        // Bodies that carry the voice path (published, draft, version) re-seed it whole, so a
        // deep-linked or restored card never saves `voice: null` over its stored voice (D32),
        // not even one this client does not recognise (09 §3.2).
        if ('voice' in card) {
            setVoice(keepStoredVoice(card.voice) ?? null)
            // The projection belongs to the body it came with; a body without one shows the plain name.
            setEffectiveVoice(readEffectiveVoice((card as { effective_voice?: unknown }).effective_voice))
        }
        guided.hydrateFrom(card, { preserveActive: true })
        // The hydrated body is the persisted state — re-baseline dirty tracking.
        markClean()
        // A save error described the previous form, not this body.
        setSaveError(null)
    }

    // Deep-link / refresh: when the URL carries `?card=<id>` but no card is in memory, fetch it and
    // hydrate the form (the create-mode useState above mounted empty). No-ops on normal navigation.
    const { bootstrapping, version } = useCardEditorRoute('character', {
        onCardLoaded: (raw) => hydrateFromCardBody(raw as CharacterCardResponse),
    })

    // Draft/publish lifecycle: edits save to a private draft; Publish makes it live + a version.
    // `version` (from the URL) chooses what hydrates: draft-or-published, latest, or a read-only version.
    const draft = useCardDraft({
        cardType: 'character',
        cardId: editingCharacter?.id ?? null,
        version,
        onDraftLoaded: (body) => hydrateFromCardBody(body as unknown as CharacterCardResponse),
        workspaceId: creator.cardWorkspaceId,
    })
    const [draftToast, setDraftToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null)

    /** Build the create/update payload from current form state. */
    const buildPayload = () => ({
        name,
        role,
        is_default_persona: role === 'persona' && isDefaultPersona,
        default_persona_id: role === 'character' ? (defaultPersonaId || null) : null,
        race,
        description,
        greeting: greeting.trim() || null,
        system_instructions: systemInstructions.trim() || null,
        triggers,
        category: guided.toCategoryPayload(),
        image_url: imageUrl ?? null,
        theme_song_url: themeSongUrl,
        voice: voice ?? null,
    })

    // Unsaved-changes protection: dirty when the payload drifted from the last
    // hydrated/saved baseline. Guards in-app navigation and tab close.
    const { dirty, markClean } = useDirtyPayload(JSON.stringify(buildPayload()))
    const visualReadOnly = creator.readOnly || draft.isHistorical || typeof version === 'number'
    const visual = useCharacterVisual(editingCharacter?.id ?? null, isAuthenticated ? creator.cardWorkspaceId : null, visualReadOnly, {
        url: imageUrl, set: next => {
            setImageUrl(next)
            if (editingCharacter) {
                // The visual sheet saved this cover through the same media route as the portrait panel.
                void draft.trackMediaWrite(Promise.resolve(), ['image_url'])
                setEditingCharacter({ ...editingCharacter, image_url: next })
                if (!dirty) markClean()
                void loadData({ silent: true })
            }
        },
    })
    const guard = useUnsavedChangesGuard({ when: dirty || visual.dirty || studioDirty })
    const openStudio = (node: HTMLElement) => {
        if (!isAuthenticated) return openLoginModal()
        returnTo.current = { node, scroll: document.querySelector('[data-app-main]')?.scrollTop ?? 0 }
        if (template === undefined) setTemplate(null)
        guard.skip(() => setPage('chara-studio', { hash: charaStudioHash(editingCharacter?.id), replace: true }))
    }
    const setByChat = (enabled: boolean) => replaceHash(charaStudioHash(editingCharacter?.id, enabled))
    const backToCard = () => {
        setTemplate(value => value ?? null)
        setSuggestion(undefined)
        setStudioDirty(false)
        guard.skip(() => setPage('character', {
            hash: editingCharacter ? buildCardEditHash('character', editingCharacter.id, version) : '#/character', replace: true,
        }))
        requestAnimationFrame(() => {
            const scroller = document.querySelector('[data-app-main]')
            if (scroller) scroller.scrollTop = returnTo.current?.scroll ?? 0
            const node = returnTo.current?.node
            if (node?.isConnected) node.focus({ preventScroll: true })
            else document.getElementById('character-name')?.focus({ preventScroll: true })
        })
    }
    const studioEntry = !draft.isHistorical && typeof version !== 'number' &&
        <Button variant="secondary" size="sm" className="min-h-11" disabled={isSubmitting}
            iconLeft={<Icon icon={Palette} size={17} className="text-ember-400" />} onClick={e => openStudio(e.currentTarget)}>
            {t('charaStudio.title')}
        </Button>

    /**
     * Ensure the card exists on the server and return its id — auto-saving first
     * if needed (theme generation needs a real target id). Throws a user-facing
     * message when required fields are missing.
     */
    const ensureSaved = async (): Promise<string> => {
        // Archived workspace: read-only until restored.
        if (creator.readOnly) throw new Error(t('workspaceContent.saveErrors.archived'))
        if (!isAuthenticated) {
            openLoginModal()
            throw new Error(t('creation.character.validation.loginToContinue'))
        }
        if (!name.trim() || !race.trim()) {
            setTouched(true)
            throw new Error(t('creation.character.validation.nameAndRaceForTheme'))
        }
        if (editingCharacter) {
            // The card already exists — media generation only needs its id. Authored edits stay
            // in the draft (saved via "Save draft"); we must not publish the body here.
            savedIdRef.current = editingCharacter.id
            return editingCharacter.id
        }
        const payload = buildPayload()
        const scope = creator.capture()
        const created = await creator.newCardClient().createCharacter(payload)
        // Switched workspace meanwhile: the card is saved at its origin, but this form is gone.
        if (!creator.isCurrent(scope)) throw new DOMException('Workspace changed', 'AbortError')
        const saved = toCharacter(created as CharacterCardResponse)
        creator.rememberCreated(saved.organization)
        if (saved.id) {
            void visual.attach(saved.id)
            setEditingCharacter(saved)
            // Stamp the new id into the URL so a refresh mid-edit restores this card.
            replaceHash(savedHash(saved.id))
        }
        markClean(JSON.stringify(payload))
        savedIdRef.current = saved.id
        // No loadData() here: a refresh would unmount this creator mid-generation (AppRouter
        // shows a spinner while loading). The new card lands in the gallery on Save.
        return saved.id
    }

    /**
     * Persist a freshly generated/uploaded/gallery-selected portrait onto the card
     * (mirrors `handleThemeSongUrl`). Without this, the image only lives in form
     * state until Save — navigating away left the card unassigned even though the
     * asset shows in the user gallery. Unsaved new cards persist it on Create via
     * `buildPayload()`; removal stays a Save-time change so Back still backs out.
     */
    const handleImageUrl = (url: string | undefined) => {
        setImageUrl(url)
        const id = savedIdRef.current ?? editingCharacter?.id
        if (id) {
            // Media is a published-body property persisted immediately (not part of the draft),
            // so the portrait shows in the gallery without a publish and never stages authored text.
            void draft.trackMediaWrite(creator.cardClient().setCardMedia('character', id, { image_url: url ?? null }), ['image_url']).catch(() => {
                setDraftToast({
                    tone: 'error',
                    message: t(url ? 'creation.common.media.errors.imageSaveFailed' : 'creation.common.media.errors.imageRemoveFailed'),
                })
            })
        }
    }

    /**
     * Persist a freshly generated theme onto the card. Theme generation always runs
     * after `ensureSaved()`, so the id is known — write it immediately (overriding the
     * not-yet-committed `themeSongUrl` state) so the gallery shows it without a re-save.
     */
    const handleThemeSongUrl = (url: string | undefined) => {
        setThemeSongUrl(url)
        const id = savedIdRef.current ?? editingCharacter?.id
        if (id && url) {
            // Persist the link only — do NOT loadData() here. A refresh flips isLoading,
            // which makes AppRouter unmount the whole creator (discarding in-progress edits)
            // and re-run the theme effect. The gallery refreshes on Save / next navigation.
            void draft.trackMediaWrite(creator.cardClient().setCardMedia('character', id, { theme_song_url: url ?? null }), ['theme_song_url']).catch(() => {
                setDraftToast({ tone: 'error', message: t('creation.common.media.errors.themeSaveFailed') })
            })
        }
    }

    // Portrait + theme generators, docked under the live preview card.
    const mediaPanel = (
        <MediaStudioSection
            layout="compact"
            cardType="character"
            noun="character"
            template={{ name, description, subtype: race, category: guided.toCategoryPayload() }}
            imageUrl={imageUrl}
            onImageUrl={handleImageUrl}
            imageChoice={studioModel}
            chatReference={isAuthenticated && !visualReadOnly && creator.cardWorkspaceId ? {
                assetId: visual.id ? visual.saved?.primary_asset_id : visual.pending,
                onChoose: visual.choose,
                disabled: Boolean(isSubmitting || visual.saving || !visual.saved || visual.problem === 'conflict'),
                notice: visual.saving ? t('common.saving') : visual.problem ? t(`chatImages.visual.${visual.problem}`)
                    : !visual.id && visual.dirty ? t('chatImages.visual.draft') : undefined,
            } : undefined}
            themeSongUrl={themeSongUrl}
            onThemeSongUrl={handleThemeSongUrl}
            onGeneratedThemeSongUrl={setThemeSongUrl}
            ensureSaved={ensureSaved}
            themeTargetId={editingCharacter?.id}
            workspaceId={creator.cardWorkspaceId}
            readOnly={creator.readOnly}
            isAuthenticated={isAuthenticated}
            onAuthRequired={openLoginModal}
        />
    )

    const handleSubmit = async (e?: FormEvent, identity?: Identity) => {
        e?.preventDefault()
        if (creator.readOnly) {
            setSaveError(t('workspaceContent.saveErrors.archived'))
            return
        }
        // Read-only historical view: nothing to save until the version is restored into the draft.
        if (draft.isHistorical) return
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        setTouched(true)
        if (!(identity?.name ?? name).trim() || !(identity?.race ?? race).trim() || isSubmitting) return

        setIsSubmitting(true)
        setSaveError(null)
        setVoiceFieldError(null)
        try {
            const payload = { ...buildPayload(), ...identity }
            if (editingCharacter) {
                // Edit mode: save to the private draft and stay in the editor. Publishing (a
                // separate action) is what makes the changes live and cuts a new version.
                let failure: unknown = null
                const ok = await draft.saveDraft(payload, { onError: (cause) => { failure = cause } })
                if (ok) markClean(JSON.stringify(payload))
                // A refused voice (I-36) says which voice to change.
                const voiceSave = ok ? null : voiceSaveErrorKey(failure)
                if (voiceSave) setSaveError(t(voiceSave))
                const fieldKey = ok ? null : voiceFieldErrorKey(failure)
                if (fieldKey) setVoiceFieldError({ key: fieldKey, voice })
                // A draft changed elsewhere (a novel staged a fact) opens the draft controls' conflict dialog instead.
                if (ok || !isDraftChanged(failure)) setDraftToast(
                    ok
                        ? { tone: 'success', message: t('cardVersions.draft.saved') }
                        : { tone: 'error', message: voiceSave ? t(voiceSave) : t('cardVersions.errors.draftSave') },
                )
            } else {
                // Create mode: create the live card at the captured origin. Opened from the Library,
                // go back there and highlight it; otherwise transition into edit mode (drafts from
                // here on) instead of navigating away, so Publish/history are immediately available.
                const scope = creator.capture()
                const created = await creator.newCardClient().createCharacter(payload)
                // Switched workspace meanwhile: the card is saved at its origin; ignore the late result.
                if (!creator.isCurrent(scope)) return
                const saved = toCharacter(created as CharacterCardResponse)
                creator.rememberCreated(saved.organization)
                markClean(JSON.stringify(payload))
                // The character already exists even if the independent gallery link fails.
                // Keep its id and offer to retry just the link in this editor.
                const linked = saved.id && visual.dirty ? await visual.attach(saved.id) : true
                if (!creator.isCurrent(scope)) return
                let returned = false
                // The payload was just persisted: leave without consulting the (stale-dirty) guard.
                if (!inStudio && !suggestion && saved.id && linked) guard.skip(() => { returned = creator.returnToLibrary({ cardType: 'character', cardId: saved.id }) })
                if (returned) {
                    void loadData({ silent: true })
                    return
                }
                if (saved.id) {
                    setEditingCharacter(saved)
                    savedIdRef.current = saved.id
                    if (inStudio && linked) setDraftToast({ tone: 'success', message: t('charaStudio.saved') })
                    // Stamp the new id into the URL so a refresh keeps the freshly-created card.
                    replaceHash(savedHash(saved.id))
                }
                await loadData({ silent: true })
            }
        } catch (error) {
            console.error(`Failed to ${editingCharacter ? 'save draft for' : 'create'} character:`, error)
            // Gentle, non-blocking inline message — the form stays put so the
            // user can retry. Transient backend outages get reassuring copy.
            const transient = error instanceof ApiError && error.isTransient
            const workspaceError = workspaceSaveErrorKey(error)
            // A refused voice (I-36: plan-locked, not eligible, …) says which voice to change.
            const voiceSave = voiceSaveErrorKey(error)
            const voiceError = voiceSave ? t(voiceSave) : voiceWriteErrorMessage(error, t)
            const fieldKey = voiceFieldErrorKey(error)
            if (fieldKey) setVoiceFieldError({ key: fieldKey, voice })
            setSaveError(
                voiceError
                    ? voiceError
                    : workspaceError
                    ? t(workspaceError)
                    : transient
                    ? t('creation.character.save.transient')
                    : editingCharacter
                      ? t('creation.character.save.updateFailed')
                      : t('creation.character.save.createFailed')
            )
        } finally {
            setIsSubmitting(false)
        }
    }

    const applyAssistantCard = (card: CharacterCardResponse, meta?: AssistantTargetMeta) => {
        hydrateFromCardBody(card)
        const applied = toCharacter(card)
        // A generated/assistant card created here lives at the origin even if the response omits it.
        if (!editingCharacter) creator.rememberCreated(applied.organization)
        setOrganizationWarnings(meta?.organizationWarnings ?? [])
        setEditingCharacter(applied)
        const newId = card.id || card.uuid || null
        if (!editingCharacter && newId) void visual.attach(newId)
        savedIdRef.current = newId
        if (newId) replaceHash(savedHash(newId))
        // An edit of the saved card went into its draft: hold that draft's stamp, or the next
        // Save or Publish from this editor is refused as if someone else had changed it.
        if (newId && editingCharacter?.id === newId) void draft.adoptLatest()
        setAssistantApplied(true)
        // AI generation skips the gallery; a picked template's scaffolding survives.
        setTemplate((current) => (current === undefined ? null : current))
        void loadData({ silent: true })
    }

    /** Leave the read-only historical view by staging that version into the draft for editing. */
    const handleRestoreHistorical = async () => {
        if (creator.readOnly) return
        const number = draft.viewingVersionNumber
        if (number == null) return
        const body = await draft.restoreIntoDraft(number)
        if (body) {
            hydrateFromCardBody(body as unknown as CharacterCardResponse)
            if (editingCharacter?.id) replaceHash(buildCardEditHash('character', editingCharacter.id))
            setDraftToast({ tone: 'success', message: t('cardVersions.history.restored', { number }) })
        }
    }

    const handleBack = () => {
        guard.confirm(() => {
            setEditingCharacter(null)
            // Opened from the Library: Back restores its captured folder/search/scroll.
            if (!creator.returnToLibrary(null)) goBack('landing')
        })
    }

    /** Back from the form: to the gallery while creating, to the library otherwise. */
    const handleStudioBack = () => {
        if (!editingCharacter && template !== undefined) {
            setTemplate(undefined)
            return
        }
        handleBack()
    }

    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !e.defaultPrevented && e.currentTarget.contains(e.target as Node) && !isSubmitting) handleStudioBack()
    }

    const setCardRole = (nextRole: CharacterRole) => {
        setRole(nextRole)
        if (nextRole !== 'persona') setIsDefaultPersona(false)
        if (nextRole !== 'character') setDefaultPersonaId('')
        // Surface the new role's recommended fields without dropping anything.
        guided.activateDefaultsForRole(nextRole)
    }

    const pickTemplate = (picked: CardTemplate | null) => {
        if (picked?.role === 'persona' || picked?.role === 'character') {
            setRole(picked.role)
            if (picked.role !== 'persona') setIsDefaultPersona(false)
            if (picked.role !== 'character') setDefaultPersonaId('')
        }
        guided.applyTemplate(picked)
        setTemplate(picked)
    }

    const firstClass = template?.firstClassExamples ?? {}
    const isPersona = role === 'persona'
    const savedCardId = editingCharacter?.id ?? null
    // "Recommended for this character" needs a saved, non-persona card and its own workspace client.
    const voiceRecommendedFor = !isPersona && savedCardId
        ? { cardId: savedCardId, workspaceId: editingCharacter?.organization?.workspace_id ?? creator.cardWorkspaceId ?? null }
        : null
    // 05 §7.8/§9.3: one catalog read for a leaving voice dates its badge and names the "Switch to" replacement.
    const leavingVoice = useLeavingVoice(voice, effectiveVoice, voicesEnabled && !isPersona && hasAssignedVoice(voice))
    // A prompt the user acted on can unmount under the focus; it returns to "Change voice" (05 §10).
    const voiceFieldRef = useRef<HTMLDivElement>(null)
    const focusVoiceChange = () => voiceFieldRef.current?.querySelector<HTMLButtonElement>(':scope > button')?.focus()
    // The refused voice's field error, until the voice changes (a re-pick, Switch or re-hydrate).
    const voiceFieldErrorShown = voiceFieldError && voiceFieldError.voice === voice ? voiceFieldError.key : null
    // The catalog voice the stored voice plays as (an ElevenLabs projection), for the field sample.
    const heardVoiceKey = isEffectiveVoice(effectiveVoice) ? effectiveVoice.voice_key : null
    const greetingVisible = !isPersona || Boolean(greeting.trim()) || greetingRevealed

    const studioCharacter: AssistantCharacter = {
        imageChoice: studioModel, name, race, description, cover: imageUrl, persona: isPersona,
        cardId: savedCardId, visual, readOnly: visualReadOnly, submitting: isSubmitting, error: saveError,
        onSave: () => void handleSubmit(),
        onIdentity: (next, save) => {
            setName(next.name)
            setRace(next.race)
            setDescription(next.description)
            if (save) void handleSubmit(undefined, next)
        },
    }
    const allowStudio = isAuthenticated && !visualReadOnly && !isSubmitting && !!creator.cardWorkspaceId
    const chatbot = (<>
        <AssistantChatbot
            launcherHost={assistantHost}
            onStudio={allowStudio && !inStudio ? setSuggestion : undefined}
            studio={inStudio ? {
                host: studioHost, onClose: () => setByChat(false), hasName: !!name.trim(), onName: setName,
                onPrepare: change => { setSuggestion(change); setByChat(false) },
            } : undefined}
            dirty={dirty}
            historicalVersion={draft.isHistorical ? draft.viewingVersionNumber ?? 0 : null}
            adapter={cardAssistantAdapter}
            binding={{
                cardType: 'character',
                visualStudio: inStudio,
                targetId: editingCharacter?.id ?? null,
                title: name.trim() || t('creation.character.untitled'),
                current: buildPayload(),
            }}
            onTarget={applyAssistantCard}
            isAuthenticated={isAuthenticated}
            onAuthRequired={openLoginModal}
            workspaceId={creator.cardWorkspaceId}
            readOnly={visualReadOnly}
            initialCollectionIds={editingCharacter ? [] : creator.initialCollectionIds}
        />
        {!inStudio && suggestion && !visualReadOnly && isAuthenticated && <Suspense fallback={<LoadingSpinner />}>
            <AssistantStudioDialog character={studioCharacter} idea={suggestion} onClose={() => setSuggestion(undefined)} onDirty={setStudioDirty} />
        </Suspense>}
    </>)

    // Deep-link / refresh: while the card behind `?card=<id>` loads, show a spinner instead of
    // flashing the "create" template gallery (its useState mounted empty before the fetch lands).
    if (bootstrapping || (routeHasId && !editingCharacter)) {
        return (
            <div className="flex min-h-full flex-1 items-center justify-center">
                <LoadingSpinner />
            </div>
        )
    }

    // The chatbot is rendered as a stable sibling of BOTH screens so the
    // gallery → form transition never remounts an in-flight conversation.
    // The template gallery is the true "create" entry — only when there's no card and no route id.
    if (!inStudio && template === undefined && !editingCharacter && !routeHasId) {
        return (
            <>
                <CreatorIntro
                    assistantRef={setAssistantHost}
                    title={t('creation.character.createTitle')}
                    icon={<Icon icon={Drama} size={28} />}
                    onBack={handleBack}
                    destination={<CreationDestination origin={creator.origin} />}
                >
                    <div className="mb-4">{studioEntry}</div>
                    <TemplateGallery
                        templates={CHARACTER_TEMPLATES}
                        fields={characterFields}
                        noun="character"
                        heading={t('creation.character.galleryHeading')}
                        subheading={t('creation.character.gallerySubheading')}
                        onPick={pickTemplate}
                        onSkip={() => setTemplate(null)}
                    />
                    <ReadOnlyFieldset disabled={creator.readOnly}>
                        <SavedCardGenerator
                            cardType="character"
                            generate={(description, options) => creator.newCardClient().createCharacterAI(description, options)}
                            onSaved={(card) => applyAssistantCard(card, { organizationWarnings: card.organization_warnings ?? [] })}
                            isAuthenticated={isAuthenticated}
                            onAuthRequired={openLoginModal}
                        />
                    </ReadOnlyFieldset>
                </CreatorIntro>
                {chatbot}
                <ConfirmDialog
                    {...guard.dialogProps}
                    variant="danger"
                    title={t('common.unsavedChanges.title')}
                    message={t('common.unsavedChanges.body')}
                    confirmLabel={t('common.unsavedChanges.leave')}
                    cancelLabel={t('common.unsavedChanges.stay')}
                />
            </>
        )
    }

    return (
        <>
        <div className={inStudio ? 'hidden' : 'contents'}>
        <CreatorStudio
            assistantRef={setAssistantHost}
            title={editingCharacter ? t('creation.character.editTitle') : t('creation.character.createTitle')}
            icon={<Icon icon={Drama} size={28} />}
            onBack={handleStudioBack}
            isLoading={isSubmitting}
            destination={editingCharacter ? undefined : <CreationDestination origin={creator.origin} />}
            nav={<StudioSectionNav items={navItems} />}
            headerActions={
                <>
                    {studioEntry}
                    <Button variant="primary" type="submit" form={FORM_ID} disabled={isSubmitting || draft.isHistorical || creator.readOnly}>
                        {isSubmitting
                            ? t('common.saving')
                            : editingCharacter
                              ? t('cardVersions.draft.saveButton')
                              : t('creation.character.create')}
                    </Button>
                    <CardDraftControls
                        cardType="character"
                        cardId={editingCharacter?.id ?? null}
                        cardName={name.trim() || t('creation.character.untitled')}
                        draft={draft}
                        onHydrate={(body) => hydrateFromCardBody(body as unknown as CharacterCardResponse)}
                        onDraftSaved={(body) => markClean(JSON.stringify(body))}
                        onPublished={() => {
                            void loadData({ silent: true })
                        }}
                        disabled={isSubmitting}
                        workspaceId={creator.cardWorkspaceId}
                        readOnly={creator.readOnly}
                    />
                </>
            }
            preview={
                <StudioPreviewDock
                    notice={assistantApplied || organizationWarnings.length > 0 ? (
                        <>
                            {assistantApplied && <GeneratedDraftNotice noun="character" />}
                            <OrganizationWarningNotice warnings={organizationWarnings} />
                        </>
                    ) : undefined}
                    footer={mediaPanel}
                >
                    <CharacterPreviewCard
                        name={name}
                        race={race}
                        description={description}
                        triggers={triggers}
                        attributes={guided.previewAttributes}
                        categories={guided.previewCategories}
                        imageUrl={imageUrl}
                    />
                </StudioPreviewDock>
            }
        >
            <form id={FORM_ID} onSubmit={handleSubmit} className="flex flex-col gap-6" onKeyDown={handleKeyDown}>
                {/* Archived workspace: every field and in-form action is read-only. */}
                <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-6">
                    {draft.isHistorical && draft.viewingVersionNumber != null && (
                        <HistoricalVersionBanner
                            versionNumber={draft.viewingVersionNumber}
                            onRestore={() => void handleRestoreHistorical()}
                            busy={draft.busy}
                        />
                    )}
                    <StudioSection
                        id={sections.identity.id}
                        icon={sections.identity.icon}
                        title={sections.identity.title}
                        description={sections.identity.description}
                    >
                        <CreatorField label={t('creation.character.role.label')}>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <button
                                    type="button"
                                    aria-pressed={role === 'character'}
                                    onClick={() => setCardRole('character')}
                                    className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                                        role === 'character'
                                            ? 'border-arcane-500/70 bg-arcane-500/15'
                                            : 'border-parchment-50/10 bg-ink-700 hover:border-arcane-500/45'
                                    }`}
                                >
                                    <Bot size={18} className="shrink-0 text-arcane-300" />
                                    <span>
                                        <span className="block font-ui text-sm font-semibold text-parchment-50">{t('creation.character.role.characterTitle')}</span>
                                        <span className="block font-narrative text-xs text-parchment-400">{t('creation.character.role.characterSubtitle')}</span>
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={role === 'persona'}
                                    onClick={() => setCardRole('persona')}
                                    className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                                        role === 'persona'
                                            ? 'border-ember-500/70 bg-ember-500/15'
                                            : 'border-parchment-50/10 bg-ink-700 hover:border-ember-500/45'
                                    }`}
                                >
                                    <UserCircle size={18} className="shrink-0 text-ember-300" />
                                    <span>
                                        <span className="block font-ui text-sm font-semibold text-parchment-50">{t('creation.character.role.personaTitle')}</span>
                                        <span className="block font-narrative text-xs text-parchment-400">{t('creation.character.role.personaSubtitle')}</span>
                                    </span>
                                </button>
                            </div>
                        </CreatorField>

                        {isPersona && (
                            <SwitchRow
                                variant="plain"
                                label={t('creation.character.role.useAsDefaultPersona')}
                                checked={isDefaultPersona}
                                onChange={setIsDefaultPersona}
                            />
                        )}

                        {!isPersona && (
                            <CreatorField
                                label={t('creation.character.role.defaultPersonaLabel')}
                                tooltip={t('creation.character.role.defaultPersonaHelper')}
                            >
                                <Select
                                    options={defaultPersonaOptions}
                                    value={defaultPersonaId}
                                    onChange={setDefaultPersonaId}
                                />
                            </CreatorField>
                        )}

                        <CreatorField
                            label={t('creation.character.fieldsForm.nameLabel')}
                            htmlFor="character-name"
                            required
                            error={nameError}
                            tooltip={t('creation.character.fieldsForm.nameTooltip')}
                        >
                            <CreatorInput
                                id="character-name"
                                value={name}
                                onChange={setName}
                                onBlur={() => markFieldTouched('name')}
                                autoFocus={!inStudio}
                                className="text-xl font-medium font-display"
                                placeholder={firstClass.name ?? t('creation.character.fieldsForm.namePlaceholder')}
                            />
                        </CreatorField>

                        <CreatorField
                            label={t('creation.character.fieldsForm.raceLabel')}
                            htmlFor="character-race"
                            required
                            error={raceError}
                            tooltip={t('creation.character.fieldsForm.raceTooltip')}
                        >
                            <SuggestInput
                                id="character-race"
                                value={race}
                                onChange={setRace}
                                onBlur={() => markFieldTouched('race')}
                                options={raceOptions}
                                placeholder={firstClass.race ?? t('creation.character.fieldsForm.racePlaceholder')}
                            />
                        </CreatorField>
                        {isAuthenticated && !draft.isHistorical && typeof version !== 'number' &&
                            <CharacterVisualPanel key={editingCharacter?.id ?? 'new'} visual={visual} cover={imageUrl}
                                workspaceId={creator.cardWorkspaceId} readOnly={visualReadOnly || isSubmitting} onOpenStudio={openStudio} />}
                    </StudioSection>
                </ReadOnlyFieldset>

                {/* The portrayal section stays outside the archived-workspace fieldset so the voice
                    field sample keeps playing there (05 §7.9, AC-C7); its fields and the voice
                    field's controls get their own read-only fieldsets. */}
                <StudioSection
                    id={sections.portrayal.id}
                    icon={sections.portrayal.icon}
                    title={sections.portrayal.title}
                    description={sections.portrayal.description}
                >
                    <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-5">
                        <CreatorField
                            label={t('creation.character.fieldsForm.descriptionLabel')}
                            htmlFor="character-description"
                            tooltip={t('creation.character.fieldsForm.descriptionTooltip')}
                        >
                            <CreatorTextarea
                                id="character-description"
                                value={description}
                                onChange={setDescription}
                                placeholder={firstClass.description ?? DESCRIPTION_GHOST[role]}
                                rows={6}
                            />
                            <UseExampleLink
                                value={description}
                                hint={firstClass.description ?? DESCRIPTION_GHOST[role]}
                                onUse={setDescription}
                            />
                            {!isPersona &&
                                description.trim().length >= 200 &&
                                !guided.values['personality.motivation']?.trim() &&
                                !guided.values['personality.fear']?.trim() &&
                                !guided.values['personality.secret']?.trim() && (
                                    <QualityHint>
                                        <Trans
                                            i18nKey="creation.character.qualityHint.portrait"
                                            components={[<a href="#drives" className="underline underline-offset-2" />]}
                                        />
                                    </QualityHint>
                                )}
                        </CreatorField>

                        {greetingVisible ? (
                            <CreatorField
                                label={t('creation.character.fieldsForm.greetingLabel')}
                                htmlFor="character-greeting"
                                tooltip={
                                    isPersona
                                        ? t('creation.character.fieldsForm.greetingTooltipPersona')
                                        : t('creation.character.fieldsForm.greetingTooltip')
                                }
                            >
                                <CreatorTextarea
                                    id="character-greeting"
                                    value={greeting}
                                    onChange={setGreeting}
                                    placeholder={firstClass.greeting ?? GREETING_GHOST}
                                    rows={2}
                                />
                                <UseExampleLink value={greeting} hint={firstClass.greeting} onUse={setGreeting} />
                            </CreatorField>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                <Chip
                                    onClick={() => setGreetingRevealed(true)}
                                    icon={<Icon icon={Plus} size={13} />}
                                    title={t('creation.character.fieldsForm.greetingTooltipPersona')}
                                >
                                    {t('creation.character.fieldsForm.greetingLabel')}
                                </Chip>
                            </div>
                        )}

                        <CreatorField
                            label={isPersona ? t('creation.character.fieldsForm.directionLabelPersona') : t('creation.character.fieldsForm.directionLabel')}
                            htmlFor="character-system-instructions"
                            tooltip={
                                isPersona
                                    ? t('creation.character.fieldsForm.directionTooltipPersona')
                                    : t('creation.character.fieldsForm.directionTooltip')
                            }
                        >
                            <CreatorTextarea
                                id="character-system-instructions"
                                value={systemInstructions}
                                onChange={setSystemInstructions}
                                placeholder={firstClass.system_instructions ?? DIRECTION_GHOST[role]}
                                rows={4}
                            />
                            <UseExampleLink
                                value={systemInstructions}
                                hint={firstClass.system_instructions}
                                onUse={setSystemInstructions}
                            />
                        </CreatorField>
                    </ReadOnlyFieldset>

                    {/* D38: no narration path speaks the user's persona, so persona cards get no
                        voice field or picker; their stored voice is still saved back unchanged. */}
                    {voicesEnabled && !isPersona && (
                        <CreatorField
                            label={t('creation.character.fieldsForm.voiceLabel')}
                            htmlFor="character-voice"
                            tooltip={t('creation.character.fieldsForm.voiceTooltip')}
                            // 05 §7.4: the save refused this voice (the form's save error says it too). The Field
                            // shows it in place of the helper; "Change" names it (Button does not read FieldContext).
                            error={voiceFieldErrorShown ? (
                                <span id={voiceFieldErrorId} data-testid="voice-field-error">{t(voiceFieldErrorShown)}</span>
                            ) : undefined}
                        >
                            <ReadOnlyFieldset disabled={creator.readOnly}>
                                <div ref={voiceFieldRef} className="flex items-center justify-between gap-3 rounded-lg border border-parchment-50/[.08] bg-ink-800/70 px-4 py-3">
                                    <div className="min-w-0">
                                        {hasAssignedVoice(voice) && isEffectiveVoice(effectiveVoice) ? (
                                            <>
                                                <EffectiveVoiceLabel stored={voice} effective={effectiveVoice} badgeContext={{ date: leavingVoice?.disable_at ?? null }} />
                                                {/* 05 §7.8 owner prompts (AC-K6): "Switch to {replacement}" rewrites the voice in the
                                                    form; "Choose a voice" / "Pick another" open the picker. */}
                                                <CardVoiceOwnerPrompts
                                                    className="mt-2"
                                                    stored={voice}
                                                    effective={effectiveVoice}
                                                    onSwitch={(next) => {
                                                        setVoice(next)
                                                        // The projection described the previous voice.
                                                        setEffectiveVoice(null)
                                                    }}
                                                    onChoose={() => setVoicePickerOpen(true)}
                                                    leavingItem={leavingVoice}
                                                    returnFocus={focusVoiceChange}
                                                    disabled={creator.readOnly}
                                                />
                                            </>
                                        ) : hasAssignedVoice(voice) ? (
                                            <p className="font-ui text-sm font-semibold text-parchment-50">{voiceDisplayName(voice) ?? t('voices.display.fallbackName')}</p>
                                        ) : (
                                            <p className="font-ui text-sm text-parchment-300">{t('creation.character.fieldsForm.voiceDefault')}</p>
                                        )}
                                    </div>
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        iconLeft={<Icon icon={AudioLines} size={14} />}
                                        aria-describedby={voiceFieldErrorShown ? voiceFieldErrorId : undefined}
                                        onClick={() => setVoicePickerOpen(true)}
                                    >
                                        {hasAssignedVoice(voice) ? t('creation.character.fieldsForm.voiceChange') : t('creation.character.fieldsForm.voiceChoose')}
                                    </Button>
                                </div>
                            </ReadOnlyFieldset>
                            {/* Outside the fieldset: in an archived workspace samples still play (AC-C7, 05 §7.9). */}
                            {hasAssignedVoice(voice) && heardVoiceKey && (
                                <VoiceFieldSample
                                    className="mt-2"
                                    voiceKey={heardVoiceKey}
                                    name={effectiveVoice?.display_name || voiceDisplayName(voice) || t('voices.display.fallbackName')}
                                    language={storedVoiceLanguage(voice)}
                                />
                            )}
                        </CreatorField>
                    )}
                </StudioSection>

                {/* StudioSection drops its top divider as a first child; the next section keeps it here. */}
                <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-6 [&>section:first-child]:border-t [&>section:first-child]:pt-6">
                    {voicesEnabled && !isPersona && (
                        <VoicePicker
                            open={voicePickerOpen}
                            title={name.trim() ? t('voices.picker.titleFor', { name: name.trim() }) : undefined}
                            memoryKey="character"
                            currentVoice={voice}
                            currentEffectiveVoice={effectiveVoice}
                            recommendedFor={voiceRecommendedFor}
                            language={storedVoiceLanguage(voice)}
                            onSelect={(next) => {
                                setVoice(next)
                                // The projection described the previous voice.
                                setEffectiveVoice(null)
                            }}
                            onClose={() => setVoicePickerOpen(false)}
                        />
                    )}

                    <GuidedSection section={sections.drives} guided={guided} />
                    {isPersona && <GuidedSection section={sections.boundaries} guided={guided} />}
                    {isPersona ? (
                        <>
                            <GuidedSection section={sections.ties} guided={guided} />
                            <GuidedSection section={sections.voice} guided={guided} />
                        </>
                    ) : (
                        <>
                            <GuidedSection section={sections.voice} guided={guided} />
                            <GuidedSection section={sections.ties} guided={guided} />
                        </>
                    )}

                    <StudioSection
                        id={sections.traits.id}
                        icon={sections.traits.icon}
                        title={sections.traits.title}
                        description={sections.traits.description}
                    >
                        <div className="flex flex-col gap-2.5">
                            <Eyebrow tone="muted">{t('creation.character.quickAddStats')}</Eyebrow>
                            <SuggestedAttributes
                                presets={STAT_PRESETS}
                                existingKeys={statKeys}
                                onAdd={(preset) => guided.addAttributeWith('stats', { key: preset.key, value: preset.value ?? '' })}
                            />
                        </div>

                        <AttributeManager
                            title={t('creation.character.attributeGroups')}
                            categories={guided.categories}
                            attributes={guided.attributes}
                            onAddCategory={guided.addCategory}
                            onDeleteCategory={guided.deleteCategory}
                            onAddAttribute={guided.addAttribute}
                            onUpdateAttribute={guided.updateAttribute}
                            onRemoveAttribute={guided.removeAttribute}
                        />
                    </StudioSection>

                    <StudioSection
                        id={sections.triggers.id}
                        icon={sections.triggers.icon}
                        title={sections.triggers.title}
                        description={sections.triggers.description}
                    >
                        <TriggersField
                            values={triggers}
                            onChange={setTriggers}
                            label={t('creation.character.fieldsForm.triggersLabel')}
                            helper={t('creation.character.fieldsForm.triggersHelper')}
                            placeholder={t('creation.character.fieldsForm.triggersPlaceholder')}
                        />
                        <TriggerHints triggers={triggers} hasContent={Boolean(description.trim())} />
                    </StudioSection>

                </ReadOnlyFieldset>
                <FormActions
                    onCancel={handleStudioBack}
                    submitLabel={editingCharacter ? t('cardVersions.draft.saveButton') : t('creation.character.actions.createCharacter')}
                    isSubmitting={isSubmitting}
                    disabled={draft.isHistorical || creator.readOnly}
                    error={saveError}
                />
            </form>
        </CreatorStudio>
        </div>
        {chatbot}
        {inStudio && <Suspense fallback={<LoadingSpinner />}>
            <CharaStudio {...studioCharacter} onBack={backToCard}
                onHome={() => guard.confirm(() => {
                    setEditingCharacter(null)
                    guard.skip(() => setPage('chara-studio', { hash: '#/chara-studio', replace: true }))
                })}
                guided={byChat} onGuided={setByChat} onChatHost={setStudioHost}
                suggestion={suggestion} onSuggestion={setSuggestion} onDirty={setStudioDirty} />
        </Suspense>}
        <Toast
            open={draftToast !== null}
            tone={draftToast?.tone ?? 'success'}
            title={draftToast?.message ?? ''}
            onClose={() => setDraftToast(null)}
            autoCloseMs={3000}
        />
        <ConfirmDialog
            {...guard.dialogProps}
            variant="danger"
            title={t('common.unsavedChanges.title')}
            message={t('common.unsavedChanges.body')}
            confirmLabel={t('common.unsavedChanges.leave')}
            cancelLabel={t('common.unsavedChanges.stay')}
        />
        </>
    )
}
