import { useContext, useEffect, useState, type ReactNode } from 'react'
import { Archive, ArrowLeft, FileText, Link2, Loader2, Pencil, RefreshCw, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { LorebookResource } from '@/shared'
import { organizationWorkspaceId } from '@/shared/hooks/useScopedApi'
import { WorkspaceContext } from '@/app/providers/workspaceContext'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY, useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { Badge, Button, Callout, Field, Icon, IconButton, IconTile, Input, PageHeader, SwitchRow, Tag, Textarea } from '@/ui/primitives'
import { TriggersField } from '@/features/creation/common/components'
import { ReadOnlyFieldset } from '@/features/creation/common/components/ReadOnlyFieldset'
import { formatApiDateTime } from '@/utils/time'
import {
    LOREBOOK_RESOURCE_MAX_CHARS,
    invalidateLorebookResourceExtraction,
    lorebookResourceCompletedExtraction,
    lorebookResourceFileTypeFromName,
} from '../../lorebookResources'
import {
    MarkdownImportError,
    deriveMarkdownResourceIdentity,
    importMarkdownFromUrl,
} from '../../markdownImport'
import { ResourceContentView, type ContentView } from './ResourceContentView'
import { ResourceExtractionMetadata } from './ResourceExtractionMetadata'
import { ModelPicker } from '@/features/llmProfiles/ModelPicker'
import { Stat } from './Stat'
import { resourceStatusKey, statusTone } from './resourceStatus'
import { useResourceMetadataTask } from './useResourceMetadataTask'

interface ResourceDetailViewProps {
    /** The stored resource (a fresh draft when creating). */
    resource: LorebookResource
    /** True while creating a brand-new resource (`?resource=new`). */
    isCreate: boolean
    /** Cold deep-link hydration in flight. */
    loading: boolean
    saving: boolean
    /** Persist the resource; resolves true on success so the view can drop to read mode. */
    onSave: (resource: LorebookResource, options?: { extractMetadata?: boolean }) => Promise<boolean>
    onSyncMetadata?: (resource: LorebookResource) => Promise<boolean>
    onDelete: (resource: LorebookResource) => void
    onBack: () => void
    /** Page-level notice / error banners, rendered under the header. */
    banner?: ReactNode
}

const defaultContentView = (resource: LorebookResource): ContentView =>
    resource.fileType === 'md' ? 'markdown' : 'plain'

/**
 * The dedicated, deep-linkable view for a single resource — replaces the old
 * slide-in editor drawer. Reads as a full page (title, status, metadata, rendered
 * content) and flips into an inline editor for the same fields.
 */
export function ResourceDetailView({ resource, isCreate, loading, saving, onSave, onSyncMetadata, onDelete, onBack, banner }: ResourceDetailViewProps) {
    const { t } = useTranslation()
    const metadataTaskActive = useResourceMetadataTask(resource.id)
    const [mode, setMode] = useState<'read' | 'edit'>(isCreate ? 'edit' : 'read')
    const [draft, setDraft] = useState<LorebookResource>(resource)
    const [contentView, setContentView] = useState<ContentView>(() => isCreate ? 'plain' : defaultContentView(resource))
    const [extractMetadata, setExtractMetadata] = useState(false)
    const [urlImportValue, setUrlImportValue] = useState('')
    const [urlImporting, setUrlImporting] = useState(false)
    const [urlImportError, setUrlImportError] = useState<string | null>(null)
    const [urlImportNotice, setUrlImportNotice] = useState<string | null>(null)
    // The resource's own workspace (a new one: the selected workspace) archived: it stays
    // readable, but edit, save, metadata sync and delete are disabled until it is restored.
    const resourceWorkspaceId = organizationWorkspaceId(resource)
    const readOnly = useWorkspaceReadOnly(resourceWorkspaceId)
    // The app shell's archived banner covers the selected workspace; a resource from
    // another (archived) workspace says so here instead.
    const selectedWorkspaceId = useContext(WorkspaceContext)?.selectedWorkspaceId ?? null
    const showArchivedNotice = readOnly && resourceWorkspaceId !== null && resourceWorkspaceId !== selectedWorkspaceId

    // A different resource opened (id change / cold hydration / create→saved): re-seed the view.
    useEffect(() => {
        setDraft(resource)
        setMode(isCreate ? 'edit' : 'read')
        setContentView(isCreate ? 'plain' : defaultContentView(resource))
        setExtractMetadata(false)
        setUrlImportValue('')
        setUrlImportError(null)
        setUrlImportNotice(null)
        // Keyed on the resolved id; `isCreate` flips false once a create is saved.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [resource.id])

    const patch = (changes: Partial<LorebookResource>) => {
        setDraft((current) => invalidateLorebookResourceExtraction(current, changes))
    }

    const overLimit = draft.content.length > LOREBOOK_RESOURCE_MAX_CHARS
    const isEdit = mode === 'edit'

    const startEdit = () => {
        if (readOnly) return
        setContentView('plain')
        setDraft(resource)
        setExtractMetadata(false)
        setMode('edit')
    }
    const cancelEdit = () => {
        if (isCreate) {
            onBack()
            return
        }
        setDraft(resource)
        setExtractMetadata(false)
        setMode('read')
        setContentView(defaultContentView(resource))
    }
    const save = async () => {
        if (readOnly) return
        const ok = await onSave(draft, { extractMetadata })
        // Drop to read on success. For a create, the parent stamps the saved id into the
        // URL; if that changes the resolved id the reset effect re-seeds, otherwise this
        // covers the case where the API echoes the client-side id.
        if (ok) {
            setExtractMetadata(false)
            setMode('read')
            setContentView(defaultContentView(draft))
        }
    }
    const syncMetadata = async () => {
        if (!onSyncMetadata || readOnly) return
        await onSyncMetadata(resource)
    }
    const importUrl = async () => {
        setUrlImportError(null)
        setUrlImportNotice(null)
        setUrlImporting(true)
        try {
            const result = await importMarkdownFromUrl(urlImportValue)
            setDraft((current) => {
                const changes: Partial<LorebookResource> = {
                    content: result.markdown,
                    contentLength: result.markdown.length,
                }
                if (isCreate && current.content.trim().length === 0) {
                    const identity = deriveMarkdownResourceIdentity(result.markdown, result.sourceUrl, result.title)
                    changes.title = identity.title
                    changes.fileName = identity.fileName
                    changes.fileType = 'md'
                }
                return invalidateLorebookResourceExtraction(current, changes)
            })
            setContentView('plain')
            setUrlImportValue(result.sourceUrl)
            setUrlImportNotice(t('lorebookResourcesGallery.urlImport.success'))
        } catch (err) {
            if (err instanceof MarkdownImportError) {
                setUrlImportError(urlImportErrorMessage(err))
            } else {
                setUrlImportError(t('lorebookResourcesGallery.urlImport.errors.failed'))
            }
        } finally {
            setUrlImporting(false)
        }
    }
    const urlImportErrorMessage = (error: MarkdownImportError): string => {
        if (error.code === 'invalid-url') return t('lorebookResourcesGallery.urlImport.errors.invalidUrl')
        if (error.code === 'unsupported-url') return t('lorebookResourcesGallery.urlImport.errors.unsupportedUrl')
        if (error.code === 'rate-limited') return t('lorebookResourcesGallery.urlImport.errors.rateLimited')
        if (error.code === 'source-not-found') return t('lorebookResourcesGallery.urlImport.errors.notFound')
        if (error.code === 'too-large') return t('lorebookResourcesGallery.urlImport.errors.tooLarge')
        if (error.code === 'empty-response') return t('lorebookResourcesGallery.urlImport.errors.empty')
        return t('lorebookResourcesGallery.urlImport.errors.failed')
    }

    const headTitle = (isEdit ? draft.title || draft.fileName : resource.title || resource.fileName)
    const headType = (isEdit ? draft.fileType : resource.fileType).toUpperCase()
    const createdAt = formatApiDateTime(resource.createdAt)
    const updatedAt = formatApiDateTime(resource.updatedAt)
    const contentLength = resource.contentLength ?? resource.content.length
    const extraction = lorebookResourceCompletedExtraction(resource)
    const snippets = extraction?.snippets ?? []
    const metaLine = [
        createdAt && t('lorebookResourcesGallery.detail.created', { date: createdAt }),
        updatedAt && updatedAt !== createdAt && t('lorebookResourcesGallery.detail.updated', { date: updatedAt }),
        t('lorebookResourcesGallery.detail.chars', { count: contentLength }),
    ].filter(Boolean).join(' · ')

    return (
        <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-6 px-5 py-8 sm:px-8 sm:py-10">
            <div className="flex flex-col gap-3">
                <PageHeader
                    eyebrow={t(isCreate ? 'lorebookResourcesGallery.editor.createEyebrow' : 'lorebookResourcesGallery.editor.editEyebrow')}
                    title={headTitle}
                    icon={<IconTile icon={FileText} tone="arcane" size="md" />}
                    actions={
                        <>
                            <Button variant="ghost" iconLeft={<Icon icon={ArrowLeft} size={16} />} onClick={onBack}>
                                {t('lorebookResourcesGallery.actions.back')}
                            </Button>
                            {isEdit ? (
                                <>
                                    <Button variant="ghost" type="button" onClick={cancelEdit} disabled={saving}>
                                        {t('common.cancel')}
                                    </Button>
                                    <Button
                                        variant="primary"
                                        type="button"
                                        onClick={() => void save()}
                                        disabled={saving || overLimit || readOnly}
                                        iconLeft={saving ? <Icon icon={Loader2} className="animate-spin" size={16} /> : undefined}
                                    >
                                        {saving ? t('common.saving') : isCreate ? t('lorebookResourcesGallery.actions.create') : t('common.save')}
                                    </Button>
                                </>
                            ) : (
                                <>
                                    {onSyncMetadata && (
                                        <ModelPicker feature="lorebook_extraction" disabled={saving || metadataTaskActive || readOnly} />
                                    )}
                                    {onSyncMetadata && (
                                        <Button
                                            variant="secondary"
                                            type="button"
                                            iconLeft={<Icon icon={saving ? Loader2 : RefreshCw} className={saving ? 'animate-spin' : undefined} size={16} />}
                                            onClick={() => void syncMetadata()}
                                            disabled={saving || metadataTaskActive || readOnly}
                                        >
                                            {t(saving || metadataTaskActive ? 'lorebookResourcesGallery.actions.generatingMetadata' : 'lorebookResourcesGallery.actions.syncMetadata')}
                                        </Button>
                                    )}
                                    <Button variant="primary" type="button" iconLeft={<Icon icon={Pencil} size={16} />} onClick={startEdit} disabled={saving || metadataTaskActive || readOnly}>
                                        {t('lorebookResourcesGallery.actions.edit')}
                                    </Button>
                                    <IconButton label={t('lorebookResourcesGallery.card.deleteAria', { name: headTitle })} tone="danger" onClick={() => onDelete(resource)} disabled={readOnly}>
                                        <Icon icon={Trash2} size={16} />
                                    </IconButton>
                                </>
                            )}
                        </>
                    }
                />
                <div className="flex flex-wrap items-center gap-2">
                    <Tag>{headType}</Tag>
                    {!isCreate && <Badge tone={metadataTaskActive ? 'arcane' : resource.metadataOutdated ? 'ember' : statusTone(resource)}>
                        {t(metadataTaskActive ? 'lorebookResourcesGallery.status.generating' : resourceStatusKey(resource))}
                    </Badge>}
                </div>
            </div>

            {showArchivedNotice && (
                <Callout tone="warning" role="status" icon={<Icon icon={Archive} size={16} />} data-testid="resource-archived-notice">
                    {t(ARCHIVED_WORKSPACE_MESSAGE_KEY)}
                </Callout>
            )}

            {banner}

            {loading ? (
                <div className="flex min-h-[320px] items-center justify-center">
                    <Loader2 className="animate-spin text-ember-500" size={26} aria-hidden="true" />
                </div>
            ) : isEdit ? (
                <ReadOnlyFieldset disabled={readOnly} className="grid gap-4">
                    <div className="grid gap-4 lg:grid-cols-2">
                        <Field label={t('lorebookResourcesGallery.editor.titleLabel')}>
                            <Input value={draft.title} onChange={(event) => patch({ title: event.target.value })} />
                        </Field>
                        <Field label={t('lorebookResourcesGallery.editor.fileNameLabel')}>
                            <Input
                                value={draft.fileName}
                                onChange={(event) => {
                                    const fileName = event.target.value
                                    const fileType = lorebookResourceFileTypeFromName(fileName)
                                    patch({ fileName, fileType })
                                }}
                            />
                        </Field>
                    </div>
                    <TriggersField
                        values={draft.triggers}
                        onChange={(triggers) => patch({ triggers })}
                        label={t('lorebookResourcesGallery.editor.triggersLabel')}
                        helper={t('lorebookResourcesGallery.editor.triggersHelper', { count: draft.triggers.length })}
                        placeholder={t('lorebookResourcesGallery.editor.triggersPlaceholder')}
                    />
                    <Field label={t('lorebookResourcesGallery.editor.descriptionLabel')}>
                        <Textarea value={draft.description ?? ''} onChange={(event) => patch({ description: event.target.value })} className="min-h-[86px]" />
                    </Field>
                    <section className="grid gap-3 border-y border-line py-4">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                            <Field
                                className="min-w-0 flex-1"
                                label={t('lorebookResourcesGallery.urlImport.label')}
                                helper={t('lorebookResourcesGallery.urlImport.helper')}
                                error={urlImportError}
                            >
                                <Input
                                    type="url"
                                    value={urlImportValue}
                                    placeholder={t('lorebookResourcesGallery.urlImport.placeholder')}
                                    disabled={saving || urlImporting}
                                    onChange={(event) => {
                                        setUrlImportValue(event.target.value)
                                        setUrlImportError(null)
                                        setUrlImportNotice(null)
                                    }}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter') {
                                            event.preventDefault()
                                            if (!urlImporting && urlImportValue.trim()) void importUrl()
                                        }
                                    }}
                                />
                            </Field>
                            <Button
                                variant="primary"
                                type="button"
                                iconLeft={<Icon icon={urlImporting ? Loader2 : Link2} className={urlImporting ? 'animate-spin' : undefined} size={16} />}
                                onClick={() => void importUrl()}
                                disabled={saving || urlImporting || !urlImportValue.trim()}
                            >
                                {urlImporting ? t('lorebookResourcesGallery.urlImport.importing') : t('lorebookResourcesGallery.urlImport.import')}
                            </Button>
                        </div>
                        {urlImportNotice && (
                            <p className="m-0 font-ui text-caption text-verdant-500" role="status">
                                {urlImportNotice}
                            </p>
                        )}
                    </section>
                    <ResourceContentView
                        mode="edit"
                        content={draft.content}
                        view={contentView}
                        onViewChange={setContentView}
                        onChange={(value) => patch({ content: value, contentLength: value.length })}
                        overLimit={overLimit}
                        helper={t('lorebookResourcesGallery.editor.contentHelper', { count: draft.content.length, max: LOREBOOK_RESOURCE_MAX_CHARS })}
                        error={overLimit ? t('lorebookResourcesGallery.errors.size', { name: draft.fileName, count: LOREBOOK_RESOURCE_MAX_CHARS }) : undefined}
                    />
                    <SwitchRow
                        variant="plain"
                        label={t('lorebookResourcesGallery.metadata.syncOnSaveLabel')}
                        description={t('lorebookResourcesGallery.metadata.syncOnSaveDescription')}
                        checked={extractMetadata}
                        onChange={setExtractMetadata}
                        disabled={saving}
                    />
                    {extractMetadata && (
                        <ModelPicker feature="lorebook_extraction" disabled={saving} />
                    )}
                    {extractMetadata && (
                        <Callout tone="warning" role="note">
                            {t('lorebookResourcesGallery.metadata.saveUsageWarning')}
                        </Callout>
                    )}
                </ReadOnlyFieldset>
            ) : (
                <div className="grid gap-5">
                    {resource.description && (
                        <p className="m-0 max-w-[72ch] font-narrative text-base leading-relaxed text-parchment-200">{resource.description}</p>
                    )}
                    <div className="flex flex-col gap-3">
                        <div className="grid grid-cols-3 gap-2 sm:max-w-[460px]">
                            <Stat label={t('lorebookResourcesGallery.card.triggers')} value={String(resource.triggers.length)} />
                            <Stat label={t('lorebookResourcesGallery.card.snippets')} value={String(snippets.length)} />
                            <Stat label={t('lorebookResourcesGallery.card.links')} value={String(resource.linkCount ?? 0)} />
                        </div>
                        {metaLine && <p className="m-0 font-ui text-caption text-parchment-400">{metaLine}</p>}
                        {resource.triggers.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                                {resource.triggers.slice(0, 12).map((trigger) => (
                                    <Tag key={trigger}>{trigger}</Tag>
                                ))}
                                {resource.triggers.length > 12 && <Tag>+{resource.triggers.length - 12}</Tag>}
                            </div>
                        )}
                    </div>
                    <ResourceExtractionMetadata resource={resource} generating={metadataTaskActive || saving} />
                    {onSyncMetadata && (
                        <Callout tone="warning" role="note">
                            {t('lorebookResourcesGallery.metadata.syncUsageWarning')}
                        </Callout>
                    )}
                    <ResourceContentView
                        mode="read"
                        content={resource.content}
                        view={contentView}
                        onViewChange={setContentView}
                    />
                </div>
            )}
        </div>
    )
}
