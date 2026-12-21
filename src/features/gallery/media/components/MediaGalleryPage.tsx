/**
 * MediaGalleryPage — the user's full media library: every generated image and
 * theme song in one newest-first feed, filterable by media type, card type, and
 * a specific card. Images open in the lightbox; themes play inline; deletes
 * soft-delete the asset after a confirm.
 *
 * Workspace R1: the feed is the committed workspace's (see useMediaGallery). A
 * committed switch also closes the lightbox and the delete dialog. Asset
 * deletion stays account-wide (unscoped), as the backend defines it; while the
 * selected workspace is archived the feed is read-only (view, play and
 * download keep working, Delete is off).
 */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth, useData } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { ApiError, apiService, resolveMediaUrl } from '@/infrastructure/api'
import { Button, Callout, PageHeader } from '@/ui/primitives'
import { ImageLightbox } from '@/ui/primitives'
import { CardGrid } from '@/ui/components'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY, useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { emptyCopy, type CardRef, type MediaGalleryItem, type MediaImageItem } from '../mediaGalleryTypes'
import { useMediaGallery } from '../hooks/useMediaGallery'
import { MediaFilterBar } from './MediaFilterBar'
import { MediaImageTile } from './MediaImageTile'
import { MediaThemeCard } from './MediaThemeCard'

export function MediaGalleryPage() {
    const { t } = useTranslation()
    const { isAuthenticated, openLoginModal } = useAuth()
    const { characters, worlds, items, templateAdventures } = useData()
    const gallery = useMediaGallery(undefined, { enabled: isAuthenticated })
    const { workspaceEpoch, capture, isCurrent } = useWorkspace()
    const readOnly = useWorkspaceReadOnly()

    const [selectedImage, setSelectedImage] = useState<MediaImageItem | undefined>(undefined)
    const [pendingDelete, setPendingDelete] = useState<MediaGalleryItem | null>(null)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [actionError, setActionError] = useState<string | null>(null)

    // The lightbox and dialogs show the previous workspace's media: close them.
    const [viewEpoch, setViewEpoch] = useState(workspaceEpoch)
    if (viewEpoch !== workspaceEpoch) {
        setViewEpoch(workspaceEpoch)
        setSelectedImage(undefined)
        setPendingDelete(null)
        setDeletingId(null)
        setActionError(null)
    }

    const requestDelete = (item: MediaGalleryItem) => {
        if (readOnly) {
            setActionError(t(ARCHIVED_WORKSPACE_MESSAGE_KEY))
            return
        }
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        setPendingDelete(item)
    }

    const confirmDelete = async () => {
        const target = pendingDelete
        setPendingDelete(null)
        if (!target || readOnly) return
        const scope = capture()
        setDeletingId(target.id)
        setActionError(null)
        try {
            if (target.kind === 'image') await apiService.deleteImageAsset(target.id)
            else await apiService.deleteThemeSongAsset(target.id)
            if (isCurrent(scope)) gallery.removeItem(target.id)
        } catch (error) {
            if (!isCurrent(scope)) return
            setActionError(
                error instanceof ApiError && error.code === 'asset_in_use'
                    ? error.message
                    : t(target.kind === 'image' ? 'mediaGallery.deleteDialog.imageFailed' : 'mediaGallery.deleteDialog.themeFailed'),
            )
        } finally {
            if (isCurrent(scope)) setDeletingId(null)
        }
    }

    const filtered =
        gallery.filters.mediaType !== 'all' || gallery.filters.cardType !== 'all' || Boolean(gallery.filters.card)
    const empty = emptyCopy(gallery.filters, t)
    const error = gallery.error ?? actionError
    const artworkByCard = useMemo(() => {
        const entries: Array<[string, string | undefined]> = [
            ...characters.map(
                (card): [string, string | undefined] => [`character:${card.id}`, resolveMediaUrl(card.image_url)],
            ),
            ...worlds.map(
                (card): [string, string | undefined] => [`world:${card.id}`, resolveMediaUrl(card.image_url)],
            ),
            ...items.map(
                (card): [string, string | undefined] => [`item:${card.id}`, resolveMediaUrl(card.image_url)],
            ),
            ...templateAdventures.map(
                (card): [string, string | undefined] => [
                    `adventure_template:${card.id}`,
                    resolveMediaUrl(card.image_url),
                ],
            ),
        ]
        return new Map(entries.filter((entry): entry is [string, string] => Boolean(entry[1])))
    }, [characters, items, worlds, templateAdventures])
    const cardArtwork = (card?: CardRef): string | undefined =>
        card ? artworkByCard.get(`${card.type}:${card.id}`) : undefined

    return (
        <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-6 px-5 py-8 sm:px-8 sm:py-10">
            <PageHeader
                eyebrow={t('mediaGallery.header.eyebrow')}
                title={t('mediaGallery.header.title')}
                subtitle={t('mediaGallery.header.subtitle')}
                size="lg"
            />

            <MediaFilterBar
                filters={gallery.filters}
                onMediaType={gallery.setMediaType}
                onCardType={gallery.setCardType}
                onCard={gallery.setCard}
            />

            {error && (
                <Callout
                    tone="danger"
                    role="alert"
                    action={
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setActionError(null)
                                if (gallery.error) gallery.refresh()
                            }}
                        >
                            {gallery.error ? t('mediaGallery.actions.retry') : t('mediaGallery.actions.dismiss')}
                        </Button>
                    }
                >
                    {error}
                </Callout>
            )}

            <CardGrid
                items={gallery.items}
                layout="grid"
                density="compact"
                getItemKey={(item) => item.id}
                loading={gallery.loading}
                hasMore={gallery.hasMore}
                loadingMore={gallery.loadingMore}
                onLoadMore={gallery.loadMore}
                emptyStateTitle={empty.title}
                emptyStateDescription={empty.description}
                emptyStateAction={
                    filtered ? (
                        <Button variant="secondary" size="sm" onClick={gallery.clearFilters}>
                            {t('mediaGallery.actions.clearFilters')}
                        </Button>
                    ) : undefined
                }
                showEmptyState={!gallery.error}
                data-testid="media-gallery-grid"
                renderCard={(item) =>
                    item.kind === 'image' ? (
                        <MediaImageTile
                            item={item}
                            deleting={deletingId === item.id}
                            onView={() => setSelectedImage(item)}
                            onDelete={() => requestDelete(item)}
                            readOnly={readOnly}
                            onFilterCard={gallery.setCard}
                        />
                    ) : (
                        <MediaThemeCard
                            item={item}
                            artworkUrl={cardArtwork(item.card)}
                            deleting={deletingId === item.id}
                            onDelete={() => requestDelete(item)}
                            readOnly={readOnly}
                            onFilterCard={gallery.setCard}
                        />
                    )
                }
            />

            <ImageLightbox
                open={Boolean(selectedImage)}
                src={selectedImage?.url}
                alt={t(selectedImage?.imported ? 'mediaGallery.tile.importedImage' : 'mediaGallery.tile.generatedImage')}
                details={
                    selectedImage ? (
                        <section className="flex flex-col gap-2" data-testid="media-image-prompt-panel">
                            <h2 className="font-ui text-sm font-semibold text-parchment-100">
                                {t(selectedImage.imported ? 'mediaGallery.lightbox.sourceTitle' : 'mediaGallery.lightbox.promptTitle')}
                            </h2>
                            <p className="whitespace-pre-wrap font-narrative text-sm leading-relaxed text-parchment-300">
                                {selectedImage.imported
                                    ? t('mediaGallery.lightbox.imported')
                                    : selectedImage.prompt || t('mediaGallery.lightbox.promptUnavailable')}
                            </p>
                        </section>
                    ) : undefined
                }
                onClose={() => setSelectedImage(undefined)}
            />

            <ConfirmDialog
                visible={pendingDelete !== null}
                title={t(pendingDelete?.kind === 'theme' ? 'mediaGallery.deleteDialog.themeTitle' : 'mediaGallery.deleteDialog.imageTitle')}
                message={
                    pendingDelete
                        ? t(pendingDelete.kind === 'theme' ? 'mediaGallery.deleteDialog.themeMessage' : 'mediaGallery.deleteDialog.imageMessage')
                        : ''
                }
                confirmLabel={t('mediaGallery.actions.delete')}
                variant="danger"
                onConfirm={() => void confirmDelete()}
                onCancel={() => setPendingDelete(null)}
            />
        </div>
    )
}
