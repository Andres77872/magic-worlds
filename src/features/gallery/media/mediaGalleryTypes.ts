/**
 * Media gallery domain — a unified, filterable view over the workspace's media.
 * Unfiltered discovery reads the workspace media associations
 * (`GET /workspaces/{id}/media`: asset projections, no card tag, prompt or
 * timestamp); card-filtered views read the job histories (`GET /images/jobs`,
 * `GET /theme-songs/user`, filtered by the job's origin workspace) and the
 * images the cards hold without a job of their own (the same media listing
 * with a card filter: covers, visual libraries, image drafts). All flatten
 * into asset-level items so the grid, lightbox, and deletes all operate on
 * assets.
 */

import type { CardMediaTargetType, ImageJobPublic, ThemeSongJobPublic, WorkspaceMediaItem } from '@/shared'
import type { TFunction } from 'i18next'
import { i18n } from '@/app/i18n'
import { resolveMediaUrl } from '@/infrastructure/api'
import { formatWhen } from '@/utils/time'

export type MediaTypeFilter = 'all' | 'images' | 'themes'
export type CardTypeFilter = CardMediaTargetType | 'all'

/** A card the media belongs to (loose tag — the card may have been deleted). */
export interface CardRef {
    type: CardMediaTargetType
    id: string
    name?: string
}

export interface MediaGalleryFilters {
    mediaType: MediaTypeFilter
    cardType: CardTypeFilter
    /** Specific-card filter; presence implies `cardType === card.type`. */
    card?: CardRef
}

interface MediaItemBase {
    /** asset_id — stable grid key and the delete handle. */
    id: string
    jobId: string
    /** A multi-asset render shares this single job receipt. */
    credit?: ImageJobPublic['credit']
    /**
     * The newest-first merge key of a card-filtered view: the job's `created_at`,
     * or when an image a card holds joined the workspace. Absent for workspace
     * media discovery items (the projection has no date).
     */
    createdAt?: string
    /** Card tag; absent for legacy/untagged images and discovery items. */
    card?: CardRef
}

export interface MediaImageItem extends MediaItemBase {
    kind: 'image'
    /** Resolved (absolute) image URL. */
    url: string
    /** Exact prompt recorded by the backend for this generated image, when available. */
    prompt?: string
    /** Saved generation model alias; intentionally not rendered in the media gallery. */
    modelAlias?: string
    /** No job generated this image: its owner uploaded it or a connected app sent it. It has no prompt. */
    imported?: boolean
}

export interface MediaThemeItem extends MediaItemBase {
    kind: 'theme'
    /** Resolved (absolute) audio URL. */
    url: string
    title: string
    durationMs?: number | null
    /** Download extension. */
    outputFormat: 'mp3'
}

export type MediaGalleryItem = MediaImageItem | MediaThemeItem


export function formatDuration(ms?: number | null): string {
    if (!ms || ms <= 0) return ''
    const totalSeconds = Math.round(ms / 1000)
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** One grid item per renderable asset (image jobs can carry several). */
export function imageJobToItems(job: ImageJobPublic): MediaImageItem[] {
    const card: CardRef | undefined =
        job.card_type && job.card_id
            ? { type: job.card_type, id: job.card_id, name: job.card_name ?? undefined }
            : undefined
    const out: MediaImageItem[] = []
    for (const asset of job.assets ?? []) {
        const url = resolveMediaUrl(asset?.url)
        if (!asset?.asset_id || !url) continue
        const prompt = job.generation_prompt?.trim() || undefined
        out.push({
            kind: 'image',
            id: asset.asset_id,
            jobId: job.job_id,
            credit: job.credit,
            createdAt: job.created_at,
            card,
            url,
            prompt,
            modelAlias: job.model_alias?.trim() || undefined,
        })
    }
    return out
}

/** First playable asset wins (theme jobs produce one track). */
export function themeJobToItem(job: ThemeSongJobPublic): MediaThemeItem | null {
    const asset = job.assets?.find((a) => a?.asset_id && a?.url)
    const url = resolveMediaUrl(asset?.url)
    if (!asset || !url) return null
    return {
        kind: 'theme',
        id: asset.asset_id,
        jobId: job.job_id,
        credit: job.credit,
        createdAt: job.created_at,
        card: { type: job.target.type, id: job.target.id, name: job.target.display_name ?? undefined },
        url,
        title: job.target.display_name?.trim() || `Theme · ${formatWhen(job.created_at)}`,
        durationMs: asset.duration_ms,
        outputFormat: 'mp3',
    }
}

interface WorkspaceImageAsset {
    url?: string
}

interface WorkspaceThemeAsset {
    url?: string
    duration_ms?: number | null
}

/** A workspace media association of kind `image` as a grid item. A card-filtered page also names the card and a date. */
export function workspaceImageToItem(media: WorkspaceMediaItem): MediaImageItem | null {
    const asset = media.asset as WorkspaceImageAsset
    const url = resolveMediaUrl(asset.url)
    if (!url) return null
    return {
        kind: 'image',
        id: media.asset_id,
        jobId: media.job_id ?? media.asset_id,
        credit: media.credit,
        url,
        ...(media.job_id === null ? { imported: true } : {}),
        ...(media.associated_at ? { createdAt: media.associated_at } : {}),
        ...(media.card ? { card: { type: media.card.card_type, id: media.card.card_id, name: media.card.name || undefined } } : {}),
    }
}

/** A workspace media association of kind `theme_song` as a grid item (untitled: no card tag). */
export function workspaceThemeToItem(media: WorkspaceMediaItem): MediaThemeItem | null {
    const asset = media.asset as WorkspaceThemeAsset
    const url = resolveMediaUrl(asset.url)
    if (!url) return null
    return {
        kind: 'theme',
        id: media.asset_id,
        jobId: media.job_id ?? media.asset_id,
        credit: media.credit,
        url,
        title: i18n.t('workspaceContent.media.themeTitleFallback'),
        durationMs: asset.duration_ms ?? null,
        outputFormat: 'mp3',
    }
}

/** Empty-state copy keyed off the active filter combination. */
export function emptyCopy(filters: MediaGalleryFilters, t: TFunction): { title: string; description: string } {
    const nounKey =
        filters.mediaType === 'images' ? 'Images' : filters.mediaType === 'themes' ? 'Themes' : 'Media'
    const filtered = Boolean(filters.card) || filters.cardType !== 'all' || filters.mediaType !== 'all'
    if (filters.card?.name) {
        return {
            title: t(`mediaGallery.empty.no${nounKey}ForCard`, { name: filters.card.name }),
            description: t('mediaGallery.empty.filteredDescription'),
        }
    }
    if (filters.card) {
        return {
            title: t(`mediaGallery.empty.no${nounKey}ForThatCard`),
            description: t('mediaGallery.empty.filteredDescription'),
        }
    }
    if (filters.cardType !== 'all') {
        return {
            title: t(`mediaGallery.empty.no${nounKey}ForType`, {
                type: t(`mediaGallery.empty.type.${filters.cardType}`),
            }),
            description: t('mediaGallery.empty.filteredDescription'),
        }
    }
    return {
        title: t(`mediaGallery.empty.no${nounKey}`),
        description: filtered
            ? t('mediaGallery.empty.filteredDescription')
            : t('mediaGallery.empty.defaultDescription'),
    }
}
