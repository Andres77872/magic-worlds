import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Archive, ArrowLeft, CheckCircle2, GitCompare, RotateCcw, Save, Sparkles, Upload } from 'lucide-react'
import { useAuth, useData, useNavigation } from '@/app/hooks'
import { useWorkspace, type WorkspaceScopeCapture } from '@/app/hooks/useWorkspace'
import { authSession } from '@/infrastructure/api/authSession'
import { organizationWorkspaceId, useScopedApi } from '@/shared/hooks/useScopedApi'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY, useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { useLorebookExtraction } from '../hooks/useLorebookExtraction'
import { applyLorebookExtraction } from '../lorebookExtractionSession'
import { WaitingChange } from '@/features/appAssistant/components/WaitingChange'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { scrollBehavior } from '@/utils/motion'
import { generateUUID } from '@/utils/uuid'
import { buildLinkedEditorHash, pageHash } from '@/features/gallery/galleryLinks'
import { ApiError } from '@/infrastructure/api'
import type { Lorebook, LorebookEntry, LorebookIssue } from '@/shared'
import { isLorebookResourcesFeatureEnabled } from '@/shared/featureFlags'
import { ConfirmDialog } from '@/ui/components'
import { closeLayers } from '@/ui/primitives/layerStack'
import { Badge, Button, Callout, Field, Icon, Input, Modal, Switch, TabPanel, Tabs, Textarea, Toast, cx, tabId, type TabOption } from '@/ui/primitives'
import { TriggersField } from '@/features/creation/common/components'
import { ReadOnlyFieldset } from '@/features/creation/common/components/ReadOnlyFieldset'
import { WorkspaceBar, WorkspaceMenu } from '@/features/creation/common/components/WorkspaceBar'
import { useAssistantColumn, type CreatorSideColumn } from '@/features/creation/common/components/useAssistantColumn'
import { AssistantChatbot } from '@/features/creation/common/components/assistant/AssistantChatbot'
import { takeAssistantConversation } from '@/features/creation/common/components/assistant/assistantHandoff'
import { useLoreCopilot } from '../copilot/useLoreCopilot'
import { useLoreCopilotChat } from '../copilot/useLoreCopilotChat'
import { lorebookAssistantAdapter } from '../lorebookAssistantAdapter'
import { lorebookChanges } from '../lorebookChanges'
import { addEntries, changeSettings, defaultIds, inherit, isBlankEntry, newEntry, nextOrder, removeEntries } from '../lorebookDraft'
import { mergeLorebookDraft, sameAuthoredLorebook } from '../mergeLorebookDraft'
import { sectionsForIssue, type EntrySections } from '../entryNotices'
import { chatOwnsAnotherDraft, draftStorageScope, finishLorebookDraft, newDraftVersion, openLorebookDraft, saveLorebookDraft, type PendingCreation } from '../lorebookDraftJournal'
import {
    blankLorebookDraft,
    entryToApiPayload,
    isStaleLorebookDraft,
    lorebookToApiPayload,
    normalizeLorebook,
    readSavedLorebook,
    validateLorebookLocally,
} from '../lorebookTransforms'
import { ActivationPreviewPanel } from './ActivationPreviewPanel'
import { EntriesFromTextDialog } from './EntriesFromTextDialog'
import { LorebookAttachPanel } from './LorebookAttachPanel'
import { LorebookChangeList } from './LorebookChangeList'
import { LoreEntryEditor } from './LoreEntryEditor'
import { LoreEntryTable } from './LoreEntryTable'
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
import type { TextEntry } from '../textToEntries'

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

type StudioTab = 'entries' | 'usage' | 'resources' | 'test' | 'settings'

const TAB_ID = 'lorebook-studio'
const SCAN_DEPTH_ID = 'lorebook-scan-depth'
const TOKEN_BUDGET_ID = 'lorebook-token-budget'
const ENTRY_TEXT_ID = 'lorebook-entry-text'
// The panels that move under a tab bring their own rule above them; the tab bar already draws one.
const TAB_PANEL = '[&>section]:border-t-0 [&>section]:pt-0'
// A tab other than the entries: one column of reading width that scrolls on its own beside the copilot.
const TAB_BODY = 'min-w-0 flex-1 px-4 py-5 sm:px-6 lg:min-h-0 lg:overflow-y-auto lg:px-8'

/** Where the author goes to deal with a notice: an entry, the name, or one of the tabs. */
function issuePlace(issue: LorebookIssue): string {
    if (issue.entryId) return `entry:${issue.entryId}`
    if (issue.code.startsWith('name_')) return 'name'
    if (issue.code === 'scan_depth_invalid' || issue.code === 'token_budget_invalid') return 'settings'
    if (issue.code.startsWith('resource_')) return 'resources'
    return 'entries'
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
    // activation preview stay readable; every write below is disabled (docs/workspaces.md).
    const readOnly = useWorkspaceReadOnly(workspaceId)
    // The app shell's archived banner covers the selected workspace; a book from
    // another (archived) workspace says so here instead.
    const showArchivedNotice = readOnly && workspaceId !== selectedWorkspaceId
    const [initial] = useState(() => openLorebookDraft(storageScope, currentHash, editingLorebook, newLorebook))
    const [draft, setDraft] = useState(initial.draft)
    // The author's draft, the saved baseline and a remote candidate each have a distinct lifetime.
    const [base, setBase] = useState(initial.base)
    const draftKey = initial.key
    const submitted = useRef(initial.submitted)
    const pendingCreate = useRef(initial.pendingCreate)
    const [checkingCreation, setCheckingCreation] = useState(Boolean(initial.pendingCreate))
    const [trackingCreation] = useState(() => !editingLorebook?.id || !initial.draft.id || initial.dirty)
    const checkPoint = useRef(initial)
    const [evidence, setEvidence] = useState<{ text: string }>()
    const [assistantHost, setAssistantHost] = useState<HTMLDivElement | null>(null)
    // On a wide screen the copilot opens in a column beside the book, as in the card creators.
    const column = useAssistantColumn()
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
    const recordCreation = (pending: PendingCreation, snapshot: Lorebook | null) => {
        if (!trackingCreation || checkPoint.current.draft.id) return true
        if (!saveLorebookDraft(storageScope, { ...checkPoint.current, pendingCreate: pending, submitted: snapshot })) return false
        pendingCreate.current = pending
        submitted.current = snapshot
        return true
    }
    useEffect(() => {
        const params = new URLSearchParams(currentHash.split('?')[1])
        if (params.has('assistant')) return // the panel consumes its handoff first
        // A saved book is always at its own library link, so the address can be reopened or shared
        // between tabs. Its unsaved edits stay in this tab, found by the book's id.
        if (initial.base.id || (draft.id && !dirty)) {
            if (draft.id && params.get('lorebook') !== draft.id) replaceHash(buildLinkedEditorHash('lorebook', draft.id))
        // The draft URL of a new book also works without a chat.
        } else if (trackingCreation && params.get('draft') !== draftKey) replaceHash(`${pageHash('lorebook')}?draft=${draftKey}`)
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
    const [importingResources, setImportingResources] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
    const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null)
    const [fromText, setFromText] = useState(false)
    const [resourcePickerOpen, setResourcePickerOpen] = useState(false)
    const [extractResourceMetadata, setExtractResourceMetadata] = useState(false)
    const extractResource = useLorebookExtraction()
    const editorRef = useRef<HTMLDivElement>(null)
    const nameRef = useRef<HTMLInputElement>(null)
    const [tab, setTab] = useState<StudioTab>('entries')
    // Below the two-column width the list and the editor take turns on screen.
    const [narrowPane, setNarrowPane] = useState<'list' | 'editor'>('list')
    const [entrySections, setEntrySections] = useState<EntrySections>({ options: false, experts: false })
    const [focusPlace, setFocusPlace] = useState<{ place: string } | null>(null)
    useEffect(() => {
        if (!focusPlace) return
        const { place } = focusPlace
        if (place === 'name') nameRef.current?.focus()
        else if (place === 'settings') (document.querySelector<HTMLElement>(`#${SCAN_DEPTH_ID}[aria-invalid], #${TOKEN_BUDGET_ID}[aria-invalid]`))?.focus()
        else if (place.startsWith('entry:')) editorRef.current?.focus({ preventScroll: true })
        else if (place.startsWith('text:')) document.getElementById(ENTRY_TEXT_ID)?.focus()
        else if (place === 'usage') document.getElementById(tabId(TAB_ID, 'usage'))?.focus()
    }, [focusPlace])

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
    const reconcileCreation = useCallback((head: Lorebook, sent: Lorebook | null) => {
        // A 409/by-draft lookup proves identity, not which write won. Never
        // merge from a submitted body that may not actually have been saved.
        setCreationBase(sent && sameAuthoredLorebook(sent, head) ? sent : null)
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
    /** A connected app's change went into the saved draft. The form takes it, or shows both when it has unsaved work. */
    const takeSavedChange = async () => {
        if (dirty) return compareLatest()
        if (!api || !draft.id) return
        const scope = capture(), owner = authSession.getSnapshot()
        const current = () => mounted.current && isCurrent(scope) && authSession.isCurrent(owner)
        try {
            const head = readSavedLorebook(await api.getLorebookDraft(draft.id), draft.id)
            if (current()) acceptHead(head)
        } catch { if (current()) setSaveError(t('lorebookStudio.review.loadFailed')) }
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
    const draftBusy = saving || publishing || checkingCreation || importingResources

    const activeTab: StudioTab = tab === 'resources' && !resourceFeaturesEnabled ? 'entries' : tab
    const entryIssues = useMemo(() => issues.filter((issue) => issue.entryId === selectedId), [issues, selectedId])
    const flaggedEntries = useMemo(() => issues.flatMap((issue) => issue.entryId ? [issue.entryId] : []), [issues])
    const hasIssue = (code: string) => issues.some((issue) => issue.code === code)
    const invalidResource = resourceFeaturesEnabled ? findInvalidLorebookResource(resources) : null
    // Attachments decide where a book is active: with none, no chat reads it.
    const unused = saved && draft.attachments.length === 0

    /** Leads to where a notice is settled: its entry, with the row it is in open, the name or one of the tabs. */
    const goToPlace = (place: string) => {
        if (place.startsWith('entry:')) {
            const entryId = place.slice('entry:'.length)
            const entry = visibleDraft.entries.find((candidate) => candidate.id === entryId)
            if (entry) {
                const open = issues.filter((issue) => issue.entryId === entryId)
                    .reduce<Partial<EntrySections>>((all, issue) => ({ ...all, ...sectionsForIssue(issue, entry) }), {})
                setEntrySections((current) => ({ ...current, ...open }))
            }
            selectEntry(entryId)
        } else if (place !== 'name') {
            setTab(place as StudioTab)
            if (place === 'entries') setNarrowPane('list')
        }
        setFocusPlace({ place })
    }
    /** The next place that has a notice, after the one the author is on. */
    const goToNextIssue = () => {
        const places = [...new Set(issues.map(issuePlace))]
        if (!places.length) return
        const here = document.activeElement === nameRef.current ? 'name'
            : activeTab === 'entries' ? (selectedId ? `entry:${selectedId}` : 'entries') : activeTab
        goToPlace(places[(places.indexOf(here) + 1) % places.length])
    }

    const tabMark = (label: string) => (
        <>
            <Icon icon={AlertTriangle} size={13} className="text-amber-500" />
            <span className="sr-only">{` ${label}`}</span>
        </>
    )
    // The leading space keeps the tab's accessible name in words: "Entries 3".
    const tabCount = (count: number) => <span className="font-mono text-caption text-parchment-400">{` ${count}`}</span>
    const tabOptions: TabOption<StudioTab>[] = [
        { value: 'entries', label: t('loreStudio.tabs.entries'), trailing: tabCount(draft.entries.length) },
        {
            value: 'usage',
            label: t('loreStudio.tabs.usage'),
            trailing: unused ? tabMark(t('loreStudio.tabs.unused')) : draft.attachments.length ? tabCount(draft.attachments.length) : undefined,
        },
        ...(resourceFeaturesEnabled ? [{
            value: 'resources' as const,
            label: t('loreStudio.tabs.resources'),
            trailing: invalidResource ? tabMark(t('loreStudio.tabs.needsFix')) : resourceStats.total ? tabCount(resourceStats.total) : undefined,
        }] : []),
        { value: 'test', label: t('loreStudio.tabs.test') },
        {
            value: 'settings',
            label: t('loreStudio.tabs.settings'),
            trailing: hasIssue('scan_depth_invalid') || hasIssue('token_budget_invalid') ? tabMark(t('loreStudio.tabs.needsFix')) : undefined,
        },
    ]

    const patchDraft = (changes: Partial<Lorebook>) => {
        editDraft((current) => ({ ...current, ...changes }))
    }

    const patchSettings = (changes: Partial<Lorebook['settings']>) => editDraft((current) => changeSettings(current, changes))

    const updateResources = (nextResources: ReturnType<typeof lorebookResourcesFromMetadata>) => {
        editDraft((current) => ({
            ...current,
            metadata: withLorebookResources(current.metadata, nextResources),
        }))
    }

    // The editor sits beside the list, so picking an entry leaves the page where it is. Only when the top of
    // the editor is above the screen (a long entry scrolled down, or the list on a narrow screen) is it brought back.
    const revealEditor = () => {
        if (typeof window === 'undefined') return
        requestAnimationFrame(() => {
            const pane = editorRef.current
            if (pane && pane.getBoundingClientRect().top < 0) pane.scrollIntoView?.({ behavior: scrollBehavior(), block: 'start' })
        })
    }

    const selectEntry = (entryId: string) => {
        setSelectedId(entryId)
        setTab('entries')
        setNarrowPane('editor')
        revealEditor()
    }

    const addEntry = () => {
        editDraft((current) => {
            const entry = newEntry(current.id, nextOrder(current))
            setSelectedId(entry.id)
            return addEntries(current, [entry])
        })
        setNarrowPane('editor')
        revealEditor()
    }

    /** The entries a pasted text was split into, added at the end of the book; the first one opens. */
    const addEntriesFromText = (items: readonly TextEntry[]) => {
        setFromText(false)
        if (blockedByArchive() || items.length === 0) return
        const ids = items.map(() => generateUUID())
        editDraft((current) => addEntries(current, items.map((item, index) => ({
            ...newEntry(current.id, nextOrder(current, index), ids[index]),
            title: item.title,
            content: item.content,
            keys: item.keys,
        }))))
        setSelectedId(ids[0])
        setNarrowPane('editor')
        revealEditor()
        setNotice(t('loreStudio.fromText.added', { count: items.length }))
    }

    /** A copy of an entry right after it, with its own id, that opens in the editor. */
    const duplicateEntry = (entryId: string) => {
        if (blockedByArchive()) return
        const id = generateUUID()
        editDraft((current) => {
            const index = current.entries.findIndex((entry) => entry.id === entryId)
            if (index < 0) return current
            const source = current.entries[index]
            const copy: LorebookEntry = {
                ...source,
                id,
                title: source.title.trim() ? t('loreStudio.editor.copyTitle', { title: source.title }) : source.title,
                keys: [...source.keys],
                secondaryKeys: [...source.secondaryKeys],
            }
            delete copy.createdAt
            delete copy.updatedAt
            const entries = [...current.entries.slice(0, index + 1), copy, ...current.entries.slice(index + 1)]
            return defaultIds(current).includes(entryId)
                ? inherit({ ...current, entries }, [...defaultIds(current), id])
                : { ...current, entries }
        })
        setSelectedId(id)
        setNarrowPane('editor')
        revealEditor()
    }

    const setEntriesEnabled = (entryIds: readonly string[], enabled: boolean) => {
        if (blockedByArchive()) return
        const chosen = new Set(entryIds)
        if (!draft.entries.some((entry) => chosen.has(entry.id) && entry.enabled !== enabled)) return
        editDraft((current) => ({
            ...current,
            entries: current.entries.map((entry) => (chosen.has(entry.id) ? { ...entry, enabled } : entry)),
        }))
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

    const deleteEntries = (entryIds: readonly string[]) => {
        if (blockedByArchive()) return
        const gone = new Set(entryIds)
        setChipInputs(previous => {
            const next = { ...previous }
            for (const entryId of gone) {
                delete next[`keys:${entryId}`]
                delete next[`secondaryKeys:${entryId}`]
            }
            return next
        })
        editDraft((current) => {
            const next = removeEntries(current, gone)
            if (selectedId && gone.has(selectedId)) {
                setSelectedId(next.entries[0]?.id)
                setNarrowPane('list')
            }
            return next
        })
    }

    /** Opens an entry from the copilot. On a phone its panel covers the page, so it gives way before the focus moves. */
    const showEntry = (entryId: string, { focus = false } = {}) => {
        if (focus) flushSync(closeLayers)
        selectEntry(entryId)
        if (focus) setFocusPlace({ place: `text:${entryId}` })
    }
    const readProposals = useCallback(async (conversationId: number) => {
        const owner = authSession.getSnapshot()
        const found = await api?.listLorebookProposals(conversationId)
        if (!found || !authSession.isCurrent(owner)) throw new Error('There is nobody to read the proposals for.')
        return found
    }, [api])
    const copilot = useLoreCopilot({
        draft, edit: editDraft, remove: deleteEntries, show: showEntry, readProposals, readOnly, workspaceId,
        isAuthenticated, onAuthRequired: openLoginModal, onNotice: setNotice,
    })
    const fromReview = (go: () => void) => {
        flushSync(closeLayers)
        go()
    }
    const copilotChat = useLoreCopilotChat(copilot, {
        dirty,
        selected: activeTab === 'entries' ? selectedEntry : undefined,
        book: visibleDraft,
        issues,
        actions: readOnly ? null : {
            open: (issue) => fromReview(() => goToPlace(issuePlace(issue))),
            openText: (entry) => showEntry(entry.id, { focus: true }),
            change: (entry, fields) => updateEntry({ ...entry, ...fields }),
            attach: () => fromReview(() => goToPlace('usage')),
            propose: copilot.propose,
            shorten: copilot.shorten,
        },
    })
    // A conversation the author came with is opened by the chat itself.
    const [handedOver] = useState(() => takeAssistantConversation(currentHash) !== null)
    const restoreCopilot = useEffectEvent(() => copilot.restore(handedOver ? null : initial.conversationId, initial.copilot))
    useEffect(() => restoreCopilot(), [])
    const { conversationId, memory: { turns: copilotTurns, log: copilotLog, sources: copilotSources } } = copilot
    useLayoutEffect(() => {
        checkPoint.current = { key: draftKey, version: draftVersion, draft, base, dirty, pendingCreate: pendingCreate.current,
            submitted: submitted.current, conversationId, chipInputs, selectedId, copilot: { turns: copilotTurns, log: copilotLog, sources: copilotSources } }
        if (!draft.id || dirty) setStorageError(Boolean(storageScope && !saveLorebookDraft(storageScope, checkPoint.current)))
        else {
            finishLorebookDraft(storageScope, draftKey)
            setStorageError(false)
        }
    }, [storageScope, draftKey, draftVersion, draft, base, dirty, chipInputs, selectedId, conversationId, copilotTurns, copilotLog, copilotSources])

    const requestEntryDelete = (entryId: string) => {
        if (blockedByArchive()) return
        const entry = draft.entries.find((candidate) => candidate.id === entryId)
        if (!entry) return
        if (isBlankEntry(entry)) {
            deleteEntries([entryId])
            return
        }
        setPendingDeleteId(entryId)
    }

    /** Several entries at once: blank ones go without asking, like one blank entry does. */
    const requestEntriesDelete = (entryIds: string[]) => {
        if (blockedByArchive() || entryIds.length === 0) return
        const chosen = draft.entries.filter((entry) => entryIds.includes(entry.id))
        if (chosen.every(isBlankEntry)) {
            deleteEntries(entryIds)
            return
        }
        setPendingDeleteIds(entryIds)
    }

    const saveLorebook = async () => {
        if (saving || publishing || checkingCreation || importingResources || candidate) return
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
            const savedLorebook = readSavedLorebook(raw, draft.id || undefined)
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
                let latest = savedLorebook
                for (const resource of embeddedLorebookResourcesFromMetadata(savedLorebook.metadata)) {
                    if (resource.extractionStatus === 'completed' && !resource.metadataOutdated) continue
                    const result = await extractResource(resource, undefined, savedLorebook.id, workspaceId)
                    if (!mounted.current || !authSession.isCurrent(owner) || !isCurrent(scope)) return
                    const completed = applyLorebookExtraction(resource, result)
                    const nextResources = embeddedLorebookResourcesFromMetadata(latest.metadata).map((item) => item.id === resource.id ? completed : item)
                    latest = { ...latest, metadata: withLorebookResources(latest.metadata, nextResources) }
                    publishLorebook(latest, scope)
                    if (generation.current !== savedGeneration) { stageHead(latest); return }
                    setBase(latest)
                    setDraft(latest)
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
        if (!api || !draft.id || !base.writeStamp || saving || publishing || checkingCreation || importingResources) return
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

    const nameInvalid = hasIssue('name_size') || Boolean(saveError && !draft.name.trim())
    const copilotOpen = column.side?.open === true
    const callouts = [
        showArchivedNotice && saveError !== t(ARCHIVED_WORKSPACE_MESSAGE_KEY) && (
            <Callout key="archived" tone="warning" role="status" icon={<Icon icon={Archive} size={16} />} data-testid="lorebook-archived-notice">
                {t(ARCHIVED_WORKSPACE_MESSAGE_KEY)}
            </Callout>
        ),
        saveError && <Callout key="error" tone="danger" role="alert">{saveError}</Callout>,
        storageError && <Callout key="storage" tone="warning">{t('lorePlan.storage')}</Callout>,
        initial.dirty && draft.id && dirty && <Callout key="recovered" tone="info">{t('lorePlan.recovered')}</Callout>,
        candidate && !compare && <Callout key="kept" tone="warning">{t('lorebookStudio.review.keptDraft')}</Callout>,
        serverDraft && !staleDraft && <Callout key="pending" tone="info" role="status">{t('lorebookStudio.drafts.pending')}</Callout>,
        staleDraft && (
            <Callout key="stale" tone="warning" role="status" data-testid="lorebook-stale-draft" action={
                <Button size="sm" variant="secondary" disabled={draftBusy || readOnly || Boolean(candidate)} onClick={() => void updateStaleDraft()}>
                    {t('lorebookStudio.drafts.update')}
                </Button>
            }>
                {t('lorebookStudio.drafts.stale')}
            </Callout>
        ),
        draft.id && <WaitingChange key="app" subject="lorebook" id={draft.id} workspaceId={workspaceId} readOnly={readOnly} onSaved={() => void takeSavedChange()} />,
    ].filter(Boolean)

    return (
        <section aria-label={t('lorebookStudio.shell.header.eyebrow')} className="flex min-w-0 flex-1 flex-col bg-ink-800 font-ui text-parchment-50 lg:min-h-0">
            <WorkspaceBar
                backText={t('loreStudio.bar.back')}
                backLabel={t('loreStudio.bar.backLabel')}
                onBack={() => setPage('gallery-lorebooks')}
                title={
                    // The book's name is written where it shows: a text box that reads as the title until it is pointed at.
                    <input
                        ref={nameRef}
                        required
                        aria-label={t('loreStudio.settings.name')}
                        aria-invalid={nameInvalid || undefined}
                        title={nameInvalid ? t(hasIssue('name_size') ? 'lorebookStudio.issues.message.name_size' : 'lorebookStudio.issues.message.name_required') : undefined}
                        disabled={readOnly}
                        value={draft.name}
                        onChange={(event) => patchDraft({ name: event.target.value })}
                        placeholder={t('lorebookStudio.shell.header.untitled')}
                        className="field-sizing-content min-w-32 max-w-full rounded-md border border-transparent bg-transparent px-1.5 text-parchment-50 transition-colors placeholder:text-parchment-400 enabled:hover:border-line focus-visible:border-ember-500 focus-visible:shadow-input-focus focus-visible:outline-none aria-invalid:border-blood-500/60"
                    />
                }
                status={<>
                    <Badge tone={saved && !dirty ? 'live' : 'neutral'}>{t(saved && !dirty ? 'loreStudio.bar.saved' : 'loreStudio.bar.draft')}</Badge>
                    {issues.length === 0 ? (
                        <Badge tone="live" icon={<Icon icon={CheckCircle2} size={12} />}>{t('lorebookStudio.issues.empty')}</Badge>
                    ) : (
                        <button type="button" onClick={goToNextIssue} title={t('loreStudio.issues.next')}
                            className="cursor-pointer rounded-full transition-opacity hover:opacity-85">
                            <Badge tone={errorCount > 0 ? 'danger' : 'warning'} icon={<Icon icon={AlertTriangle} size={12} />}>
                                {t('lorebookStudio.shell.summary.issues', { count: issues.length })}
                            </Badge>
                        </button>
                    )}
                </>}
                actions={<>
                    <div ref={setAssistantHost} className="contents" />
                    <Button size="sm" className="min-h-11" variant={serverDraft ? 'secondary' : 'primary'} iconLeft={<Icon icon={Save} size={16} />} onClick={saveLorebook}
                        disabled={draftBusy || readOnly || Boolean(candidate) || Boolean(draft.id && (!base.writeStamp || base.isDraft === undefined))}>
                        {saving
                            ? extractResourceMetadata && pendingExtractionCount > 0
                                ? t('lorebookStudio.resources.savingButton', { count: pendingExtractionCount })
                                : t('common.saving')
                            : draft.id ? t('lorebookStudio.drafts.save') : t('common.save')}
                    </Button>
                    {serverDraft && (
                        <Button size="sm" className="min-h-11" variant="primary" iconLeft={<Icon icon={Upload} size={16} />} onClick={() => void publishDraft()}
                            disabled={draftBusy || readOnly || dirty || staleDraft || Boolean(candidate)}
                            title={dirty ? t('lorebookStudio.drafts.saveFirst') : undefined}>
                            {publishing ? t('lorebookStudio.drafts.publishing') : t('lorebookStudio.drafts.publish')}
                        </Button>
                    )}
                    {/* What the bar keeps one click away: the actions that are not used every time. */}
                    <WorkspaceMenu label={t('loreStudio.bar.more')} options={[
                        ...(draft.id || candidate ? [{
                            type: 'custom' as const, icon: <Icon icon={GitCompare} size={15} />, label: t('lorebookStudio.review.compare'),
                            disabled: saving || publishing, onClick: () => void compareLatest(),
                        }] : []),
                        ...(serverDraft ? [{
                            type: 'custom' as const, icon: <Icon icon={RotateCcw} size={15} />, label: t('lorebookStudio.drafts.discard'), danger: true,
                            disabled: draftBusy || readOnly, onClick: () => setConfirmDiscard(true),
                        }] : []),
                    ]} />
                </>}
            />

            {callouts.length > 0 && <div className="flex shrink-0 flex-col gap-2 px-2 pt-3 empty:hidden sm:px-6 lg:px-8">{callouts}</div>}
            {staleConflict && <Modal open size="xl" title={t('lorebookStudio.drafts.conflictTitle')} onClose={() => setStaleConflict(null)}
                footer={<><Button variant="secondary" disabled={draftBusy} onClick={() => setConfirmDiscard(true)}>{t('lorebookStudio.drafts.discard')}</Button>
                    <Button disabled={draftBusy} onClick={() => void updateStaleDraft(true)}>{t('lorebookStudio.drafts.keepMine')}</Button></>}>
                <p className="mb-4">{t('lorebookStudio.drafts.conflictHelp')}</p>
                <TwoCopies mine={draft} theirs={staleConflict}
                    titles={{ before: t('lorebookStudio.drafts.yours'), after: t('lorebookStudio.drafts.publishedVersion') }} />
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
            {candidate && <Modal open={compare} size="xl" title={t('lorebookStudio.review.compare')} onClose={closeCompare}
                footer={<><Button variant="secondary" onClick={() => { acceptHead(candidate); publishLorebook(candidate, capture()) }}>
                    {t('lorebookStudio.review.useLatest')}</Button>
                    {dirty && mergedDraft && <Button onClick={() => {
                        acceptHead(candidate, true); editDraft(() => mergedDraft); publishLorebook(candidate, capture())
                    }}>{t('lorebookStudio.review.merge')}</Button>}</>}>
                <p className="mb-4">{t('lorebookStudio.review.compareHelp')}</p>
                <TwoCopies mine={draft} theirs={candidate}
                    titles={{ before: t('lorebookStudio.review.local'), after: t('lorebookStudio.review.saved') }} />
            </Modal>}

            <p className="shrink-0 px-2 pt-3 font-ui text-label text-parchment-200 sm:px-6 lg:px-8">{t('lorebookStudio.shell.header.subtitle')}</p>
            <Tabs
                idBase={TAB_ID}
                aria-label={t('loreStudio.tabs.label')}
                options={tabOptions}
                value={activeTab}
                onChange={setTab}
                size="sm"
                className="mt-1 shrink-0 overflow-x-auto overflow-y-hidden px-2 sm:px-4 lg:px-6"
            />

            <div className={cx('grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]', copilotOpen && 'xl:grid-cols-[minmax(0,1fr)_400px]')}>
                <div className="flex min-w-0 flex-col lg:min-h-0">
                    <TabPanel value="entries" idBase={TAB_ID} active={activeTab}
                        className={cx('grid min-w-0 flex-1 lg:min-h-0 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]',
                            copilotOpen && 'xl:grid-cols-[16.5rem_minmax(0,1fr)]')}>
                        <div className={cx('flex min-w-0 flex-col border-line lg:min-h-0 lg:border-r', narrowPane === 'editor' && 'max-lg:hidden')}>
                            <LoreEntryTable
                                className="lg:min-h-0 lg:flex-1"
                                flagged={flaggedEntries}
                                entries={draft.entries}
                                selectedId={selectedId}
                                onSelect={(entry) => selectEntry(entry.id)}
                                onAdd={addEntry}
                                onAddFromText={() => setFromText(true)}
                                onAskCopilot={() => {
                                    copilot.openPanel()
                                    copilot.propose()
                                }}
                                onFromCard={copilot.startFromCard}
                                onSetEnabled={setEntriesEnabled}
                                onDeleteMany={requestEntriesDelete}
                                readOnly={readOnly}
                            />
                        </div>
                        <div
                            ref={editorRef}
                            tabIndex={-1}
                            className={cx('min-w-0 scroll-mt-4 px-4 pb-8 pt-4 sm:px-6 lg:min-h-0 lg:overflow-y-auto', narrowPane === 'list' && 'max-lg:hidden')}
                        >
                            <Button size="sm" variant="ghost" className="mb-3 lg:hidden" iconLeft={<Icon icon={ArrowLeft} size={15} />} onClick={() => setNarrowPane('list')}>
                                {t('loreStudio.list.back')}
                            </Button>
                            <LoreEntryEditor
                                key={selectedEntry?.id}
                                entry={selectedEntry}
                                readOnly={readOnly}
                                test={{ book: visibleDraft, workspaceId }}
                                issues={entryIssues}
                                sections={entrySections}
                                onSections={setEntrySections}
                                triggerInput={selectedEntry && {
                                    keys: chipInputs[`keys:${selectedEntry.id}`] ?? '',
                                    secondaryKeys: chipInputs[`secondaryKeys:${selectedEntry.id}`] ?? '',
                                    change: (field, value) => changeChip(`${field}:${selectedEntry.id}`, value),
                                }}
                                inherited={Boolean(selectedEntry && defaultIds(draft).includes(selectedEntry.id))}
                                onInherit={checked => selectedEntry && editDraft(current => inherit(current,
                                    checked ? [...defaultIds(current), selectedEntry.id] : defaultIds(current).filter(id => id !== selectedEntry.id)))}
                                onChange={updateEntry}
                                onDuplicate={duplicateEntry}
                                onDelete={requestEntryDelete}
                                copilot={selectedEntry && copilot.text(selectedEntry)}
                                textId={ENTRY_TEXT_ID}
                            />
                        </div>
                    </TabPanel>

                    <TabPanel value="usage" idBase={TAB_ID} active={activeTab} className={TAB_BODY}>
                        <div className={cx('max-w-3xl', TAB_PANEL)}>
                <LorebookAttachPanel lorebook={draft} workspaceId={workspaceId} dirty={dirty}
                    onChange={attachments => {
                        setDraft(current => ({ ...current, attachments }))
                        setBase(current => ({ ...current, attachments }))
                        publishLorebook({ ...base, attachments }, capture())
                    }} readOnly={readOnly} />
                        </div>
                    </TabPanel>

            {resourceFeaturesEnabled && (
                <TabPanel value="resources" idBase={TAB_ID} active={activeTab} className={TAB_BODY}>
                    <div className="flex max-w-3xl flex-col gap-4">
                    {invalidResource && (
                        <Callout tone="danger" role="alert">
                            {t(`lorebookStudio.resources.errors.${invalidResource.type}`, {
                                name: invalidResource.type === 'total' ? '' : invalidResource.resource.fileName,
                                count: invalidResource.type === 'total' ? LOREBOOK_RESOURCES_MAX_TOTAL_CHARS : LOREBOOK_RESOURCE_MAX_CHARS,
                            })}
                        </Callout>
                    )}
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
                    </div>
                </TabPanel>
            )}

                    <TabPanel value="test" idBase={TAB_ID} active={activeTab} className={TAB_BODY}>
                        <div className={cx('max-w-3xl', TAB_PANEL)}>
                <ActivationPreviewPanel onEntry={selectEntry} onExamples={readOnly ? undefined : examples => patchDraft({ metadata: { ...draft.metadata, examples } })}
                    onEvidence={readOnly ? undefined : text => setEvidence({ text })} lorebook={visibleDraft} unchanged={saved && !dirty} workspaceId={workspaceId} />
                        </div>
                    </TabPanel>

                    <TabPanel value="settings" idBase={TAB_ID} active={activeTab} className={TAB_BODY}>
                        <div className="max-w-3xl">
                            <h3 className="font-display text-h3 font-semibold text-parchment-50">{t('loreStudio.settings.title')}</h3>
                            <p className="mt-1.5 font-ui text-body text-parchment-200">{t('loreStudio.settings.intro')}</p>
                            <ReadOnlyFieldset disabled={readOnly} className="mt-5 flex flex-col gap-4">
                                <Field label={t('lorebookStudio.shell.fields.description.label')}>
                                    <Textarea
                                        rows={3}
                                        value={draft.description ?? ''}
                                        onChange={(event) => patchDraft({ description: event.target.value })}
                                        placeholder={t('lorebookStudio.shell.fields.description.placeholder')}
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
                            </ReadOnlyFieldset>
                            <ReadOnlyFieldset disabled={readOnly} className="mt-6 divide-y divide-line-faint border-y border-line-faint">
                                <SettingRow label={t('lorebookStudio.shell.toggles.enabled.label')} description={t('lorebookStudio.shell.toggles.enabled.description')}>
                                    <Switch checked={draft.enabled} onChange={(enabled) => patchDraft({ enabled })} aria-label={t('lorebookStudio.shell.toggles.enabled.label')} />
                                </SettingRow>
                                <SettingRow label={t('loreStudio.settings.tokenBudget')} term={t('loreStudio.settings.terms.tokenBudget')} htmlFor={TOKEN_BUDGET_ID}
                                    error={hasIssue('token_budget_invalid') ? t('lorebookStudio.issues.message.token_budget_invalid') : undefined}>
                                    <Input id={TOKEN_BUDGET_ID} controlSize="sm" type="number" min={1} max={2_147_483_647} className="w-28"
                                        aria-invalid={hasIssue('token_budget_invalid') || undefined}
                                        value={draft.settings.tokenBudget} onChange={(event) => patchSettings({ tokenBudget: Number(event.target.value) })} />
                                </SettingRow>
                                <SettingRow label={t('loreStudio.settings.recursive')} term={t('loreStudio.settings.terms.recursive')}>
                                    <Switch checked={draft.settings.recursiveScanning} onChange={(recursiveScanning) => patchSettings({ recursiveScanning })}
                                        aria-label={t('loreStudio.settings.recursive')} />
                                </SettingRow>
                                <SettingRow label={t('loreStudio.settings.scanDepth')} term={t('loreStudio.settings.terms.scanDepth')} htmlFor={SCAN_DEPTH_ID}
                                    error={hasIssue('scan_depth_invalid') ? t('lorebookStudio.issues.message.scan_depth_invalid') : undefined}>
                                    <Input id={SCAN_DEPTH_ID} controlSize="sm" type="number" min={1} max={2_147_483_647} className="w-28"
                                        aria-invalid={hasIssue('scan_depth_invalid') || undefined}
                                        value={draft.settings.scanDepth} onChange={(event) => patchSettings({ scanDepth: Number(event.target.value) })} />
                                </SettingRow>
                                <SettingRow label={t('loreStudio.settings.wholeWords')} term={t('loreStudio.settings.terms.wholeWords')}>
                                    <Switch checked={draft.settings.matchWholeWords} onChange={(matchWholeWords) => patchSettings({ matchWholeWords })}
                                        aria-label={t('loreStudio.settings.wholeWords')} />
                                </SettingRow>
                                <SettingRow label={t('loreStudio.settings.caseSensitive')} term={t('loreStudio.settings.terms.caseSensitive')}>
                                    <Switch checked={draft.settings.caseSensitive} onChange={(caseSensitive) => patchSettings({ caseSensitive })}
                                        aria-label={t('loreStudio.settings.caseSensitive')} />
                                </SettingRow>
                            </ReadOnlyFieldset>
                        </div>
                    </TabPanel>
                </div>
                {copilotOpen && column.side && <CopilotColumn onHost={column.side.onHost} onActionsHost={column.side.onActionsHost} />}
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
                    if (entryId) deleteEntries([entryId])
                }}
                onCancel={() => setPendingDeleteId(null)}
            />
            <ConfirmDialog
                visible={pendingDeleteIds !== null}
                title={t('loreStudio.list.removeTitle')}
                message={t(saved ? 'loreStudio.list.removeSaved' : 'loreStudio.list.removeUnsaved', { count: pendingDeleteIds?.length ?? 0 })}
                confirmLabel={t('common.delete')}
                cancelLabel={t('lorebookStudio.shell.delete.keep')}
                variant="danger"
                onConfirm={() => {
                    const entryIds = pendingDeleteIds
                    setPendingDeleteIds(null)
                    if (entryIds) deleteEntries(entryIds)
                }}
                onCancel={() => setPendingDeleteIds(null)}
            />
            {fromText && <EntriesFromTextDialog onClose={() => setFromText(false)} onAdd={addEntriesFromText} />}
            <Toast
                open={Boolean(notice)}
                tone="success"
                title={notice ?? ''}
                autoCloseMs={3200}
                onClose={() => setNotice(null)}
            />
            <AssistantChatbot
                launcherHost={assistantHost}
                {...column.panel({ fresh: !draft.id })}
                evidence={evidence}
                adapter={lorebookAssistantAdapter}
                binding={{
                    targetId: draft.id || null,
                    title: draft.name.trim() || t('lorebookStudio.shell.header.untitled'),
                    current: draft, propose: true, sources: copilot.sources.references, draftKey, draftVersion,
                }}
                copilot={copilotChat}
                canContinueConversation={id => Boolean(draft.id) || !chatOwnsAnotherDraft(storageScope, id, draftKey)}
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
        </section>
    )
}

/** The copilot's column: one row with its name and, at the end, its own buttons; then the copilot. */
function CopilotColumn({ onHost, onActionsHost }: Omit<CreatorSideColumn, 'open'>) {
    const { t } = useTranslation()
    return (
        <aside aria-label={t('creatorAids.side.assistant')} className="flex min-w-0 flex-col border-line max-xl:border-t xl:min-h-0 xl:border-l">
            <div className="flex shrink-0 items-center gap-2 border-b border-line-faint pr-1.5 pl-4 pt-1">
                <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 py-2.5 font-ui text-label font-semibold text-arcane-300">
                    <Icon icon={Sparkles} size={14} />{t('creatorAids.side.assistant')}
                </span>
                <div ref={onActionsHost} className="flex shrink-0 items-center" />
            </div>
            <div ref={onHost} className="flex min-h-0 flex-1 flex-col" />
        </aside>
    )
}

/** Two copies of the same book, by the fields where they differ. */
function TwoCopies({ mine, theirs, titles }: { mine: Lorebook; theirs: Lorebook; titles: { before: string; after: string } }) {
    const { t } = useTranslation()
    const changes = lorebookChanges(mine, theirs)
    if (!changes.length) return <p className="text-parchment-300">{t('copilot.changes.none')}</p>
    return <LorebookChangeList changes={changes} titles={titles} />
}

/** One setting of the book: what it does on the left, with its usual name under it, and the control on the right. */
function SettingRow({ label, term, description, htmlFor, error, children }: {
    label: string; term?: string; description?: string; htmlFor?: string; error?: string; children: ReactNode
}) {
    return (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1 py-3">
            <div className="font-ui text-body text-parchment-100">
                {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : label}
                {term && <span className="mt-0.5 block font-mono text-meta text-parchment-400">{term}</span>}
                {description && <span className="mt-0.5 block font-ui text-caption text-parchment-300">{description}</span>}
            </div>
            <div>{children}</div>
            {error && <p className="col-span-2 font-ui text-caption text-blood-300">{error}</p>}
        </div>
    )
}
