/**
 * Adventure creator — a two-pane "Creator Studio" scene-builder: titled editor
 * sections (scenario, cast, persona, world, objectives, triggers) on the left
 * with a sticky "playbill" live preview on the right.
 *
 * The persisted payload is unchanged: characters/world are embedded as snapshots
 * (by value, name-based), persona is a snapshot-or-null, world is a single-item
 * array-or-undefined, and the name is derived from the scenario. Edit mode still
 * remaps those snapshots back to the user's library by name.
 */

import type { FormEvent, KeyboardEvent } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { Adventure, Character, World } from '@/shared'
import { readWorldPlaceType } from '@/shared'
import { useNavigation, useData, useAuth } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { ApiError } from '@/infrastructure/api'
import { readCardOrganization } from '@/infrastructure/api/workspaceContract'
import type { OrganizationWarning } from '@/shared/types/workspace.types'
import type {
    AdventureTemplateCardResponse,
    CharacterCardResponse,
    WorldCardResponse,
} from '@/shared/types/aiCard.types'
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
import { AdventurePreviewCard, type PreviewMember } from './preview'

// One-click presets for the default "Objectives" category.
const OBJECTIVE_PRESETS: AttributePreset[] = [
    { key: 'Primary objective' },
    { key: 'Hidden objective' },
    { key: 'Personal stake' },
]

const FORM_ID = 'adventure-form'

const PREMISE_GHOST =
    'The tavern door bursts open. A hooded courier presses a sealed letter into your hand and whispers, “They\'re already here.”…'

/** Map an embedded AI character response into the local Character shape. */
function toCharacter(c: CharacterCardResponse): Character {
    return {
        id: c.id || c.uuid || c.name || '',
        name: c.name ?? '',
        role: c.role === 'persona' ? 'persona' : 'character',
        is_default_persona: Boolean(c.is_default_persona),
        race: c.race ?? '',
        description: c.description ?? '',
        stats: {},
        category: c.category ?? undefined,
        triggers: c.triggers ?? [],
        image_url: c.image_url,
        theme_song_url: c.theme_song_url,
    }
}

/** Map an embedded AI world response into the local World shape. */
function toWorld(w: WorldCardResponse): World {
    return {
        id: w.id || w.uuid || w.name || '',
        name: w.name ?? '',
        type: w.type ?? '',
        description: w.description ?? '',
        details: {},
        category: w.category ?? undefined,
        triggers: w.triggers ?? [],
        image_url: w.image_url,
        theme_song_url: w.theme_song_url,
    }
}

type EmbeddedCard = Record<string, unknown>

/** AI-invented scene members, projected for the read-only preview. */
interface GeneratedScene {
    persona?: PreviewMember
    cast: PreviewMember[]
    world?: { name: string; type: string }
    /**
     * The same scene as the saved template holds it. The selectors cannot pick
     * invented cards, so this stays the template's scene (in saves and in
     * assistant turns) until the author picks their own cards.
     */
    saved: { persona: EmbeddedCard | null; characters: EmbeddedCard[]; world: EmbeddedCard[] | undefined }
}

const EMBEDDED_CHARACTER_FIELDS = [
    'source_card_id', 'name', 'alias', 'role', 'is_default_persona', 'default_persona_id', 'race', 'description',
    'category', 'triggers', 'greeting', 'system_instructions', 'image_url', 'theme_song_url',
] as const
const EMBEDDED_WORLD_FIELDS = [
    'source_card_id', 'name', 'alias', 'type', 'description', 'category', 'triggers', 'image_url', 'theme_song_url',
] as const

/**
 * An embedded card as the template accepts it back: its authored fields, without
 * server-owned ones. The voice is left out like everywhere in this form — the
 * server keeps the stored one.
 */
function embeddedCard(card: Record<string, unknown>, fields: readonly string[]): EmbeddedCard {
    const kept = Object.fromEntries(fields
        .filter((field) => card[field] != null && !(field.endsWith('_url') && card[field] === ''))
        .map((field) => [field, card[field]]))
    return { ...kept, name: card.name ?? '', description: card.description ?? '' }
}

/** Project an AI adventure response into preview members (by name — no library ids). */
function sceneFromResponse(card: AdventureTemplateCardResponse): GeneratedScene {
    const member = (c: CharacterCardResponse): PreviewMember => ({ id: c.id || c.uuid || c.name || '', name: c.name ?? '' })
    const w = card.world?.[0]
    return {
        persona: card.persona ? member(card.persona) : undefined,
        cast: (card.characters ?? []).map(member),
        world: w ? { name: w.name ?? '', type: [readWorldPlaceType(w), w.type].filter(Boolean).join(' / ') } : undefined,
        saved: {
            persona: card.persona ? embeddedCard(card.persona, EMBEDDED_CHARACTER_FIELDS) : null,
            characters: (card.characters ?? []).map((character) => embeddedCard(character, EMBEDDED_CHARACTER_FIELDS)),
            world: card.world?.length ? card.world.map((world) => embeddedCard(world, EMBEDDED_WORLD_FIELDS)) : undefined,
        },
    }
}

/** Map the AI/persisted adventure-template response into the local edit shape. */
function toTemplate(card: AdventureTemplateCardResponse): Adventure {
    return {
        id: card.id || card.uuid || '',
        scenario: card.description ?? '',
        persona: card.persona ? toCharacter(card.persona) : undefined,
        characters: (card.characters ?? []).map(toCharacter),
        world: card.world?.[0] ? toWorld(card.world[0]) : undefined,
        objectives: {},
        notes: {},
        category: card.category ?? undefined,
        triggers: card.triggers ?? [],
        image_url: card.image_url,
        theme_song_url: card.theme_song_url,
        // Server-owned placement (read-only): keeps edits in the template's own workspace.
        ...(readCardOrganization(card.organization) ? { organization: readCardOrganization(card.organization) } : {}),
    }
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
    // Templates persist embedded character/world snapshots (no library ids).
    // On edit, re-map those snapshots back to the user's library by name so the
    // matching items preselect instead of silently appearing unselected.
    const [selectedCharacters, setSelectedCharacters] = useState<string[]>(() =>
        (editingTemplate?.characters ?? [])
            .map((embedded) => characters.find((c) => c.name === embedded.name)?.id)
            .filter((id): id is string => Boolean(id)),
    )
    const [selectedPersona, setSelectedPersona] = useState<string | undefined>(() =>
        editingTemplate?.persona ? characters.find((c) => c.name === editingTemplate.persona?.name)?.id : undefined,
    )
    const [selectedWorld, setSelectedWorld] = useState<string | undefined>(() =>
        editingTemplate?.world ? worlds.find((w) => w.name === editingTemplate.world?.name)?.id : undefined,
    )
    const [triggers, setTriggers] = useState<string[]>(editingTemplate?.triggers ?? [])
    const [imageUrl, setImageUrl] = useState<string | undefined>(editingTemplate?.image_url)
    const [themeSongUrl, setThemeSongUrl] = useState<string | undefined>(editingTemplate?.theme_song_url)
    // Template id resolved at save time, so theme persistence never races `editingTemplate` state.
    const savedIdRef = useRef<string | null>(editingTemplate?.id ?? null)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [showErrors, setShowErrors] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    // Defensive, dormant today: a refused voice write (I-36) would show its copy, as CharacterCreator
    // does. This form never sends a persona or cast `voice` (buildPayload), and the BFF judges only the
    // voices a save sets (enforce_voice_writes skips absent ones), so no voice code can come back for
    // it. It becomes live only if the payload starts carrying voices; add a BFF route contract test then.
    const [assistantApplied, setAssistantApplied] = useState(false)
    // Requested initial collections deleted while a generated template was saved (normally empty).
    const [organizationWarnings, setOrganizationWarnings] = useState<OrganizationWarning[]>([])
    // AI-invented persona/cast/world, kept for a READ-ONLY preview: the form's
    // selectors are library-id based, so invented cards can't be "selected" — but
    // they're already saved on the persisted template. Cleared once the user edits
    // a selector (the preview then follows their library selections).
    const [generatedScene, setGeneratedScene] = useState<GeneratedScene | null>(null)
    // undefined = template gallery (create mode); a pick (or null = empty/skip) shows the form.
    const [template, setTemplate] = useState<CardTemplate | null | undefined>(editingTemplate ? null : undefined)

    const guided = useGuidedCard({ fields: adventureFields, defaults: defaultCategories, entity: editingTemplate })

    // --- Derived, client-side preview projection (no API) ---
    const characterById = useMemo(() => new Map(characters.map((c) => [c.id, c] as const)), [characters])
    const aiCharacters = useMemo(() => characters.filter(isAiCharacterCard), [characters])
    const playableCharacters = useMemo(() => personaCandidates(characters), [characters])
    const worldById = useMemo(() => new Map(worlds.map((w) => [w.id, w] as const)), [worlds])

    const personaMember = useMemo<PreviewMember | undefined>(() => {
        if (!selectedPersona) return undefined
        const c = characterById.get(selectedPersona)
        return c ? { id: c.id, name: c.name } : undefined
    }, [selectedPersona, characterById])

    const castMembers = useMemo<PreviewMember[]>(
        () =>
            selectedCharacters
                .filter((id) => id !== selectedPersona) // dedupe persona out of the cast row (preview only)
                .map((id) => characterById.get(id))
                .filter((c): c is Character => Boolean(c))
                .map((c) => ({ id: c.id, name: c.name })),
        [selectedCharacters, selectedPersona, characterById],
    )

    const worldMeta = useMemo(() => {
        if (!selectedWorld) return undefined
        const w = worldById.get(selectedWorld)
        return w ? { name: w.name, type: w.type } : undefined
    }, [selectedWorld, worldById])

    // Right after AI generation, show the invented (read-only) scene; once the user
    // touches a selector, `generatedScene` clears and the preview follows selections.
    const previewPersona = generatedScene ? generatedScene.persona : personaMember
    const previewCast = generatedScene ? generatedScene.cast : castMembers
    const previewWorld = generatedScene ? generatedScene.world : worldMeta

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
        // Carry each card's own triggers into the embedded snapshot — the chat
        // matcher reads triggers from the template's embedded persona/cast/world,
        // not from the user's library.
        const toCharacterCard = (c: Character) => ({
            // Keep the library card id so a started adventure can clone the CURRENT
            // original card (and so edits stay isolated to the adventure's copy).
            source_card_id: c.id,
            name: c.name,
            role: c.role === 'persona' ? 'persona' : 'character',
            is_default_persona: Boolean(c.is_default_persona),
            race: c.race,
            description: c.description ?? '',
            category: c.category ?? [],
            triggers: c.triggers ?? [],
            // Embed the card's own media so the template stays self-sufficient if the
            // original is later deleted (the session normally re-clones from the live card).
            image_url: c.image_url,
            theme_song_url: c.theme_song_url,
        })
        const selectedWorldObj = selectedWorld ? worlds.find((w) => w.id === selectedWorld) : undefined
        const personaObj = selectedPersona ? characters.find((c) => c.id === selectedPersona) : undefined
        // While the generated scene is the one on screen it is also the one saved: sending the
        // selectors instead would silently delete the invented persona, cast and world.
        const saved = generatedScene?.saved
        return {
            // The title is the start of the premise. The cut can land right after a space, and
            // a name with a space at its end cannot be played: the chat refuses the card.
            name: scenario.trim().slice(0, 80).trim() || t('creation.adventure.untitledFallback'),
            description: scenario,
            triggers,
            persona: saved ? saved.persona : personaObj ? toCharacterCard(personaObj) : null,
            characters: saved ? saved.characters : selectedCharacters
                .map((id) => characters.find((c) => c.id === id))
                .filter((c): c is Character => Boolean(c))
                .map(toCharacterCard),
            world: saved ? saved.world : selectedWorldObj
                ? [{
                      source_card_id: selectedWorldObj.id,
                      name: selectedWorldObj.name,
                      type: selectedWorldObj.type,
                      description: selectedWorldObj.description ?? '',
                      category: selectedWorldObj.category ?? [],
                      triggers: selectedWorldObj.triggers ?? [],
                      image_url: selectedWorldObj.image_url,
                      theme_song_url: selectedWorldObj.theme_song_url,
                  }]
                : undefined,
            category: guided.toCategoryPayload(),
            image_url: imageUrl ?? null,
            theme_song_url: themeSongUrl,
        }
    }

    // Unsaved-changes protection: dirty when the payload drifted from the last
    // saved baseline. Guards in-app navigation and tab close.
    const { dirty, markClean } = useDirtyPayload(JSON.stringify(buildPayload()))
    const guard = useUnsavedChangesGuard({ when: dirty })

    // Harden the edit-mode remap: the useState initializers read the library at
    // mount, but loadData() is async — on a cold deep-link into edit the library
    // may still be empty then. Once it resolves, re-derive selections one time
    // (ref-guarded so it never clobbers the user's later edits).
    const remappedRef = useRef(false)
    useEffect(() => {
        if (remappedRef.current || dataLoading || !editingTemplate) return
        remappedRef.current = true
        setSelectedCharacters(
            (editingTemplate.characters ?? [])
                .map((embedded) => characters.find((c) => c.name === embedded.name)?.id)
                .filter((id): id is string => Boolean(id)),
        )
        setSelectedPersona(
            editingTemplate.persona ? characters.find((c) => c.name === editingTemplate.persona?.name)?.id : undefined,
        )
        setSelectedWorld(
            editingTemplate.world ? worlds.find((w) => w.name === editingTemplate.world?.name)?.id : undefined,
        )
        // The remap only re-derives what the template already contains — it must
        // not count as a user edit for the unsaved-changes guard.
        markClean()
    }, [dataLoading, editingTemplate, characters, worlds, markClean])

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

    /** Shows a voice write refusal (I-36); false when the error is not one (dormant, see above). */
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
        setGeneratedScene(sceneFromResponse(card))
        setEditingTemplate(toTemplate(card))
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

    // Touching any selector replaces the read-only generated scene with the user's
    // own library selections in the preview.
    const toggleCharacter = (id: string) => {
        setGeneratedScene(null)
        setSelectedCharacters((prev) => (prev.includes(id) ? prev.filter((cid) => cid !== id) : [...prev, id]))
    }

    const selectPersona = (id: string | undefined) => {
        setGeneratedScene(null)
        setSelectedPersona(id)
        // Playing a persona makes the agency contract relevant — surface it.
        if (id) guided.activateField('direction.agency')
    }

    const selectWorld = (id: string | undefined) => {
        setGeneratedScene(null)
        setSelectedWorld(id)
    }

    const firstClass = template?.firstClassExamples ?? {}

    const chatbot = (
        <AssistantChatbot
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
                <CreatorIntro title={t('creation.adventure.createTitle')} icon={<Icon icon={MapIcon} size={28} />} onBack={handleBack} destination={<CreationDestination origin={creator.origin} />}>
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
                        right={<Badge tone="ember">{t('creation.adventure.cast.chosen', { count: castMembers.length })}</Badge>}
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
                            worlds={worlds}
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
