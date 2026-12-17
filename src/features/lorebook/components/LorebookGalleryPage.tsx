import { AskAssistantButton } from '@/features/appAssistant/components/AskAssistantButton'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { newLorebookDraftHash } from '../lorebookDraftJournal'
import { useState } from 'react'
import { BookOpen, Library, Pencil, Plus, Search, Trash2, X, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth, useData, useNavigation } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { CardGrid, ConfirmDialog, type CardOption } from '@/ui/components'
import { Button, Callout, controlClass, Icon, IconButton, IconTile, PageHeader } from '@/ui/primitives'
import type { Lorebook } from '@/shared'
import { isLorebookResourcesFeatureEnabled } from '@/shared/featureFlags'
import { organizationWorkspaceId } from '@/shared/hooks/useScopedApi'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY, useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { useLorebookGallery } from '../hooks/useLorebookGallery'
import { useGalleryView } from '@/features/gallery/hooks/useGalleryView'
import { cardGridDensity, cardGridLayout, galleryCardView } from '@/features/gallery/galleryView'
import { GalleryViewToggle } from '@/features/gallery/components/GalleryViewToggle'
import { LorebookCard } from './LorebookCard'
import { LorebookResourcePickerDrawer } from './LorebookResourcePickerDrawer'

function upsertLorebook(list: Lorebook[], next: Lorebook): Lorebook[] {
    const index = list.findIndex((item) => item.id === next.id)
    if (index < 0) return [next, ...list]
    return list.map((item) => (item.id === next.id ? next : item))
}

export function LorebookGalleryPage() {
    useFeatureFlags()
    const { t } = useTranslation()
    const { setPage } = useNavigation()
    const { isAuthenticated, openLoginModal } = useAuth()
    const gallery = useLorebookGallery(undefined, { enabled: isAuthenticated })
    const [layoutView, setLayoutView] = useGalleryView()
    const { editLorebook, setEditingLorebook, deleteLorebook, lorebooks, setLorebooks } = useData()
    const [pendingDelete, setPendingDelete] = useState<Lorebook | null>(null)
    const [resourceTarget, setResourceTarget] = useState<Lorebook | null>(null)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const resourceFeaturesEnabled = isLorebookResourcesFeatureEnabled()
    const { workspaceEpoch } = useWorkspace()
    // The gallery lists the selected workspace; archived, it is read-only until restored
    // (open, search and view stay; create, delete and resource attachment are disabled).
    const readOnly = useWorkspaceReadOnly()
    const [actionError, setActionError] = useState<string | null>(null)

    // A committed switch closes the previous workspace's picker and dialog.
    const [pageEpoch, setPageEpoch] = useState(workspaceEpoch)
    if (pageEpoch !== workspaceEpoch) {
        setPageEpoch(workspaceEpoch)
        setResourceTarget(null)
        setPendingDelete(null)
        setActionError(null)
    }

    /** Archived workspace: say so instead of writing. */
    const blockedByArchive = () => {
        if (readOnly) setActionError(t(ARCHIVED_WORKSPACE_MESSAGE_KEY))
        return readOnly
    }

    const requireAuth = (action: () => void) => {
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        action()
    }

    const openLorebook = (lorebook: Lorebook) => {
        requireAuth(() => {
            editLorebook(lorebook)
            setPage('lorebook')
        })
    }

    const createLorebook = () => {
        if (blockedByArchive()) return
        requireAuth(() => {
            setEditingLorebook(null)
            setPage('lorebook', { hash: newLorebookDraftHash() })
        })
    }

    const optionsFor = (lorebook: Lorebook): CardOption[] => {
        const options: CardOption[] = [
            {
                type: 'custom',
                label: t('lorebookGallery.actions.edit'),
                icon: <Icon icon={Pencil} size={15} />,
                onClick: () => openLorebook(lorebook),
            },
        ]
        if (resourceFeaturesEnabled) {
            options.push({
                type: 'custom',
                label: t('lorebookGallery.actions.addResources'),
                icon: <Icon icon={Library} size={15} />,
                onClick: () => {
                    if (!blockedByArchive()) requireAuth(() => setResourceTarget(lorebook))
                },
                disabled: readOnly,
            })
        }
        options.push({
            type: 'custom',
            label: t('lorebookGallery.actions.delete'),
            icon: <Icon icon={Trash2} size={15} />,
            onClick: () => {
                if (!blockedByArchive()) requireAuth(() => setPendingDelete(lorebook))
            },
            disabled: readOnly,
            danger: true,
        })
        return options
    }

    const confirmDelete = async () => {
        const target = pendingDelete
        setPendingDelete(null)
        if (!target || blockedByArchive()) return
        setDeletingId(target.id)
        try {
            await deleteLorebook(target.id)
            gallery.removeItem(target.id)
        } catch (error) {
            console.error('Failed to delete lorebook:', error)
        } finally {
            setDeletingId(null)
        }
    }

    const hasQuery = gallery.query.trim().length > 0

    return (
        <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-6 px-5 py-8 sm:px-8 sm:py-10">
            <PageHeader
                eyebrow={t('lorebookGallery.header.eyebrow')}
                title={t('lorebookGallery.header.title')}
                icon={<IconTile icon={BookOpen} tone="arcane" size="md" />}
                size="lg"
                subtitle={t('lorebookGallery.header.subtitle')}
                actions={
                    <div className="flex w-full flex-col flex-wrap gap-3 sm:flex-row sm:items-center md:w-auto md:justify-end">
                        <AskAssistantButton />
                        <div className="relative flex w-full items-center sm:w-[320px]">
                            <span className="pointer-events-none absolute left-3 flex items-center text-parchment-400">
                                <Icon icon={Search} size={16} />
                            </span>
                            <input
                                type="search"
                                value={gallery.query}
                                onChange={(event) => gallery.setQuery(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === 'Escape') gallery.setQuery('')
                                }}
                                placeholder={t('lorebookGallery.search.placeholder')}
                                aria-label={t('lorebookGallery.search.label')}
                                className={`${controlClass} rounded-full pl-10 ${gallery.searching && hasQuery ? 'pr-16' : 'pr-12'}`}
                            />
                            {gallery.searching && (
                                <Loader2
                                    className={`absolute ${hasQuery ? 'right-12' : 'right-4'} animate-spin text-ember-500`}
                                    size={16}
                                    aria-hidden="true"
                                />
                            )}
                            {hasQuery && (
                                <IconButton
                                    size="sm"
                                    onClick={() => gallery.setQuery('')}
                                    label={t('lorebookGallery.actions.clearSearch')}
                                    className="absolute right-2"
                                >
                                    <Icon icon={X} size={16} />
                                </IconButton>
                            )}
                        </div>
                        <GalleryViewToggle value={layoutView} onChange={setLayoutView} className="shrink-0" />
                        <Button variant="primary" iconLeft={<Icon icon={Plus} size={16} />} onClick={createLorebook} disabled={readOnly}>
                            {t('lorebookGallery.actions.new')}
                        </Button>
                    </div>
                }
            />

            {gallery.error && (
                <div className="flex items-center justify-between gap-4 rounded-lg border border-blood-500/30 bg-blood-500/10 px-4 py-3 font-ui text-sm text-parchment-200" role="alert">
                    <span>{gallery.error}</span>
                    <Button variant="secondary" size="sm" onClick={gallery.refresh}>{t('lorebookGallery.actions.retry')}</Button>
                </div>
            )}
            {actionError && <Callout tone="danger" role="alert">{actionError}</Callout>}

            {(!gallery.error || gallery.items.length > 0) && <CardGrid
                items={gallery.items}
                layout={cardGridLayout(layoutView)}
                density={cardGridDensity(layoutView)}
                getItemKey={(item) => item.id}
                loading={gallery.loading}
                hasMore={gallery.hasMore}
                loadingMore={gallery.loadingMore}
                onLoadMore={gallery.loadMore}
                emptyStateTitle={hasQuery ? t('lorebookGallery.empty.noMatchTitle') : t('lorebookGallery.empty.noItemsTitle')}
                emptyStateDescription={hasQuery ? t('lorebookGallery.empty.noMatchDescription') : t('lorebookGallery.empty.noItemsDescription')}
                emptyStateAction={
                    hasQuery ? (
                        <Button variant="secondary" size="sm" onClick={() => gallery.setQuery('')}>{t('lorebookGallery.actions.clearSearch')}</Button>
                    ) : (
                        <Button variant="primary" size="sm" iconLeft={<Icon icon={Plus} size={16} />} onClick={createLorebook} disabled={readOnly}>{t('lorebookGallery.actions.new')}</Button>
                    )
                }
                data-testid="gallery-grid-lorebook"
                renderCard={(lorebook) => (
                    <LorebookCard
                        lorebook={lorebook}
                        view={galleryCardView(layoutView)}
                        deleting={deletingId === lorebook.id}
                        onClick={() => openLorebook(lorebook)}
                        onTagClick={gallery.setQuery}
                        options={optionsFor(lorebook)}
                    />
                )}
            />}

            <ConfirmDialog
                visible={pendingDelete !== null}
                title={t('lorebookGallery.deleteDialog.title')}
                message={pendingDelete ? t('lorebookGallery.deleteDialog.message', { name: pendingDelete.name.slice(0, 80) }) : ''}
                confirmLabel={t('lorebookGallery.actions.delete')}
                cancelLabel={t('lorebookGallery.actions.keep')}
                variant="danger"
                onConfirm={confirmDelete}
                onCancel={() => setPendingDelete(null)}
            />
            {resourceFeaturesEnabled && (
                <LorebookResourcePickerDrawer
                    open={resourceTarget !== null && !readOnly}
                    lorebook={resourceTarget}
                    workspaceId={organizationWorkspaceId(resourceTarget)}
                    onClose={() => setResourceTarget(null)}
                    onAttached={(updated) => {
                        gallery.upsertItem(updated)
                        setLorebooks(upsertLorebook(lorebooks, updated))
                        setResourceTarget(updated)
                    }}
                />
            )}
        </div>
    )
}
