/**
 * Adventure creator. Create mode opens on three ways in (have the adventure
 * written from a sentence, start blank, start from a template). The editor then
 * shows the essentials — the premise, and a name proposed from it until the
 * author writes one — over a list of optional categories that stay closed until
 * opened: who takes part first, then the opening, stakes and the rest. A
 * recommended category the author does not use can be hidden and brought back,
 * and categories of their own are rows of the same list.
 *
 * A selected card is copied into the template. Editing the scene keeps those
 * copies until a selector explicitly changes them, even if the library changes.
 *
 * A saved template is versioned like a character, world or item: edits save to a
 * private draft, Publish makes the draft the live template (the one new sessions
 * start from) and adds a version. Media is the one exception, set at once on both.
 */

import type { FormEvent, KeyboardEvent, ReactNode } from 'react'
import { useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Adventure, Character, World } from '@/shared'
import { readWorldPlaceType } from '@/shared'
import { useNavigation, useData, useAuth } from '@/app/hooks'
import { buildCardEditHash } from '@/features/gallery/galleryLinks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { ApiError } from '@/infrastructure/api'
import type { AdventureTemplateCardResponse } from '@/shared/types/aiCard.types'
import { transformTemplates } from '@/utils/cardTransforms'
import { AttributeList, type AttributeCategory } from '@/ui/components/common/AttributeList'
import { Save } from 'lucide-react'
import { Badge, Button, Callout, Eyebrow, Icon } from '@/ui/primitives'
import { isAiCharacterCard, personaCandidates } from '@/utils/characterRoles'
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
    TriggersField,
    FormActions,
    CardDraftControls,
    HistoricalVersionBanner,
    QualityHint,
    TriggerHints,
    type AttributePreset,
    CreationDestination,
    ReadOnlyFieldset,
    controlIn,
    guidedInput,
    toReviewItems,
    useCategoryRows,
    RestoredCopyNotice,
    useAssistantColumn,
    WaitingCardChange,
} from '../../common/components'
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
    isDraftChanged,
    reviewCard,
    savedNameOwners,
    useCardDraft,
    useCreatorWorkspace,
    useDirtyPayload,
    useGuidedCard,
    useNewCardJournal,
    cardMinimumErrorKey,
    cardMinimumField,
    workspaceSaveErrorKey,
    type CardTemplate,
} from '../../common/engine'
import { voiceSaveErrorKey } from '../../common/engine/useCreatorWorkspace'
import { useUnsavedChangesGuard } from '@/shared/hooks'
import type { CreatedCardRef } from '@/features/library/creationOrigin'
import { ConfirmDialog } from '@/ui/components'
import { Toast } from '@/ui/primitives/Toast'
import { CreatorEntry, CreatorIntro } from '../../common/templates'
import { adventureDepth, adventureReview, proposeAdventureName, type AdventureNextStep } from '../adventureDepth'
import { getAdventureFields, getAdventureSections } from '../fields'
import { ADVENTURE_TEMPLATES } from '../templates'
import { CastSelector, PersonaSelector, WorldSelector } from './scene'
import { AdventurePreviewCard } from './preview'

// One-click presets for the default "Objectives" category.
const OBJECTIVE_PRESETS: AttributePreset[] = [
    { key: 'Primary objective' },
    { key: 'Hidden objective' },
    { key: 'Personal stake' },
]

const FORM_ID = 'adventure-form'
/** The premise is what the card stores as its description. */
const PREMISE: CardPlace = { field: 'description' }
const TRIGGERS: CardPlace = { field: 'triggers' }

/** The recommended categories under the essentials. Each is a row that stays closed until opened. */
type AdventureRow = 'who' | 'opening' | 'stakes' | 'opposition' | 'objectives' | 'direction' | 'media' | 'triggers'

/** The first control of "Who takes part", for moving the focus into it. */
const WHO_FIRST_CONTROL = '#adventure-who [role="region"] :is(input, button)'

interface Scene {
    persona?: Character
    cast: Character[]
    worlds: World[]
}

function sceneOf(template?: Adventure | null): Scene {
    return {
        persona: template?.persona,
        cast: template?.characters ?? [],
        worlds: template?.worlds ?? (template?.world ? [template.world] : []),
    }
}

// Show the name and description that will actually be saved. Distinct copies
// can have the same library origin. Local keys stay in the selector only.
function sceneChoices<T extends Character | World>(library: T[], members: T[]) {
    const selected = new Set<string>()
    const copies = members.map((member, position) => {
        const origin = member.source_card_id || member.id
        const id = origin && !selected.has(origin) ? origin : `snapshot:${position}`
        selected.add(id)
        return { ...member, id }
    })
    return { ids: [...selected], choices: [...copies, ...library.filter(card => !selected.has(card.id))] }
}

const EMBEDDED_CHARACTER_FIELDS = [
    'source_card_id', 'name', 'alias', 'role', 'is_default_persona', 'default_persona_id', 'race', 'description',
    'category', 'triggers', 'greeting', 'system_instructions', 'image_url', 'theme_song_url',
] as const
const EMBEDDED_WORLD_FIELDS = [
    'source_card_id', 'name', 'alias', 'type', 'description', 'category', 'triggers', 'image_url', 'theme_song_url',
] as const

function embeddedCard(card: Character | World, fields: readonly string[]) {
    // The stored template keeps the voice of its snapshot. A fresh library
    // selection is a link, not a voice pick. Never echo effective projections.
    const savedVoice = 'voice' in card && (!card.id || card.source_card_id) ? card.voice : undefined
    const kept = Object.fromEntries(Object.entries(card)
        .filter(([key, value]) => fields.includes(key) && value != null && !(key.endsWith('_url') && value === '')))
    return {
        ...kept, name: card.name ?? '', description: card.description ?? '',
        ...(card.source_card_id || card.id ? { source_card_id: card.source_card_id || card.id } : {}),
        ...(savedVoice ? { voice: savedVoice } : {}),
    }
}

function toTemplate(card: AdventureTemplateCardResponse): Adventure {
    return transformTemplates([card])[0]
}

/** One part of who takes part, read from a card the way a saved one is. */
const sceneIn = (part: Partial<Record<'persona' | 'characters' | 'world', unknown>>): Scene => sceneOf(toTemplate(part as AdventureTemplateCardResponse))

/** Whoever a value names: a comparison lists the people and places, not their whole cards. */
const namesIn = (value: unknown) => (Array.isArray(value) ? value : [value]).map((card: { name?: string } | null) => card?.name ?? '').filter(Boolean)

/** One of the choices inside "Who takes part": a named group, a heading over its selector. */
function SceneChoice({ title, description, right, children }: { title: string; description?: string; right?: ReactNode; children: ReactNode }) {
    const headingId = useId()
    return (
        <div role="group" aria-labelledby={headingId} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    <h4 id={headingId} className="font-ui text-label font-semibold text-parchment-50">{title}</h4>
                    {description && <p className="mt-0.5 font-ui text-caption text-parchment-300">{description}</p>}
                </div>
                {right}
            </div>
            {children}
        </div>
    )
}

/** A committed workspace switch starts a fresh form and assistant (docs/workspaces.md "Workspace-switch state machine"). */
export function AdventureCreator() {
    const { workspaceEpoch } = useWorkspace()
    // Starting over (a dropped copy) is a fresh form too.
    const [formEpoch, setFormEpoch] = useState(0)
    return <AdventureCreatorForm key={`${workspaceEpoch}:${formEpoch}`} onStartOver={() => setFormEpoch((epoch) => epoch + 1)} />
}

function AdventureCreatorForm({ onStartOver }: { onStartOver: () => void }) {
    const { t } = useTranslation()
    const { setPage, goBack, cardEdit, replaceHash } = useNavigation()
    const {
        characters,
        worlds,
        isLoading: dataLoading,
        editingTemplate,
        setEditingTemplate,
        setEditingCharacter,
        setEditingWorld,
        loadData,
    } = useData()
    const { isAuthenticated, openLoginModal } = useAuth()
    // Workspace R1: new templates save to the captured origin; existing ones stay in their own workspace.
    const creator = useCreatorWorkspace(editingTemplate)

    // One minimal default component; `id`/`name` are saved-card data; description is display copy.
    const defaultCategories = useMemo<AttributeCategory[]>(
        () => [{ id: 'objectives', name: 'Objectives', type: 'detail', description: t('creation.adventure.objectivesCategory.description') }],
        [t],
    )

    const adventureFields = useMemo(() => getAdventureFields(t), [t])
    const adventureSections = useMemo(() => getAdventureSections(t), [t])

    const [scenario, setScenario] = useState(editingTemplate?.scenario ?? '')
    // The name follows the premise until the author writes one. A saved adventure keeps the name it has.
    const [name, setName] = useState(editingTemplate?.name ?? '')
    const [ownName, setOwnName] = useState(Boolean(editingTemplate?.name?.trim()))
    const [scene, setScene] = useState(() => sceneOf(editingTemplate))
    const [triggers, setTriggers] = useState<string[]>(editingTemplate?.triggers ?? [])
    const [imageUrl, setImageUrl] = useState<string | undefined>(editingTemplate?.image_url)
    const [themeSongUrl, setThemeSongUrl] = useState<string | undefined>(editingTemplate?.theme_song_url)
    // Template id resolved at save time, so theme persistence never races `editingTemplate` state.
    const savedIdRef = useRef<string | null>(editingTemplate?.id ?? null)
    const [assistantHost, setAssistantHost] = useState<HTMLDivElement | null>(null)
    const column = useAssistantColumn()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [showErrors, setShowErrors] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    // undefined = template gallery (create mode); a pick (or null = empty/skip) shows the form.
    const [template, setTemplate] = useState<CardTemplate | null | undefined>(editingTemplate ? null : undefined)

    const guided = useGuidedCard({ fields: adventureFields, defaults: defaultCategories, entity: editingTemplate })

    /** Re-seed the form from a template body (published, draft, restored or a past version). */
    const hydrateFromCardBody = (card: AdventureTemplateCardResponse, { keepDirty = false }: { keepDirty?: boolean } = {}) => {
        setScenario(card.description ?? '')
        setName(card.name ?? '')
        setOwnName(Boolean(card.name?.trim()))
        setTriggers(card.triggers ?? [])
        setImageUrl(card.image_url)
        setThemeSongUrl(card.theme_song_url)
        setScene(sceneOf(toTemplate(card)))
        guided.hydrateFrom(card, { preserveActive: true })
        // The hydrated body is the persisted state — re-baseline dirty tracking. A body that was
        // never saved (what the author had written before a reload) stays unsaved work.
        if (!keepDirty) markClean()
    }

    // LinkedEditorGate opened a linked template before this editor mounted; the link's
    // `version=` still picks the draft, the latest published body or a past version (read-only).
    const version = cardEdit?.cardType === 'adventure' && cardEdit.cardId === editingTemplate?.id ? cardEdit.version : undefined

    // Draft/publish lifecycle: edits save to a private draft; Publish makes it live + a version.
    const draft = useCardDraft({
        cardType: 'adventure_template',
        cardId: editingTemplate?.id ?? null,
        version,
        onDraftLoaded: (body) => hydrateFromCardBody(body as unknown as AdventureTemplateCardResponse),
        workspaceId: creator.cardWorkspaceId,
    })

    const { ids: selectedCharacters, choices: aiCharacters } = useMemo(
        () => sceneChoices(characters.filter(isAiCharacterCard), scene.cast), [characters, scene.cast])
    const { ids: [selectedPersona], choices: playableCharacters } = useMemo(
        () => sceneChoices(personaCandidates(characters), scene.persona ? [scene.persona] : []), [characters, scene.persona])
    const { ids: [selectedWorld], choices: worldChoices } = useMemo(
        () => sceneChoices(worlds, scene.worlds.slice(0, 1)), [worlds, scene.worlds])
    const previewPersona = scene.persona && { id: selectedPersona, name: scene.persona.name }
    const previewCast = scene.cast.map((card, index) => ({ id: selectedCharacters[index], name: card.name }))
    const firstWorld = scene.worlds[0]
    const previewWorld = firstWorld && { name: firstWorld.name, type: [readWorldPlaceType(firstWorld), firstWorld.type].filter(Boolean).join(' / ') }

    const objectiveRows = guided.attributes['objectives'] ?? []
    const objectivesCount = objectiveRows.filter((r) => r.key.trim() || r.value.trim()).length
    const proposedName = proposeAdventureName(scenario)
    // The name the card is saved under and shown with: the author's, else the one the premise proposes.
    const cardTitle = (ownName ? name.trim() : '') || proposedName || t('creation.adventure.untitledFallback')

    // Blur on the premise gives early feedback; submit (`showErrors`) still covers the untouched
    // case. A saved adventure without a premise gets a nudge, never a refusal.
    const [scenarioTouched, setScenarioTouched] = useState(false)
    const scenarioError = !editingTemplate && (showErrors || scenarioTouched) && !scenario.trim() ? t('creation.adventure.validation.scenarioRequired') : undefined
    const noCast = !dataLoading && previewCast.length === 0 && !previewPersona

    const objectiveKeys = useMemo(
        () => (guided.attributes['objectives'] || []).map((row) => row.key.toLowerCase()),
        [guided.attributes],
    )

    const sectionById = useMemo(() => Object.fromEntries(adventureSections.map((s) => [s.id, s])), [adventureSections])

    // The names the built-in categories save under, each with the row title the author sees.
    const nameOwners = useMemo(
        () => savedNameOwners(adventureFields, adventureSections, defaultCategories, sectionById['objectives'].title),
        [adventureFields, adventureSections, defaultCategories, sectionById],
    )

    const formRef = useRef<HTMLFormElement>(null)
    const [draftToast, setDraftToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null)
    const rows = useCategoryRows({
        cardType: 'adventure',
        formRef,
        guided,
        fields: adventureFields,
        nameOwners,
        readOnly: creator.readOnly,
        onNotice: (message) => setDraftToast({ tone: 'success', message }),
        // A new adventure starts by choosing who takes part.
        initialOpen: editingTemplate ? undefined : ['who'],
    })

    /** Build the create/update payload from current form state. */
    const buildPayload = () => {
        return {
            // Never blank and never with a space at either end: the chat refuses such a name.
            name: cardTitle,
            description: scenario,
            triggers,
            persona: scene.persona ? embeddedCard(scene.persona, EMBEDDED_CHARACTER_FIELDS) : null,
            characters: scene.cast.map(member => embeddedCard(member, EMBEDDED_CHARACTER_FIELDS)),
            world: scene.worlds.length ? scene.worlds.map(member => embeddedCard(member, EMBEDDED_WORLD_FIELDS)) : undefined,
            category: guided.toCategoryPayload(),
            image_url: imageUrl ?? null,
            theme_song_url: themeSongUrl,
        }
    }

    // The entry (three ways in) shows until the author picks one.
    const onEntry = template === undefined
    /** The card as the copilot reads it: a name the premise proposes is still a blank one, for it to write. */
    const written = () => ({ ...buildPayload(), name: ownName ? name : '' })
    /** What the copilot writes goes into this form, field by field. Saving stays with the author. */
    const copilot = useCardCopilot({
        form: copilotForm({
            cardType: 'adventure_template',
            read: written,
            fields: {
                name: {
                    label: t('creation.adventure.fieldsForm.nameLabel'), input: '#adventure-name',
                    set: (value) => {
                        setName(asText(value))
                        setOwnName(Boolean(asText(value).trim()))
                    },
                },
                description: { label: t('creation.adventure.fieldsForm.premiseLabel'), input: '#adventure-scenario', set: (value) => setScenario(asText(value)) },
                triggers: {
                    label: t('creation.adventure.fieldsForm.triggersLabel'), input: controlIn('#adventure-triggers'), row: 'triggers',
                    set: (value) => setTriggers(asList(value)),
                },
                characters: {
                    label: sectionById['cast'].title, input: WHO_FIRST_CONTROL, row: 'who', reads: namesIn,
                    set: (value) => setScene((now) => ({ ...now, cast: sceneIn({ characters: value ?? [] }).cast })),
                },
                persona: {
                    label: sectionById['persona'].title, input: WHO_FIRST_CONTROL, row: 'who', reads: namesIn,
                    set: (value) => setScene((now) => ({ ...now, persona: sceneIn({ persona: value }).persona })),
                },
                world: {
                    label: sectionById['world'].title, input: WHO_FIRST_CONTROL, row: 'who', reads: namesIn,
                    set: (value) => setScene((now) => ({ ...now, worlds: sceneIn({ world: value ?? [] }).worlds })),
                },
            },
            guided,
            guidedFields: adventureFields,
            sections: sectionById,
            defaults: { objectives: { row: 'objectives', input: '#adventure-objectives [data-attribute-row] :is(input, textarea)' } },
            rows,
            enter: onEntry ? () => setTemplate(null) : undefined,
        }),
        readOnly: creator.readOnly || draft.isHistorical || isSubmitting,
        isAuthenticated,
        onAuthRequired: openLoginModal,
        cardId: editingTemplate?.id ?? null,
        workspaceId: creator.cardWorkspaceId,
        writeCard: (...request) => creator.cardClient().writeOpenCard(...request),
        onNotice: (message) => setDraftToast({ tone: 'success', message }),
    })

    // Unsaved-changes protection: dirty when the payload drifted from the last
    // saved baseline. Guards in-app navigation and tab close.
    const payloadJson = JSON.stringify(buildPayload())
    const { dirty, markClean } = useDirtyPayload(payloadJson)
    // A card that does not exist yet is kept in the tab, so a reload brings it back.
    const journal = useNewCardJournal({
        cardType: 'adventure',
        workspaceId: creator.origin?.workspaceId ?? null,
        active: !editingTemplate,
        dirty,
        payload: payloadJson,
        form: { template: template?.id ?? null, ownName, copilot: copilot.memory },
        onRestore: (copy) => {
            hydrateFromCardBody(copy.payload as unknown as AdventureTemplateCardResponse, { keepDirty: true })
            // A name the premise proposed goes back to following the premise.
            if (!copy.form.ownName) {
                setName('')
                setOwnName(false)
            }
            setTemplate(ADVENTURE_TEMPLATES.find((item) => item.id === copy.form.template) ?? null)
            copilot.restore(copy.form.copilot)
        },
        onUnavailable: () => setDraftToast({ tone: 'error', message: t('creatorAids.journal.unavailable') }),
    })
    const guard = useUnsavedChangesGuard({ when: dirty })

    /**
     * Ensure the template exists on the server and return its id — auto-saving
     * first if needed (theme generation needs a real target id).
     */
    const ensureSaved = async (): Promise<string> => {
        // Archived workspace: read-only until restored.
        if (creator.readOnly) throw new Error(t('workspaceContent.saveErrors.archived'))
        if (!isAuthenticated) {
            openLoginModal()
            throw new Error(t('creation.adventure.validation.loginToContinue'))
        }
        if (!editingTemplate && !scenario.trim()) {
            setShowErrors(true)
            throw new Error(t('creation.adventure.validation.scenarioForTheme'))
        }
        if (editingTemplate) {
            // The template already exists — media generation only needs its id. Authored edits stay
            // in the draft (saved via "Save draft"); we must not publish the body here.
            savedIdRef.current = editingTemplate.id
            return editingTemplate.id
        }
        const payload = buildPayload()
        const scope = creator.capture()
        const created = await creator.newCardClient().createAdventureTemplate(payload)
        // Switched workspace meanwhile: the template is saved at its origin, but this form is gone.
        if (!creator.isCurrent(scope)) throw new DOMException('Workspace changed', 'AbortError')
        const saved = toTemplate(created as AdventureTemplateCardResponse)
        creator.rememberCreated(saved.organization)
        if (saved.id) {
            setEditingTemplate(saved)
            // Stamp the new id into the URL so a refresh mid-edit restores this template.
            replaceHash(buildCardEditHash('adventure', saved.id))
        }
        markClean(JSON.stringify(payload))
        savedIdRef.current = saved.id
        // No loadData() here: a refresh would unmount this creator mid-generation (AppRouter
        // shows a spinner while loading). The new card lands in the gallery on Save.
        return saved.id
    }

    /** Show a voice write refusal if the stored scene cannot be saved. */
    const showVoiceRefusal = (error: unknown): boolean => {
        const key = voiceSaveErrorKey(error)
        if (!key) return false
        setSaveError(t(key))
        return true
    }

    /**
     * Persist a freshly generated/uploaded/gallery-selected cover onto the template
     * (mirrors `handleThemeSongUrl`). Without this, the image only lives in form
     * state until Save — navigating away left the card unassigned even though the
     * asset shows in the user gallery. Unsaved new cards persist it on Create via
     * `buildPayload()`.
     */
    const handleImageUrl = (url: string | undefined) => {
        setImageUrl(url)
        const id = savedIdRef.current ?? editingTemplate?.id
        if (id) {
            // Media is set on the published template (and any draft) at once; it never writes the rest of the body.
            void draft.trackMediaWrite(creator.cardClient().setCardMedia('adventure_template', id, { image_url: url ?? null }), ['image_url']).catch(() => {
                setDraftToast({
                    tone: 'error',
                    message: t(url ? 'creation.common.media.errors.imageSaveFailed' : 'creation.common.media.errors.imageRemoveFailed'),
                })
            })
        }
    }

    /**
     * Persist a freshly generated theme onto the template. Theme generation always
     * runs after `ensureSaved()`, so the id is known — write it immediately (overriding
     * the not-yet-committed `themeSongUrl` state) so the gallery shows it without a re-save.
     */
    const handleThemeSongUrl = (url: string | undefined) => {
        setThemeSongUrl(url)
        const id = savedIdRef.current ?? editingTemplate?.id
        if (id && url) {
            // Persist the link only — do NOT loadData() here. A refresh flips isLoading,
            // which makes AppRouter unmount the whole creator (discarding in-progress edits)
            // and re-run the theme effect. The gallery refreshes on Save / next navigation.
            void draft.trackMediaWrite(creator.cardClient().setCardMedia('adventure_template', id, { theme_song_url: url ?? null }), ['theme_song_url']).catch(() => {
                setDraftToast({ tone: 'error', message: t('creation.common.media.errors.themeSaveFailed') })
            })
        }
    }

    // Cover + theme generators, inside the "Cover and theme" row.
    const mediaPanel = (
        <MediaStudioSection
            cardType="adventure_template"
            noun="adventure"
            template={{ name: cardTitle, description: scenario, category: guided.toCategoryPayload() }}
            imageUrl={imageUrl}
            onImageUrl={handleImageUrl}
            themeSongUrl={themeSongUrl}
            onThemeSongUrl={handleThemeSongUrl}
            onGeneratedThemeSongUrl={setThemeSongUrl}
            ensureSaved={ensureSaved}
            themeTargetId={editingTemplate?.id}
            workspaceId={creator.cardWorkspaceId}
            readOnly={creator.readOnly}
            isAuthenticated={isAuthenticated}
            onAuthRequired={openLoginModal}
        />
    )

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault()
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
        setShowErrors(true)
        if (!editingTemplate && !scenario.trim()) {
            rows.goToField('#adventure-scenario')
            return
        }

        setIsSubmitting(true)
        setSaveError(null)
        try {
            const payload = buildPayload()
            if (editingTemplate) {
                // Edit mode: save to the private draft (in the template's own workspace) and stay.
                // Publish makes it the live template that new sessions start from, and adds a version.
                let failure: unknown = null
                const ok = await draft.saveDraft(payload, { onError: (cause) => { failure = cause } })
                if (ok) markClean(JSON.stringify(payload))
                // A refused voice (I-36) says which voice to change.
                const voiceSave = ok ? null : voiceSaveErrorKey(failure)
                if (voiceSave) setSaveError(t(voiceSave))
                // A draft changed elsewhere opens the draft controls' conflict dialog instead.
                if (ok || !isDraftChanged(failure)) setDraftToast(
                    ok
                        ? { tone: 'success', message: t('cardVersions.draft.saved') }
                        : { tone: 'error', message: voiceSave ? t(voiceSave) : t('cardVersions.errors.draftSave') },
                )
                return
            }
            const scope = creator.capture()
            let created: CreatedCardRef | null = null
            const saved = await creator.newCardClient().createAdventureTemplate(payload)
            const id = (saved as AdventureTemplateCardResponse | undefined)?.id || (saved as AdventureTemplateCardResponse | undefined)?.uuid
            if (id) created = { cardType: 'adventure_template', cardId: id }
            // Switched workspace meanwhile: the write kept its destination; ignore the late result.
            if (!creator.isCurrent(scope)) return

            markClean(JSON.stringify(payload))
            setEditingTemplate(null)
            // The payload was just persisted — leave without consulting the
            // guard (its dirty state is computed from the pre-save render).
            // Opened from the Library: go back there and highlight the new template.
            let returned = false
            if (created) {
                const ref = created
                guard.skip(() => { returned = creator.returnToLibrary(ref) })
            }
            if (returned) {
                void loadData({ silent: true })
                return
            }
            await loadData()
            guard.skip(() => goBack('landing'))
        } catch (error) {
            console.error('Failed to save adventure template:', error)
            // Voice refusals (I-36) cannot happen while the payload carries no voices; kept as a guard.
            if (showVoiceRefusal(error)) return
            // Gentle, non-blocking inline message — the form stays put so the
            // user can retry. Transient backend outages get reassuring copy.
            const transient = error instanceof ApiError && error.isTransient
            const workspaceError = workspaceSaveErrorKey(error)
            // The server refused the new adventure for a blank name or premise: say which and go there.
            const missing = cardMinimumField(error)
            if (missing) rows.goToField(missing === 'name' ? '#adventure-name' : '#adventure-scenario')
            setSaveError(
                missing
                    ? t(cardMinimumErrorKey(missing))
                    : workspaceError
                    ? t(workspaceError)
                    : transient
                    ? t('creation.adventure.save.transient')
                    : t('creation.adventure.save.saveFailed')
            )
        } finally {
            setIsSubmitting(false)
        }
    }

    /** Leave the read-only historical view by staging that version into the draft for editing. */
    const handleRestoreHistorical = async () => {
        if (creator.readOnly) return
        const number = draft.viewingVersionNumber
        if (number == null) return
        const body = await draft.restoreIntoDraft(number)
        if (body) {
            hydrateFromCardBody(body as unknown as AdventureTemplateCardResponse)
            if (editingTemplate?.id) replaceHash(buildCardEditHash('adventure', editingTemplate.id))
            setDraftToast({ tone: 'success', message: t('cardVersions.history.restored', { number }) })
        }
    }

    /** Drop the copy that was put back and open the creator blank. The notice asks first: it is unsaved work. */
    const startOver = () => {
        journal.clear()
        onStartOver()
    }

    const handleBack = () => {
        guard.confirm(() => {
            setEditingTemplate(null)
            // Opened from the Library: Back restores its captured folder/search/scroll.
            if (!creator.returnToLibrary(null)) goBack('landing')
        })
    }

    /** Back from the form: to the entry while creating, to the library otherwise. */
    const handleStudioBack = () => {
        if (!editingTemplate && template !== undefined) {
            copilot.stop()
            setTemplate(undefined)
            return
        }
        handleBack()
    }

    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isSubmitting) handleStudioBack()
    }

    const pickTemplate = (picked: CardTemplate | null) => {
        guided.applyTemplate(picked)
        setTemplate(picked)
    }

    const toggleCharacter = (id: string) => {
        const index = selectedCharacters.indexOf(id)
        const addition = characters.find(card => card.id === id)
        if (index >= 0) setScene({ ...scene, cast: scene.cast.filter((_, i) => i !== index) })
        else if (addition) setScene({ ...scene, cast: [...scene.cast, addition] })
    }

    const selectPersona = (id: string | undefined) => {
        if (id === selectedPersona) return
        setScene({ ...scene, persona: characters.find(card => card.id === id) })
        if (id) guided.activateField('direction.agency')
    }

    const selectWorld = (id: string | undefined) => {
        if (id === selectedWorld) return
        const world = worlds.find(card => card.id === id)
        const remaining = scene.worlds.slice(1)
        const existing = remaining.find(card => (card.source_card_id || card.id) === id)
        setScene({ ...scene, worlds: world ? [existing ?? world, ...remaining.filter(card => card !== existing)] : remaining })
    }

    const firstClass = templateCardExamples(t, template)

    const depthFacts = { premise: scenario, castCount: scene.cast.length, values: guided.values }
    const depth = adventureDepth(depthFacts)
    const stepActions: Record<AdventureNextStep, (() => void) | undefined> = {
        premise: () => rows.goToField('#adventure-scenario'),
        describeMore: () => rows.goToField('#adventure-scenario'),
        stake: () => rows.goToField(guidedInput('stakes.what'), 'stakes', 'stakes.what'),
        start: () => rows.goToField(WHO_FIRST_CONTROL, 'who'),
        opening: () => rows.goToField(guidedInput('opening.scene'), 'opening', 'opening.scene'),
        antagonist: () => rows.goToField(guidedInput('opposition.antagonist'), 'opposition', 'opposition.antagonist'),
        cast: () => rows.goToField(WHO_FIRST_CONTROL, 'who'),
        done: undefined,
    }
    // What each step asks for, for the copilot to write it. Who takes part is the author's choice.
    const stepPlaces: Partial<Record<AdventureNextStep, CardPlace>> = {
        premise: PREMISE,
        stake: guidedPlace(adventureFields, 'stakes.what'),
        opening: guidedPlace(adventureFields, 'opening.scene'),
        antagonist: guidedPlace(adventureFields, 'opposition.antagonist'),
    }
    const suggest = (step: AdventureNextStep) => () => {
        const place = stepPlaces[step]
        if (place) copilot.suggest(place)
    }
    // The review gathers what the adventure is missing. The copilot can write some of it; each other fix takes the author to the field.
    // The name is proposed from the premise, so a premise is the only thing the essentials can lack.
    const review = toReviewItems(
        t,
        reviewCard(
            { name: (ownName ? name : '') || proposedName || scenario, description: scenario, triggers, categories: rows.ownCategories() },
            adventureReview(depthFacts),
        ),
        {
            noName: () => rows.goToField('#adventure-name'),
            noDescription: stepActions.premise,
            shortDescription: stepActions.describeMore,
            broadTrigger: (finding) => setTriggers((current) => current.filter((trigger) => trigger !== finding.ref)),
            noStakes: stepActions.stake,
            noOpening: stepActions.opening,
            noCast: stepActions.cast,
            emptyCategory: (finding) => rows.goToCategory(finding.ref ?? ''),
            emptyCategoryFields: (finding) => rows.goToCategory(finding.ref ?? ''),
        },
        { what: 'premise', readOnly: creator.readOnly },
        { noDescription: suggest('premise'), noStakes: suggest('stake'), noOpening: suggest('opening') },
    )
    const copilotChat = useCopilotChat(copilot, { dirty, review, level: depth.level })

    // Who takes part, as the short line the closed row shows: the size of the cast and the world.
    const whoSummary = [
        previewCast.length > 0 ? t('creatorAids.rows.cast', { count: previewCast.length }) : t('creatorAids.rows.noCast'),
        firstWorld?.name,
    ].filter(Boolean).join(' · ')

    const { sectionHasData } = rows
    const { row: depthRow, guidedRow, tail: categoryTail } = rows.list<AdventureRow>({
        order: ['who', 'opening', 'stakes', 'opposition', 'objectives', 'direction', 'media', 'triggers'],
        titles: {
            who: t('creation.adventure.depth.rows.who.title'),
            opening: sectionById['opening'].title,
            stakes: sectionById['stakes'].title,
            opposition: sectionById['opposition'].title,
            objectives: sectionById['objectives'].title,
            direction: sectionById['direction'].title,
            media: t('creation.adventure.depth.rows.media.title'),
            triggers: sectionById['triggers'].title,
        },
        // A category that holds something is never hidden, so each row says whether it does.
        hasData: {
            who: scene.cast.length > 0 || Boolean(scene.persona) || scene.worlds.length > 0,
            opening: sectionHasData(sectionById['opening']),
            stakes: sectionHasData(sectionById['stakes']),
            opposition: sectionHasData(sectionById['opposition']),
            objectives: sectionHasData(sectionById['objectives']) || objectivesCount > 0,
            direction: sectionHasData(sectionById['direction']),
            media: Boolean(imageUrl || themeSongUrl),
            triggers: triggers.length > 0,
        },
    })

    // A new adventure is created from the essentials alone, so its create row sits right under them.
    const formActions = (
        <FormActions
            hint={t('creatorAids.essentials.cta.adventure')}
            submitLabel={t('creation.adventure.actions.createAdventure')}
            isSubmitting={isSubmitting}
            disabled={draft.isHistorical || creator.readOnly || copilot.writing !== null}
            error={saveError}
        />
    )
    const draftControls = (part: 'status' | 'actions') => (
        <CardDraftControls
            part={part}
            cardType="adventure_template"
            cardId={editingTemplate?.id ?? null}
            cardName={cardTitle}
            draft={draft}
            onHydrate={(body) => hydrateFromCardBody(body as unknown as AdventureTemplateCardResponse)}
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

    // The entry has no column: the copilot opens over the page there.
    const chatbot = (
        <AssistantChatbot
            launcherHost={assistantHost}
            {...column.panel({ away: onEntry, fresh: !editingTemplate })}
            dirty={dirty}
            historicalVersion={draft.isHistorical ? draft.viewingVersionNumber ?? 0 : null}
            adapter={cardAssistantAdapter}
            binding={{
                cardType: 'adventure_template',
                targetId: editingTemplate?.id ?? null,
                title: cardTitle,
                current: written(),
                propose: true,
                sources: copilot.sources.references,
            }}
            copilot={copilotChat}
            isAuthenticated={isAuthenticated}
            onAuthRequired={openLoginModal}
            workspaceId={creator.cardWorkspaceId}
            readOnly={creator.readOnly}
        />
    )

    // The chatbot is rendered as a stable sibling of BOTH screens so the
    // entry → form transition never remounts an in-flight conversation.
    if (onEntry) {
        return (
            <>
                <CreatorIntro assistantRef={setAssistantHost} title={t('creatorAids.bar.newTitle.adventure')} onBack={handleBack} destination={destination}>
                    <CreatorEntry
                        heading={t('creatorAids.entry.question.adventure')}
                        subheading={t('creatorAids.entry.sub.adventure')}
                        generator={
                            <ReadOnlyFieldset disabled={creator.readOnly}>
                                <AiGeneratePanel
                                    noun={t('streaming.nouns.adventure')}
                                    label={t('creatorAids.entry.question.adventure')}
                                    example={t('creatorAids.entry.example.adventure')}
                                    idea={copilot.idea}
                                    onGenerate={copilot.create}
                                />
                            </ReadOnlyFieldset>
                        }
                        // Blank keeps the standard fields ready inside their rows; nothing is filled in.
                        onBlank={() => setTemplate(null)}
                        blankHint={t('creation.adventure.entry.blankHint')}
                        templates={ADVENTURE_TEMPLATES}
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
        <CreatorStudio
            assistantRef={setAssistantHost}
            side={column.side}
            title={editingTemplate ? cardTitle.trim() || t('creation.adventure.editTitle') : t('creatorAids.bar.newTitle.adventure')}
            onBack={handleStudioBack}
            isLoading={isSubmitting}
            status={editingTemplate ? draftControls('status') : <>
                <Badge tone="neutral">{t('creatorAids.bar.unsaved')}</Badge>
                {destination}
            </>}
            headerActions={editingTemplate && (
                <>
                    {/* A new adventure is created from the row under its essentials; a saved one saves its draft here. */}
                    <Button variant={draft.hasDraft ? 'secondary' : 'primary'} size="sm" className="min-h-11" type="submit" form={FORM_ID}
                        iconLeft={<Icon icon={Save} size={16} />} disabled={isSubmitting || draft.isHistorical || creator.readOnly}>
                        {isSubmitting ? t('common.saving') : t('cardVersions.draft.saveButton')}
                    </Button>
                    {draftControls('actions')}
                </>
            )}
            notices={editingTemplate && <>
                {saveError && <Callout tone="danger" role="alert">{saveError}</Callout>}
                <WaitingCardChange
                    cardId={editingTemplate.id}
                    workspaceId={creator.cardWorkspaceId}
                    draft={draft}
                    dirty={dirty}
                    readOnly={creator.readOnly}
                    copilot={copilot}
                    onHydrate={(body) => hydrateFromCardBody(body as unknown as AdventureTemplateCardResponse)}
                    onNotice={(tone, message) => setDraftToast({ tone, message })}
                />
            </>}
            preview={
                <StudioPreviewDock>
                    <AdventurePreviewCard
                        title={cardTitle}
                        scenario={scenario}
                        cast={previewCast}
                        persona={previewPersona}
                        world={previewWorld}
                        objectivesCount={objectivesCount}
                        triggers={triggers}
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
                    <CreatorEssentials>
                        {/* The premise comes first: the name is proposed from it. */}
                        <CreatorField
                            label={t('creation.adventure.fieldsForm.premiseLabel')}
                            htmlFor="adventure-scenario"
                            requirement={editingTemplate ? undefined : 'requiredFeminine'}
                            error={scenarioError}
                            place={PREMISE}
                        >
                            <CreatorTextarea
                                id="adventure-scenario"
                                value={scenario}
                                onChange={setScenario}
                                onBlur={() => setScenarioTouched(true)}
                                rows={3}
                                autoFocus
                                placeholder={firstClass.description ?? t('creatorAids.placeholders.adventure')}
                                className="font-narrative! text-body"
                            />
                            <UseExampleLink value={scenario} hint={firstClass.description} onUse={setScenario} />
                            {editingTemplate && !scenario.trim() && (
                                <QualityHint>{t('creation.adventure.qualityHint.noPremise')}</QualityHint>
                            )}
                        </CreatorField>

                        <CreatorField
                            label={t('creation.adventure.fieldsForm.nameLabel')}
                            htmlFor="adventure-name"
                            requirement="required"
                            // Shown while the name still follows the premise.
                            tooltip={!ownName && proposedName ? t('creation.adventure.fieldsForm.nameProposed') : undefined}
                        >
                            <CreatorInput
                                id="adventure-name"
                                value={ownName ? name : proposedName}
                                onChange={(next) => {
                                    setName(next)
                                    setOwnName(true)
                                }}
                                // Left empty, the name goes back to following the premise.
                                onBlur={() => {
                                    if (!name.trim()) setOwnName(false)
                                }}
                                placeholder={proposedName || t('creation.adventure.fieldsForm.namePlaceholder')}
                            />
                        </CreatorField>

                        {!editingTemplate && formActions}
                    </CreatorEssentials>
                </ReadOnlyFieldset>

                {/* The rows stay outside the archived-workspace fieldset so they still open there. Each row disables its own fields. */}
                <section aria-labelledby="adventure-depth-heading" className="mt-2 flex flex-col gap-2 border-t border-line-faint pt-3.5">
                    <CardDepthHeader
                        headingId="adventure-depth-heading"
                        level={depth.level}
                        step={copilotStep(creator.readOnly ? null : copilot, {
                            text: t(`creation.adventure.depth.next.${depth.next}.text`),
                            actionLabel: depth.next === 'done' || creator.readOnly ? undefined : t(`creation.adventure.depth.next.${depth.next}.action`),
                            onAction: stepActions[depth.next],
                        }, stepPlaces[depth.next], t)}
                    />

                    <CategoryRowGrid>
                    {depthRow(
                        'who',
                        whoSummary,
                        <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-7">
                            <SceneChoice
                                title={sectionById['cast'].title}
                                description={sectionById['cast'].description}
                                right={<Badge tone="ember">{t('creation.adventure.cast.chosen', { count: previewCast.length })}</Badge>}
                            >
                                <CastSelector
                                    characters={aiCharacters}
                                    selectedIds={selectedCharacters}
                                    onToggle={toggleCharacter}
                                    onCreateCharacter={() => {
                                        setEditingCharacter(null)
                                        setPage('character')
                                    }}
                                    loading={dataLoading}
                                />
                                {noCast && (
                                    <p className="font-narrative text-caption italic text-parchment-400">
                                        {t('creation.adventure.cast.noCast')}
                                    </p>
                                )}
                            </SceneChoice>

                            <SceneChoice title={sectionById['persona'].title} description={sectionById['persona'].description}>
                                <PersonaSelector
                                    characters={playableCharacters}
                                    selectedId={selectedPersona}
                                    onSelect={selectPersona}
                                    onCreateCharacter={() => {
                                        setEditingCharacter(null)
                                        setPage('character')
                                    }}
                                    loading={dataLoading}
                                />
                            </SceneChoice>

                            <SceneChoice title={sectionById['world'].title} description={sectionById['world'].description}>
                                <WorldSelector
                                    worlds={worldChoices}
                                    selectedId={selectedWorld}
                                    onSelect={selectWorld}
                                    onCreateWorld={() => {
                                        setEditingWorld(null)
                                        setPage('world')
                                    }}
                                    loading={dataLoading}
                                />
                            </SceneChoice>
                        </ReadOnlyFieldset>,
                    )}

                    {guidedRow('opening', sectionById['opening'])}
                    {guidedRow('stakes', sectionById['stakes'])}
                    {guidedRow('opposition', sectionById['opposition'])}

                    {guidedRow(
                        'objectives',
                        sectionById['objectives'],
                        // The objectives list leads the row: one field of its count.
                        { total: 1, labels: objectivesCount > 0 ? [t('creation.adventure.preview.objectives', { count: objectivesCount })] : [] },
                        <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-5">
                            <div className="flex flex-col gap-2.5">
                                <Eyebrow tone="muted">{t('creation.adventure.quickAddObjectives')}</Eyebrow>
                                <SuggestedAttributes
                                    presets={OBJECTIVE_PRESETS}
                                    existingKeys={objectiveKeys}
                                    onAdd={(preset) =>
                                        guided.addAttributeWith('objectives', { key: preset.key, value: preset.value ?? '' })
                                    }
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

                    {guidedRow('direction', sectionById['direction'])}

                    {depthRow(
                        'media',
                        [imageUrl && t('creation.adventure.depth.rows.media.cover'), themeSongUrl && t('creation.adventure.depth.rows.media.theme')]
                            .filter(Boolean)
                            .join(', ') || t('creatorAids.rows.noImage'),
                        mediaPanel,
                    )}

                    {depthRow(
                        'triggers',
                        triggers.length > 0 ? t('creatorAids.rows.triggers', { count: triggers.length }) : t('creatorAids.rows.noTriggers'),
                        <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-5">
                            <TriggersField
                                values={triggers}
                                onChange={setTriggers}
                                label={t('creation.adventure.fieldsForm.triggersLabel')}
                                helper={t('creation.adventure.fieldsForm.triggersHelper')}
                                placeholder={t('creation.adventure.fieldsForm.triggersPlaceholder')}
                                place={TRIGGERS}
                            />
                            <TriggerHints triggers={triggers} hasContent={Boolean(scenario.trim())} />
                        </ReadOnlyFieldset>,
                    )}

                    {/* The author's own categories are rows of the same list, after the recommended ones. */}
                    {categoryTail([
                        t('creation.adventure.depth.suggested.clues'),
                        t('creation.adventure.depth.suggested.rewards'),
                        t('creation.adventure.depth.suggested.locations'),
                        t('creation.adventure.depth.suggested.factions'),
                    ])}
                    </CategoryRowGrid>
                </section>
            </form>
        </CreatorStudio>
        {chatbot}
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
        </CopilotFields.Provider>
    )
}
