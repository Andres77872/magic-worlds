import { useTranslation } from 'react-i18next'
import { CalendarRange, Coins, Sparkles, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useLanguage } from '@/app/hooks'
import type { CreditOverviewResponse } from '@/shared'
import { Icon, cx } from '@/ui/primitives'
import { formatDate, formatNumber } from './accountFormat'

interface AccountOverviewTilesProps {
    overview: CreditOverviewResponse | null
    loading?: boolean
}

interface Tile {
    key: string
    icon: LucideIcon
    accent: string
    label: string
    value: string
    hint: string
    detail?: string
}

export function AccountOverviewTiles({ overview, loading = false }: AccountOverviewTilesProps) {
    const { t } = useTranslation()
    const { intlLocale } = useLanguage()
    const totals = overview?.totals
    const n = (value: number | undefined) => (value == null ? '—' : formatNumber(value, intlLocale))

    const tiles: Tile[] = [
        {
            key: 'members',
            icon: Users,
            accent: 'text-ember-300',
            label: t('admin.accounts.overview.members'),
            value: n(totals?.users),
            hint: t('admin.accounts.overview.membersHint'),
        },
        {
            key: 'today',
            icon: Sparkles,
            accent: 'text-verdant-500',
            label: t('admin.accounts.overview.activeToday'),
            value: n(totals?.active_users_today),
            hint: t('admin.accounts.overview.activeTodayHint', { credits: n(totals?.credits_used_today) }),
        },
        {
            key: 'month',
            icon: CalendarRange,
            accent: 'text-arcane-300',
            label: t('admin.accounts.overview.month'),
            value: n(totals?.credits_used_month),
            hint: t('admin.accounts.overview.monthHint', {
                included: n(totals?.included_credits_used_month),
                extra: n(totals?.extra_credits_used_month),
            }),
            detail: t('admin.accounts.overview.monthUsers', { count: totals?.active_users_month ?? 0 }),
        },
        {
            key: 'wallets',
            icon: Coins,
            accent: 'text-amber-500',
            label: t('admin.accounts.overview.wallets'),
            value: n(totals?.promotional_balance),
            hint: t('admin.accounts.overview.walletsHint'),
        },
    ]

    const asOf = overview ? formatDate(overview.usage_date, intlLocale) : null

    return (
        <div className="flex flex-col gap-2" aria-busy={loading || undefined}>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {tiles.map((tile) => (
                    <div
                        key={tile.key}
                        className={cx(
                            'flex flex-col gap-1 rounded-lg border border-parchment-50/[.08] bg-ink-800/70 px-3.5 py-3',
                            loading && 'animate-pulse',
                        )}
                    >
                        <span className="flex items-center gap-1.5 font-ui text-[12px] text-parchment-400">
                            <Icon icon={tile.icon} size={13} className={tile.accent} />
                            {tile.label}
                        </span>
                        <span className={cx('font-display text-xl font-semibold', tile.accent)}>{tile.value}</span>
                        <span className="font-ui text-[11px] text-parchment-500">{tile.hint}</span>
                        {tile.detail && <span className="font-ui text-[11px] text-parchment-500">{tile.detail}</span>}
                    </div>
                ))}
            </div>
            {asOf && (
                <span className="font-ui text-[11px] text-parchment-500">{t('admin.accounts.overview.asOf', { date: asOf })}</span>
            )}
        </div>
    )
}
