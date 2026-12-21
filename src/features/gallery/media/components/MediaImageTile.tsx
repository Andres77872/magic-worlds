/**
 * MediaImageTile — a square image tile for the media gallery's mixed feed.
 * Click (or the Eye action) opens the shared lightbox; hovering reveals the
 * date (when the source has one) and actions; a persistent glass badge names the tagged card and filters
 * the gallery to it on click.
 */

import { useState } from 'react'
import { CreditLine } from '@/features/credits/CreditActivity'
import { useTranslation } from 'react-i18next'
import { Eye, ImageOff, Trash2 } from 'lucide-react'
import { AuthenticatedImage, Badge, cx, IconButton } from '@/ui/primitives'
import { type CardRef, type MediaImageItem } from '../mediaGalleryTypes'
import { formatWhen } from '@/utils/time'

export interface MediaImageTileProps {
    item: MediaImageItem
    deleting?: boolean
    onView: () => void
    onDelete: () => void
    /** Archived workspace: Delete is off; View and filtering keep working. */
    readOnly?: boolean
    /** Filter the gallery to this tile's card (only offered when tagged). */
    onFilterCard?: (card: CardRef) => void
}

export function MediaImageTile({ item, deleting = false, onView, onDelete, readOnly = false, onFilterCard }: MediaImageTileProps) {
    const { t } = useTranslation()
    const [imageFailed, setImageFailed] = useState(false)
    const cardName = item.card?.name
    const imageLabel = cardName
        ? t('mediaGallery.tile.imageFor', { name: cardName })
        : t(item.imported ? 'mediaGallery.tile.importedImage' : 'mediaGallery.tile.generatedImage')
    const viewLabel = imageFailed
        ? cardName
            ? t('mediaGallery.tile.imageUnavailableFor', { name: cardName })
            : t('mediaGallery.tile.imageUnavailable')
        : cardName
          ? t('mediaGallery.tile.viewImageForFullSize', { name: cardName })
          : t('mediaGallery.tile.viewImageFullSize')

    return (
        <div
            className={cx(
                'group relative aspect-square overflow-hidden rounded-xl border border-parchment-50/10 bg-ink-800 transition-all',
                'hover:border-parchment-50/25 hover:shadow-card-hover',
                deleting && 'pointer-events-none opacity-60',
            )}
            aria-busy={deleting}
            data-testid="media-image-tile"
        >
            <button
                type="button"
                onClick={onView}
                disabled={imageFailed}
                aria-label={viewLabel}
                className="absolute inset-0 h-full w-full cursor-zoom-in disabled:cursor-default"
            >
                {imageFailed ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-ink-700 px-4 text-center">
                        <ImageOff size={28} className="text-parchment-500" aria-hidden="true" />
                        <span className="font-ui text-xs font-semibold text-parchment-300">
                            {t('mediaGallery.tile.imageUnavailable')}
                        </span>
                    </div>
                ) : (
                    <AuthenticatedImage
                        src={item.url}
                        alt={imageLabel}
                        loading="lazy"
                        onError={() => setImageFailed(true)}
                        className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]"
                    />
                )}
            </button>

            {item.card && (
                <Badge
                    tone="glass"
                    className={cx('absolute left-2 top-2 max-w-[80%]', onFilterCard && 'cursor-pointer hover:text-arcane-200')}
                    onClick={
                        onFilterCard
                            ? (e) => {
                                  e.stopPropagation()
                                  onFilterCard(item.card!)
                              }
                            : undefined
                    }
                    role={onFilterCard ? 'button' : undefined}
                    tabIndex={onFilterCard ? 0 : undefined}
                    onKeyDown={
                        onFilterCard
                            ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault()
                                      e.stopPropagation()
                                      onFilterCard(item.card!)
                                  }
                              }
                            : undefined
                    }
                    title={
                        onFilterCard
                            ? cardName
                                ? t('mediaGallery.tile.showAllMediaForCard', { name: cardName })
                                : t('mediaGallery.tile.showAllMediaForThisCard')
                            : undefined
                    }
                    data-testid="media-card-badge"
                >
                    <span className="min-w-0 truncate">{cardName ?? t('mediaGallery.tile.cardFallback')}</span>
                </Badge>
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-ink-900/85 to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100">
                <div className="min-w-0">
                    {item.credit && <CreditLine credit={item.credit} compact />}
                    {item.createdAt && <span className="font-mono text-micro text-parchment-300">{formatWhen(item.createdAt)}</span>}
                </div>
                <div className="pointer-events-auto ml-auto flex items-center gap-1">
                    <IconButton label={t('mediaGallery.tile.viewFullSize')} size="sm" onClick={onView}>
                        <Eye size={15} strokeWidth={1.75} />
                    </IconButton>
                    <IconButton label={t('mediaGallery.tile.deleteImage')} size="sm" tone="danger" onClick={onDelete} disabled={readOnly}>
                        <Trash2 size={15} strokeWidth={1.75} />
                    </IconButton>
                </div>
            </div>
        </div>
    )
}
