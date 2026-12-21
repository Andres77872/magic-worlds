import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, ArrowLeft, BookOpen, Library, Save, Search, Settings2, Tags, Upload } from 'lucide-react'
import { useAuth, useData, useNavigation } from '@/app/hooks'
import { useWorkspace, type WorkspaceScopeCapture } from '@/app/hooks/useWorkspace'
import { authSession } from '@/infrastructure/api/authSession'
import { organizationWorkspaceId, useScopedApi } from '@/shared/hooks/useScopedApi'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY, useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { useLorebookExtraction } from '../hooks/useLorebookExtraction'
import { applyLorebookExtraction } from '../lorebookExtractionSession'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { generateUUID } from '@/utils/uuid'
import { buildLinkedEditorHash, pageHash } from '@/features/gallery/galleryLinks'
import { ApiError } from '@/infrastructure/api'
import type { Lorebook, LorebookEntry } from '@/shared'
import { isLorebookResourcesFeatureEnabled } from '@/shared/featureFlags'
import { ConfirmDialog } from '@/ui/components'
import { Badge, Button, Callout, Field, Icon, IconTile, Input, Modal, PageHeader, SwitchRow, Textarea, Toast } from '@/ui/primitives'
import { TriggersField } from '@/features/creation/common/components'
import { ReadOnlyFieldset } from '@/features/creation/common/components/ReadOnlyFieldset'
import { AssistantChatbot } from '@/features/creation/common/components/assistant/AssistantChatbot'
import { lorebookAssistantAdapter } from '../lorebookAssistantAdapter'
import { mergeLorebookDraft, sameAuthoredLorebook } from '../mergeLorebookDraft'
import { chatOwnsAnotherDraft, draftStorageScope, finishLorebookDraft, newDraftVersion, openLorebookDraft, saveLorebookDraft, type PendingCreation } from '../lorebookDraftJournal'
import {
    blankEntryDraft,
    blankLorebookDraft,
    entryToApiPayload,
    isStaleLorebookDraft,
    lorebookToApiPayload,
    normalizeLorebook,
    readSavedLorebook,
    validateLorebookLocally,
} from '../lorebookTransforms'
import { ActivationPreviewPanel } from './ActivationPreviewPanel'
import { LorebookAttachPanel } from './LorebookAttachPanel'
import { LoreEntryEditor } from './LoreEntryEditor'
import { LoreEntryTable } from './LoreEntryTable'
import { LorebookIssueList } from './LorebookIssueList'
import { LorebookResourcePanel } from './LorebookResourcePanel'
import { LorebookResourcePickerDrawer } from './LorebookResourcePickerDrawer'
import {
    LOREBOOK_RESOURCE_MAX_CHARS,
    LOREBOOK_RESOURCES_MAX_TOTAL_CHARS,
    embeddedLorebookResourcesFromMetadata,
    findInvalidLorebookResource,
    lorebookResourceStats,
    lorebookResourcesFromMetadata,
    sharedLorebookResourcesFromMetadata,
    withoutLorebookResourceMetadata,
    withLorebookResources,
} from '../lorebookResources'

function newLorebook(): Lorebook {
    const draft = blankLorebookDraft()
    return {
        id: '',
        name: draft.name,
        description: draft.description,
        tags: draft.tags,
        enabled: draft.enabled,
        settings: draft.settings,
        entries: [],
        attachments: [],
        metadata: draft.metadata,
    }
}

function defaultIds(book: Lorebook): string[] {
    const ids = book.metadata?.matchingDefaults
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
}

function inherit(book: Lorebook, ids: string[]): Lorebook {
    const { matchWholeWords, caseSensitive } = book.settings
    return {
        ...book, metadata: { ...book.metadata, matchingDefaults: ids },
        entries: book.entries.map(row => ids.includes(row.id) ? { ...row, matchWholeWords, caseSensitive } : row),
    }
}

function newEntry(lorebookId: string, order: number): LorebookEntry {
    const draft = blankEntryDraft(order)
    return {
        ...draft,
        id: generateUUID(),
        lorebookId,
    }
}

function upsertLorebook(list: Lorebook[], next: Lorebook): Lorebook[] {
    const index = list.findIndex((item) => item.id === next.id)
    if (index < 0) return [next, ...list]
    return list.map((item) => (item.id === next.id ? next : item))
}

function bindDraft(book: Lorebook, id: string, stamp: string): Lorebook {
    return { ...book, id, writeStamp: stamp, entries: book.entries.map(entry => ({ ...entry, lorebookId: id })) }
}

/** A saved book's editor payload: an entry the server does not hold yet travels as `newEntryId`. */
function savedBookPayload(book: Lorebook, known: ReadonlySet<string>) {
    return {
        ...lorebookToApiPayload(book),
        entries: book.entries.map(entry => {
            const row = entryToApiPayload(entry)
            if (!known.has(entry.id)) {
                delete row.id
                row.newEntryId = entry.id
            }
            return row
        }),
    }
}

export function LorebookStudio() {
    const { editingLorebook } = useData()
    const { userHash } = useAuth()
    const { selectedWorkspaceId } = useWorkspace()
    // Workspace R1: the book's own workspace, captured when the studio opens (a new
    // book belongs to the workspace committed then). Every read/write of this
    // studio — save, entries, resources, attachments, extraction, preview and the
    // assistant — targets it, even if the user switches away meanwhile.
    const [workspaceId, setWorkspaceId] = useState(() => organizationWorkspaceId(editingLorebook) ?? selectedWorkspaceId)
    if (workspaceId === null && selectedWorkspaceId !== null) setWorkspaceId(selectedWorkspaceId)
    const storageScope = draftStorageScope(userHash ?? authSession.getSnapshot().userHash, workspaceId)
    return <LorebookEditor key={storageScope} workspaceId={workspaceId} storageScope={storageScope} />
}

function LorebookEditor({ workspaceId, storageScope }: { workspaceId: string | null; storageScope: string | null }) {
    useFeatureFlags()
    const { t } = useTranslation()
    const { setPage, currentHash, replaceHash } = useNavigation()
    const { isAuthenticated, openLoginModal } = useAuth()
    const { editingLorebook, setEditingLorebook, lorebooks, setLorebooks } = useData()
    const { selectedWorkspaceId, workspaceEpoch, capture, isCurrent } = useWorkspace()
    const api = useScopedApi(workspaceId)
    // An archived workspace is read-only until restored: the book, its entries and the
    // activation preview stay readable; every write below is disabled (document 08).
    const readOnly = useWorkspaceReadOnly(workspaceId)
    // The app shell's archived banner covers the selected workspace; a book from
    // another (archived) workspace says so here instead.
    const showArchivedNotice = readOnly && workspaceId !== selectedWorkspaceId
    const [initial] = useState(() => openLorebookDraft(storageScope, currentHash, editingLorebook, newLorebook))
    const [draft, setDraft] = useState(initial.draft)
    // A turn receipt never owns this state. The author, the saved baseline and
    // a remote candidate each have a distinct lifetime.
    const [base, setBase] = useState(initial.base)
    const draftKey = initial.key
    const submitted = useRef(initial.submitted)
    const applySource = useRef<{ hash: string; draft: Lorebook } | null>(null)
    const chatId = useRef(initial.conversationId)
    const pendingCreate = useRef(initial.pendingCreate)
    const [checkingCreation, setCheckingCreation] = useState(Boolean(initial.pendingCreate))
    const [trackingCreation] = useState(() => !editingLorebook?.id || !initial.draft.id || initial.dirty)
    const checkPoint = useRef(initial)
    const [evidence, setEvidence] = useState<{ text: string }>()
    const [assistantHost, setAssistantHost] = useState<HTMLDivElement | null>(null)
    const generation = useRef(0)
    const [draftVersion, setDraftVersion] = useState(initial.version)
    const advance = useCallback(() => {
        const next = ++generation.current
        setDraftVersion(newDraftVersion())
        return next
    }, [])
    const [candidate, setCandidate] = useState<Lorebook | null>(null)
    // Edits restored from this tab's journal were made on the book as it was then. The library hands over the
    // published lorebook, which is never the draft those edits started from: read what the editor opens now.
    const [restored, setRestored] = useState(() => Boolean(initial.dirty && initial.base.id))
    const [storageError, setStorageError] = useState(false)
    const [compare, setCompare] = useState(false)
    const mounted = useRef(false)
    const lastCompare = useRef(0)
    useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
    const [dirty, setDirty] = useState(initial.dirty)
    const [selectedId, setSelectedId] = useState<string | undefined>(() =>
        initial.draft.entries.some(e => e.id === initial.selectedId) ? initial.selectedId : initial.draft.entries[0]?.id)
    const [chipInputs, setChipInputs] = useState(initial.chipInputs)
    useLayoutEffect(() => {
        checkPoint.current = { key: draftKey, version: draftVersion, draft, base, dirty, pendingCreate: pendingCreate.current,
            submitted: submitted.current, conversationId: chatId.current, chipInputs, selectedId }
        if (!draft.id || dirty) setStorageError(Boolean(storageScope && !saveLorebookDraft(storageScope, checkPoint.current)))
        else {
            finishLorebookDraft(storageScope, draftKey)
            setStorageError(false)
        }
    }, [storageScope, draftKey, draftVersion, draft, base, dirty, chipInputs, selectedId])
    const recordCreation = (pending: PendingCreation, snapshot: Lorebook | null, conversationId = chatId.current) => {
        if (!trackingCreation || checkPoint.current.draft.id) return true
        if (!saveLorebookDraft(storageScope, { ...checkPoint.current, pendingCreate: pending, submitted: snapshot, conversationId })) return false
        pendingCreate.current = pending
        submitted.current = snapshot
        chatId.current = conversationId
        return true
    }
    useEffect(() => {
        if (!trackingCreation || initial.base.id) return
        // The draft URL also works without a chat, and a confirmed clean book
        // becomes an ordinary, directly reopenable library link.
        const params = new URLSearchParams(currentHash.split('?')[1])
        if (params.has('assistant')) return // the panel consumes its handoff first
        if (draft.id && !dirty) {
            if (params.get('lorebook') !== draft.id) replaceHash(buildLinkedEditorHash('lorebook', draft.id))
        } else if (params.get('draft') !== draftKey) replaceHash(`${pageHash('lorebook')}?draft=${draftKey}`)
    }, [currentHash, draft.id, dirty, draftKey, initial.base.id, trackingCreation, replaceHash])
    const [creationBase, setCreationBase] = useState<Lorebook | null>(null)
    const mergedDraft = useMemo(() => {
        if (!compare || !candidate) return null
        const merged = !draft.id && creationBase && candidate.writeStamp
            ? mergeLorebookDraft(bindDraft(creationBase, candidate.id, candidate.writeStamp),
                bindDraft(draft, candidate.id, candidate.writeStamp), candidate)
            : mergeLorebookDraft(base, draft, candidate)
        // A remote deletion conflicts with input still being typed for that row.
        return merged && Object.keys(chipInputs).every(key => key === 'tags' || merged.entries.some(e => e.id === key.slice(key.indexOf(':') + 1)))
            ? merged : null
    }, [base, draft, candidate, compare, creationBase, chipInputs])
    const editDraft = (update: (current: Lorebook) => Lorebook) => {
        advance()
        setDirty(true)
        setDraft(update)
    }
    const changeChip = (key: string, value: string) => {
        advance()
        setDirty(true)
        setChipInputs(previous => {
            const next = { ...previous }
            if (value) next[key] = value
            else delete next[key]
            return next
        })
    }
    const [saving, setSaving] = useState(false)
    const [publishing, setPublishing] = useState(false)
    const [confirmDiscard, setConfirmDiscard] = useState(false)
    // The published lorebook a stale draft could not merge with: the author keeps the draft or discards it.
    const [staleConflict, setStaleConflict] = useState<Lorebook | null>(null)
    const [applying, setApplying] = useState(false)
    const [importingResources, setImportingResources] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
    const [resourcePickerOpen, setResourcePickerOpen] = useState(false)
    const [extractResourceMetadata, setExtractResourceMetadata] = useState(false)
    const extractResource = useLorebookExtraction()
    const editorRef = useRef<HTMLElement>(null)

    // A committed switch closes the studio's pickers and dialogs.
    const [studioEpoch, setStudioEpoch] = useState(workspaceEpoch)
    if (studioEpoch !== workspaceEpoch) {
        setStudioEpoch(workspaceEpoch)
        setResourcePickerOpen(false)
        setPendingDeleteId(null)
        setNotice(null)
        setCandidate(null)
        setCompare(false)
        setCreationBase(null)
    }

    /**
     * Hands a saved book to DataProvider. Callers first check `isCurrent(scope)`
     * (no switch since the work started); the committed workspace's list only
     * takes books of that workspace.
     */
    const publishLorebook = (next: Lorebook, scope: WorkspaceScopeCapture | null) => {
        setEditingLorebook(next)
        if (scope?.workspaceId === workspaceId) setLorebooks(upsertLorebook(lorebooks, next))
    }

    const acceptHead = useCallback((next: Lorebook, keepChipInputs = false) => {
        lastCompare.current++
        pendingCreate.current = null
        submitted.current = null
        advance()
        setBase(next)
        setDraft(next)
        setDirty(false)
        if (!keepChipInputs) setChipInputs({})
        setCreationBase(null)
        setCandidate(null)
        setCompare(false)
        setSaveError(null)
        setSelectedId(id => next.entries.some(e => e.id === id) ? id : next.entries[0]?.id)
    }, [advance])
    const stageHead = useCallback((next: Lorebook) => {
        lastCompare.current++
        setCandidate(next)
    }, [])
    const reconcileCreation = useCallback((head: Lorebook, sent: Lorebook | null, appliedHere = false) => {
        // A 409/by-draft lookup proves identity, not which write won. Never
        // merge from a submitted body that may not actually have been saved.
        setCreationBase(sent && (appliedHere || sameAuthoredLorebook(sent, head)) ? sent : null)
        stageHead(head)
        setCompare(true)
    }, [stageHead])
    useEffect(() => {
        if (!checkingCreation || !api) return
        let live = true
        const owner = authSession.getSnapshot(), scope = capture()
        const current = () => live && authSession.isCurrent(owner) && isCurrent(scope)
        void api.getLorebookByDraft(initial.key).then(raw => {
            if (!current()) return
            reconcileCreation(readSavedLorebook(raw), initial.submitted)
        }).catch(error => {
            if (current() && !(error instanceof ApiError && error.status === 404)) setSaveError(t('lorebookStudio.review.loadFailed'))
        }).finally(() => { if (current()) setCheckingCreation(false) })
        return () => { live = false }
    }, [checkingCreation, api, capture, initial, isCurrent, reconcileCreation, t])
    // The library hands over the published lorebook; the editor works on the owner's draft
    // (the published lorebook when there is none). A summary from an older cache might also
    // have no stamp. Fetch what the editor opens, but don't adopt a different book once the
    // author has started typing.
    const draftState = base.isDraft
    useEffect(() => {
        if (!api || !base.id || base.writeStamp && draftState !== undefined && !restored) return
        let live = true
        const version = generation.current
        const owner = authSession.getSnapshot(), scope = capture()
        const current = () => live && authSession.isCurrent(owner) && isCurrent(scope)
        void api.getLorebookDraft(base.id).then(raw => {
            if (!current()) return
            setRestored(false)
            const head = readSavedLorebook(raw, base.id)
            // The same book the form holds: only its draft state is new.
            if (head.writeStamp === base.writeStamp) setBase(head)
            else if (!dirty && version === generation.current) acceptHead(head)
            else stageHead(head)
        }).catch(() => { if (current()) setSaveError(t('lorebookStudio.review.loadFailed')) })
        return () => { live = false }
    }, [api, base.id, base.writeStamp, draftState, restored, capture, dirty, isCurrent, t, acceptHead, stageHead])

    const compareLatest = async () => {
        const id = draft.id || candidate?.id
        if (!id || !api) return
        const scope = capture(), owner = authSession.getSnapshot()
        const ticket = ++lastCompare.current
        try {
            const next = readSavedLorebook(await api.getLorebookDraft(id), id)
            if (ticket !== lastCompare.current || !mounted.current || !isCurrent(scope) || !authSession.isCurrent(owner)) return
            setCandidate(next)
            setCompare(true)
        } catch { if (ticket === lastCompare.current && mounted.current && isCurrent(scope) && authSession.isCurrent(owner)) setSaveError(t('lorebookStudio.review.loadFailed')) }
    }
    // Comparing is a read. Closing it on the very book the editor already holds leaves nothing to resolve,
    // so it must not keep Save and Publish waiting for a choice.
    const closeCompare = () => {
        setCompare(false)
        if (candidate && candidate.id === base.id && candidate.writeStamp === base.writeStamp) setCandidate(null)
    }

    const resourceFeaturesEnabled = isLorebookResourcesFeatureEnabled()
    const visibleDraft = useMemo(() => (
        resourceFeaturesEnabled ? draft : withoutLorebookResourceMetadata(draft)
    ), [draft, resourceFeaturesEnabled])

    const selectedEntry = visibleDraft.entries.find((entry) => entry.id === selectedId)
    const pendingDeleteEntry = visibleDraft.entries.find((entry) => entry.id === pendingDeleteId)
    const embeddedResources = useMemo(() => (
        resourceFeaturesEnabled ? embeddedLorebookResourcesFromMetadata(visibleDraft.metadata) : []
    ), [visibleDraft.metadata, resourceFeaturesEnabled])
    const linkedResources = useMemo(() => (
        resourceFeaturesEnabled ? sharedLorebookResourcesFromMetadata(visibleDraft.metadata) : []
    ), [visibleDraft.metadata, resourceFeaturesEnabled])
    const resources = useMemo(() => (
        resourceFeaturesEnabled ? lorebookResourcesFromMetadata(visibleDraft.metadata) : []
    ), [visibleDraft.metadata, resourceFeaturesEnabled])
    const resourceStats = useMemo(() => lorebookResourceStats(resources), [resources])
    const pendingExtractionCount = embeddedResources.filter((resource) => resource.extractionStatus !== 'completed' || resource.metadataOutdated).length
    const issues = useMemo(() => validateLorebookLocally(visibleDraft), [visibleDraft])
    const errorCount = issues.filter((issue) => issue.severity === 'error').length
    const saved = Boolean(draft.id)
    // The server holds a draft of this book; chats keep the published lorebook until it is published.
    const serverDraft = saved && base.isDraft === true
    const staleDraft = serverDraft && isStaleLorebookDraft(base)
    const draftBusy = saving || publishing || applying || checkingCreation || importingResources

    const patchDraft = (changes: Partial<Lorebook>) => {
        editDraft((current) => ({ ...current, ...changes }))
    }

    const patchSettings = (changes: Partial<Lorebook['settings']>) => {
        editDraft(current => {
            const next = { ...current, settings: { ...current.settings, ...changes } }
            return defaultIds(current).length ? inherit(next, defaultIds(current)) : next
        })
    }

    const updateResources = (nextResources: ReturnType<typeof lorebookResourcesFromMetadata>) => {
        editDraft((current) => ({
            ...current,
            metadata: withLorebookResources(current.metadata, nextResources),
        }))
    }

    // Below the 2xl breakpoint the editor pane stacks beneath the entry
    // table, so bring it into view when an entry is picked.
    const focusEditor = () => {
        if (typeof window === 'undefined' || window.matchMedia('(min-width: 1536px)').matches) return
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        requestAnimationFrame(() => editorRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }))
    }

    const selectEntry = (entryId: string) => {
        setSelectedId(entryId)
        focusEditor()
    }

    const addEntry = () => {
        editDraft((current) => {
            const entry = newEntry(current.id, current.entries.length * 10)
            setSelectedId(entry.id)
            return inherit({ ...current, entries: [...current.entries, entry] }, [...defaultIds(current), entry.id])
        })
        focusEditor()
    }

    const updateEntry = (entry: LorebookEntry) => {
        editDraft((current) => ({
            ...current,
            entries: current.entries.map((candidate) => (candidate.id === entry.id ? entry : candidate)),
        }))
    }

    /** Archived workspace: say so instead of writing. */
    const blockedByArchive = () => {
        if (readOnly) setSaveError(t(ARCHIVED_WORKSPACE_MESSAGE_KEY))
        return readOnly
    }

    const deleteEntry = (entryId: string) => {
        if (blockedByArchive()) return
        setChipInputs(previous => {
            const next = { ...previous }
            delete next[`keys:${entryId}`]
            delete next[`secondaryKeys:${entryId}`]
            return next
        })
        editDraft((current) => {
            const nextEntries = current.entries.filter((entry) => entry.id !== entryId)
            if (selectedId === entryId) setSelectedId(nextEntries[0]?.id)
            const metadata = { ...current.metadata }
            if (Array.isArray(metadata.examples)) metadata.examples = metadata.examples.filter(x => x.entryId !== entryId)
            if (metadata.matchingDefaults) metadata.matchingDefaults = defaultIds(current).filter(id => id !== entryId)
            return { ...current, metadata, entries: nextEntries }
        })
    }

    const requestEntryDelete = (entryId: string) => {
        if (blockedByArchive()) return
        const entry = draft.entries.find((candidate) => candidate.id === entryId)
        if (!entry) return
        const blank = !entry.title.trim() && !entry.content.trim() && entry.keys.length === 0
        if (blank) {
            void deleteEntry(entryId)
            return
        }
        setPendingDeleteId(entryId)
    }

    const saveLorebook = async () => {
        if (saving || publishing || applying || checkingCreation || importingResources || candidate) return
        if (blockedByArchive()) return
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        setSaveError(null)
        if (errorCount > 0) {
            setSaveError(t('lorebookStudio.shell.errors.resolveValidation'))
            return
        }
        const invalidResource = findInvalidLorebookResource(resources)
        if (invalidResource) {
            setSaveError(t(`lorebookStudio.resources.errors.${invalidResource.type}`, {
                name: invalidResource.type === 'total' ? '' : invalidResource.resource.fileName,
                count: invalidResource.type === 'total' ? LOREBOOK_RESOURCES_MAX_TOTAL_CHARS : LOREBOOK_RESOURCE_MAX_CHARS,
            }))
            return
        }
        if (!api) return
        lastCompare.current++
        setSaving(true)
        const owner = authSession.getSnapshot()
        const scope = capture()
        let sourceSaved = false
        const version = generation.current
        // An uncertain POST is retried under its original key and body. A later
        // edit stays local until the original creation is acknowledged.
        const sent = !draft.id && pendingCreate.current === 'save' && submitted.current ? submitted.current : draft
        try {
            if (!draft.id && !recordCreation('save', sent)) {
                setSaveError(t('lorebookStudio.review.storageFailed'))
                return
            }
            const existingIds = new Set(base.entries.map(e => e.id))
            const payload = {
                ...lorebookToApiPayload(sent),
                entries: sent.entries.map(entry => {
                    const row = entryToApiPayload(entry)
                    if (draft.id && !existingIds.has(entry.id)) {
                        delete row.id
                        row.newEntryId = entry.id
                    }
                    return row
                }),
            }
            // A saved book's edits go to its private draft; chats keep the published lorebook until Publish.
            const raw = draft.id
                ? await api.saveLorebookDraft(draft.id, payload, base.writeStamp)
                : await api.createLorebook(payload, draftKey)
            let savedLorebook = readSavedLorebook(raw, draft.id || undefined)
            if (!mounted.current || !authSession.isCurrent(owner) || !isCurrent(scope)) return
            const acknowledged = new Set(savedLorebook.entries.map(e => e.id))
            if (savedLorebook.entries.length !== acknowledged.size || acknowledged.size !== sent.entries.length
                || sent.entries.some(e => !acknowledged.has(e.id))) {
                // Never guess where buffered row input belongs after a malformed
                // or incompatible acknowledgement. Leave the local form intact.
                throw new ApiError(502, t('lorebookStudio.review.invalidAcknowledgement'))
            }
            lastCompare.current++
            pendingCreate.current = null
            submitted.current = null
            setCandidate(null)
            setCompare(false)
            publishLorebook(savedLorebook, scope)
            if (generation.current !== version || sent !== draft || Object.keys(chipInputs).length) {
                // This response is our own atomic write, including the same
                // entry identities. Baseline it; keep every later keystroke.
                setBase(savedLorebook)
                setDraft(local => bindDraft(local, savedLorebook.id, savedLorebook.writeStamp!))
                setDirty(true)
                advance()
                setNotice(t('lorebookStudio.review.savedWithEdits'))
                return
            }
            const savedGeneration = advance()
            setBase(savedLorebook)
            setDirty(false)
            setDraft(savedLorebook)
            setSelectedId((current) => current && savedLorebook.entries.some((entry) => entry.id === current) ? current : savedLorebook.entries[0]?.id)
            sourceSaved = true
            // Persist the ID before inference; partial extraction never turns a saved book into a draft.
            if (extractResourceMetadata) {
                const savedResources = embeddedLorebookResourcesFromMetadata(savedLorebook.metadata)
                for (const resource of savedResources) {
                    if (resource.extractionStatus === 'completed' && !resource.metadataOutdated) continue
                    const result = await extractResource(resource, undefined, savedLorebook.id, workspaceId)
                    if (!mounted.current || !authSession.isCurrent(owner) || !isCurrent(scope)) return
                    const completed = applyLorebookExtraction(resource, result)
                    const nextResources = embeddedLorebookResourcesFromMetadata(savedLorebook.metadata).map((item) => item.id === resource.id ? completed : item)
                    savedLorebook = { ...savedLorebook, metadata: withLorebookResources(savedLorebook.metadata, nextResources) }
                    publishLorebook(savedLorebook, scope)
                    if (generation.current !== savedGeneration) { stageHead(savedLorebook); return }
                    setBase(savedLorebook)
                    setDraft(savedLorebook)
                }
            }
            setExtractResourceMetadata(false)
            setNotice(draft.id ? t('lorebookStudio.drafts.saved') : t('lorebookStudio.shell.notices.created'))
        } catch (error) {
            if (!mounted.current || !authSession.isCurrent(owner) || !isCurrent(scope)) return
            if (!draft.id && error instanceof ApiError && error.code === 'LOREBOOK_DRAFT_ALREADY_CREATED') {
                setSaveError(t('lorebookStudio.review.conflict'))
                try {
                    const existing = readSavedLorebook(await api.getLorebookByDraft(draftKey))
                    if (mounted.current && authSession.isCurrent(owner) && isCurrent(scope)) {
                        reconcileCreation(existing, sent)
                    }
                } catch { /* The local draft remains intact; another Save can check the same key. */ }
                return
            }
            if (error instanceof ApiError && [412, 428].includes(error.status)) {
                setSaveError(t('lorebookStudio.review.conflict'))
                await compareLatest()
                return
            }
            if (!sourceSaved && !draft.id && error instanceof ApiError && error.status >= 400 && error.status < 500) {
                // A rejected create didn't commit. Correcting the input should
                // send the new body, still under this same draft identity.
                recordCreation(null, null)
            }
            if (sourceSaved) {
                const recovery = llmRecoveryMessage(error, t)
                setSaveError(recovery ? `${t('lorebookStudio.resources.errors.savedSource')} ${recovery}`
                    : t('lorebookStudio.resources.errors.extractionAfterSave'))
            } else setSaveError(error instanceof Error ? error.message : t('lorebookStudio.shell.errors.saveFailed'))
        } finally {
            setSaving(false)
        }
    }

    type DraftClient = NonNullable<typeof api>
    const draftCommand = async (command: (client: DraftClient, id: string, stamp: string, alive: () => boolean) => Promise<void>,
                                failure: string) => {
        if (!api || !draft.id || !base.writeStamp || saving || publishing || applying || checkingCreation || importingResources) return
        if (blockedByArchive()) return
        const owner = authSession.getSnapshot(), scope = capture()
        const alive = () => mounted.current && authSession.isCurrent(owner) && isCurrent(scope)
        lastCompare.current++
        setPublishing(true)
        setSaveError(null)
        try {
            await command(api, draft.id, base.writeStamp, alive)
        } catch (error) {
            if (!alive()) return
            if (error instanceof ApiError && error.code === 'LOREBOOK_DRAFT_STALE') {
                // Show what changed: the refreshed draft carries the published stamp and what the draft started from.
                try {
                    const head = readSavedLorebook(await api.getLorebookDraft(draft.id), draft.id)
                    if (alive()) acceptHead(head)
                } catch { if (alive()) setSaveError(t('lorebookStudio.review.loadFailed')) }
                return
            }
            if (error instanceof ApiError && [409, 412, 428].includes(error.status)) {
                setSaveError(t('lorebookStudio.review.conflict'))
                await compareLatest()
                return
            }
            setSaveError(error instanceof Error && error.message ? error.message : t(failure))
        } finally {
            if (mounted.current) setPublishing(false)
        }
    }

    /** Make the draft the published lorebook that chats and new snapshots use. */
    const publishDraft = () => draftCommand(async (client, id, stamp, alive) => {
        const published = readSavedLorebook(await client.publishLorebookDraft(id, stamp), id)
        if (!alive()) return
        acceptHead(published)
        publishLorebook(published, capture())
        setNotice(t('lorebookStudio.drafts.published'))
    }, 'lorebookStudio.drafts.publishFailed')

    /** Drop the draft (and unsaved edits); the editor reopens the published lorebook. */
    const discardDraft = () => {
        setConfirmDiscard(false)
        setStaleConflict(null)
        return draftCommand(async (client, id, stamp, alive) => {
            await client.discardLorebookDraft(id, stamp)
            const head = readSavedLorebook(await client.getLorebookDraft(id), id)
            if (!alive()) return
            acceptHead(head)
            publishLorebook(head, capture())
            setNotice(t('lorebookStudio.drafts.discarded'))
        }, 'lorebookStudio.drafts.discardFailed')
    }

    /**
     * Bring a stale draft onto the published lorebook: a three-way merge from what the draft started from, or,
     * when both changed the same fields and the author chose so, the draft over the published lorebook.
     */
    const updateStaleDraft = (keepMine = false) => draftCommand(async (client, id, stamp, alive) => {
        const publishedStamp = base.publishedStamp
        if (!publishedStamp) return
        const version = generation.current
        const published = readSavedLorebook(await client.getLorebook(id), id)
        if (!alive()) return
        if (published.writeStamp !== publishedStamp) {
            // The published lorebook moved again: reopen the draft to compare against it.
            acceptHead(readSavedLorebook(await client.getLorebookDraft(id), id))
            return
        }
        const merged = keepMine ? draft : base.draftBase ? mergeLorebookDraft(base.draftBase, draft, published) : null
        if (!merged) {
            setStaleConflict(published)
            return
        }
        const known = new Set([...base.entries, ...published.entries].map(entry => entry.id))
        const saved = readSavedLorebook(await client.saveLorebookDraft(id, savedBookPayload(merged, known), stamp, publishedStamp), id)
        if (!alive()) return
        setStaleConflict(null)
        publishLorebook(saved, capture())
        if (generation.current !== version) {
            // Keystrokes arrived meanwhile: keep them and offer the updated draft to compare.
            stageHead(saved)
            setNotice(t('lorebookStudio.review.keptDraft'))
            return
        }
        acceptHead(saved)
        setNotice(t('lorebookStudio.drafts.updated'))
    }, 'lorebookStudio.shell.errors.saveFailed')

    const applyAssistantLorebook = (lorebook: Lorebook) => {
        const next = normalizeLorebook(lorebook)
        // Called only after an explicit Apply and a fresh read.
        acceptHead(next)
        publishLorebook(next, capture())
        setSelectedId((current) => current && next.entries.some((entry) => entry.id === current) ? current : next.entries[0]?.id)
        setSaveError(null)
        setNotice(next.id === draft.id ? t('lorebookStudio.shell.notices.updatedByAssistant') : t('lorebookStudio.shell.notices.createdByAssistant'))
    }

    const applyResourceLorebook = (lorebook: Lorebook, scope: WorkspaceScopeCapture | null) => {
        if (!mounted.current || !isCurrent(scope)) return
        const next = normalizeLorebook(lorebook)
        if (dirty || generation.current !== resourceVersion.current) stageHead(next)
        else acceptHead(next)
        publishLorebook(next, scope)
        setSaveError(null)
    }
    const resourceVersion = useRef(0)

    const detachSharedResource = async (resourceId: string) => {
        if (blockedByArchive()) return
        if (!draft.id || !api) return
        const owner = authSession.getSnapshot()
        const scope = capture()
        setSaving(true)
        resourceVersion.current = generation.current
        setSaveError(null)
        try {
            const updated = readSavedLorebook(await api.detachLorebookResource(draft.id, resourceId), draft.id)
            if (!mounted.current || !authSession.isCurrent(owner) || !isCurrent(scope)) return
            applyResourceLorebook(updated, scope)
            setNotice(t('lorebookStudio.resources.detachedNotice'))
        } catch (error) {
            if (!authSession.isCurrent(owner) || !isCurrent(scope)) return
            setSaveError(error instanceof Error ? error.message : t('lorebookStudio.resources.errors.detachFailed'))
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-5 py-8 sm:px-8 sm:py-10">
            <PageHeader
                eyebrow={t('lorebookStudio.shell.header.eyebrow')}
                title={draft.name.trim() || t('lorebookStudio.shell.header.untitled')}
                subtitle={t('lorebookStudio.shell.header.subtitle')}
                icon={<IconTile icon={BookOpen} tone="arcane" size="md" />}
                divider
                actions={
                    <>
                        <Button variant="ghost" iconLeft={<Icon icon={ArrowLeft} size={16} />} onClick={() => setPage('gallery-lorebooks')}>
                            {t('common.back')}
                        </Button>
                        <div ref={setAssistantHost} />
                        {(draft.id || candidate) && <Button variant="ghost" disabled={saving || applying || publishing} onClick={() => void compareLatest()}>{t('lorebookStudio.review.compare')}</Button>}
                        {serverDraft && (
                            <Button variant="ghost" disabled={draftBusy || readOnly} onClick={() => setConfirmDiscard(true)}>
                                {t('lorebookStudio.drafts.discard')}
                            </Button>
                        )}
                        <Button variant={serverDraft ? 'secondary' : 'primary'} iconLeft={<Icon icon={Save} size={16} />} onClick={saveLorebook}
                            disabled={draftBusy || readOnly || Boolean(candidate) || Boolean(draft.id && (!base.writeStamp || base.isDraft === undefined))}>
                            {saving
                                ? extractResourceMetadata && pendingExtractionCount > 0
                                    ? t('lorebookStudio.resources.savingButton', { count: pendingExtractionCount })
                                    : t('common.saving')
                                : draft.id ? t('lorebookStudio.drafts.save') : t('common.save')}
                        </Button>
                        {serverDraft && (
                            <Button variant="primary" iconLeft={<Icon icon={Upload} size={16} />} onClick={() => void publishDraft()}
                                disabled={draftBusy || readOnly || dirty || staleDraft || Boolean(candidate)}
                                title={dirty ? t('lorebookStudio.drafts.saveFirst') : undefined}>
                                {publishing ? t('lorebookStudio.drafts.publishing') : t('lorebookStudio.drafts.publish')}
                            </Button>
                        )}
                    </>
                }
            />

            {showArchivedNotice && saveError !== t(ARCHIVED_WORKSPACE_MESSAGE_KEY) && (
                <Callout tone="warning" role="status" icon={<Icon icon={Archive} size={16} />} data-testid="lorebook-archived-notice">
                    {t(ARCHIVED_WORKSPACE_MESSAGE_KEY)}
                </Callout>
            )}

            {saveError && (
                <div className="rounded-lg border border-blood-500/30 bg-blood-500/10 px-4 py-3 font-ui text-sm text-parchment-200" role="alert">
                    {saveError}
                </div>
            )}
            {storageError && <Callout tone="warning">{t('lorePlan.storage')}</Callout>}
            {initial.dirty && draft.id && dirty && <Callout tone="info">{t('lorePlan.recovered')}</Callout>}
            {candidate && !compare && <Callout tone="warning">{t('lorebookStudio.review.keptDraft')}</Callout>}
            {serverDraft && !staleDraft && <Callout tone="info" role="status">{t('lorebookStudio.drafts.pending')}</Callout>}
            {staleDraft && (
                <Callout tone="warning" role="status" data-testid="lorebook-stale-draft" action={
                    <Button size="sm" variant="secondary" disabled={draftBusy || readOnly || Boolean(candidate)} onClick={() => void updateStaleDraft()}>
                        {t('lorebookStudio.drafts.update')}
                    </Button>
                }>
                    {t('lorebookStudio.drafts.stale')}
                </Callout>
            )}
            {staleConflict && <Modal open title={t('lorebookStudio.drafts.conflictTitle')} onClose={() => setStaleConflict(null)}
                footer={<><Button variant="secondary" disabled={draftBusy} onClick={() => setConfirmDiscard(true)}>{t('lorebookStudio.drafts.discard')}</Button>
                    <Button disabled={draftBusy} onClick={() => void updateStaleDraft(true)}>{t('lorebookStudio.drafts.keepMine')}</Button></>}>
                <p>{t('lorebookStudio.drafts.conflictHelp')}</p>
                {[draft, staleConflict].map((book, i) => <section key={i} className="p-3">
                    <strong>{t(`lorebookStudio.drafts.${i ? 'publishedVersion' : 'yours'}`)}</strong>
                    <pre className="whitespace-pre-wrap break-words text-caption">{JSON.stringify(lorebookToApiPayload(book), null, 2)}</pre>
                </section>)}
            </Modal>}
            <ConfirmDialog
                visible={confirmDiscard}
                variant="danger"
                title={t('lorebookStudio.drafts.discardTitle')}
                message={t('lorebookStudio.drafts.discardBody')}
                confirmLabel={t('lorebookStudio.drafts.discard')}
                onConfirm={() => void discardDraft()}
                onCancel={() => setConfirmDiscard(false)}
            />
            {candidate && <Modal open={compare} title={t('lorebookStudio.review.compare')} onClose={closeCompare}
                footer={<><Button variant="secondary" onClick={() => { acceptHead(candidate); publishLorebook(candidate, capture()) }}>
                    {t('lorebookStudio.review.useLatest')}</Button>
                    {dirty && mergedDraft && <Button onClick={() => {
                        acceptHead(candidate, true); editDraft(() => mergedDraft); publishLorebook(candidate, capture())
                    }}>{t('lorebookStudio.review.merge')}</Button>}</>}>
                <p>{t('lorebookStudio.review.compareHelp')}</p>
                {[draft, candidate].map((book, i) => <section key={i} className="p-3">
                    <strong>{t(`lorebookStudio.review.${i ? 'saved' : 'local'}`)}</strong>
                    <pre className="whitespace-pre-wrap break-words text-caption">{JSON.stringify(lorebookToApiPayload(book), null, 2)}</pre>
                </section>)}
            </Modal>}

            <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)] 2xl:grid-cols-[240px_minmax(0,1fr)_400px]">
                <aside className="flex min-w-0 flex-col gap-6 lg:self-start lg:border-r lg:border-parchment-50/10 lg:pr-6">
                    <section aria-label={t('lorebookStudio.shell.sections.profile')} className="border-t border-parchment-50/10 pt-6 first:border-t-0 first:pt-0">
                        <div className="mb-4 flex items-center gap-2 font-ui text-sm font-semibold text-parchment-50">
                            <Icon icon={Library} size={16} className="text-arcane-300" />
                            {t('lorebookStudio.shell.sections.profile')}
                        </div>
                        <ReadOnlyFieldset disabled={readOnly} className="flex flex-col gap-4">
                            <Field
                                label={t('lorebookStudio.shell.fields.name.label')}
                                error={saveError && !draft.name.trim() ? t('lorebookStudio.issues.message.name_required') : undefined}
                            >
                                <Input required value={draft.name} onChange={(event) => patchDraft({ name: event.target.value })} placeholder={t('lorebookStudio.shell.fields.name.placeholder')} />
                            </Field>
                            <Field label={t('lorebookStudio.shell.fields.description.label')}>
                                <Textarea
                                    value={draft.description ?? ''}
                                    onChange={(event) => patchDraft({ description: event.target.value })}
                                    placeholder={t('lorebookStudio.shell.fields.description.placeholder')}
                                    className="min-h-[110px]"
                                />
                            </Field>
                            <TriggersField
                                values={draft.tags}
                                draftValue={chipInputs.tags ?? ''}
                                onDraftChange={value => changeChip('tags', value)}
                                onChange={(tags) => patchDraft({ tags })}
                                label={t('lorebookStudio.shell.fields.tags.label')}
                                helper={t('lorebookStudio.shell.fields.tags.helper')}
                                placeholder={t('lorebookStudio.shell.fields.tags.placeholder')}
                            />
                            <SwitchRow
                                variant="plain"
                                label={t('lorebookStudio.shell.toggles.enabled.label')}
                                description={t('lorebookStudio.shell.toggles.enabled.description')}
                                checked={draft.enabled}
                                onChange={(enabled) => patchDraft({ enabled })}
                            />
                        </ReadOnlyFieldset>
                    </section>

                    <section aria-label={t('lorebookStudio.shell.sections.defaults')} className="border-t border-parchment-50/10 pt-6 first:border-t-0 first:pt-0">
                        <div className="mb-4 flex items-center gap-2 font-ui text-sm font-semibold text-parchment-50">
                            <Icon icon={Settings2} size={16} className="text-arcane-300" />
                            {t('lorebookStudio.shell.sections.defaults')}
                        </div>
                        <ReadOnlyFieldset disabled={readOnly} className="grid gap-4">
                            <Field label={t('lorebookStudio.shell.fields.scanDepth.label')}>
                                <Input type="number" min={1} max={2_147_483_647} value={draft.settings.scanDepth} onChange={(event) => patchSettings({ scanDepth: Number(event.target.value) })} />
                            </Field>
                            <Field label={t('lorebookStudio.shell.fields.tokenBudget.label')}>
                                <Input type="number" min={1} max={2_147_483_647} value={draft.settings.tokenBudget} onChange={(event) => patchSettings({ tokenBudget: Number(event.target.value) })} />
                            </Field>
                            <SwitchRow
                                variant="plain"
                                label={t('lorebookStudio.shell.toggles.wholeWord.label')}
                                description={t('lorebookStudio.shell.toggles.wholeWord.description')}
                                checked={draft.settings.matchWholeWords}
                                onChange={(matchWholeWords) => patchSettings({ matchWholeWords })}
                            />
                            <SwitchRow
                                variant="plain"
                                label={t('lorebookStudio.shell.toggles.caseSensitive.label')}
                                description={t('lorebookStudio.shell.toggles.caseSensitive.description')}
                                checked={draft.settings.caseSensitive}
                                onChange={(caseSensitive) => patchSettings({ caseSensitive })}
                            />
                            <SwitchRow
                                variant="plain"
                                label={t('lorebookStudio.shell.toggles.recursive.label')}
                                description={t('lorebookStudio.shell.toggles.recursive.description')}
                                checked={draft.settings.recursiveScanning}
                                onChange={(recursiveScanning) => patchSettings({ recursiveScanning })}
                            />
                        </ReadOnlyFieldset>
                    </section>

                    <section aria-label={t('lorebookStudio.shell.sections.summary')} className="border-t border-parchment-50/10 pt-6 first:border-t-0 first:pt-0">
                        <div className="mb-3 flex items-center gap-2 font-ui text-sm font-semibold text-parchment-50">
                            <Icon icon={Tags} size={16} className="text-arcane-300" />
                            {t('lorebookStudio.shell.sections.summary')}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Badge tone="arcane">{t('lorebookStudio.shell.summary.entries', { count: draft.entries.length })}</Badge>
                            <Badge tone="arcane">{t('lorebookStudio.shell.summary.keys', { count: draft.entries.reduce((sum, entry) => sum + entry.keys.length, 0) })}</Badge>
                            {resourceFeaturesEnabled && (
                                <Badge tone="arcane">{t('lorebookStudio.shell.summary.resources', { count: resourceStats.total })}</Badge>
                            )}
                            <Badge tone={errorCount > 0 ? 'danger' : 'live'}>{t('lorebookStudio.shell.summary.issues', { count: issues.length })}</Badge>
                            <Badge tone={saved && !dirty ? 'live' : 'neutral'}>{saved && !dirty ? t('lorebookStudio.shell.summary.saved') : t('lorebookStudio.shell.summary.draft')}</Badge>
                        </div>
                    </section>
                </aside>

                <main className="flex min-w-0 flex-col gap-6">
                    {resourceFeaturesEnabled && (
                        <LorebookResourcePanel
                            workspaceId={workspaceId}
                            resources={embeddedResources}
                            onChange={updateResources}
                            linkedResources={linkedResources}
                            onAddFromLibrary={saved ? () => { resourceVersion.current = generation.current; setResourcePickerOpen(true) } : undefined}
                            onDetachResource={(resource) => void detachSharedResource(resource.id)}
                            saving={saving}
                            onImportingChange={setImportingResources}
                            pendingExtractionCount={pendingExtractionCount}
                            extractMetadataOnSave={extractResourceMetadata}
                            onExtractMetadataOnSaveChange={setExtractResourceMetadata}
                            readOnly={readOnly}
                        />
                    )}
                    <LoreEntryTable
                        flagged={issues.flatMap(i => i.entryId ? [i.entryId] : [])}
                        entries={draft.entries}
                        selectedId={selectedId}
                        onSelect={(entry) => selectEntry(entry.id)}
                        onAdd={addEntry}
                        onDelete={requestEntryDelete}
                        readOnly={readOnly}
                    />
                    <div className="grid gap-6">
                        <section aria-label={t('lorebookStudio.shell.sections.validation')} className="flex flex-col gap-4 border-t border-parchment-50/10 pt-6">
                            <div className="flex items-center gap-2">
                                <Icon icon={Search} size={16} className="text-arcane-300" />
                                <h3 className="font-display text-h3 font-semibold text-parchment-50">{t('lorebookStudio.shell.sections.validation')}</h3>
                            </div>
                            <LorebookIssueList issues={issues} onSelect={selectEntry} />
                        </section>
                        <LorebookAttachPanel lorebook={draft} workspaceId={workspaceId} dirty={dirty}
                            onChange={attachments => {
                                setDraft(current => ({ ...current, attachments }))
                                setBase(current => ({ ...current, attachments }))
                                publishLorebook({ ...base, attachments }, capture())
                            }} readOnly={readOnly} />
                    </div>
                    <ActivationPreviewPanel onEntry={selectEntry} onExamples={readOnly ? undefined : examples => patchDraft({ metadata: { ...draft.metadata, examples } })}
                        onEvidence={readOnly ? undefined : text => setEvidence({ text })} lorebook={visibleDraft} unchanged={saved && !dirty} workspaceId={workspaceId} />
                </main>

                <aside ref={editorRef} className="min-w-0 scroll-mt-4 border-t border-parchment-50/10 pt-6 lg:col-start-2 2xl:col-start-auto 2xl:self-start 2xl:border-l 2xl:border-t-0 2xl:pl-6 2xl:pt-0">
                    <ReadOnlyFieldset disabled={readOnly}>
                        <LoreEntryEditor
                            key={selectedEntry?.id}
                            entry={selectedEntry}
                            triggerInput={selectedEntry && {
                                keys: chipInputs[`keys:${selectedEntry.id}`] ?? '',
                                secondaryKeys: chipInputs[`secondaryKeys:${selectedEntry.id}`] ?? '',
                                change: (field, value) => changeChip(`${field}:${selectedEntry.id}`, value),
                            }}
                            inherited={Boolean(selectedEntry && defaultIds(draft).includes(selectedEntry.id))}
                            onInherit={checked => selectedEntry && editDraft(current => inherit(current,
                                checked ? [...defaultIds(current), selectedEntry.id] : defaultIds(current).filter(id => id !== selectedEntry.id)))}
                            onChange={updateEntry}
                            onDelete={requestEntryDelete}
                        />
                    </ReadOnlyFieldset>
                </aside>
            </div>
            <ConfirmDialog
                visible={pendingDeleteId !== null}
                title={t('lorebookStudio.shell.delete.title')}
                message={t('lorebookStudio.shell.delete.message', {
                    title: (pendingDeleteEntry?.title.trim() || t('lorebookStudio.shell.delete.untitledEntry')).slice(0, 80),
                    tail: saved ? t('lorebookStudio.shell.delete.tailSaved') : t('lorebookStudio.shell.delete.tailUnsaved'),
                })}
                confirmLabel={t('common.delete')}
                cancelLabel={t('lorebookStudio.shell.delete.keep')}
                variant="danger"
                onConfirm={() => {
                    const entryId = pendingDeleteId
                    setPendingDeleteId(null)
                    if (entryId) void deleteEntry(entryId)
                }}
                onCancel={() => setPendingDeleteId(null)}
            />
            <Toast
                open={Boolean(notice)}
                tone="success"
                title={notice ?? ''}
                autoCloseMs={3200}
                onClose={() => setNotice(null)}
            />
            <AssistantChatbot
                launcherHost={assistantHost}
                contextNotice={draft.id && dirty ? t('assistantChat.bookSaved') : !draft.id && embeddedResources.length
                    ? t('assistantChat.bookResources') : undefined}
                evidence={evidence}
                adapter={lorebookAssistantAdapter}
                binding={{
                    targetId: draft.id || null,
                    title: draft.name.trim() || t('lorebookStudio.shell.header.untitled'),
                    current: draft.id && dirty ? base : draft,
                    // The review graph can answer a question without proposing anything.
                    mode: !draft.id && embeddedResources.length ? 'ask' : 'propose', draftKey, draftVersion,
                }}
                lorebookReview={{
                    onApplyingChange: setApplying,
                    onConversation: id => {
                        if (id && id !== chatId.current && !draft.id && !chatOwnsAnotherDraft(storageScope, id, draftKey))
                            recordCreation(pendingCreate.current, submitted.current, id)
                    },
                    canContinueConversation: id => Boolean(draft.id) || !chatOwnsAnotherDraft(storageScope, id, draftKey),
                    canApply: proposal => !saving && !publishing && !checkingCreation && !importingResources && !candidate && !Object.keys(chipInputs).length && (draft.id
                        ? !dirty && proposal.book_id === draft.id && proposal.base_stamp === base.writeStamp
                        : !embeddedLorebookResourcesFromMetadata(draft.metadata).length && proposal.book_id === null
                            && proposal.draft_key === draftKey && proposal.draft_version === draftVersion),
                    startApply: proposal => {
                        if (!draft.id && !recordCreation('apply', draft)) {
                            setSaveError(t('lorebookStudio.review.storageFailed'))
                            return null
                        }
                        applySource.current = draft.id ? null : { hash: proposal.review_hash, draft }
                        lastCompare.current++
                        return generation.current
                    },
                    onApplied: (book, started, proposal) => {
                        if (generation.current === started) applyAssistantLorebook(book)
                        else {
                            publishLorebook(book, capture())
                            if (draft.id) stageHead(book)
                            else reconcileCreation(book, applySource.current?.hash === proposal.review_hash ? applySource.current.draft : null, true)
                            setNotice(t('lorebookStudio.review.keptDraft'))
                        }
                    },
                }}
                isAuthenticated={isAuthenticated}
                onAuthRequired={openLoginModal}
                workspaceId={workspaceId}
                readOnly={readOnly}
            />
            {resourceFeaturesEnabled && (
                <LorebookResourcePickerDrawer
                    open={resourcePickerOpen && !readOnly}
                    lorebook={saved ? draft : null}
                    workspaceId={workspaceId}
                    onClose={() => setResourcePickerOpen(false)}
                    onAttached={(lorebook) => applyResourceLorebook(lorebook, capture())}
                />
            )}
        </div>
    )
}
