/**
 * VersionHistoryDrawer — a read-only version viewer opened from the gallery action menu.
 *
 * Versioning is now managed inside the card editor (draft → publish → history). This drawer
 * is a quick audit surface: it lists the card's published versions (newest = "Latest"), shows
 * how widely the card is used, and flags a pending unpublished draft — then hands off to the
 * editor ("Edit to publish changes") where Publish / Discard / Restore live. It performs no
 * mutations itself.
 */

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { History, PencilLine } from 'lucide-react'
import type { CardVersion, VersionableCardType } from '@/shared'
import { useCardUsage } from '@/shared/hooks/useCardUsage'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { Badge, Button, Callout, cx, Drawer, Eyebrow } from '@/ui/primitives'
import { CardUsageLine } from '@/ui/components/common/CardUsageLine'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { formatWhen } from '@/utils/time'

export interface VersionHistoryDrawerProps {
    open: boolean
    onClose: () => void
    cardType: VersionableCardType
    /** Card id; when absent the drawer prompts to save the card first. */
    cardId?: string
    /** Card display name — used in the header. */
    cardName: string
    /** Draft state comes from the gallery card; the version-list contract has no draft fields. */
    hasDraft?: boolean
    /** Open the editor for this card (where draft/publish/restore are managed). */
    onEdit?: () => void
    /** Workspace R1: the card's own workspace (its organization); default = the committed workspace. */
    workspaceId?: string | null
}


export function VersionHistoryDrawer({ open, onClose, cardType, cardId, cardName, hasDraft = false, onEdit, workspaceId }: VersionHistoryDrawerProps) {
    const { t } = useTranslation()
    const api = useScopedApi(workspaceId)
    const [versions, setVersions] = useState<CardVersion[]>([])
    const [latest, setLatest] = useState(0)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    // How widely this card is used — shown so the impact of publishing changes is clear.
    const usage = useCardUsage(cardType, cardId, { enabled: open && Boolean(cardId), workspaceId })

    const load = useCallback(async () => {
        if (!cardId || !api) return
        setLoading(true)
        setError(null)
        try {
            const res = await api.listCardVersions(cardType, cardId)
            setVersions(res.versions ?? [])
            setLatest(res.latest_version_number ?? 0)
        } catch {
            setError(t('cardVersions.errors.load'))
        } finally {
            setLoading(false)
        }
    }, [api, cardType, cardId, t])

    useEffect(() => {
        if (open && cardId) void load()
    }, [open, cardId, load])

    return (
        <Drawer
            open={open}
            onClose={onClose}
            size="lg"
            eyebrow={<Eyebrow tone="ember">{t('cardVersions.drawer.eyebrow')}</Eyebrow>}
            title={t('cardVersions.history.title')}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose}>
                        {t('cardVersions.drawer.done')}
                    </Button>
                    {onEdit && (
                        <Button variant="primary" iconLeft={<PencilLine size={16} strokeWidth={1.75} />} onClick={onEdit}>
                            {t('cardVersions.gallery.editToManage')}
                        </Button>
                    )}
                </>
            }
        >
            {cardName && (
                <p className="mb-1 font-display text-body font-semibold text-parchment-100">{cardName}</p>
            )}
            <p className="mb-4 font-narrative text-caption leading-snug text-parchment-400">
                {t('cardVersions.history.intro')}
            </p>

            {cardId && <CardUsageLine usage={usage} showNone className="mb-4" />}

            {hasDraft && (
                <div className="mb-4 flex items-center gap-2 rounded-xl border border-ember-500/40 bg-ember-500/10 px-3.5 py-2.5">
                    <Badge tone="ember">{t('cardVersions.history.draftBadge')}</Badge>
                    <p className="font-narrative text-label leading-snug text-parchment-200">
                        {t('cardVersions.history.unsavedNew')}
                    </p>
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
                        const isLatest = v.version_number === latest
                        return (
                            <li
                                key={v.version_id}
                                className={cx(
                                    'flex items-start justify-between gap-3 border-l-2 py-3 pl-3',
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
                            </li>
                        )
                    })}
                </ul>
            )}
        </Drawer>
    )
}
