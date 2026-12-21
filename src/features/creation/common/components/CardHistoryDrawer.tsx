/**
 * CardHistoryDrawer — the in-editor Draft → Latest → Version-history panel.
 *
 * Three tiers, top to bottom:
 *   • Draft   — the private working copy (shown only when there are unpublished edits),
 *               with Publish (→ live + new version) and Discard (→ revert to published).
 *   • Latest  — the newest published version, marked with a "Latest" badge.
 *   • History — older versions; Restore loads one back into the draft for review.
 *
 * Versions are created by Publish (not a manual "save version"), so this panel has no
 * save-version input. Presentational: all mutations are delegated to callbacks the editor
 * wires to its `useCardDraft` instance, so the open editor can re-hydrate from the result.
 */

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, History, RotateCcw, Upload, Undo2 } from 'lucide-react'
import type { CardVersion, VersionableCardType } from '@/shared'
import { useCardUsage } from '@/shared/hooks/useCardUsage'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { Badge, Button, Callout, cx, Drawer, Eyebrow } from '@/ui/primitives'
import { CardUsageLine } from '@/ui/components/common/CardUsageLine'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { formatWhen } from '@/utils/time'

export interface CardHistoryDrawerProps {
    open: boolean
    onClose: () => void
    cardType: VersionableCardType
    cardId: string
    cardName: string
    /** Whether a private draft with unpublished edits exists. */
    hasDraft: boolean
    /** The published version the draft forked from (for "unsaved since v{n}"). */
    basedOnVersionNumber: number
    /** The newest published version number (the "Latest" marker). */
    latestVersionNumber: number
    /** True while a draft mutation (publish/discard/restore) is in flight. */
    busy: boolean
    onPublish: () => void
    onDiscard: () => void
    onRestore: (versionNumber: number) => void
    /** Open a version READ-ONLY (no draft changes) — drives the `?version=<n>` deep-link. */
    onView: (versionNumber: number) => void
    /** Bumped by the editor after publish so the list refetches the new version. */
    reloadToken?: number
    /** Workspace R1: the card's own workspace; default = the committed workspace. */
    workspaceId?: string | null
    /** Archived workspace: versions stay viewable; publish, discard and restore are disabled. */
    readOnly?: boolean
}


export function CardHistoryDrawer({
    open,
    onClose,
    cardType,
    cardId,
    cardName,
    hasDraft,
    basedOnVersionNumber,
    latestVersionNumber,
    busy,
    onPublish,
    onDiscard,
    onRestore,
    onView,
    reloadToken,
    workspaceId,
    readOnly = false,
}: CardHistoryDrawerProps) {
    const { t } = useTranslation()
    const api = useScopedApi(workspaceId)
    const [versions, setVersions] = useState<CardVersion[]>([])
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const usage = useCardUsage(cardType, cardId, { enabled: open && Boolean(cardId), workspaceId })

    const load = useCallback(async () => {
        if (!api) return
        setLoading(true)
        setError(null)
        try {
            const res = await api.listCardVersions(cardType, cardId)
            setVersions(res.versions ?? [])
        } catch {
            setError(t('cardVersions.errors.load'))
        } finally {
            setLoading(false)
        }
    }, [api, cardType, cardId, t])

    // Refetch on open and whenever the editor signals a publish happened.
    useEffect(() => {
        if (open && cardId) void load()
    }, [open, cardId, load, reloadToken])

    return (
        <Drawer
            open={open}
            onClose={onClose}
            size="lg"
            eyebrow={<Eyebrow tone="ember">{t('cardVersions.drawer.eyebrow')}</Eyebrow>}
            title={t('cardVersions.history.title')}
            footer={
                <Button variant="secondary" onClick={onClose}>
                    {t('cardVersions.drawer.done')}
                </Button>
            }
        >
            {cardName && (
                <p className="mb-1 font-display text-body font-semibold text-parchment-100">{cardName}</p>
            )}
            <p className="mb-4 font-narrative text-caption leading-snug text-parchment-400">
                {t('cardVersions.history.intro')}
            </p>

            <CardUsageLine usage={usage} showNone className="mb-4" />

            {/* Draft tier — only while there are unpublished edits. */}
            {hasDraft && (
                <div className="mb-4 rounded-xl border border-ember-500/55 bg-ember-500/10 px-3.5 py-3">
                    <div className="flex items-center gap-2">
                        <Badge tone="ember">{t('cardVersions.history.draftBadge')}</Badge>
                        <span className="font-ui text-label font-semibold text-parchment-100">
                            {basedOnVersionNumber > 0
                                ? t('cardVersions.history.unsavedSince', { number: basedOnVersionNumber })
                                : t('cardVersions.history.unsavedNew')}
                        </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                            variant="primary"
                            size="sm"
                            iconLeft={<Upload size={14} strokeWidth={1.75} />}
                            onClick={onPublish}
                            disabled={busy || readOnly}
                        >
                            {t('cardVersions.publish.button')}
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            iconLeft={<Undo2 size={14} strokeWidth={1.75} />}
                            onClick={onDiscard}
                            disabled={busy || readOnly}
                        >
                            {t('cardVersions.draft.discard')}
                        </Button>
                    </div>
                </div>
            )}

            {error && <Callout tone="danger" role="alert" className="mb-3">{error}</Callout>}

            {loading && versions.length === 0 ? (
                <p className="font-narrative text-label text-parchment-400">{t('cardVersions.drawer.loading')}</p>
            ) : error && versions.length === 0 ? null : versions.length === 0 ? (
                <EmptyState
                    icon={<History size={28} strokeWidth={1.5} />}
                    message={t('cardVersions.history.empty')}
                    secondaryText={t('cardVersions.history.emptyHint')}
                />
            ) : (
                <ul className="divide-y divide-line">
                    {versions.map((v) => {
                        const isLatest = v.version_number === latestVersionNumber
                        return (
                            <li
                                key={v.version_id}
                                className={cx(
                                    'flex flex-wrap items-start justify-between gap-3 border-l-2 py-3 pl-3',
                                    isLatest ? 'border-l-verdant-500' : 'border-l-transparent',
                                )}
                            >
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="font-ui text-label font-semibold text-parchment-100">
                                            {t('cardVersions.drawer.versionLabel', { number: v.version_number })}
                                        </span>
                                        {isLatest && <Badge tone="live">{t('cardVersions.history.latest')}</Badge>}
                                    </div>
                                    {v.label && <p className="break-words font-narrative text-caption text-parchment-300">{v.label}</p>}
                                    <p className="font-ui text-meta text-parchment-400">{formatWhen(v.created_at, { year: true })}</p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        iconLeft={<Eye size={14} strokeWidth={1.75} />}
                                        onClick={() => onView(v.version_number)}
                                        disabled={busy}
                                        title={t('cardVersions.history.viewHint')}
                                    >
                                        {t('cardVersions.history.view')}
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        iconLeft={<RotateCcw size={14} strokeWidth={1.75} />}
                                        onClick={() => onRestore(v.version_number)}
                                        disabled={busy || readOnly}
                                        title={t('cardVersions.history.restoreHint')}
                                    >
                                        {t('cardVersions.history.restore')}
                                    </Button>
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}
        </Drawer>
    )
}
