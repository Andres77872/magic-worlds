import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, ArrowLeft, BookOpen, Library, Save, Search, Settings2, Tags } from 'lucide-react'
import { useAuth, useData, useNavigation } from '@/app/hooks'
import { useWorkspace, type WorkspaceScopeCapture } from '@/app/hooks/useWorkspace'
import { authSession } from '@/infrastructure/api/authSession'
import { organizationWorkspaceId, useScopedApi } from '@/shared/hooks/useScopedApi'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY, useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { useLorebookExtraction } from '../hooks/useLorebookExtraction'
import { applyLorebookExtraction } from '../lorebookExtractionSession'
import { makeRequestId } from '@/utils/uuid'
import type { Lorebook, LorebookEntry } from '@/shared'
import { isLorebookResourcesFeatureEnabled } from '@/shared/featureFlags'
import { ConfirmDialog } from '@/ui/components'
import { Badge, Button, Callout, Field, Icon, IconTile, Input, PageHeader, SwitchRow, Textarea, Toast } from '@/ui/primitives'
import { TriggersField } from '@/features/creation/common/components'
import { ReadOnlyFieldset } from '@/features/creation/common/components/ReadOnlyFieldset'
import { AssistantChatbot } from '@/features/creation/common/components/assistant/AssistantChatbot'
import { lorebookAssistantAdapter } from '../lorebookAssistantAdapter'
import {
    blankEntryDraft,
    blankLorebookDraft,
    entryToApiPayload,
    lorebookToApiPayload,
    normalizeLorebook,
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
    LOREBOOK_RESOURCE_MAX_RESOURCES,
    LOREBOOK_RESOURCE_MAX_TRIGGERS,
    embeddedLorebookResourcesFromMetadata,
    findInvalidLorebookResource,
    lorebookResourceStats,
    lorebookResourcesFromMetadata,
    sharedLorebookResourcesFromMetadata,
    withoutLorebookResourceMetadata,
    withLorebookResources,
} from '../lorebookResources'

function makeId(prefix: string): string {
    return makeRequestId(prefix)
}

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

function newEntry(lorebookId: string, order: number): LorebookEntry {
    const draft = blankEntryDraft(order)
    return {
        ...draft,
        id: makeId('draft-entry'),
        lorebookId,
    }
}

function upsertLorebook(list: Lorebook[], next: Lorebook): Lorebook[] {
    const index = list.findIndex((item) => item.id === next.id)
    if (index < 0) return [next, ...list]
    return list.map((item) => (item.id === next.id ? next : item))
}

export function LorebookStudio() {
    useFeatureFlags()
    const { t } = useTranslation()
    const { setPage } = useNavigation()
    const { isAuthenticated, openLoginModal } = useAuth()
    const { editingLorebook, setEditingLorebook, lorebooks, setLorebooks } = useData()
    const { selectedWorkspaceId, workspaceEpoch, capture, isCurrent } = useWorkspace()
    // Workspace R1: the book's own workspace, captured when the studio opens (a new
    // book belongs to the workspace committed then). Every read/write of this
    // studio — save, entries, resources, attachments, extraction, preview and the
    // assistant — targets it, even if the user switches away meanwhile.
    const [workspaceId, setWorkspaceId] = useState(() => organizationWorkspaceId(editingLorebook) ?? selectedWorkspaceId)
    if (workspaceId === null && selectedWorkspaceId !== null) setWorkspaceId(selectedWorkspaceId)
    const api = useScopedApi(workspaceId)
    // An archived workspace is read-only until restored: the book, its entries and the
    // activation preview stay readable; every write below is disabled (document 08).
    const readOnly = useWorkspaceReadOnly(workspaceId)
    // The app shell's archived banner covers the selected workspace; a book from
    // another (archived) workspace says so here instead.
    const showArchivedNotice = readOnly && workspaceId !== selectedWorkspaceId
    const [draft, setDraft] = useState<Lorebook>(() => editingLorebook ?? newLorebook())
    const [selectedId, setSelectedId] = useState<string | undefined>(() => (editingLorebook?.entries ?? [])[0]?.id)
    const [saving, setSaving] = useState(false)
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

    const patchDraft = (changes: Partial<Lorebook>) => {
        setDraft((current) => ({ ...current, ...changes }))
    }

    const patchSettings = (changes: Partial<Lorebook['settings']>) => {
        setDraft((current) => ({ ...current, settings: { ...current.settings, ...changes } }))
    }

    const updateResources = (nextResources: ReturnType<typeof lorebookResourcesFromMetadata>) => {
        setDraft((current) => ({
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
        setDraft((current) => {
            const entry = newEntry(current.id, current.entries.length * 10)
            setSelectedId(entry.id)
            return { ...current, entries: [...current.entries, entry] }
        })
        focusEditor()
    }

    const updateEntry = (entry: LorebookEntry) => {
        setDraft((current) => ({
            ...current,
            entries: current.entries.map((candidate) => (candidate.id === entry.id ? entry : candidate)),
        }))
    }

    /** Archived workspace: say so instead of writing. */
    const blockedByArchive = () => {
        if (readOnly) setSaveError(t(ARCHIVED_WORKSPACE_MESSAGE_KEY))
        return readOnly
    }

    const deleteEntry = async (entryId: string) => {
        if (blockedByArchive()) return
        const currentId = draft.id
        setDraft((current) => {
            const nextEntries = current.entries.filter((entry) => entry.id !== entryId)
            if (selectedId === entryId) setSelectedId(nextEntries[0]?.id)
            return { ...current, entries: nextEntries }
        })
        if (currentId && !entryId.startsWith('draft-entry-') && api) {
            try {
                await api.deleteLorebookEntry(currentId, entryId)
            } catch (error) {
                console.warn('Failed to delete lorebook entry immediately; next save will reconcile:', error)
            }
        }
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
        if (saving || importingResources) return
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
            const count = invalidResource.type === 'count'
                ? LOREBOOK_RESOURCE_MAX_RESOURCES
                : invalidResource.type === 'triggers'
                  ? LOREBOOK_RESOURCE_MAX_TRIGGERS
                  : LOREBOOK_RESOURCE_MAX_CHARS
            setSaveError(t(`lorebookStudio.resources.errors.${invalidResource.type}`, {
                name: invalidResource.type === 'count' ? '' : invalidResource.resource.fileName,
                count,
            }))
            return
        }
        if (!api) return
        setSaving(true)
        const owner = authSession.getSnapshot()
        const scope = capture()
        let sourceSaved = false
        try {
            const payload = {
                ...lorebookToApiPayload(draft),
                entries: draft.entries.map(entryToApiPayload),
            }
            const raw = draft.id
                ? await api.updateLorebook(draft.id, payload)
                : await api.createLorebook(payload)
            let savedLorebook = normalizeLorebook(raw)
            if (!authSession.isCurrent(owner) || !isCurrent(scope)) return
            setDraft(savedLorebook)
            publishLorebook(savedLorebook, scope)
            setSelectedId((current) => current && savedLorebook.entries.some((entry) => entry.id === current) ? current : savedLorebook.entries[0]?.id)
            sourceSaved = true
            // Persist the ID before inference; partial extraction never turns a saved book into a draft.
            if (extractResourceMetadata) {
                const savedResources = embeddedLorebookResourcesFromMetadata(savedLorebook.metadata)
                for (const resource of savedResources) {
                    if (resource.extractionStatus === 'completed' && !resource.metadataOutdated) continue
                    const result = await extractResource(resource, undefined, savedLorebook.id, workspaceId)
                    if (!authSession.isCurrent(owner) || !isCurrent(scope)) return
                    const completed = applyLorebookExtraction(resource, result)
                    const nextResources = embeddedLorebookResourcesFromMetadata(savedLorebook.metadata).map((item) => item.id === resource.id ? completed : item)
                    savedLorebook = { ...savedLorebook, metadata: withLorebookResources(savedLorebook.metadata, nextResources) }
                    setDraft(savedLorebook)
                    publishLorebook(savedLorebook, scope)
                }
            }
            setExtractResourceMetadata(false)
            setNotice(draft.id ? t('lorebookStudio.shell.notices.updated') : t('lorebookStudio.shell.notices.created'))
        } catch (error) {
            if (!authSession.isCurrent(owner) || !isCurrent(scope)) return
            setSaveError(sourceSaved ? t('lorebookStudio.resources.errors.extractionAfterSave') : error instanceof Error ? error.message : t('lorebookStudio.shell.errors.saveFailed'))
        } finally {
            setSaving(false)
        }
    }

    const applyAssistantLorebook = (lorebook: Lorebook) => {
        const next = normalizeLorebook(lorebook)
        // The assistant edits the book and its entries, never its resources: files
        // imported here and not saved yet stay in the draft for the next save.
        setDraft((current) => ({
            ...next,
            metadata: withLorebookResources(next.metadata, embeddedLorebookResourcesFromMetadata(current.metadata)),
        }))
        publishLorebook(next, capture())
        setSelectedId((current) => current && next.entries.some((entry) => entry.id === current) ? current : next.entries[0]?.id)
        setSaveError(null)
        setNotice(next.id === draft.id ? t('lorebookStudio.shell.notices.updatedByAssistant') : t('lorebookStudio.shell.notices.createdByAssistant'))
    }

    const applyResourceLorebook = (lorebook: Lorebook, scope: WorkspaceScopeCapture | null) => {
        const next = normalizeLorebook(lorebook)
        setDraft(next)
        publishLorebook(next, scope)
        setSaveError(null)
    }

    const detachSharedResource = async (resourceId: string) => {
        if (blockedByArchive()) return
        if (!draft.id || !api) return
        const owner = authSession.getSnapshot()
        const scope = capture()
        setSaving(true)
        setSaveError(null)
        try {
            const updated = normalizeLorebook(await api.detachLorebookResource(draft.id, resourceId))
            if (!authSession.isCurrent(owner) || !isCurrent(scope)) return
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
                        <Button variant="primary" iconLeft={<Icon icon={Save} size={16} />} onClick={saveLorebook} disabled={saving || importingResources || readOnly}>
                            {saving
                                ? extractResourceMetadata && pendingExtractionCount > 0
                                    ? t('lorebookStudio.resources.savingButton', { count: pendingExtractionCount })
                                    : t('common.saving')
                                : t('common.save')}
                        </Button>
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
                                <Input type="number" min={1} value={draft.settings.scanDepth} onChange={(event) => patchSettings({ scanDepth: Number(event.target.value) })} />
                            </Field>
                            <Field label={t('lorebookStudio.shell.fields.tokenBudget.label')}>
                                <Input type="number" min={100} value={draft.settings.tokenBudget} onChange={(event) => patchSettings({ tokenBudget: Number(event.target.value) })} />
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
                            <Badge tone={saved ? 'live' : 'neutral'}>{saved ? t('lorebookStudio.shell.summary.saved') : t('lorebookStudio.shell.summary.draft')}</Badge>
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
                            onAddFromLibrary={saved ? () => setResourcePickerOpen(true) : undefined}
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
                            <LorebookIssueList issues={issues} />
                        </section>
                        <LorebookAttachPanel lorebook={draft} workspaceId={workspaceId} onChange={(attachments) => patchDraft({ attachments })} readOnly={readOnly} />
                    </div>
                    <ActivationPreviewPanel lorebook={visibleDraft} saved={saved} workspaceId={workspaceId} />
                </main>

                <aside ref={editorRef} className="min-w-0 scroll-mt-4 border-t border-parchment-50/10 pt-6 lg:col-start-2 2xl:col-start-auto 2xl:self-start 2xl:border-l 2xl:border-t-0 2xl:pl-6 2xl:pt-0">
                    <ReadOnlyFieldset disabled={readOnly}>
                        <LoreEntryEditor
                            entry={selectedEntry}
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
                adapter={lorebookAssistantAdapter}
                binding={{
                    targetId: draft.id || null,
                    title: draft.name.trim() || t('lorebookStudio.shell.header.untitled'),
                    current: draft,
                }}
                onTarget={applyAssistantLorebook}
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
