import { useTranslation } from 'react-i18next'
import { Ban, Coins, Loader2, Mail, Pencil, RefreshCw } from 'lucide-react'
import { useLanguage } from '@/app/hooks'
import type { EmailCreditGrant } from '@/shared'
import { Badge, Button, Icon } from '@/ui/primitives'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { formatStamp, statusLabel, statusTone, viewStatus } from './creditCodeFormat'

interface EmailCreditGrantsListProps {
    grants: EmailCreditGrant[]
    loading: boolean
    syncing: boolean
    sending: boolean
    warning: string | null
    waiting: number
    onNotice: (grant: EmailCreditGrant) => void
    onRefresh: (visible: EmailCreditGrant[]) => void
    mutatingId: number | null
    onDisable: (grant: EmailCreditGrant) => void
    onEdit: (grant: EmailCreditGrant) => void
    hasMore: boolean
    loadingMore: boolean
    onLoadMore: () => void
}

export function EmailCreditGrantsList({
    grants,
    loading,
    syncing,
    sending,
    warning,
    waiting,
    onNotice,
    onRefresh,
    mutatingId,
    onDisable,
    onEdit,
    hasMore,
    loadingMore,
    onLoadMore,
}: EmailCreditGrantsListProps) {
    const { t } = useTranslation()
    const { intlLocale } = useLanguage()

    if (grants.length === 0) {
        return (
            <EmptyState
                icon={<Icon icon={Mail} size={36} />}
                message={loading ? t('admin.creditCodes.emailGrants.loading') : t('admin.creditCodes.emailGrants.empty')}
                secondaryText={loading ? undefined : t('admin.creditCodes.emailGrants.emptyHint')}
            />
        )
    }

    // One manual check fits the server's 200-message projection.
    const page = grants.slice(-200)
    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                {warning && <p role="alert" className="font-ui text-label text-amber-500">{warning}</p>}
                {page.some(row => row.email_message_id) &&
                    <Button type="button" size="sm" variant="secondary"
                        disabled={loading || syncing || sending || waiting > 0}
                        onClick={() => onRefresh(page)}
                        iconLeft={<Icon icon={RefreshCw} size={14} className={syncing ? 'animate-spin' : undefined} />}>
                        {waiting > 0 ? t('admin.creditCodes.emailGrants.wait', { seconds: waiting })
                            : t('admin.creditCodes.emailGrants.refresh', { count: page.length })}
                    </Button>}
            </div>
            <ul className="flex flex-col divide-y divide-line-faint">
                {grants.map((grant) => {
                    const view = viewStatus(grant)
                    const expiry = formatStamp(grant.expires_at, intlLocale)
                    const claimed = formatStamp(grant.claimed_at, intlLocale)
                    const created = formatStamp(grant.created_at, intlLocale)
                    const busy = mutatingId === grant.grant_id || sending
                    const checked = formatStamp(grant.email_delivery_checked_at, intlLocale)
                    const replace = view === 'active' && grant.email_message_id && grant.email_delivery_status === 'dead'
                        && grant.email_delivery_sync === 'fresh' && grant.email_delivery_uncertain === false
                    const recover = !grant.email_message_id && (grant.email_admission_status === 'uncertain'
                        || (view === 'active' && grant.email_admission_status === 'pending'))
                    return (
                        <li
                            key={grant.grant_id}
                            className="flex flex-wrap items-center justify-between gap-4 py-4"
                        >
                            <div className="flex min-w-0 flex-col gap-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="truncate font-ui text-sm font-semibold text-parchment-50">{grant.email}</span>
                                    <Badge tone={statusTone(view)}>{statusLabel(view, t)}</Badge>
                                    <span className="font-mono text-[11px] text-parchment-500">#{grant.grant_id}</span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-ui text-[12px] text-parchment-400">
                                    <span className="inline-flex items-center gap-1 text-ember-300">
                                        <Icon icon={Coins} size={13} />
                                        {t('admin.creditCodes.creditsAmount', { count: grant.credits })}
                                    </span>
                                    {grant.label && <span className="truncate">{grant.label}</span>}
                                    {expiry && <span>{t('admin.creditCodes.expiresOn', { date: expiry })}</span>}
                                    {claimed && (
                                        <span>
                                            {t('admin.creditCodes.claimedOn', { date: claimed })}
                                            {grant.claimed_by_user_id != null &&
                                                ` · ${t('admin.creditCodes.claimedBy', { id: grant.claimed_by_user_id })}`}
                                        </span>
                                    )}
                                    {created && <span>{t('admin.creditCodes.createdOn', { date: created })}</span>}
                                    {grant.email_message_id && grant.email_delivery_status ? (
                                        <span>{t('admin.creditCodes.emailGrants.deliveryStatus', {
                                            status: t(`admin.creditCodes.emailGrants.delivery.${grant.email_delivery_status}`, {
                                                defaultValue: t('admin.creditCodes.emailGrants.unknown'),
                                            }),
                                        })}</span>
                                    ) : grant.email_admission_status &&
                                        <span>{t(`admin.creditCodes.emailGrants.admission.${grant.email_admission_status}`)}</span>}
                                    {grant.email_delivery_uncertain && <span className="text-amber-500">
                                        {t('admin.creditCodes.emailGrants.uncertain')}
                                    </span>}
                                    {grant.email_message_id && grant.email_delivery_sync && (
                                        <span>{t(`admin.creditCodes.emailGrants.sync.${grant.email_delivery_sync}`)}</span>
                                    )}
                                    {checked && <span>{t('admin.creditCodes.emailGrants.checked', { date: checked })}</span>}
                                    {grant.reason && <span className="truncate italic">{grant.reason}</span>}
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                                {(replace || recover) && <Button variant="secondary" size="sm" disabled={busy || syncing}
                                    onClick={() => onNotice(grant)}>
                                    {t(replace ? 'admin.creditCodes.emailGrants.replace' : 'admin.creditCodes.emailGrants.recover')}
                                </Button>}
                                {grant.status !== 'claimed' && (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        iconLeft={<Icon icon={Pencil} size={14} />}
                                        disabled={busy}
                                        onClick={() => onEdit(grant)}
                                    >
                                        {t('admin.creditCodes.edit')}
                                    </Button>
                                )}
                                {grant.status === 'active' && (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        iconLeft={<Icon icon={Ban} size={14} />}
                                        disabled={busy}
                                        onClick={() => onDisable(grant)}
                                    >
                                        {t('admin.creditCodes.disable')}
                                    </Button>
                                )}
                            </div>
                        </li>
                    )
                })}
            </ul>
            {hasMore && (
                <div className="flex justify-center">
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={onLoadMore}
                        disabled={loadingMore}
                        iconLeft={loadingMore ? <Icon icon={Loader2} size={14} className="animate-spin" /> : undefined}
                    >
                        {t('admin.creditCodes.loadMore')}
                    </Button>
                </div>
            )}
        </div>
    )
}
