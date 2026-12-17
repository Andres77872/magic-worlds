/**
 * Adventure creator — a two-pane "Creator Studio" scene-builder: titled editor
 * sections (scenario, cast, persona, world, objectives, triggers) on the left
 * with a sticky "playbill" live preview on the right.
 *
 * A selected card is copied into the template. Editing the scene keeps those
 * copies until a selector explicitly changes them, even if the library changes.
 */

import type { FormEvent, KeyboardEvent } from 'react'
import { useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { Adventure, Character, World } from '@/shared'
import { readWorldPlaceType } from '@/shared'
import { useNavigation, useData, useAuth } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { ApiError } from '@/infrastructure/api'
import { readCardOrganization } from '@/infrastructure/api/workspaceContract'
import type { OrganizationWarning } from '@/shared/types/workspace.types'
import type { AdventureTemplateCardResponse } from '@/shared/types/aiCard.types'
import { transformTemplates } from '@/utils/cardTransforms'
import type { AttributeCategory } from '@/ui/components/common/AttributeList'
import { Map as MapIcon } from 'lucide-react'
import { Badge, Button, Eyebrow, Icon } from '@/ui/primitives'
import { isAiCharacterCard, personaCandidates } from '@/utils/characterRoles'
import {
    CreatorStudio,
    StudioSection,
    StudioSectionNav,
    StudioPreviewDock,
    SuggestedAttributes,
    CreatorField,
    CreatorTextarea,
    AttributeManager,
    AssistantChatbot,
    cardAssistantAdapter,
    SavedCardGenerator,
    MediaStudioSection,
    GeneratedDraftNotice,
    TriggersField,
    FormActions,
    QualityHint,
    TriggerHints,
    type StudioNavItem,
    type AttributePreset,
    CreationDestination,
    OrganizationWarningNotice,
    ReadOnlyFieldset,
} from '../../common/components'
import type { AssistantTargetMeta } from '../../common/components/assistant/useAssistant'
import {
    GuidedSection,
    UseExampleLink,
    useCreatorWorkspace,
    useDirtyPayload,
    useGuidedCard,
    workspaceSaveErrorKey,
    type CardTemplate,
} from '../../common/engine'
import { voiceSaveErrorKey } from '../../common/engine/useCreatorWorkspace'
import { useUnsavedChangesGuard } from '@/shared/hooks'
import type { CreatedCardRef } from '@/features/library/creationOrigin'
import { ConfirmDialog } from '@/ui/components'
import { CreatorIntro, TemplateGallery } from '../../common/templates'
import { getAdventureFields, getAdventureSections } from '../fields'
import { ADVENTURE_GALLERY_HEADING_KEY, ADVENTURE_GALLERY_SUBHEADING_KEY, ADVENTURE_TEMPLATES } from '../templates'
import { CastSelector, PersonaSelector, WorldSelector } from './scene'
import { AdventurePreviewCard } from './preview'

// One-click presets for the default "Objectives" category.
const OBJECTIVE_PRESETS: AttributePreset[] = [
    { key: 'Primary objective' },
    { key: 'Hidden objective' },
    { key: 'Personal stake' },
]

const FORM_ID = 'adventure-form'

const PREMISE_GHOST =
    'The tavern door bursts open. A hooded courier presses a sealed letter into your hand and whispers, “They\'re already here.”…'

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

/** A committed workspace switch starts a fresh form and assistant (document 08: reset local origin forms). */
export function AdventureCreator() {
    const { workspaceEpoch } = useWorkspace()
    return <AdventureCreatorForm key={workspaceEpoch} />
}

function AdventureCreatorForm() {
    const { t } = useTranslation()
    const { setPage, goBack } = useNavigation()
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
    const [scene, setScene] = useState(() => sceneOf(editingTemplate))
    const [triggers, setTriggers] = useState<string[]>(editingTemplate?.triggers ?? [])
    const [imageUrl, setImageUrl] = useState<string | undefined>(editingTemplate?.image_url)
    const [themeSongUrl, setThemeSongUrl] = useState<string | undefined>(editingTemplate?.theme_song_url)
    // Template id resolved at save time, so theme persistence never races `editingTemplate` state.
    const savedIdRef = useRef<string | null>(editingTemplate?.id ?? null)
    const [assistantHost, setAssistantHost] = useState<HTMLDivElement | null>(null)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [showErrors, setShowErrors] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    const [assistantApplied, setAssistantApplied] = useState(false)
    // Requested initial collections deleted while a generated template was saved (normally empty).
    const [organizationWarnings, setOrganizationWarnings] = useState<OrganizationWarning[]>([])
    // undefined = template gallery (create mode); a pick (or null = empty/skip) shows the form.
    const [template, setTemplate] = useState<CardTemplate | null | undefined>(editingTemplate ? null : undefined)

    const guided = useGuidedCard({ fields: adventureFields, defaults: defaultCategories, entity: editingTemplate })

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

    const objectivesCount = (guided.attributes['objectives'] ?? []).filter((r) => r.key.trim() || r.value.trim()).length
    const derivedTitle = scenario.trim().split('\n')[0].slice(0, 80) || t('creation.adventure.untitledFallback')

    // Blur on the premise gives early feedback; submit (`showErrors`) still
    // covers the untouched case.
    const [scenarioTouched, setScenarioTouched] = useState(false)
    const scenarioError = (showErrors || scenarioTouched) && !scenario.trim() ? t('creation.adventure.validation.scenarioRequired') : undefined
    const noCast = !dataLoading && previewCast.length === 0 && !previewPersona

    const objectiveKeys = useMemo(
        () => (guided.attributes['objectives'] || []).map((row) => row.key.toLowerCase()),
        [guided.attributes],
    )

    const navItems = useMemo<StudioNavItem[]>(
        () => adventureSections.map((section) => ({ id: section.id, label: String(section.title), icon: section.icon! })),
        [adventureSections],
    )

    const sectionById = useMemo(() => Object.fromEntries(adventureSections.map((s) => [s.id, s])), [adventureSections])

    /** Build the create/update payload from current form state. */
    const buildPayload = () => {
        return {
            // The title is the start of the premise. The cut can land right after a space, and
            // a name with a space at its end cannot be played: the chat refuses the card.
            name: scenario.trim().slice(0, 80).trim() || t('creation.adventure.untitledFallback'),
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

    // Unsaved-changes protection: dirty when the payload drifted from the last
    // saved baseline. Guards in-app navigation and tab close.
    const { dirty, markClean } = useDirtyPayload(JSON.stringify(buildPayload()))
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
        if (!scenario.trim()) {
            setShowErrors(true)
            throw new Error(t('creation.adventure.validation.scenarioForTheme'))
        }
        if (editingTemplate) {
            const payload = buildPayload()
            await creator.cardClient().updateAdventureTemplate(editingTemplate.id, payload)
            markClean(JSON.stringify(payload))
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
        if (saved.id) setEditingTemplate(saved)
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
     * `buildPayload()`; removal stays a Save-time change so Back still backs out.
     */
    const handleImageUrl = (url: string | undefined) => {
        setImageUrl(url)
        const id = savedIdRef.current ?? editingTemplate?.id
        if (id) {
            void creator.cardClient()
                .updateAdventureTemplate(id, { ...buildPayload(), image_url: url ?? null })
                .catch((error: unknown) => {
                    if (showVoiceRefusal(error)) return
                    setSaveError(t(url ? 'creation.common.media.errors.imageSaveFailed' : 'creation.common.media.errors.imageRemoveFailed'))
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
            void creator.cardClient()
                .updateAdventureTemplate(id, { ...buildPayload(), theme_song_url: url ?? null })
                .catch((error: unknown) => {
                    if (showVoiceRefusal(error)) return
                    setSaveError(t('creation.common.media.errors.themeSaveFailed'))
                })
        }
    }

    // Cover + theme generators, docked under the live preview card.
    const mediaPanel = (
        <MediaStudioSection
            layout="compact"
            cardType="adventure_template"
            noun="adventure"
            template={{ name: derivedTitle, description: scenario, category: guided.toCategoryPayload() }}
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
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        setShowErrors(true)
        if (!scenario.trim()) return

        setIsSubmitting(true)
        setSaveError(null)
        try {
            const payload = buildPayload()
            const scope = creator.capture()
            let created: CreatedCardRef | null = null

            if (editingTemplate) {
                // An existing template stays in its own workspace (never initial collections).
                await creator.cardClient().updateAdventureTemplate(editingTemplate.id, payload)
            } else {
                const saved = await creator.newCardClient().createAdventureTemplate(payload)
                const id = (saved as AdventureTemplateCardResponse | undefined)?.id || (saved as AdventureTemplateCardResponse | undefined)?.uuid
                if (id) created = { cardType: 'adventure_template', cardId: id }
            }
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
            setSaveError(
                workspaceError
                    ? t(workspaceError)
                    : transient
                    ? t('creation.adventure.save.transient')
                    : t('creation.adventure.save.saveFailed')
            )
        } finally {
            setIsSubmitting(false)
        }
    }

    const applyAssistantCard = (card: AdventureTemplateCardResponse, meta?: AssistantTargetMeta) => {
        // A generated/assistant template created here lives at the origin even if the response omits it.
        if (!editingTemplate) creator.rememberCreated(readCardOrganization(card.organization))
        setOrganizationWarnings(meta?.organizationWarnings ?? [])
        setScenario(card.description ?? '')
        setTriggers(card.triggers ?? [])
        setImageUrl(card.image_url)
        setThemeSongUrl(card.theme_song_url)
        guided.hydrateFrom(card, { preserveActive: true })
        // The assistant card is already persisted server-side — re-baseline.
        markClean()
        const updated = toTemplate(card)
        setScene(sceneOf(updated))
        setEditingTemplate(updated)
        savedIdRef.current = card.id || card.uuid || null
        setAssistantApplied(true)
        // AI generation skips the gallery; a picked template's scaffolding survives.
        setTemplate((current) => (current === undefined ? null : current))
        void loadData({ silent: true })
    }

    const handleBack = () => {
        guard.confirm(() => {
            setEditingTemplate(null)
            // Opened from the Library: Back restores its captured folder/search/scroll.
            if (!creator.returnToLibrary(null)) goBack('landing')
        })
    }

    /** Back from the form: to the gallery while creating, to the library otherwise. */
    const handleStudioBack = () => {
        if (!editingTemplate && template !== undefined) {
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

    const firstClass = template?.firstClassExamples ?? {}

    const chatbot = (
        <AssistantChatbot
            launcherHost={assistantHost}
            dirty={dirty}
            adapter={cardAssistantAdapter}
            binding={{
                cardType: 'adventure_template',
                targetId: editingTemplate?.id ?? null,
                title: derivedTitle,
                current: buildPayload(),
            }}
            onTarget={applyAssistantCard}
            isAuthenticated={isAuthenticated}
            onAuthRequired={openLoginModal}
            workspaceId={creator.cardWorkspaceId}
            readOnly={creator.readOnly}
            initialCollectionIds={editingTemplate ? [] : creator.initialCollectionIds}
        />
    )

    // The chatbot is rendered as a stable sibling of BOTH screens so the
    // gallery → form transition never remounts an in-flight conversation.
    if (template === undefined) {
        return (
            <>
                <CreatorIntro assistantRef={setAssistantHost} title={t('creation.adventure.createTitle')} icon={<Icon icon={MapIcon} size={28} />} onBack={handleBack} destination={<CreationDestination origin={creator.origin} />}>
                    <TemplateGallery
                        templates={ADVENTURE_TEMPLATES}
                        fields={adventureFields}
                        noun="adventure"
                        heading={t(ADVENTURE_GALLERY_HEADING_KEY)}
                        subheading={t(ADVENTURE_GALLERY_SUBHEADING_KEY)}
                        onPick={pickTemplate}
                        onSkip={() => setTemplate(null)}
                    />
                    <ReadOnlyFieldset disabled={creator.readOnly}>
                        <SavedCardGenerator
                            cardType="adventure"
                            generate={(description, options) => creator.newCardClient().createAdventureTemplateAI(description, options)}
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
        <CreatorStudio
            assistantRef={setAssistantHost}
            title={editingTemplate ? t('creation.adventure.editTitle') : t('creation.adventure.createTitle')}
            icon={<Icon icon={MapIcon} size={28} />}
            onBack={handleStudioBack}
            isLoading={isSubmitting}
            destination={editingTemplate ? undefined : <CreationDestination origin={creator.origin} />}
            nav={<StudioSectionNav items={navItems} />}
            headerActions={
                <Button variant="primary" type="submit" form={FORM_ID} disabled={isSubmitting || creator.readOnly}>
                    {isSubmitting ? t('common.saving') : editingTemplate ? t('creation.common.studio.update') : t('creation.adventure.create')}
                </Button>
            }
            preview={
                <StudioPreviewDock
                    notice={assistantApplied || organizationWarnings.length > 0 ? (
                        <>
                            {assistantApplied && <GeneratedDraftNotice noun="adventure" />}
                            <OrganizationWarningNotice warnings={organizationWarnings} />
                        </>
                    ) : undefined}
                    footer={mediaPanel}
                >
                    <AdventurePreviewCard
                        title={derivedTitle}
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
            <form id={FORM_ID} onSubmit={handleSubmit} className="flex flex-col gap-6" onKeyDown={handleKeyDown}>
                {/* Archived workspace: every field and in-form action is read-only. */}
                <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-6">
                    <StudioSection
                        id={sectionById['scenario'].id}
                        icon={sectionById['scenario'].icon}
                        title={sectionById['scenario'].title}
                        description={sectionById['scenario'].description}
                    >
                        <CreatorField
                            label={t('creation.adventure.fieldsForm.premiseLabel')}
                            htmlFor="adventure-scenario"
                            required
                            error={scenarioError}
                            tooltip={t('creation.adventure.fieldsForm.premiseTooltip')}
                        >
                            <CreatorTextarea
                                id="adventure-scenario"
                                value={scenario}
                                onChange={setScenario}
                                onBlur={() => setScenarioTouched(true)}
                                rows={5}
                                autoFocus
                                placeholder={firstClass.description ?? PREMISE_GHOST}
                                className="font-narrative text-base"
                            />
                            <UseExampleLink value={scenario} hint={firstClass.description} onUse={setScenario} />
                            {Boolean(scenario.trim()) && !guided.values['opening.scene']?.trim() && (
                                <QualityHint>
                                    <Trans
                                        i18nKey="creation.adventure.premiseHint"
                                        components={[<a href="#opening" className="underline underline-offset-2" />]}
                                    />
                                </QualityHint>
                            )}
                        </CreatorField>
                    </StudioSection>

                    <GuidedSection section={sectionById['opening']} guided={guided} />
                    <GuidedSection section={sectionById['stakes']} guided={guided} />
                    <GuidedSection section={sectionById['opposition']} guided={guided} />

                    <StudioSection
                        id={sectionById['cast'].id}
                        icon={sectionById['cast'].icon}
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
                            <p className="font-narrative text-xs italic text-parchment-400">
                                {t('creation.adventure.cast.noCast')}
                            </p>
                        )}
                    </StudioSection>

                    <StudioSection
                        id={sectionById['persona'].id}
                        icon={sectionById['persona'].icon}
                        title={sectionById['persona'].title}
                        description={sectionById['persona'].description}
                    >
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
                    </StudioSection>

                    <StudioSection
                        id={sectionById['world'].id}
                        icon={sectionById['world'].icon}
                        title={sectionById['world'].title}
                        description={sectionById['world'].description}
                    >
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
                    </StudioSection>

                    <GuidedSection
                        section={sectionById['objectives']}
                        guided={guided}
                        footer={
                            <>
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
                                <AttributeManager
                                    title={t('creation.adventure.objectiveGroups')}
                                    categories={guided.categories}
                                    attributes={guided.attributes}
                                    onAddCategory={guided.addCategory}
                                    onDeleteCategory={guided.deleteCategory}
                                    onAddAttribute={guided.addAttribute}
                                    onUpdateAttribute={guided.updateAttribute}
                                    onRemoveAttribute={guided.removeAttribute}
                                />
                            </>
                        }
                    />

                    <GuidedSection section={sectionById['direction']} guided={guided} />

                    <StudioSection
                        id={sectionById['triggers'].id}
                        icon={sectionById['triggers'].icon}
                        title={sectionById['triggers'].title}
                        description={sectionById['triggers'].description}
                    >
                        <TriggersField
                            values={triggers}
                            onChange={setTriggers}
                            label={t('creation.adventure.fieldsForm.triggersLabel')}
                            helper={t('creation.adventure.fieldsForm.triggersHelper')}
                            placeholder={t('creation.adventure.fieldsForm.triggersPlaceholder')}
                        />
                        <TriggerHints triggers={triggers} hasContent={Boolean(scenario.trim())} />
                    </StudioSection>

                </ReadOnlyFieldset>
                <FormActions
                    onCancel={handleStudioBack}
                    submitLabel={editingTemplate ? t('creation.adventure.actions.updateAdventure') : t('creation.adventure.actions.createAdventure')}
                    isSubmitting={isSubmitting}
                    disabled={creator.readOnly}
                    error={saveError}
                />
            </form>
        </CreatorStudio>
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
