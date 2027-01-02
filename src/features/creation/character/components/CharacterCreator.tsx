import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * Character creator. Create mode opens on three ways in (have the card written
 * from a sentence, start blank, start from a template). The editor then shows
 * the essentials — a name and a description are enough to create the card —
 * over a list of optional categories that stay closed until opened, each with a
 * one-line summary. A recommended category the author does not use can be hidden
 * and brought back, and categories of their own are rows of the same list.
 * Everything serializes into the unchanged API payload.
 */

import type { FormEvent, KeyboardEvent } from 'react'
import { lazy, Suspense, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AudioLines, Bot, Palette, Plus, Save, UserCircle } from 'lucide-react'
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
import { STORED_FISH_MODEL } from '@/shared/voice/speechAdapters'
import { voiceFieldErrorKey } from '@/features/voices/voiceFieldError'
import { voiceWriteErrorMessage } from '@/features/voices/voiceWriteError'
import { useNavigation, useData, useAuth } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { ApiError } from '@/infrastructure/api'
import { readCardOrganization } from '@/infrastructure/api/workspaceContract'
import type { CharacterCardResponse } from '@/shared/types/aiCard.types'
import type { OrganizationWarning } from '@/shared/types/workspace.types'
import { AttributeList, type AttributeCategory } from '@/ui/components/common/AttributeList'
import { Badge, Button, Callout, Chip, Eyebrow, Icon, SegmentedControl, Select, SuggestInput, SwitchRow, type SelectOption } from '@/ui/primitives'
import {
    CreatorStudio,
    CreatorEssentials,
    CategoryRowGrid,
    StudioPreviewDock,
    CardDepthHeader,
    SuggestedAttributes,
    CreatorField,
    CreatorInput,
    CreatorTextarea,
    AssistantChatbot,
    cardAssistantAdapter,
    AiGeneratePanel,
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
    controlIn,
    guidedInput,
    toReviewItems,
    useCategoryRows,
    RestoredCopyNotice,
    useGeneratedCardDiscard,
    useAssistantColumn,
    type AttributePreset,
    WaitingCardChange,
} from '../../common/components'
import type { AssistantTargetMeta } from '../../common/components/assistant/useAssistant'
import {
    CopilotFields,
    CopilotWriting,
    asList,
    asText,
    copilotForm,
    copilotStep,
    guidedPlace,
    useCardCopilot,
    useCopilotChat,
    type CardPlace,
} from '../../common/copilot'
import {
    templateCardExamples,
    UseExampleLink,
    savedNameOwners,
    useCardDraft,
    isDraftChanged,
    reviewCard,
    useCardEditorRoute,
    useCreatorWorkspace,
    useDirtyPayload,
    useGuidedCard,
    useNewCardJournal,
    cardMinimumErrorKey,
    cardMinimumField,
    workspaceSaveErrorKey,
    type CardTemplate,
} from '../../common/engine'
import { useEditorImageChoice } from '@/features/imageProfiles/useImageGenerationProfile'
import { voiceSaveErrorKey } from '../../common/engine/useCreatorWorkspace'
import { buildCardEditHash, charaStudioHash, isPersonaCreatorHash, pageHash } from '@/features/gallery/galleryLinks'
import { useUnsavedChangesGuard } from '@/shared/hooks'
import { ConfirmDialog, LoadingSpinner } from '@/ui/components'
import { Toast } from '@/ui/primitives/Toast'
import { CreatorEntry, CreatorIntro } from '../../common/templates'
import { characterDepth, characterReview, type CharacterNextStep } from '../characterDepth'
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
const DESCRIPTION: CardPlace = { field: 'description' }
const GREETING: CardPlace = { field: 'greeting' }
const DIRECTION: CardPlace = { field: 'system_instructions' }
const RACE: CardPlace = { field: 'race' }
const TRIGGERS: CardPlace = { field: 'triggers' }

/** The recommended categories under the essentials. Each is a row that stays closed until opened. */
type DepthRow = 'drives' | 'boundaries' | 'voice' | 'ties' | 'media' | 'traits' | 'triggers' | 'chat'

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

/** A committed workspace switch starts a fresh form and assistant (docs/workspaces.md "Workspace-switch state machine"). */
export function CharacterCreator() {
    useFeatureFlags()
    const { workspaceEpoch } = useWorkspace()
    // Starting over (a discarded card, a dropped copy) is a fresh form too.
    const [formEpoch, setFormEpoch] = useState(0)
    return <CharacterCreatorForm key={`${workspaceEpoch}:${formEpoch}`} onStartOver={() => setFormEpoch((epoch) => epoch + 1)} />
}

function CharacterCreatorForm({ onStartOver }: { onStartOver: () => void }) {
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
    const column = useAssistantColumn()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [touched, setTouched] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    // 05 §7.4: a save refused for the picked voice (422) also shows on the voice field, for that voice only.
    const [voiceFieldError, setVoiceFieldError] = useState<{ key: string; voice: StoredCharacterVoice | null } | null>(null)
    const voiceFieldErrorId = useId()
    const [assistantApplied, setAssistantApplied] = useState(false)
    // The card Chara Studio's chat created in this visit: it is already saved, so it can be discarded.
    const [generatedId, setGeneratedId] = useState<string | null>(null)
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

    // The names the built-in categories save under, each with the row title the author sees.
    const nameOwners = useMemo(
        () => savedNameOwners(characterFields, Object.values(sections), defaultCategories, sections.traits.title),
        [characterFields, sections, defaultCategories],
    )

    // Per-field blur tracking gives early feedback; submit (`touched`) still
    // flags every untouched required field at once.
    const [touchedFields, setTouchedFields] = useState<{ name?: boolean; description?: boolean }>({})
    const markFieldTouched = (field: 'name' | 'description') =>
        setTouchedFields((prev) => (prev[field] ? prev : { ...prev, [field]: true }))

    // A new card needs a name and a description. A card that already exists may have been
    // saved without a description: it gets a nudge, never a refusal.
    const nameError = (touched || touchedFields.name) && !name.trim() ? t('creation.character.validation.nameRequired') : undefined
    const descriptionError = !editingCharacter && (touched || touchedFields.description) && !description.trim()
        ? t('creation.character.validation.descriptionRequired')
        : undefined

    const formRef = useRef<HTMLFormElement>(null)
    const [draftToast, setDraftToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null)
    const rows = useCategoryRows({
        cardType: 'character',
        formRef,
        guided,
        fields: characterFields,
        nameOwners,
        readOnly: creator.readOnly,
        onNotice: (message) => setDraftToast({ tone: 'success', message }),
    })
    const setRowOpen = (row: DepthRow, open: boolean) => rows.setOpen(row, open)
    const goToField = (selector: string, row?: DepthRow, fieldId?: string) => rows.goToField(selector, row, fieldId)
    /** A refused voice is named on the voice field, so the row that holds it opens. */
    const showVoiceFieldError = (key: string) => {
        setVoiceFieldError({ key, voice })
        setRowOpen('voice', true)
    }

    const statKeys = useMemo(
        () => (guided.attributes['stats'] || []).map((row) => row.key.toLowerCase()),
        [guided.attributes],
    )

    /**
     * Re-seed the form fields from a card body (published, draft, or restored version).
     * `keepDirty` is for a body that was never saved: what the author had written before a reload.
     */
    const hydrateFromCardBody = (card: CharacterCardResponse, { keepDirty = false }: { keepDirty?: boolean } = {}) => {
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
        if (!keepDirty) markClean()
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

    const isPersona = role === 'persona'
    const directionLabel = isPersona ? t('creation.character.fieldsForm.directionLabelPersona') : t('creation.character.fieldsForm.directionLabel')
    // The entry (three ways in) shows only when there's no card and no route id.
    const onEntry = !inStudio && template === undefined && !editingCharacter && !routeHasId
    const visualReadOnly = creator.readOnly || draft.isHistorical || typeof version === 'number'
    /** What the copilot writes goes into this form, field by field. Saving stays with the author. */
    const copilot = useCardCopilot({
        form: copilotForm({
            cardType: 'character',
            persona: isPersona,
            read: buildPayload,
            fields: {
                name: { label: t('creation.character.fieldsForm.nameLabel'), input: '#character-name', set: (value) => setName(asText(value)) },
                description: { label: t('creation.character.fieldsForm.descriptionLabel'), input: '#character-description', set: (value) => setDescription(asText(value)) },
                greeting: { label: t('creatorAids.essentials.greeting'), input: '#character-greeting', set: (value) => setGreeting(asText(value)) },
                system_instructions: { label: directionLabel, input: '#character-system-instructions', row: 'voice', set: (value) => setSystemInstructions(asText(value)) },
                race: { label: t('creation.character.fieldsForm.raceLabel'), input: '#character-race', row: 'media', set: (value) => setRace(asText(value)) },
                triggers: {
                    label: t('creation.character.fieldsForm.triggersLabel'), input: controlIn('#character-triggers'), row: 'triggers',
                    set: (value) => setTriggers(asList(value)),
                },
            },
            guided,
            guidedFields: characterFields,
            sections: { ...sections },
            defaults: { stats: { row: 'traits', input: '#character-traits [data-attribute-row] :is(input, textarea)' } },
            rows,
            enter: onEntry ? () => setTemplate(null) : undefined,
        }),
        readOnly: visualReadOnly || isSubmitting,
        isAuthenticated,
        onAuthRequired: openLoginModal,
        cardId: editingCharacter?.id ?? null,
        workspaceId: creator.cardWorkspaceId,
        writeCard: (...request) => creator.cardClient().writeOpenCard(...request),
        onNotice: (message) => setDraftToast({ tone: 'success', message }),
    })

    // Unsaved-changes protection: dirty when the payload drifted from the last
    // hydrated/saved baseline. Guards in-app navigation and tab close.
    const payloadJson = JSON.stringify(buildPayload())
    const { dirty, markClean } = useDirtyPayload(payloadJson)
    // A card that does not exist yet is kept in the tab, so a reload brings it back.
    const journal = useNewCardJournal({
        cardType: 'character',
        workspaceId: creator.origin?.workspaceId ?? null,
        active: !editingCharacter && !routeHasId && !bootstrapping,
        dirty,
        payload: payloadJson,
        form: { template: template?.id ?? null, copilot: copilot.memory },
        onRestore: (copy) => {
            hydrateFromCardBody(copy.payload as unknown as CharacterCardResponse, { keepDirty: true })
            setTemplate(CHARACTER_TEMPLATES.find((item) => item.id === copy.form.template) ?? null)
            copilot.restore(copy.form.copilot)
        },
        onUnavailable: () => setDraftToast({ tone: 'error', message: t('creatorAids.journal.unavailable') }),
    })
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
    // A chat reference that failed to save is fixed in the "Portrait and theme" row, so the row opens.
    // A read that failed holds nothing of the author's, so it waits there until the row is opened.
    const [shownVisualProblem, setShownVisualProblem] = useState(visual.problem)
    if (visual.problem !== shownVisualProblem) {
        setShownVisualProblem(visual.problem)
        if (visual.problem && visual.problem !== 'loadFailed') setRowOpen('media', true)
    }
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
        if (!name.trim() || (!editingCharacter && !description.trim())) {
            setTouched(true)
            throw new Error(t('creation.character.validation.nameAndDescriptionForTheme'))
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

    // Portrait + theme generators, inside the "Portrait and theme" row.
    const mediaPanel = (
        <MediaStudioSection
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
        const nameGiven = Boolean((identity?.name ?? name).trim())
        // A new card needs a name and a description wherever it is saved from (the server refuses it
        // otherwise); an existing card saves without the description. Chara Studio also asks for a race.
        const described = Boolean(editingCharacter) || Boolean((identity?.description ?? description).trim())
        const fromStudio = inStudio || Boolean(identity)
        const complete = nameGiven && described && (!fromStudio || Boolean((identity?.race ?? race).trim()))
        if (!complete) {
            if (!fromStudio) goToField(nameGiven ? '#character-description' : '#character-name')
            // Chara Studio has no form to point at: its save shows what the new card lacks.
            else if (nameGiven && !described) setSaveError(t(cardMinimumErrorKey('description')))
            return
        }
        if (isSubmitting) return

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
                if (fieldKey) showVoiceFieldError(fieldKey)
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
            if (fieldKey) showVoiceFieldError(fieldKey)
            // The server refused the new card for a blank name or description: say which and, in the
            // form, go there. Chara Studio shows the message next to its save.
            const missing = cardMinimumField(error)
            if (missing && !inStudio) goToField(`#character-${missing}`)
            setSaveError(
                missing
                    ? t(cardMinimumErrorKey(missing))
                    : voiceError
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

    /** Chara Studio's chat edits the saved card itself: its result replaces what the form holds. */
    const applyAssistantCard = (card: CharacterCardResponse, meta?: AssistantTargetMeta) => {
        hydrateFromCardBody(card)
        const applied = toCharacter(card)
        // A generated/assistant card created here lives at the origin even if the response omits it.
        if (!editingCharacter) creator.rememberCreated(applied.organization)
        setOrganizationWarnings(meta?.organizationWarnings ?? [])
        setEditingCharacter(applied)
        const newId = card.id || card.uuid || null
        if (!editingCharacter && newId) void visual.attach(newId)
        if (!editingCharacter) setGeneratedId(newId)
        savedIdRef.current = newId
        if (newId) replaceHash(savedHash(newId))
        // An edit of the saved card went into its draft: hold that draft's stamp, or the next
        // Save or Publish from this editor is refused as if someone else had changed it.
        if (newId && editingCharacter?.id === newId) void draft.adoptLatest()
        setAssistantApplied(true)
        // A picked template's scaffolding survives.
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

    const discard = useGeneratedCardDiscard({
        cardId: generatedId && generatedId === editingCharacter?.id && !draft.isHistorical ? generatedId : null,
        cardName: name.trim() || t('creation.character.untitled'),
        readOnly: creator.readOnly,
        deleteCard: (id) => creator.cardClient().deleteCharacter(id),
        onDiscarded: () => {
            setEditingCharacter(null)
            // The card is gone: nothing here is left to lose, and its address goes with it.
            guard.skip(() => replaceHash(pageHash(inStudio ? 'chara-studio' : 'character')))
            void loadData({ silent: true })
            onStartOver()
        },
        onError: (message) => setDraftToast({ tone: 'error', message }),
    })
    /** Drop the copy that was put back and open the creator blank. The notice asks first: it is unsaved work. */
    const startOver = () => {
        journal.clear()
        onStartOver()
    }

    const handleBack = () => {
        guard.confirm(() => {
            setEditingCharacter(null)
            // Opened from the Library: Back restores its captured folder/search/scroll.
            if (!creator.returnToLibrary(null)) goBack('landing')
        })
    }

    /** Back from the form: to the entry while creating, to the library otherwise. */
    const handleStudioBack = () => {
        if (!editingCharacter && template !== undefined) {
            copilot.stop()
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

    const firstClass = templateCardExamples(t, template)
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

    const depthFacts = { role, name, description, greeting, triggerCount: triggers.length, values: guided.values }
    const depth = characterDepth(depthFacts)
    // The tie each role is offered first: a persona's bonds, a character's allies.
    const tieField = isPersona ? 'ties.bonds' : 'ties.allies'
    const stepActions: Record<CharacterNextStep, (() => void) | undefined> = {
        name: () => goToField('#character-name'),
        description: () => goToField('#character-description'),
        describeMore: () => goToField('#character-description'),
        motivation: () => goToField(guidedInput('personality.motivation'), 'drives', 'personality.motivation'),
        greeting: () => goToField('#character-greeting'),
        stake: () => goToField(guidedInput('personality.fear'), 'drives', 'personality.fear'),
        tie: () => goToField(guidedInput(tieField), 'ties', tieField),
        done: undefined,
    }
    // What each step asks for, for the copilot to write it.
    const stepPlaces: Partial<Record<CharacterNextStep, CardPlace>> = {
        description: DESCRIPTION,
        motivation: guidedPlace(characterFields, 'personality.motivation'),
        greeting: GREETING,
        stake: guidedPlace(characterFields, 'personality.fear'),
        tie: guidedPlace(characterFields, tieField),
    }
    const suggest = (step: CharacterNextStep) => () => {
        const place = stepPlaces[step]
        if (place) copilot.suggest(place)
    }
    // The review gathers what the card is missing. The copilot can write some of it; each other fix takes the author to the field.
    const review = toReviewItems(
        t,
        reviewCard({ name, description, triggers, categories: rows.ownCategories() }, characterReview(depthFacts)),
        {
            noName: stepActions.name,
            noDescription: stepActions.description,
            shortDescription: stepActions.describeMore,
            broadTrigger: (finding) => setTriggers((current) => current.filter((trigger) => trigger !== finding.ref)),
            noGreeting: stepActions.greeting,
            noMotivation: stepActions.motivation,
            emptyCategory: (finding) => rows.goToCategory(finding.ref ?? ''),
            emptyCategoryFields: (finding) => rows.goToCategory(finding.ref ?? ''),
        },
        { what: 'description', readOnly: creator.readOnly },
        { noDescription: suggest('description'), noGreeting: suggest('greeting'), noMotivation: suggest('motivation') },
    )
    const copilotChat = useCopilotChat(copilot, { dirty, review, level: depth.level })

    const { sectionHasData } = rows
    const defaultRows = defaultCategories.flatMap((category) => guided.attributes[category.id] ?? [])
    const traitCount = defaultRows.filter((row) => row.key.trim()).length

    const { row: depthRow, guidedRow, tail: categoryTail } = rows.list<DepthRow>({
        order: isPersona
            ? ['drives', 'boundaries', 'ties', 'voice', 'traits', 'media', 'triggers', 'chat']
            : ['drives', 'voice', 'ties', 'traits', 'media', 'triggers', 'chat'],
        titles: {
            drives: sections.drives.title,
            boundaries: sections.boundaries.title,
            voice: sections.voice.title,
            ties: sections.ties.title,
            media: t('creation.character.depth.rows.media.title'),
            traits: sections.traits.title,
            triggers: sections.triggers.title,
            chat: t('creation.character.depth.rows.chat.title'),
        },
        // A category that holds something is never hidden, so each row says whether it does.
        hasData: {
            drives: sectionHasData(sections.drives),
            boundaries: sectionHasData(sections.boundaries),
            voice: sectionHasData(sections.voice) || Boolean(systemInstructions.trim()) || (voicesEnabled && !isPersona && hasAssignedVoice(voice)),
            ties: sectionHasData(sections.ties),
            media: Boolean(
                race.trim() || imageUrl || themeSongUrl || visual.dirty || visual.saved?.primary_asset_id
                || visual.saved?.resources?.length || visual.saved?.templates?.length || visual.saved?.drafts?.length,
            ),
            traits: defaultRows.some((row) => row.key.trim() || row.value.trim()),
            triggers: triggers.length > 0,
            chat: isPersona ? isDefaultPersona : Boolean(defaultPersonaId),
        },
    })

    // A new card is created from the essentials alone, so its create row sits right under them.
    const formActions = (
        <FormActions
            hint={t(isPersona ? 'creatorAids.essentials.cta.persona' : 'creatorAids.essentials.cta.character')}
            submitLabel={t('creation.character.actions.createCharacter')}
            isSubmitting={isSubmitting}
            disabled={draft.isHistorical || creator.readOnly || copilot.writing !== null}
            error={saveError}
        />
    )
    const draftControls = (part: 'status' | 'actions') => (
        <CardDraftControls
            part={part}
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
    )
    const destination = creator.origin ? <CreationDestination origin={creator.origin} /> : undefined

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
    // The entry has no column: the copilot opens over the page there. In Chara Studio the chat
    // works on the saved card itself, as it always has, so there it is the plain assistant.
    const chatbot = (<>
        <AssistantChatbot
            launcherHost={assistantHost}
            {...column.panel({ away: onEntry, fresh: !editingCharacter })}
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
                propose: !inStudio,
                sources: copilot.sources.references,
            }}
            copilot={inStudio ? undefined : copilotChat}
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
    // entry → form transition never remounts an in-flight conversation.
    if (onEntry) {
        return (
            <>
                <CreatorIntro
                    assistantRef={setAssistantHost}
                    title={t('creatorAids.bar.newTitle.character')}
                    onBack={handleBack}
                    destination={destination}
                    actions={studioEntry}
                >
                    <CreatorEntry
                        heading={t('creatorAids.entry.question.character')}
                        subheading={t('creatorAids.entry.sub.character')}
                        generator={
                            <ReadOnlyFieldset disabled={creator.readOnly}>
                                <AiGeneratePanel
                                    noun={t('streaming.nouns.character')}
                                    label={t('creatorAids.entry.question.character')}
                                    example={t('creatorAids.entry.example.character')}
                                    idea={copilot.idea}
                                    onGenerate={copilot.create}
                                />
                            </ReadOnlyFieldset>
                        }
                        // Blank keeps the standard fields ready inside their rows; nothing is filled in.
                        onBlank={() => setTemplate(null)}
                        blankHint={t('creation.character.entry.blankHint')}
                        templates={CHARACTER_TEMPLATES}
                        onPick={pickTemplate}
                    />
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
        <CopilotFields.Provider value={copilot}>
        <div className={inStudio ? 'hidden' : 'contents'}>
        <CreatorStudio
            assistantRef={setAssistantHost}
            side={column.side}
            title={editingCharacter
                ? name.trim() || t('creation.character.editTitle')
                : t(isPersona ? 'creatorAids.bar.newTitle.persona' : 'creatorAids.bar.newTitle.character')}
            onBack={handleStudioBack}
            isLoading={isSubmitting}
            status={editingCharacter ? draftControls('status') : <>
                <Badge tone="neutral">{t('creatorAids.bar.unsaved')}</Badge>
                {destination}
            </>}
            headerActions={
                <>
                    {studioEntry}
                    {/* A new card is created from the row under its essentials; a saved one saves its draft here. */}
                    {editingCharacter && (
                        <Button variant={draft.hasDraft ? 'secondary' : 'primary'} size="sm" className="min-h-11" type="submit" form={FORM_ID}
                            iconLeft={<Icon icon={Save} size={16} />} disabled={isSubmitting || draft.isHistorical || creator.readOnly}>
                            {isSubmitting ? t('common.saving') : t('cardVersions.draft.saveButton')}
                        </Button>
                    )}
                    {editingCharacter && draftControls('actions')}
                </>
            }
            notices={editingCharacter && <>
                {saveError && <Callout tone="danger" role="alert">{saveError}</Callout>}
                <WaitingCardChange
                    cardId={editingCharacter.id}
                    workspaceId={creator.cardWorkspaceId}
                    draft={draft}
                    dirty={dirty}
                    readOnly={creator.readOnly}
                    copilot={copilot}
                    onHydrate={(body) => hydrateFromCardBody(body as unknown as CharacterCardResponse)}
                    onNotice={(tone, message) => setDraftToast({ tone, message })}
                />
            </>}
            preview={
                <StudioPreviewDock
                    notice={(assistantApplied && !discard.notice) || organizationWarnings.length > 0 ? (
                        <>
                            {assistantApplied && !discard.notice && <GeneratedDraftNotice noun="character" />}
                            <OrganizationWarningNotice warnings={organizationWarnings} />
                        </>
                    ) : undefined}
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
            <form id={FORM_ID} ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-4" onKeyDown={handleKeyDown}>
                <CopilotWriting copilot={copilot} />
                {/* Archived workspace: every field and in-form action is read-only. */}
                <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-4">
                    {draft.isHistorical && draft.viewingVersionNumber != null && (
                        <HistoricalVersionBanner
                            versionNumber={draft.viewingVersionNumber}
                            onRestore={() => void handleRestoreHistorical()}
                            busy={draft.busy}
                        />
                    )}
                    {journal.restored && <RestoredCopyNotice onStartOver={startOver} onDismiss={journal.dismissRestored} />}
                    {discard.notice}
                    <CreatorEssentials>
                        <SegmentedControl<CharacterRole>
                            aria-label={t('creation.character.role.label')}
                            showLabels
                            className="self-start"
                            options={[
                                { value: 'character', label: t('creation.character.role.characterTitle'), icon: <Icon icon={Bot} size={16} className="text-arcane-300" /> },
                                { value: 'persona', label: t('creation.character.role.personaTitle'), icon: <Icon icon={UserCircle} size={16} className="text-ember-300" /> },
                            ]}
                            value={role}
                            onChange={setCardRole}
                        />

                        <CreatorField
                            label={t('creation.character.fieldsForm.nameLabel')}
                            htmlFor="character-name"
                            requirement="required"
                            error={nameError}
                        >
                            <CreatorInput
                                id="character-name"
                                value={name}
                                onChange={setName}
                                onBlur={() => markFieldTouched('name')}
                                autoFocus={!inStudio}
                                placeholder={firstClass.name ?? t('creation.character.fieldsForm.namePlaceholder')}
                            />
                        </CreatorField>

                        <CreatorField
                            label={t('creation.character.fieldsForm.descriptionLabel')}
                            htmlFor="character-description"
                            requirement={editingCharacter ? undefined : 'requiredFeminine'}
                            error={descriptionError}
                            place={DESCRIPTION}
                        >
                            <CreatorTextarea
                                id="character-description"
                                value={description}
                                onChange={setDescription}
                                onBlur={() => markFieldTouched('description')}
                                placeholder={firstClass.description ?? t(isPersona ? 'creatorAids.placeholders.persona' : 'creatorAids.placeholders.character')}
                                rows={3}
                                className="font-narrative! text-body"
                            />
                            <UseExampleLink
                                value={description}
                                hint={firstClass.description ?? t(isPersona ? 'creatorAids.examples.character.descriptionPersona' : 'creatorAids.examples.character.description')}
                                onUse={setDescription}
                            />
                            {editingCharacter && !description.trim() && (
                                <QualityHint>{t('creation.character.qualityHint.noDescription')}</QualityHint>
                            )}
                        </CreatorField>

                        {greetingVisible ? (
                            <CreatorField
                                label={t('creatorAids.essentials.greeting')}
                                htmlFor="character-greeting"
                                requirement="optional"
                                place={GREETING}
                            >
                                <CreatorTextarea
                                    id="character-greeting"
                                    value={greeting}
                                    onChange={setGreeting}
                                    placeholder={firstClass.greeting ?? t('creatorAids.placeholders.greeting')}
                                    rows={2}
                                    className="font-narrative! text-body"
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
                                    {t('creatorAids.essentials.greeting')}
                                </Chip>
                            </div>
                        )}

                        {!editingCharacter && formActions}
                    </CreatorEssentials>
                </ReadOnlyFieldset>

                {/* The rows stay outside the archived-workspace fieldset so they still open there, and so
                    the voice field sample keeps playing (05 §7.9, AC-C7). Each row disables its own fields. */}
                <section aria-labelledby="character-depth-heading" className="mt-2 flex flex-col gap-2 border-t border-line-faint pt-3.5">
                    <CardDepthHeader
                        headingId="character-depth-heading"
                        level={depth.level}
                        step={copilotStep(creator.readOnly ? null : copilot, {
                            text: t(`creation.character.depth.next.${depth.next}.text`),
                            actionLabel: depth.next === 'done' || creator.readOnly ? undefined : t(`creation.character.depth.next.${depth.next}.action`),
                            onAction: stepActions[depth.next],
                        }, stepPlaces[depth.next], t)}
                    />

                    <CategoryRowGrid>
                    {guidedRow('drives', sections.drives)}
                    {isPersona && guidedRow('boundaries', sections.boundaries)}
                    {isPersona && guidedRow('ties', sections.ties)}
                    {guidedRow('voice', sections.voice, {
                        total: 1 + (voicesEnabled && !isPersona ? 1 : 0),
                        labels: [
                            ...(systemInstructions.trim() ? [directionLabel] : []),
                            ...(voicesEnabled && !isPersona && hasAssignedVoice(voice) ? [voiceDisplayName(voice) ?? t('voices.display.fallbackName')] : []),
                        ],
                        content: (
                            <>
                                <ReadOnlyFieldset disabled={creator.readOnly}>
                                    <CreatorField
                                        label={directionLabel}
                                        htmlFor="character-system-instructions"
                                        place={DIRECTION}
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
                                            placeholder={firstClass.system_instructions ?? t(isPersona ? 'creatorAids.examples.character.directionPersona' : 'creatorAids.examples.character.direction')}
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
                                                        <p className="font-ui text-label font-semibold text-parchment-50">{voiceDisplayName(voice) ?? t('voices.display.fallbackName')}</p>
                                                    ) : (
                                                        <p className="font-ui text-label text-parchment-300">{t('creation.character.fieldsForm.voiceDefault')}</p>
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
                                                model={voice.provider === 'fish_audio' ? voice.model_id ?? STORED_FISH_MODEL : undefined}
                                                name={effectiveVoice?.display_name || voiceDisplayName(voice) || t('voices.display.fallbackName')}
                                                language={storedVoiceLanguage(voice)}
                                            />
                                        )}
                                    </CreatorField>
                                )}
                            </>
                        ),
                    })}
                    {!isPersona && guidedRow('ties', sections.ties)}

                    {depthRow(
                        'traits',
                        traitCount > 0 ? t('creation.character.depth.rows.traits', { count: traitCount }) : t('creatorAids.rows.noTraits'),
                        <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-5">
                            <div className="flex flex-col gap-2.5">
                                <Eyebrow tone="muted">{t('creation.character.quickAddStats')}</Eyebrow>
                                <SuggestedAttributes
                                    presets={STAT_PRESETS}
                                    existingKeys={statKeys}
                                    onAdd={(preset) => guided.addAttributeWith('stats', { key: preset.key, value: preset.value ?? '' })}
                                />
                            </div>

                            {defaultCategories.map((category) => (
                                <AttributeList
                                    key={category.id}
                                    category={category}
                                    attributes={guided.attributes[category.id] ?? []}
                                    onAddAttribute={() => guided.addAttribute(category.id)}
                                    onUpdateAttribute={(index, field, value) => guided.updateAttribute(category.id, index, field, value)}
                                    onRemoveAttribute={(index) => guided.removeAttribute(category.id, index)}
                                />
                            ))}
                        </ReadOnlyFieldset>,
                    )}

                    {depthRow(
                        'media',
                        [imageUrl && t('creation.character.depth.rows.media.portrait'), themeSongUrl && t('creation.character.depth.rows.media.theme')]
                            .filter(Boolean)
                            .join(', ') || t('creatorAids.rows.noImage'),
                        <div className="flex flex-col gap-6">
                            <ReadOnlyFieldset disabled={creator.readOnly}>
                                <CreatorField
                                    label={t('creation.character.fieldsForm.raceLabel')}
                                    htmlFor="character-race"
                                    place={RACE}
                                    tooltip={t('creation.character.fieldsForm.raceTooltip')}
                                >
                                    <SuggestInput
                                        id="character-race"
                                        value={race}
                                        onChange={setRace}
                                        options={raceOptions}
                                        placeholder={firstClass.race ?? t('creation.character.fieldsForm.racePlaceholder')}
                                    />
                                </CreatorField>
                            </ReadOnlyFieldset>
                            {mediaPanel}
                            {isAuthenticated && !draft.isHistorical && typeof version !== 'number' && (
                                <ReadOnlyFieldset disabled={creator.readOnly}>
                                    <CharacterVisualPanel key={editingCharacter?.id ?? 'new'} visual={visual} cover={imageUrl}
                                        workspaceId={creator.cardWorkspaceId} readOnly={visualReadOnly || isSubmitting} onOpenStudio={openStudio} />
                                </ReadOnlyFieldset>
                            )}
                        </div>,
                    )}

                    {depthRow(
                        'triggers',
                        triggers.length > 0 ? t('creatorAids.rows.triggers', { count: triggers.length }) : t('creatorAids.rows.noTriggers'),
                        <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-5">
                            <TriggersField
                                values={triggers}
                                onChange={setTriggers}
                                label={t('creation.character.fieldsForm.triggersLabel')}
                                helper={t('creation.character.fieldsForm.triggersHelper')}
                                placeholder={t('creation.character.fieldsForm.triggersPlaceholder')}
                                place={TRIGGERS}
                            />
                            <TriggerHints triggers={triggers} hasContent={Boolean(description.trim())} />
                        </ReadOnlyFieldset>,
                    )}

                    {depthRow(
                        'chat',
                        isPersona
                            ? isDefaultPersona
                                ? t('creatorAids.rows.isDefault')
                                : t('creatorAids.rows.notDefault')
                            : (defaultPersonaId && defaultPersonaOptions.find((option) => option.value === defaultPersonaId)?.label)
                                || t('creatorAids.rows.globalPersona'),
                        <ReadOnlyFieldset disabled={creator.readOnly}>
                            {isPersona ? (
                                <SwitchRow
                                    variant="plain"
                                    label={t('creation.character.role.useAsDefaultPersona')}
                                    checked={isDefaultPersona}
                                    onChange={setIsDefaultPersona}
                                />
                            ) : (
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
                        </ReadOnlyFieldset>,
                    )}

                    {/* The author's own categories are rows of the same list, after the recommended ones. */}
                    {categoryTail([
                        t('creation.character.depth.suggested.occupation'),
                        t('creation.character.depth.suggested.backstory'),
                        t('creation.character.depth.suggested.appearance'),
                        t('creation.character.depth.suggested.inventory'),
                    ])}
                    </CategoryRowGrid>
                </section>

                {voicesEnabled && !isPersona && (
                    <ReadOnlyFieldset disabled={creator.readOnly}>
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
                    </ReadOnlyFieldset>
                )}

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
        {discard.dialog}
        <ConfirmDialog
            {...guard.dialogProps}
            variant="danger"
            title={t('common.unsavedChanges.title')}
            message={t('common.unsavedChanges.body')}
            confirmLabel={t('common.unsavedChanges.leave')}
            cancelLabel={t('common.unsavedChanges.stay')}
        />
        </CopilotFields.Provider>
    )
}
