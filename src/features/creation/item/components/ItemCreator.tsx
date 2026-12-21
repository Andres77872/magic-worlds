/**
 * Item creator — a playable object: what can the player do with it, and what
 * changes when they do. Create mode opens on three ways in (have the card
 * written from a sentence, start blank, start from a template). The editor then
 * shows the essentials — a name and a description are enough to create the
 * item — over a list of optional categories that stay closed until opened. A
 * recommended category the author does not use can be hidden and brought back,
 * and categories of their own are rows of the same list. The API payload is
 * unchanged.
 */

import type { FormEvent, KeyboardEvent } from 'react'
import { useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Plus, Save } from 'lucide-react'
import type { Item } from '@/shared'
import { useNavigation, useData, useAuth } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { ApiError } from '@/infrastructure/api'
import { readCardOrganization } from '@/infrastructure/api/workspaceContract'
import type { OrganizationWarning } from '@/shared/types/workspace.types'
import type { ItemCardResponse } from '@/shared/types/aiCard.types'
import type { AttributeCategory } from '@/ui/components/common/AttributeList'
import { Badge, Button, Callout, Chip, Icon, SuggestInput } from '@/ui/primitives'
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
    StringListField,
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
import { getItemFields, getItemRarityOptions, getItemSections, getItemTypeOptions } from '../fields'
import { ITEM_TEMPLATES } from '../templates'
import { itemDepth, itemReview, type ItemNextStep } from '../itemDepth'
import { ItemPreviewCard } from './ItemPreviewCard'

/** The recommended categories under the essentials. Each is a row that stays closed until opened. */
type ItemRow = 'effects' | 'limits' | 'whereabouts' | 'story' | 'media' | 'triggers'

const FORM_ID = 'item-form'
const NO_DEFAULT_CATEGORIES: AttributeCategory[] = []

const DESCRIPTION_GHOST =
    'A brass compass whose needle ignores north and points instead to whatever its bearer has lost. The glass is cracked; the needle never trembles.'

function stringList(value?: string[]): string[] {
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.trim()) : []
}

function toItem(card: ItemCardResponse): Item {
    return {
        id: card.id || card.uuid || '',
        name: card.name ?? '',
        alias: card.alias ?? null,
        type: card.type ?? '',
        rarity: card.rarity ?? '',
        description: card.description ?? '',
        effects: stringList(card.effects),
        requirements: stringList(card.requirements),
        limitations: stringList(card.limitations),
        origin: card.origin ?? '',
        value: card.value ?? '',
        category: card.category ?? undefined,
        triggers: card.triggers ?? [],
        image_url: card.image_url,
        theme_song_url: card.theme_song_url,
        // Server-owned placement (read-only): keeps edits in the card's own workspace.
        ...(readCardOrganization(card.organization) ? { organization: readCardOrganization(card.organization) } : {}),
    }
}

/** A committed workspace switch starts a fresh form and assistant (document 08: reset local origin forms). */
export function ItemCreator() {
    const { workspaceEpoch } = useWorkspace()
    // Starting over (a discarded card, a dropped copy) is a fresh form too.
    const [formEpoch, setFormEpoch] = useState(0)
    return <ItemCreatorForm key={`${workspaceEpoch}:${formEpoch}`} onStartOver={() => setFormEpoch((epoch) => epoch + 1)} />
}

function ItemCreatorForm({ onStartOver }: { onStartOver: () => void }) {
    const { t } = useTranslation()
    const { goBack, cardEdit, replaceHash } = useNavigation()
    const { editingItem, setEditingItem, loadData } = useData()
    const { isAuthenticated, openLoginModal } = useAuth()
    // Workspace R1: new cards save to the captured origin; existing ones stay in their own workspace.
    const creator = useCreatorWorkspace(editingItem)
    const routeHasId = cardEdit?.cardType === 'item' && Boolean(cardEdit.cardId)

    const itemFields = useMemo(() => getItemFields(t), [t])
    const itemSections = useMemo(() => getItemSections(t), [t])
    const itemTypeOptions = useMemo(() => getItemTypeOptions(t), [t])
    const itemRarityOptions = useMemo(() => getItemRarityOptions(t), [t])

    const [name, setName] = useState(editingItem?.name ?? '')
    const [alias, setAlias] = useState(editingItem?.alias ?? '')
    const [type, setType] = useState(editingItem?.type ?? '')
    const [rarity, setRarity] = useState(editingItem?.rarity ?? '')
    const [description, setDescription] = useState(editingItem?.description ?? '')
    const [effects, setEffects] = useState<string[]>(editingItem?.effects ?? [])
    const [requirements, setRequirements] = useState<string[]>(editingItem?.requirements ?? [])
    const [limitations, setLimitations] = useState<string[]>(editingItem?.limitations ?? [])
    const [origin, setOrigin] = useState(editingItem?.origin ?? '')
    const [value, setValue] = useState(editingItem?.value ?? '')
    const [triggers, setTriggers] = useState<string[]>(editingItem?.triggers ?? [])
    const [imageUrl, setImageUrl] = useState<string | undefined>(editingItem?.image_url)
    const [themeSongUrl, setThemeSongUrl] = useState<string | undefined>(editingItem?.theme_song_url)
    const savedIdRef = useRef<string | null>(editingItem?.id ?? null)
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
    const [template, setTemplate] = useState<CardTemplate | null | undefined>(editingItem ? null : undefined)

    // No built-in free-form category: traits the author adds are categories of their own, and
    // a stored "Traits" group opens as one.
    const guided = useGuidedCard({
        fields: itemFields,
        defaults: NO_DEFAULT_CATEGORIES,
        entity: editingItem,
    })
    // An alias is rarely needed, so its field waits behind a chip until asked for.
    const [aliasRevealed, setAliasRevealed] = useState(false)

    // Per-field blur tracking gives early feedback; submit (`touched`) still
    // flags every untouched required field at once.
    const [touchedFields, setTouchedFields] = useState<{ name?: boolean; description?: boolean }>({})
    const markFieldTouched = (field: 'name' | 'description') =>
        setTouchedFields((prev) => (prev[field] ? prev : { ...prev, [field]: true }))

    // A new item needs a name and a description. An item that already exists may have been
    // saved without a description: it gets a nudge, never a refusal.
    const nameError = (touched || touchedFields.name) && !name.trim() ? t('creation.item.validation.nameRequired') : undefined
    const descriptionError = !editingItem && (touched || touchedFields.description) && !description.trim()
        ? t('creation.item.validation.descriptionRequired')
        : undefined

    const sectionById = useMemo(() => Object.fromEntries(itemSections.map((s) => [s.id, s])), [itemSections])

    // The names the built-in categories save under, each with the row title the author sees.
    const nameOwners = useMemo(() => savedNameOwners(itemFields, itemSections, NO_DEFAULT_CATEGORIES, ''), [itemFields, itemSections])

    const formRef = useRef<HTMLFormElement>(null)
    const [draftToast, setDraftToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null)
    const rows = useCategoryRows({
        cardType: 'item',
        formRef,
        guided,
        fields: itemFields,
        nameOwners,
        readOnly: creator.readOnly,
        onNotice: (message) => setDraftToast({ tone: 'success', message }),
    })

    /** Re-seed the form fields from a card body (published, draft, or restored version). */
    const hydrateFromCardBody = (card: ItemCardResponse, { keepDirty = false }: { keepDirty?: boolean } = {}) => {
        setName(card.name ?? '')
        setAlias(card.alias ?? '')
        setType(card.type ?? '')
        setRarity(card.rarity ?? '')
        setDescription(card.description ?? '')
        setEffects(stringList(card.effects))
        setRequirements(stringList(card.requirements))
        setLimitations(stringList(card.limitations))
        setOrigin(card.origin ?? '')
        setValue(card.value ?? '')
        setTriggers(card.triggers ?? [])
        setImageUrl(card.image_url)
        setThemeSongUrl(card.theme_song_url)
        guided.hydrateFrom(card, { preserveActive: true })
        // The hydrated body is the persisted state — re-baseline dirty tracking. A body that was
        // never saved (what the author had written before a reload) stays unsaved work.
        if (!keepDirty) markClean()
    }

    // Deep-link / refresh: when the URL carries `?card=<id>` but no card is in memory, fetch it and
    // hydrate the form. No-ops on normal navigation (the gallery sets the card before mount).
    const { bootstrapping, version } = useCardEditorRoute('item', {
        onCardLoaded: (raw) => hydrateFromCardBody(raw as ItemCardResponse),
    })

    // Draft/publish lifecycle: edits save to a private draft; Publish makes it live + a version.
    const draft = useCardDraft({
        cardType: 'item',
        cardId: editingItem?.id ?? null,
        version,
        onDraftLoaded: (body) => hydrateFromCardBody(body as unknown as ItemCardResponse),
        workspaceId: creator.cardWorkspaceId,
    })

    const buildPayload = () => ({
        name,
        alias: alias.trim() || null,
        type: type.trim() || null,
        rarity: rarity.trim() || null,
        description,
        effects,
        requirements,
        limitations,
        origin: origin.trim() || null,
        value: value.trim() || null,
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
        cardType: 'item',
        workspaceId: creator.origin?.workspaceId ?? null,
        active: !editingItem && !routeHasId && !bootstrapping,
        dirty,
        payload: payloadJson,
        form: { template: template?.id ?? null },
        onRestore: (copy) => {
            hydrateFromCardBody(copy.payload as unknown as ItemCardResponse, { keepDirty: true })
            setTemplate(ITEM_TEMPLATES.find((item) => item.id === copy.form.template) ?? null)
        },
        onUnavailable: () => setDraftToast({ tone: 'error', message: t('creatorAids.journal.unavailable') }),
    })
    const guard = useUnsavedChangesGuard({ when: dirty })

    const ensureSaved = async (): Promise<string> => {
        // Archived workspace: read-only until restored.
        if (creator.readOnly) throw new Error(t('workspaceContent.saveErrors.archived'))
        if (!isAuthenticated) {
            openLoginModal()
            throw new Error(t('creation.item.validation.loginToContinue'))
        }
        if (!name.trim() || (!editingItem && !description.trim())) {
            setTouched(true)
            throw new Error(t('creation.item.validation.nameAndDescriptionForMedia'))
        }
        if (editingItem) {
            // The card already exists — media generation only needs its id. Authored edits stay
            // in the draft (saved via "Save draft"); we must not publish the body here.
            savedIdRef.current = editingItem.id
            return editingItem.id
        }
        const payload = buildPayload()
        const scope = creator.capture()
        const created = await creator.newCardClient().createItem(payload)
        // Switched workspace meanwhile: the card is saved at its origin, but this form is gone.
        if (!creator.isCurrent(scope)) throw new DOMException('Workspace changed', 'AbortError')
        const saved = toItem(created as ItemCardResponse)
        creator.rememberCreated(saved.organization)
        if (saved.id) {
            setEditingItem(saved)
            // Stamp the new id into the URL so a refresh mid-edit restores this card.
            replaceHash(buildCardEditHash('item', saved.id))
        }
        markClean(JSON.stringify(payload))
        savedIdRef.current = saved.id
        return saved.id
    }

    const handleImageUrl = (url: string | undefined) => {
        setImageUrl(url)
        const id = savedIdRef.current ?? editingItem?.id
        if (id) {
            // Media is a published-body property persisted immediately (not part of the draft).
            void draft.trackMediaWrite(creator.cardClient().setCardMedia('item', id, { image_url: url ?? null }), ['image_url']).catch(() => {
                setDraftToast({
                    tone: 'error',
                    message: t(url ? 'creation.common.media.errors.imageSaveFailed' : 'creation.common.media.errors.imageRemoveFailed'),
                })
            })
        }
    }

    const handleThemeSongUrl = (url: string | undefined) => {
        setThemeSongUrl(url)
        const id = savedIdRef.current ?? editingItem?.id
        if (id && url) {
            void draft.trackMediaWrite(creator.cardClient().setCardMedia('item', id, { theme_song_url: url ?? null }), ['theme_song_url']).catch(() => {
                setDraftToast({ tone: 'error', message: t('creation.common.media.errors.themeSaveFailed') })
            })
        }
    }

    // Portrait + theme generators, inside the "Portrait and theme" row.
    const mediaPanel = (
        <MediaStudioSection
            cardType="item"
            noun="item"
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
            themeTargetId={editingItem?.id}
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
        if (!nameGiven || (!editingItem && !description.trim())) {
            rows.goToField(nameGiven ? '#item-description' : '#item-name')
            return
        }

        setIsSubmitting(true)
        setSaveError(null)
        try {
            const payload = buildPayload()
            if (editingItem) {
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
                const created = await creator.newCardClient().createItem(payload)
                // Switched workspace meanwhile: the card is saved at its origin; ignore the late result.
                if (!creator.isCurrent(scope)) return
                const saved = toItem(created as ItemCardResponse)
                creator.rememberCreated(saved.organization)
                markClean(JSON.stringify(payload))
                let returned = false
                // The payload was just persisted: leave without consulting the (stale-dirty) guard.
                if (saved.id) guard.skip(() => { returned = creator.returnToLibrary({ cardType: 'item', cardId: saved.id }) })
                if (returned) {
                    void loadData({ silent: true })
                    return
                }
                if (saved.id) {
                    setEditingItem(saved)
                    savedIdRef.current = saved.id
                    // Stamp the new id into the URL so a refresh keeps the freshly-created card.
                    replaceHash(buildCardEditHash('item', saved.id))
                }
                await loadData({ silent: true })
            }
        } catch (error) {
            console.error(`Failed to ${editingItem ? 'save draft for' : 'create'} item:`, error)
            const transient = error instanceof ApiError && error.isTransient
            const workspaceError = workspaceSaveErrorKey(error)
            // The server refused the new card for a blank name or description: say which and go there.
            const missing = cardMinimumField(error)
            if (missing) rows.goToField(`#item-${missing}`)
            setSaveError(
                missing
                    ? t(cardMinimumErrorKey(missing))
                    : workspaceError
                    ? t(workspaceError)
                    : transient
                    ? t('creation.item.save.transient')
                    : editingItem
                      ? t('creation.item.save.updateFailed')
                      : t('creation.item.save.createFailed'),
            )
        } finally {
            setIsSubmitting(false)
        }
    }

    const applyAssistantCard = (card: ItemCardResponse, meta?: AssistantTargetMeta) => {
        hydrateFromCardBody(card)
        const applied = toItem(card)
        // A generated/assistant card created here lives at the origin even if the response omits it.
        if (!editingItem) creator.rememberCreated(applied.organization)
        setOrganizationWarnings(meta?.organizationWarnings ?? [])
        setEditingItem(applied)
        const newId = card.id || card.uuid || null
        if (!editingItem) setGeneratedId(newId)
        savedIdRef.current = newId
        if (newId) replaceHash(buildCardEditHash('item', newId))
        // An edit of the saved card went into its draft: hold that draft's stamp, or the next
        // Save or Publish from this editor is refused as if someone else had changed it.
        if (newId && editingItem?.id === newId) void draft.adoptLatest()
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
            hydrateFromCardBody(body as unknown as ItemCardResponse)
            if (editingItem?.id) replaceHash(buildCardEditHash('item', editingItem.id))
            setDraftToast({ tone: 'success', message: t('cardVersions.history.restored', { number }) })
        }
    }

    const discard = useGeneratedCardDiscard({
        cardId: generatedId && generatedId === editingItem?.id && !draft.isHistorical ? generatedId : null,
        cardName: name.trim() || t('creation.item.untitled'),
        readOnly: creator.readOnly,
        deleteCard: (id) => creator.cardClient().deleteItem(id),
        onDiscarded: () => {
            setEditingItem(null)
            // The card is gone: nothing here is left to lose, and its address goes with it.
            guard.skip(() => replaceHash(pageHash('item')))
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
            setEditingItem(null)
            // Opened from the Library: Back restores its captured folder/search/scroll.
            if (!creator.returnToLibrary(null)) goBack('landing')
        })
    }

    /** Back from the form: to the entry while creating, to the library otherwise. */
    const handleStudioBack = () => {
        if (!editingItem && template !== undefined) {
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

    const firstClass = template?.firstClassExamples ?? {}
    const aliasVisible = Boolean(alias?.trim()) || aliasRevealed

    const depthFacts = {
        name,
        description,
        effectCount: effects.length,
        limitationCount: limitations.length,
        triggerCount: triggers.length,
        values: guided.values,
    }
    const depth = itemDepth(depthFacts)
    const stepActions: Record<ItemNextStep, (() => void) | undefined> = {
        name: () => rows.goToField('#item-name'),
        description: () => rows.goToField('#item-description'),
        describeMore: () => rows.goToField('#item-description'),
        effect: () => rows.goToField('#item-effects input', 'effects'),
        use: () => rows.goToField(guidedInput('use.how'), 'limits', 'use.how'),
        limit: () => rows.goToField(guidedInput('use.cost'), 'limits', 'use.cost'),
        whereabouts: () => rows.goToField(guidedInput('whereabouts.owner'), 'whereabouts', 'whereabouts.owner'),
        done: undefined,
    }
    // The review gathers what the card is missing. Each fix takes the author to the field, like the next step.
    const review = toReviewItems(
        t,
        reviewCard({ name, description, triggers, categories: rows.ownCategories() }, itemReview(depthFacts)),
        {
            noName: stepActions.name,
            noDescription: stepActions.description,
            shortDescription: stepActions.describeMore,
            broadTrigger: (finding) => setTriggers((current) => current.filter((trigger) => trigger !== finding.ref)),
            noEffects: stepActions.effect,
            noLimits: stepActions.limit,
            emptyCategory: (finding) => rows.goToCategory(finding.ref ?? ''),
            emptyCategoryFields: (finding) => rows.goToCategory(finding.ref ?? ''),
        },
        { what: 'description', readOnly: creator.readOnly },
    )

    const { sectionHasData } = rows
    const { row: depthRow, guidedRow, tail: categoryTail } = rows.list<ItemRow>({
        order: ['effects', 'limits', 'whereabouts', 'story', 'media', 'triggers'],
        titles: {
            effects: sectionById['effects'].title,
            limits: sectionById['limits'].title,
            whereabouts: sectionById['whereabouts'].title,
            story: sectionById['story'].title,
            media: t('creation.item.depth.rows.media.title'),
            triggers: sectionById['triggers'].title,
        },
        // A category that holds something is never hidden, so each row says whether it does.
        hasData: {
            effects: effects.length > 0,
            limits: sectionHasData(sectionById['limits']) || requirements.length > 0 || limitations.length > 0,
            whereabouts: sectionHasData(sectionById['whereabouts']),
            story: sectionHasData(sectionById['story']) || Boolean(origin?.trim() || value?.trim()),
            media: Boolean(imageUrl || themeSongUrl),
            triggers: triggers.length > 0,
        },
    })

    // A new item is created from the essentials alone, so its create row sits right under them.
    const formActions = (
        <FormActions
            hint={t('creatorAids.essentials.cta.item')}
            submitLabel={t('creation.item.actions.createItem')}
            isSubmitting={isSubmitting}
            disabled={draft.isHistorical || creator.readOnly}
            error={saveError}
        />
    )
    const draftControls = (part: 'status' | 'actions') => (
        <CardDraftControls
            part={part}
            cardType="item"
            cardId={editingItem?.id ?? null}
            cardName={name.trim() || t('creation.item.untitled')}
            draft={draft}
            onHydrate={(body) => hydrateFromCardBody(body as unknown as ItemCardResponse)}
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
    const onEntry = template === undefined && !editingItem && !routeHasId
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
                cardType: 'item',
                targetId: editingItem?.id ?? null,
                title: name.trim() || t('creation.item.untitled'),
                current: buildPayload(),
            }}
            onTarget={applyAssistantCard}
            isAuthenticated={isAuthenticated}
            onAuthRequired={openLoginModal}
            workspaceId={creator.cardWorkspaceId}
            readOnly={creator.readOnly}
            initialCollectionIds={editingItem ? [] : creator.initialCollectionIds}
        />
    )

    // Deep-link / refresh: while the card behind `?card=<id>` loads, show a spinner instead of
    // flashing the "create" entry (its useState mounted empty before the fetch lands).
    if (bootstrapping || (routeHasId && !editingItem)) {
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
                <CreatorIntro assistantRef={setAssistantHost} title={t('creatorAids.bar.newTitle.item')} onBack={handleBack} destination={destination}>
                    <CreatorEntry
                        heading={t('creatorAids.entry.question.item')}
                        subheading={t('creatorAids.entry.sub.item')}
                        generator={
                            <ReadOnlyFieldset disabled={creator.readOnly}>
                                <SavedCardGenerator
                                    className=""
                                    cardType="item"
                                    label={t('creatorAids.entry.question.item')}
                                    example={t('creatorAids.entry.example.item')}
                                    generate={(description, options) => creator.newCardClient().createItemAI(description, options)}
                                    onSaved={(card) => applyAssistantCard(card, { organizationWarnings: card.organization_warnings ?? [] })}
                                    isAuthenticated={isAuthenticated}
                                    onAuthRequired={openLoginModal}
                                />
                            </ReadOnlyFieldset>
                        }
                        // Blank keeps the standard fields ready inside their rows; nothing is filled in.
                        onBlank={() => setTemplate(null)}
                        blankHint={t('creation.item.entry.blankHint')}
                        templates={ITEM_TEMPLATES}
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
            title={editingItem ? name.trim() || t('creation.item.editTitle') : t('creatorAids.bar.newTitle.item')}
            onBack={handleStudioBack}
            isLoading={isSubmitting}
            status={editingItem ? draftControls('status') : <>
                <Badge tone="neutral">{t('creatorAids.bar.unsaved')}</Badge>
                {destination}
            </>}
            headerActions={editingItem && (
                <>
                    {/* A new item is created from the row under its essentials; a saved one saves its draft here. */}
                    <Button variant={draft.hasDraft ? 'secondary' : 'primary'} size="sm" className="min-h-11" type="submit" form={FORM_ID}
                        iconLeft={<Icon icon={Save} size={16} />} disabled={isSubmitting || draft.isHistorical || creator.readOnly}>
                        {isSubmitting ? t('creation.common.formActions.saving') : t('cardVersions.draft.saveButton')}
                    </Button>
                    {draftControls('actions')}
                </>
            )}
            notices={editingItem && saveError ? <Callout tone="danger" role="alert">{saveError}</Callout> : undefined}
            preview={
                <StudioPreviewDock
                    notice={(assistantApplied && !discard.notice) || organizationWarnings.length > 0 ? (
                        <>
                            {assistantApplied && !discard.notice && <GeneratedDraftNotice noun="item" />}
                            <OrganizationWarningNotice warnings={organizationWarnings} />
                        </>
                    ) : undefined}
                >
                    <ItemPreviewCard
                        name={name}
                        type={type ?? ''}
                        rarity={rarity ?? ''}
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
                            label={t('creation.item.fieldsForm.nameLabel')}
                            htmlFor="item-name"
                            requirement="required"
                            error={nameError}
                        >
                            <CreatorInput
                                id="item-name"
                                value={name}
                                onChange={setName}
                                onBlur={() => markFieldTouched('name')}
                                autoFocus
                                placeholder={firstClass.name ?? t('creation.item.fieldsForm.namePlaceholder')}
                            />
                        </CreatorField>

                        <CreatorField
                            label={t('creation.item.fieldsForm.descriptionLabel')}
                            htmlFor="item-description"
                            requirement={editingItem ? undefined : 'requiredFeminine'}
                            error={descriptionError}
                        >
                            <CreatorTextarea
                                id="item-description"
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
                            {editingItem && !description.trim() && (
                                <QualityHint>{t('creation.item.qualityHint.noDescription')}</QualityHint>
                            )}
                        </CreatorField>

                        {/* Optional: an item saves without a type or a rarity. */}
                        <div className="grid gap-4 sm:grid-cols-2">
                            <CreatorField
                                label={t('creation.item.fieldsForm.typeLabel')}
                                htmlFor="item-type"
                                requirement="optional"
                            >
                                <SuggestInput
                                    id="item-type"
                                    value={type ?? ''}
                                    onChange={setType}
                                    options={itemTypeOptions}
                                    placeholder={firstClass.type ?? t('creation.item.fieldsForm.typePlaceholder')}
                                />
                            </CreatorField>

                            <CreatorField
                                label={t('creation.item.fieldsForm.rarityLabel')}
                                htmlFor="item-rarity"
                                requirement="optional"
                            >
                                <SuggestInput
                                    id="item-rarity"
                                    value={rarity ?? ''}
                                    onChange={setRarity}
                                    options={itemRarityOptions}
                                    placeholder={firstClass.rarity ?? t('creation.item.fieldsForm.rarityPlaceholder')}
                                />
                            </CreatorField>
                        </div>

                        {aliasVisible ? (
                            <CreatorField
                                label={t('creation.item.fieldsForm.aliasLabel')}
                                htmlFor="item-alias"
                                tooltip={t('creation.item.fieldsForm.aliasTooltip')}
                            >
                                <CreatorInput
                                    id="item-alias"
                                    value={alias ?? ''}
                                    onChange={setAlias}
                                    placeholder={t('creation.item.fieldsForm.aliasPlaceholder')}
                                />
                            </CreatorField>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                <Chip
                                    onClick={() => {
                                        flushSync(() => setAliasRevealed(true))
                                        formRef.current?.querySelector<HTMLElement>('#item-alias')?.focus()
                                    }}
                                    icon={<Icon icon={Plus} size={13} />}
                                    title={t('creation.item.fieldsForm.aliasTooltip')}
                                >
                                    {t('creation.item.fieldsForm.aliasLabel')}
                                </Chip>
                            </div>
                        )}

                        {!editingItem && formActions}
                    </CreatorEssentials>
                </ReadOnlyFieldset>

                {/* The rows stay outside the archived-workspace fieldset so they still open there. Each row disables its own fields. */}
                <section aria-labelledby="item-depth-heading" className="mt-2 flex flex-col gap-2 border-t border-line-faint pt-3.5">
                    <CardDepthHeader
                        headingId="item-depth-heading"
                        level={depth.level}
                        step={{
                            text: t(`creation.item.depth.next.${depth.next}.text`),
                            actionLabel: depth.next === 'done' || creator.readOnly ? undefined : t(`creation.item.depth.next.${depth.next}.action`),
                            onAction: stepActions[depth.next],
                        }}
                        review={review}
                    />

                    <CategoryRowGrid>
                    {depthRow(
                        'effects',
                        effects.length > 0 ? t('creatorAids.rows.effects', { count: effects.length }) : t('creatorAids.rows.noEffects'),
                        <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-5">
                            <StringListField
                                label={t('creation.item.fieldsForm.effectsLabel')}
                                values={effects}
                                onChange={setEffects}
                                placeholder={firstClass.effects ?? t('creation.item.fieldsForm.effectsPlaceholder')}
                                helper={t('creation.item.fieldsForm.effectsHelper')}
                                removeLabel={t('creation.item.fieldsForm.removeEffect')}
                            />
                            {effects.length > 0 &&
                                requirements.length === 0 &&
                                limitations.length === 0 &&
                                !guided.values['use.cost']?.trim() && (
                                    <QualityHint>{t('creation.item.effectsHint')}</QualityHint>
                                )}
                        </ReadOnlyFieldset>,
                    )}

                    {guidedRow('limits', sectionById['limits'], {
                        // Requirements and limitations lead the row: two fields of its count.
                        total: 2,
                        labels: [
                            ...(requirements.length > 0 ? [t('creation.item.fieldsForm.requirementsLabel')] : []),
                            ...(limitations.length > 0 ? [t('creation.item.fieldsForm.limitationsLabel')] : []),
                        ],
                        content: (
                            <ReadOnlyFieldset disabled={creator.readOnly} className="flex flex-col gap-5">
                                <StringListField
                                    label={t('creation.item.fieldsForm.requirementsLabel')}
                                    values={requirements}
                                    onChange={setRequirements}
                                    placeholder={firstClass.requirements ?? t('creation.item.fieldsForm.requirementsPlaceholder')}
                                    helper={t('creation.item.fieldsForm.requirementsHelper')}
                                    removeLabel={t('creation.item.fieldsForm.removeRequirement')}
                                />
                                <StringListField
                                    label={t('creation.item.fieldsForm.limitationsLabel')}
                                    values={limitations}
                                    onChange={setLimitations}
                                    placeholder={firstClass.limitations ?? t('creation.item.fieldsForm.limitationsPlaceholder')}
                                    helper={t('creation.item.fieldsForm.limitationsHelper')}
                                    removeLabel={t('creation.item.fieldsForm.removeLimitation')}
                                />
                            </ReadOnlyFieldset>
                        ),
                    })}

                    {guidedRow('whereabouts', sectionById['whereabouts'])}

                    {guidedRow(
                        'story',
                        sectionById['story'],
                        {
                            // Origin and value lead the row: two fields of its count.
                            total: 2,
                            labels: [
                                ...(origin?.trim() ? [t('creation.item.fieldsForm.originLabel')] : []),
                                ...(value?.trim() ? [t('creation.item.fieldsForm.valueLabel')] : []),
                            ],
                            content: (
                                <ReadOnlyFieldset disabled={creator.readOnly} className="grid gap-4 sm:grid-cols-2">
                                    <CreatorField
                                        label={t('creation.item.fieldsForm.originLabel')}
                                        htmlFor="item-origin"
                                        tooltip={t('creation.item.fieldsForm.originTooltip')}
                                    >
                                        <CreatorInput
                                            id="item-origin"
                                            value={origin ?? ''}
                                            onChange={setOrigin}
                                            placeholder={firstClass.origin ?? t('creation.item.fieldsForm.originPlaceholder')}
                                        />
                                    </CreatorField>

                                    <CreatorField
                                        label={t('creation.item.fieldsForm.valueLabel')}
                                        htmlFor="item-value"
                                        tooltip={t('creation.item.fieldsForm.valueTooltip')}
                                    >
                                        <CreatorInput
                                            id="item-value"
                                            value={value ?? ''}
                                            onChange={setValue}
                                            placeholder={firstClass.value ?? t('creation.item.fieldsForm.valuePlaceholder')}
                                        />
                                    </CreatorField>
                                </ReadOnlyFieldset>
                            ),
                        },
                        guided.values['story.truth']?.trim() && !guided.values['story.reveal']?.trim()
                            ? <QualityHint>{t('creation.item.secretHint')}</QualityHint>
                            : undefined,
                    )}

                    {depthRow(
                        'media',
                        [imageUrl && t('creation.item.depth.rows.media.portrait'), themeSongUrl && t('creation.item.depth.rows.media.theme')]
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
                                label={t('creation.item.fieldsForm.triggersLabel')}
                                helper={t('creation.item.fieldsForm.triggersHelper')}
                                placeholder={t('creation.item.fieldsForm.triggersPlaceholder')}
                            />
                            <TriggerHints triggers={triggers} hasContent={Boolean(description.trim())} />
                        </ReadOnlyFieldset>,
                    )}

                    {/* The author's own categories are rows of the same list, after the recommended ones. */}
                    {categoryTail([
                        t('creation.item.depth.suggested.appearance'),
                        t('creation.item.depth.suggested.materials'),
                        t('creation.item.depth.suggested.charges'),
                        t('creation.item.depth.suggested.inscriptions'),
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
