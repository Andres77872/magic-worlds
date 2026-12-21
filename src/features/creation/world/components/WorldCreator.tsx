/**
 * World creator. Create mode opens on three ways in (have the card written from
 * a sentence, start blank, start from a template). The editor then shows the
 * essentials — a name and a description are enough to create the world — over a
 * list of optional categories that stay closed until opened. A recommended
 * category the author does not use can be hidden and brought back, and
 * categories of their own are rows of the same list. Everything serializes into
 * the unchanged API payload.
 *
 * Place type is stored exactly in the `Setting / Place type` category
 * attribute; it is editor state, not a top-level API field.
 */

import type { FormEvent, KeyboardEvent } from 'react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Save } from 'lucide-react'
import type { World } from '@/shared'
import {
    CUSTOM_WORLD_PLACE_TYPE,
    DEFAULT_WORLD_PLACE_TYPE,
    readWorldPlaceType,
    worldPlaceTypeLabel,
    worldPlaceTypeOptionValue,
} from '@/shared'
import { useNavigation, useData, useAuth } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { ApiError } from '@/infrastructure/api'
import { readCardOrganization } from '@/infrastructure/api/workspaceContract'
import type { OrganizationWarning } from '@/shared/types/workspace.types'
import type { WorldCardResponse } from '@/shared/types/aiCard.types'
import type { AttributeCategory } from '@/ui/components/common/AttributeList'
import { Badge, Button, Callout, Icon, Select, SuggestInput } from '@/ui/primitives'
import {
    CreatorStudio,
    CreatorEssentials,
    CategoryRowGrid,
    StudioPreviewDock,
    CardDepthHeader,
    CreatorField,
    CreatorInput,
    CreatorTextarea,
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
    guidedInput,
    toReviewItems,
    useCategoryRows,
    RestoredCopyNotice,
    useGeneratedCardDiscard,
    useAssistantColumn,
} from '../../common/components'
import type { AssistantTargetMeta } from '../../common/components/assistant/useAssistant'
import {
    UseExampleLink,
    readCategoryAttribute,
    savedNameOwners,
    useCardDraft,
    isDraftChanged,
    reviewCard,
    useCardEditorRoute,
    useCreatorWorkspace,
    cardMinimumErrorKey,
    cardMinimumField,
    workspaceSaveErrorKey,
    useDirtyPayload,
    useGuidedCard,
    useNewCardJournal,
    type CardTemplate,
} from '../../common/engine'
import { buildCardEditHash, pageHash } from '@/features/gallery/galleryLinks'
import { useUnsavedChangesGuard } from '@/shared/hooks'
import { ConfirmDialog, LoadingSpinner } from '@/ui/components'
import { Toast } from '@/ui/primitives/Toast'
import { CreatorEntry, CreatorIntro } from '../../common/templates'
import {
    PLACE_TYPE_MIRROR,
    getGenreOptions,
    getPlaceTypeSelectOptions,
    getWorldFields,
    getWorldSections,
    placeTypeMirror,
} from '../fields'
import { WORLD_TEMPLATE_PLACE_TYPE, WORLD_TEMPLATES } from '../templates'
import { worldDepth, worldReview, type WorldNextStep } from '../worldDepth'
import { WorldPreviewCard } from './WorldPreviewCard'

/** The recommended categories under the essentials. Each is a row that stays closed until opened. */
type WorldRow = 'atmosphere' | 'powers' | 'pressure' | 'secrets' | 'ground' | 'media' | 'triggers'

const FORM_ID = 'world-form'
const NO_DEFAULT_CATEGORIES: AttributeCategory[] = []

const DESCRIPTION_GHOST =
    'A drowned kingdom of a hundred islands where the tide decides the map. Ferrymen are the real nobility, and every island keeps a bell to ring when the fog brings more than weather.'

/** Map the AI/persisted card response into the local World edit shape. */
function toWorld(card: WorldCardResponse): World {
    return {
        id: card.id || card.uuid || '',
        name: card.name ?? '',
        type: card.type ?? '',
        description: card.description ?? '',
        details: {},
        category: card.category ?? undefined,
        triggers: card.triggers ?? [],
        image_url: card.image_url,
        theme_song_url: card.theme_song_url,
        // Server-owned placement (read-only): keeps edits in the card's own workspace.
        ...(readCardOrganization(card.organization) ? { organization: readCardOrganization(card.organization) } : {}),
    }
}

/** Place scale lives only in the stored Setting / Place type category. */
function initialPlaceType(world: World | null | undefined): string {
    return readCategoryAttribute(world, PLACE_TYPE_MIRROR.group, PLACE_TYPE_MIRROR.key) ?? DEFAULT_WORLD_PLACE_TYPE
}

/** A committed workspace switch starts a fresh form and assistant (document 08: reset local origin forms). */
export function WorldCreator() {
    const { workspaceEpoch } = useWorkspace()
    // Starting over (a discarded card, a dropped copy) is a fresh form too.
    const [formEpoch, setFormEpoch] = useState(0)
    return <WorldCreatorForm key={`${workspaceEpoch}:${formEpoch}`} onStartOver={() => setFormEpoch((epoch) => epoch + 1)} />
}

function WorldCreatorForm({ onStartOver }: { onStartOver: () => void }) {
    const { t } = useTranslation()
    const { goBack, cardEdit, replaceHash } = useNavigation()
    const { editingWorld, setEditingWorld, loadData } = useData()
    const { isAuthenticated, openLoginModal } = useAuth()
    // Workspace R1: new cards save to the captured origin; existing ones stay in their own workspace.
    const creator = useCreatorWorkspace(editingWorld)
    const routeHasId = cardEdit?.cardType === 'world' && Boolean(cardEdit.cardId)

    const worldFields = useMemo(() => getWorldFields(t), [t])
    const worldSections = useMemo(() => getWorldSections(t), [t])
    const genreOptions = useMemo(() => getGenreOptions(t), [t])
    const placeTypeSelectOptions = useMemo(() => getPlaceTypeSelectOptions(t), [t])

    const [name, setName] = useState(editingWorld?.name ?? '')
    const [placeType, setPlaceType] = useState(() => initialPlaceType(editingWorld))
    const [type, setType] = useState(editingWorld?.type ?? '')
    const [description, setDescription] = useState(editingWorld?.description ?? '')
    const [triggers, setTriggers] = useState<string[]>(editingWorld?.triggers ?? [])
    const [imageUrl, setImageUrl] = useState<string | undefined>(editingWorld?.image_url)
    const [themeSongUrl, setThemeSongUrl] = useState<string | undefined>(editingWorld?.theme_song_url)
    // Card id resolved at save time, so theme persistence never races `editingWorld` state.
    const savedIdRef = useRef<string | null>(editingWorld?.id ?? null)
    const [assistantHost, setAssistantHost] = useState<HTMLDivElement | null>(null)
    const column = useAssistantColumn()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [touched, setTouched] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    const [assistantApplied, setAssistantApplied] = useState(false)
    // The card the AI created in this visit: it is already saved, so it can be discarded.
    const [generatedId, setGeneratedId] = useState<string | null>(null)
    // Requested initial collections deleted while a generated card was saved (normally empty).
    const [organizationWarnings, setOrganizationWarnings] = useState<OrganizationWarning[]>([])
    // undefined = template gallery (create mode); a pick (or null = empty/skip) shows the form.
    const [template, setTemplate] = useState<CardTemplate | null | undefined>(editingWorld ? null : undefined)

    // No built-in free-form category: details the author adds are categories of their own, and
    // a stored "Details" group opens as one.
    const guided = useGuidedCard({
        fields: worldFields,
        defaults: NO_DEFAULT_CATEGORIES,
        entity: editingWorld,
        mirrors: [
            {
                ...placeTypeMirror(t),
                value: placeType.trim() || DEFAULT_WORLD_PLACE_TYPE,
                onHydrate: (value) => setPlaceType(value),
            },
        ],
    })

    // Per-field blur tracking gives early feedback; submit (`touched`) still
    // flags every untouched required field at once.
    const [touchedFields, setTouchedFields] = useState<{ name?: boolean; description?: boolean }>({})
    const markFieldTouched = (field: 'name' | 'description') =>
        setTouchedFields((prev) => (prev[field] ? prev : { ...prev, [field]: true }))

    // A new world needs a name and a description. A world that already exists may have been
    // saved without a description: it gets a nudge, never a refusal.
    const nameError = (touched || touchedFields.name) && !name.trim() ? t('creation.world.validation.nameRequired') : undefined
    const descriptionError = !editingWorld && (touched || touchedFields.description) && !description.trim()
        ? t('creation.world.validation.descriptionRequired')
        : undefined
    const selectedPlaceTypeOption = worldPlaceTypeOptionValue(placeType)

    const sectionById = useMemo(() => Object.fromEntries(worldSections.map((s) => [s.id, s])), [worldSections])

    // The names the built-in categories save under, each with the row title the author sees.
    const nameOwners = useMemo(() => {
        const owners = savedNameOwners(worldFields, worldSections, NO_DEFAULT_CATEGORIES, '')
        // The place type is saved in a category of its own.
        owners.set(PLACE_TYPE_MIRROR.group.toLowerCase(), t('creation.world.fieldsForm.placeTypeLabel'))
        return owners
    }, [worldFields, worldSections, t])

    const formRef = useRef<HTMLFormElement>(null)
    const [draftToast, setDraftToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null)
    const rows = useCategoryRows({
        cardType: 'world',
        formRef,
        guided,
        fields: worldFields,
        nameOwners,
        readOnly: creator.readOnly,
        onNotice: (message) => setDraftToast({ tone: 'success', message }),
    })

    /** Re-seed the form fields from a card body (published, draft, or restored version). */
    const hydrateFromCardBody = (card: WorldCardResponse, { keepDirty = false }: { keepDirty?: boolean } = {}) => {
        setName(card.name ?? '')
        setPlaceType(readWorldPlaceType(card))
        setType(card.type ?? '')
        setDescription(card.description ?? '')
        setTriggers(card.triggers ?? [])
        setImageUrl(card.image_url)
        setThemeSongUrl(card.theme_song_url)
        // The Setting/Place type mirror overrides the place type set above when present.
        guided.hydrateFrom(card, { preserveActive: true })
        // The hydrated body is the persisted state — re-baseline dirty tracking. A body that was
        // never saved (what the author had written before a reload) stays unsaved work.
        if (!keepDirty) markClean()
    }

    // Deep-link / refresh: when the URL carries `?card=<id>` but no card is in memory, fetch it and
    // hydrate the form. No-ops on normal navigation (the gallery sets the card before mount).
    const { bootstrapping, version } = useCardEditorRoute('world', {
        onCardLoaded: (raw) => hydrateFromCardBody(raw as WorldCardResponse),
    })

    // Draft/publish lifecycle: edits save to a private draft; Publish makes it live + a version.
    const draft = useCardDraft({
        cardType: 'world',
        cardId: editingWorld?.id ?? null,
        version,
        onDraftLoaded: (body) => hydrateFromCardBody(body as unknown as WorldCardResponse),
        workspaceId: creator.cardWorkspaceId,
    })

    /** Build the create/update payload from current form state. */
    const buildPayload = () => ({
        name,
        type,
        description,
        triggers,
        category: guided.toCategoryPayload(),
        image_url: imageUrl ?? null,
        theme_song_url: themeSongUrl,
    })

    // Unsaved-changes protection: dirty when the payload drifted from the last
    // hydrated/saved baseline. Guards in-app navigation and tab close.
    const payloadJson = JSON.stringify(buildPayload())
    const { dirty, markClean } = useDirtyPayload(payloadJson)
    // A card that does not exist yet is kept in the tab, so a reload brings it back.
    const journal = useNewCardJournal({
        cardType: 'world',
        workspaceId: creator.origin?.workspaceId ?? null,
        active: !editingWorld && !routeHasId && !bootstrapping,
        dirty,
        payload: payloadJson,
        form: { template: template?.id ?? null },
        onRestore: (copy) => {
            hydrateFromCardBody(copy.payload as unknown as WorldCardResponse, { keepDirty: true })
            setTemplate(WORLD_TEMPLATES.find((item) => item.id === copy.form.template) ?? null)
        },
        onUnavailable: () => setDraftToast({ tone: 'error', message: t('creatorAids.journal.unavailable') }),
    })
    const guard = useUnsavedChangesGuard({ when: dirty })

    /**
     * Ensure the card exists on the server and return its id — auto-saving first
     * if needed (theme generation needs a real target id).
     */
    const ensureSaved = async (): Promise<string> => {
        // Archived workspace: read-only until restored.
        if (creator.readOnly) throw new Error(t('workspaceContent.saveErrors.archived'))
        if (!isAuthenticated) {
            openLoginModal()
            throw new Error(t('creation.world.validation.loginToContinue'))
        }
        if (!name.trim() || (!editingWorld && !description.trim())) {
            setTouched(true)
            throw new Error(t('creation.world.validation.nameAndDescriptionForTheme'))
        }
        if (editingWorld) {
            // The card already exists — media generation only needs its id. Authored edits stay
            // in the draft (saved via "Save draft"); we must not publish the body here.
            savedIdRef.current = editingWorld.id
            return editingWorld.id
        }
        const payload = buildPayload()
        const scope = creator.capture()
        const created = await creator.newCardClient().createWorld(payload)
        // Switched workspace meanwhile: the card is saved at its origin, but this form is gone.
        if (!creator.isCurrent(scope)) throw new DOMException('Workspace changed', 'AbortError')
        const saved = toWorld(created as WorldCardResponse)
        creator.rememberCreated(saved.organization)
        if (saved.id) {
            setEditingWorld(saved)
            // Stamp the new id into the URL so a refresh mid-edit restores this card.
            replaceHash(buildCardEditHash('world', saved.id))
        }
        markClean(JSON.stringify(payload))
        savedIdRef.current = saved.id
        // No loadData() here: a refresh would unmount this creator mid-generation (AppRouter
        // shows a spinner while loading). The new card lands in the gallery on Save.
        return saved.id
    }

    /**
     * Persist a freshly generated/uploaded/gallery-selected image onto the card
     * (mirrors `handleThemeSongUrl`). Without this, the image only lives in form
     * state until Save — navigating away left the card unassigned even though the
     * asset shows in the user gallery. Unsaved new cards persist it on Create via
     * `buildPayload()`; removal stays a Save-time change so Back still backs out.
     */
    const handleImageUrl = (url: string | undefined) => {
        setImageUrl(url)
        const id = savedIdRef.current ?? editingWorld?.id
        if (id) {
            // Media is a published-body property persisted immediately (not part of the draft).
            void draft.trackMediaWrite(creator.cardClient().setCardMedia('world', id, { image_url: url ?? null }), ['image_url']).catch(() => {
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
        const id = savedIdRef.current ?? editingWorld?.id
        if (id && url) {
            // Persist the link only — do NOT loadData() here. A refresh flips isLoading,
            // which makes AppRouter unmount the whole creator (discarding in-progress edits)
            // and re-run the theme effect. The gallery refreshes on Save / next navigation.
            void draft.trackMediaWrite(creator.cardClient().setCardMedia('world', id, { theme_song_url: url ?? null }), ['theme_song_url']).catch(() => {
                setDraftToast({ tone: 'error', message: t('creation.common.media.errors.themeSaveFailed') })
            })
        }
    }

    // Portrait + theme generators, inside the "Portrait and theme" row.
    const mediaPanel = (
        <MediaStudioSection
            cardType="world"
            noun="world"
            template={{
                name,
                description,
                subtype: type,
                category: guided.toCategoryPayload(),
            }}
            imageUrl={imageUrl}
            onImageUrl={handleImageUrl}
            themeSongUrl={themeSongUrl}
            onThemeSongUrl={handleThemeSongUrl}
            onGeneratedThemeSongUrl={setThemeSongUrl}
            ensureSaved={ensureSaved}
            themeTargetId={editingWorld?.id}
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
        setTouched(true)
        const nameGiven = Boolean(name.trim())
        if (!nameGiven || (!editingWorld && !description.trim())) {
            rows.goToField(nameGiven ? '#world-description' : '#world-name')
            return
        }

        setIsSubmitting(true)
        setSaveError(null)
        try {
            const payload = buildPayload()
            if (editingWorld) {
                // Edit mode: save to the private draft and stay; Publish makes it live + a version.
                let failure: unknown = null
                const ok = await draft.saveDraft(payload, { onError: (cause) => { failure = cause } })
                if (ok) markClean(JSON.stringify(payload))
                // A draft changed elsewhere (a novel staged a fact) opens the draft controls' conflict dialog instead.
                if (ok || !isDraftChanged(failure)) setDraftToast(
                    ok
                        ? { tone: 'success', message: t('cardVersions.draft.saved') }
                        : { tone: 'error', message: t('cardVersions.errors.draftSave') },
                )
            } else {
                // Create mode: create the live card, then transition into edit mode (drafts onward).
                // Opened from the Library: go back there and highlight the new card.
                const scope = creator.capture()
                const created = await creator.newCardClient().createWorld(payload)
                // Switched workspace meanwhile: the card is saved at its origin; ignore the late result.
                if (!creator.isCurrent(scope)) return
                const saved = toWorld(created as WorldCardResponse)
                creator.rememberCreated(saved.organization)
                markClean(JSON.stringify(payload))
                let returned = false
                // The payload was just persisted: leave without consulting the (stale-dirty) guard.
                if (saved.id) guard.skip(() => { returned = creator.returnToLibrary({ cardType: 'world', cardId: saved.id }) })
                if (returned) {
                    void loadData({ silent: true })
                    return
                }
                if (saved.id) {
                    setEditingWorld(saved)
                    savedIdRef.current = saved.id
                    // Stamp the new id into the URL so a refresh keeps the freshly-created card.
                    replaceHash(buildCardEditHash('world', saved.id))
                }
                await loadData({ silent: true })
            }
        } catch (error) {
            console.error(`Failed to ${editingWorld ? 'save draft for' : 'create'} world:`, error)
            // Gentle, non-blocking inline message — the form stays put so the
            // user can retry. Transient backend outages get reassuring copy.
            const transient = error instanceof ApiError && error.isTransient
            const workspaceError = workspaceSaveErrorKey(error)
            // The server refused the new card for a blank name or description: say which and go there.
            const missing = cardMinimumField(error)
            if (missing) rows.goToField(`#world-${missing}`)
            setSaveError(
                missing
                    ? t(cardMinimumErrorKey(missing))
                    : workspaceError
                    ? t(workspaceError)
                    : transient
                    ? t('creation.world.save.transient')
                    : editingWorld
                      ? t('creation.world.save.updateFailed')
                      : t('creation.world.save.createFailed')
            )
        } finally {
            setIsSubmitting(false)
        }
    }

    const applyAssistantCard = (card: WorldCardResponse, meta?: AssistantTargetMeta) => {
        hydrateFromCardBody(card)
        const applied = toWorld(card)
        // A generated/assistant card created here lives at the origin even if the response omits it.
        if (!editingWorld) creator.rememberCreated(applied.organization)
        setOrganizationWarnings(meta?.organizationWarnings ?? [])
        setEditingWorld(applied)
        const newId = card.id || card.uuid || null
        if (!editingWorld) setGeneratedId(newId)
        savedIdRef.current = newId
        if (newId) replaceHash(buildCardEditHash('world', newId))
        // An edit of the saved card went into its draft: hold that draft's stamp, or the next
        // Save or Publish from this editor is refused as if someone else had changed it.
        if (newId && editingWorld?.id === newId) void draft.adoptLatest()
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
            hydrateFromCardBody(body as unknown as WorldCardResponse)
            if (editingWorld?.id) replaceHash(buildCardEditHash('world', editingWorld.id))
            setDraftToast({ tone: 'success', message: t('cardVersions.history.restored', { number }) })
        }
    }

    const discard = useGeneratedCardDiscard({
        cardId: generatedId && generatedId === editingWorld?.id && !draft.isHistorical ? generatedId : null,
        cardName: name.trim() || t('creation.world.untitled'),
        readOnly: creator.readOnly,
        deleteCard: (id) => creator.cardClient().deleteWorld(id),
        onDiscarded: () => {
            setEditingWorld(null)
            // The card is gone: nothing here is left to lose, and its address goes with it.
            guard.skip(() => replaceHash(pageHash('world')))
            void loadData({ silent: true })
            onStartOver()
        },
        onError: (message) => setDraftToast({ tone: 'error', message }),
    })
    /** Drop the copy that was put back and open the creator blank. Asks first: it is unsaved work. */
    const startOver = () =>
        guard.confirm(() => {
            journal.clear()
            onStartOver()
        })

    const handleBack = () => {
        guard.confirm(() => {
            setEditingWorld(null)
            // Opened from the Library: Back restores its captured folder/search/scroll.
            if (!creator.returnToLibrary(null)) goBack('landing')
        })
    }

    /** Back from the form: to the entry while creating, to the library otherwise. */
    const handleStudioBack = () => {
        if (!editingWorld && template !== undefined) {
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
        // Frame the template at its natural scale unless the user already chose one.
        const suggested = picked ? WORLD_TEMPLATE_PLACE_TYPE[picked.id] : undefined
        if (suggested && (!placeType.trim() || placeType === DEFAULT_WORLD_PLACE_TYPE)) {
            setPlaceType(suggested)
        }
        setTemplate(picked)
    }

    const firstClass = template?.firstClassExamples ?? {}

    const depthFacts = { name, description, values: guided.values }
    const depth = worldDepth(depthFacts)
    const stepActions: Record<WorldNextStep, (() => void) | undefined> = {
        name: () => rows.goToField('#world-name'),
        description: () => rows.goToField('#world-description'),
        describeMore: () => rows.goToField('#world-description'),
        conflict: () => rows.goToField(guidedInput('conflict.active'), 'pressure', 'conflict.active'),
        ground: () => rows.goToField(guidedInput('scenes.todo'), 'ground', 'scenes.todo'),
        power: () => rows.goToField(guidedInput('factions.ruling'), 'powers', 'factions.ruling'),
        secret: () => rows.goToField(guidedInput('secrets.truth'), 'secrets', 'secrets.truth'),
        done: undefined,
    }
    // The review gathers what the card is missing. Each fix takes the author to the field, like the next step.
    const review = toReviewItems(
        t,
        reviewCard({ name, description, triggers, categories: rows.ownCategories() }, worldReview(depthFacts)),
        {
            noName: stepActions.name,
            noDescription: stepActions.description,
            shortDescription: stepActions.describeMore,
            broadTrigger: (finding) => setTriggers((current) => current.filter((trigger) => trigger !== finding.ref)),
            noConflict: stepActions.conflict,
            nothingToDo: stepActions.ground,
            emptyCategory: (finding) => rows.goToCategory(finding.ref ?? ''),
            emptyCategoryFields: (finding) => rows.goToCategory(finding.ref ?? ''),
        },
        { what: 'description', readOnly: creator.readOnly },
    )

    const { sectionHasData } = rows
    const { row: depthRow, guidedRow, tail: categoryTail } = rows.list<WorldRow>({
        order: ['atmosphere', 'powers', 'pressure', 'secrets', 'ground', 'media', 'triggers'],
        titles: {
            atmosphere: sectionById['atmosphere'].title,
            powers: sectionById['powers'].title,
            pressure: sectionById['pressure'].title,
            secrets: sectionById['secrets'].title,
            ground: sectionById['ground'].title,
            media: t('creation.world.depth.rows.media.title'),
            triggers: sectionById['triggers'].title,
        },
        // A category that holds something is never hidden, so each row says whether it does.
        hasData: {
            atmosphere: sectionHasData(sectionById['atmosphere']),
            powers: sectionHasData(sectionById['powers']),
            pressure: sectionHasData(sectionById['pressure']),
            secrets: sectionHasData(sectionById['secrets']),
            ground: sectionHasData(sectionById['ground']),
            media: Boolean(imageUrl || themeSongUrl),
            triggers: triggers.length > 0,
        },
    })

    // A new world is created from the essentials alone, so its create row sits right under them.
    const formActions = (
        <FormActions
            hint={t('creatorAids.essentials.cta.world')}
            submitLabel={t('creation.world.actions.createWorld')}
            isSubmitting={isSubmitting}
            disabled={draft.isHistorical || creator.readOnly}
            error={saveError}
        />
    )
    const draftControls = (part: 'status' | 'actions') => (
        <CardDraftControls
            part={part}
            cardType="world"
            cardId={editingWorld?.id ?? null}
            cardName={name.trim() || t('creation.world.untitled')}
            draft={draft}
            onHydrate={(body) => hydrateFromCardBody(body as unknown as WorldCardResponse)}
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

    // The entry has no column: the assistant opens over the page there.
    const onEntry = template === undefined && !editingWorld && !routeHasId
    const chatbot = (
        <AssistantChatbot
            launcherHost={assistantHost}
            sideHost={onEntry ? undefined : column.sideHost}
            sideActionsHost={onEntry ? undefined : column.sideActionsHost}
            onOpenChange={column.onOpenChange}
            dirty={dirty}
            historicalVersion={draft.isHistorical ? draft.viewingVersionNumber ?? 0 : null}
            adapter={cardAssistantAdapter}
            binding={{
                cardType: 'world',
                targetId: editingWorld?.id ?? null,
                title: name.trim() || t('creation.world.untitled'),
                current: buildPayload(),
            }}
            onTarget={applyAssistantCard}
            isAuthenticated={isAuthenticated}
            onAuthRequired={openLoginModal}
            workspaceId={creator.cardWorkspaceId}
            readOnly={creator.readOnly}
            initialCollectionIds={editingWorld ? [] : creator.initialCollectionIds}
        />
    )

    // Deep-link / refresh: while the card behind `?card=<id>` loads, show a spinner instead of
    // flashing the "create" entry (its useState mounted empty before the fetch lands).
    if (bootstrapping || (routeHasId && !editingWorld)) {
        return (
            <div className="flex min-h-full flex-1 items-center justify-center">
                <LoadingSpinner />
            </div>
        )
    }

    // The chatbot is rendered as a stable sibling of BOTH screens so the
    // entry → form transition never remounts an in-flight conversation.
    // The entry (three ways in) shows only when there's no card and no route id.
    if (onEntry) {
        return (
            <>
                <CreatorIntro assistantRef={setAssistantHost} title={t('creatorAids.bar.newTitle.world')} onBack={handleBack} destination={destination}>
                    <CreatorEntry
                        heading={t('creatorAids.entry.question.world')}
                        subheading={t('creatorAids.entry.sub.world')}
                        generator={
                            <ReadOnlyFieldset disabled={creator.readOnly}>
                                <SavedCardGenerator
                                    className=""
                                    cardType="world"
                                    label={t('creatorAids.entry.question.world')}
                                    example={t('creatorAids.entry.example.world')}
                                    generate={(description, options) => creator.newCardClient().createWorldAI(description, options)}
                                    onSaved={(card) => applyAssistantCard(card, { organizationWarnings: card.organization_warnings ?? [] })}
                                    isAuthenticated={isAuthenticated}
                                    onAuthRequired={openLoginModal}
                                />
                            </ReadOnlyFieldset>
                        }
                        // Blank keeps the standard fields ready inside their rows; nothing is filled in.
                        onBlank={() => setTemplate(null)}
                        blankHint={t('creation.world.entry.blankHint')}
                        templates={WORLD_TEMPLATES}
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
        <>
        <CreatorStudio
            assistantRef={setAssistantHost}
            side={column.side}
            title={editingWorld ? name.trim() || t('creation.world.editTitle') : t('creatorAids.bar.newTitle.world')}
            onBack={handleStudioBack}
            isLoading={isSubmitting}
            status={editingWorld ? draftControls('status') : <>
                <Badge tone="neutral">{t('creatorAids.bar.unsaved')}</Badge>
                {destination}
            </>}
            headerActions={editingWorld && (
                <>
                    {/* A new world is created from the row under its essentials; a saved one saves its draft here. */}
                    <Button variant={draft.hasDraft ? 'secondary' : 'primary'} size="sm" className="min-h-11" type="submit" form={FORM_ID}
                        iconLeft={<Icon icon={Save} size={16} />} disabled={isSubmitting || draft.isHistorical || creator.readOnly}>
                        {isSubmitting ? t('common.saving') : t('cardVersions.draft.saveButton')}
                    </Button>
                    {draftControls('actions')}
                </>
            )}
            notices={editingWorld && saveError ? <Callout tone="danger" role="alert">{saveError}</Callout> : undefined}
            preview={
                <StudioPreviewDock
                    notice={(assistantApplied && !discard.notice) || organizationWarnings.length > 0 ? (
                        <>
                            {assistantApplied && !discard.notice && <GeneratedDraftNotice noun="world" />}
                            <OrganizationWarningNotice warnings={organizationWarnings} />
                        </>
                    ) : undefined}
                >
                    <WorldPreviewCard
                        name={name}
                        placeType={worldPlaceTypeLabel(placeType)}
                        type={type}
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
                        <CreatorField
                            label={t('creation.world.fieldsForm.nameLabel')}
                            htmlFor="world-name"
                            requirement="required"
                            error={nameError}
                        >
                            <CreatorInput
                                id="world-name"
                                value={name}
                                onChange={setName}
                                onBlur={() => markFieldTouched('name')}
                                autoFocus
                                placeholder={firstClass.name ?? t('creation.world.fieldsForm.namePlaceholder')}
                            />
                        </CreatorField>

                        <CreatorField
                            label={t('creation.world.fieldsForm.descriptionLabel')}
                            htmlFor="world-description"
                            requirement={editingWorld ? undefined : 'requiredFeminine'}
                            error={descriptionError}
                        >
                            <CreatorTextarea
                                id="world-description"
                                value={description}
                                onChange={setDescription}
                                onBlur={() => markFieldTouched('description')}
                                placeholder={firstClass.description ?? DESCRIPTION_GHOST}
                                rows={3}
                                className="font-narrative! text-body"
                            />
                            <UseExampleLink
                                value={description}
                                hint={firstClass.description ?? DESCRIPTION_GHOST}
                                onUse={setDescription}
                            />
                            {editingWorld && !description.trim() && (
                                <QualityHint>{t('creation.world.qualityHint.noDescription')}</QualityHint>
                            )}
                        </CreatorField>

                        {/* Optional: a world saves without a genre, and its place type starts at "World". */}
                        <div className="grid gap-4 sm:grid-cols-2">
                            <CreatorField
                                label={t('creation.world.fieldsForm.placeTypeLabel')}
                                htmlFor="world-place-type"
                                requirement="optional"
                            >
                                <Select
                                    id="world-place-type"
                                    value={selectedPlaceTypeOption}
                                    onChange={(next) => {
                                        setPlaceType(next === CUSTOM_WORLD_PLACE_TYPE ? '' : next)
                                    }}
                                    options={placeTypeSelectOptions}
                                />
                            </CreatorField>

                            <CreatorField
                                label={t('creation.world.fieldsForm.genreLabel')}
                                htmlFor="world-type"
                                requirement="optional"
                            >
                                <SuggestInput
                                    id="world-type"
                                    value={type}
                                    onChange={setType}
                                    options={genreOptions}
                                    placeholder={firstClass.type ?? t('creation.world.fieldsForm.genrePlaceholder')}
                                />
                            </CreatorField>
                        </div>

                        {selectedPlaceTypeOption === CUSTOM_WORLD_PLACE_TYPE && (
                            <CreatorField
                                label={t('creation.world.fieldsForm.customPlaceTypeLabel')}
                                htmlFor="world-place-type-custom"
                                tooltip={t('creation.world.fieldsForm.customPlaceTypeTooltip')}
                            >
                                <CreatorInput
                                    id="world-place-type-custom"
                                    value={placeType}
                                    onChange={setPlaceType}
                                    placeholder={t('creation.world.fieldsForm.customPlaceTypePlaceholder')}
                                />
                            </CreatorField>
                        )}

                        {!editingWorld && formActions}
                    </CreatorEssentials>
                </ReadOnlyFieldset>

                {/* The rows stay outside the archived-workspace fieldset so they still open there. Each row disables its own fields. */}
                <section aria-labelledby="world-depth-heading" className="mt-2 flex flex-col gap-2 border-t border-line-faint pt-3.5">
                    <CardDepthHeader
                        headingId="world-depth-heading"
                        level={depth.level}
                        step={{
                            text: t(`creation.world.depth.next.${depth.next}.text`),
                            actionLabel: depth.next === 'done' || creator.readOnly ? undefined : t(`creation.world.depth.next.${depth.next}.action`),
                            onAction: stepActions[depth.next],
                        }}
                        review={review}
                    />

                    <CategoryRowGrid>
                    {guidedRow('atmosphere', sectionById['atmosphere'])}
                    {guidedRow('powers', sectionById['powers'])}
                    {guidedRow('pressure', sectionById['pressure'])}
                    {guidedRow(
                        'secrets',
                        sectionById['secrets'],
                        undefined,
                        guided.values['secrets.truth']?.trim() && !guided.values['secrets.reveal']?.trim()
                            ? <QualityHint>{t('creation.world.secretHint')}</QualityHint>
                            : undefined,
                    )}
                    {guidedRow('ground', sectionById['ground'])}

                    {depthRow(
                        'media',
                        [imageUrl && t('creation.world.depth.rows.media.portrait'), themeSongUrl && t('creation.world.depth.rows.media.theme')]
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
                                label={t('creation.world.fieldsForm.triggersLabel')}
                                helper={t('creation.world.fieldsForm.triggersHelper')}
                                placeholder={t('creation.world.fieldsForm.triggersPlaceholder')}
                            />
                            <TriggerHints triggers={triggers} hasContent={Boolean(description.trim())} />
                        </ReadOnlyFieldset>,
                    )}

                    {/* The author's own categories are rows of the same list, after the recommended ones. */}
                    {categoryTail([
                        t('creation.world.depth.suggested.geography'),
                        t('creation.world.depth.suggested.history'),
                        t('creation.world.depth.suggested.customs'),
                        t('creation.world.depth.suggested.magic'),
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
        {discard.dialog}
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
