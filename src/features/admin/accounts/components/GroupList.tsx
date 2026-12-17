import { useTranslation } from 'react-i18next'
import { ChevronDown, Layers, Loader2, Lock, Pencil, Plus, Users } from 'lucide-react'
import type { AccessGroup } from '@/shared'
import type { FeatureFlagDefinition } from '@/shared/featureFlagRuntime'
import { Badge, Button, Card, Icon, IconTile, cx } from '@/ui/primitives'
import { EmptyState } from '@/ui/components/common/EmptyState'

interface GroupListProps {
    groups: AccessGroup[]
    flags?: FeatureFlagDefinition[]
    loading: boolean
    onCreate: () => void
    onEdit: (group: AccessGroup) => void
    onViewMembers: (group: AccessGroup) => void
}

export function GroupList({ groups, flags, loading, onCreate, onEdit, onViewMembers }: GroupListProps) {
    const { t } = useTranslation()

    if (groups.length === 0) {
        return (
            <EmptyState
                icon={<Icon icon={loading ? Loader2 : Layers} size={36} className={loading ? 'animate-spin' : undefined} />}
                message={loading ? t('admin.accounts.groups.loading') : t('admin.accounts.groups.empty')}
                secondaryText={loading ? undefined : t('admin.accounts.groups.emptyHint')}
            />
        )
    }

    return (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-4">
            {groups.map((group) => (
                <GroupCard key={group.group_code} group={group} flags={flags} onEdit={onEdit} onViewMembers={onViewMembers} />
            ))}
            <button
                type="button"
                onClick={onCreate}
                className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-parchment-50/15 bg-ink-800/40 p-5 font-ui text-sm font-semibold text-parchment-300 transition-colors hover:border-ember-500/45 hover:text-ember-300"
            >
                <Icon icon={Plus} size={22} />
                {t('admin.accounts.groups.create')}
            </button>
        </div>
    )
}

function GroupCard({
    group,
    flags,
    onEdit,
    onViewMembers,
}: {
    group: AccessGroup
    flags?: FeatureFlagDefinition[]
    onEdit: (group: AccessGroup) => void
    onViewMembers: (group: AccessGroup) => void
}) {
    const { t } = useTranslation()

    return (
        <Card className={cx('flex flex-col gap-4 p-5', !group.is_active && 'opacity-80')} data-testid={`group-card-${group.group_code}`}>
            <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                    {group.is_active ? (
                        <IconTile icon={Layers} tone="ember" size="sm" />
                    ) : (
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-ink-600 text-parchment-300">
                            <Icon icon={Lock} size={20} />
                        </span>
                    )}
                    <div className="min-w-0">
                        <h3 className="font-display text-h3 font-semibold text-parchment-50">{group.display_name}</h3>
                        <p className="font-mono text-[11px] text-parchment-500">
                            {t('admin.accounts.groups.codeLabel')} {group.group_code}
                        </p>
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
                {!group.is_active && <Badge tone="neutral">{t('admin.accounts.groups.badges.inactive')}</Badge>}
                {group.is_default ? (
                    <Badge tone={group.is_active ? 'ember' : 'neutral'}>{t('admin.accounts.groups.badges.default')}</Badge>
                ) : (
                    <Badge tone={group.is_active ? 'ember' : 'neutral'}>{t('admin.accounts.groups.badges.custom')}</Badge>
                )}
            </div>

            <div className="flex items-end justify-between gap-3">
                <span className="inline-flex items-center gap-1 font-ui text-[12px] text-parchment-300">
                    <Icon icon={Users} size={13} />
                    {t('admin.accounts.groups.members', { count: group.member_count })}
                </span>
            </div>

            {flags && flags.length > 0 && <details className="group border-t border-line-faint">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 font-ui text-label text-parchment-200 [&::-webkit-details-marker]:hidden">
                    {t('admin.accounts.groups.featuresSummary', { count: flags.filter(flag => group.feature_flags?.[flag.key] === true).length, total: flags.length })}
                    <Icon icon={ChevronDown} size={14} className="shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <ul className="flex flex-col gap-2 py-2">
                    {flags.map(flag => <li key={flag.key} className="flex items-center justify-between gap-3 font-ui text-caption text-parchment-200">
                        <span>{t(`featureFlags.labels.${flag.key}`, { defaultValue: flag.key })}</span>
                        <Badge tone={group.feature_flags?.[flag.key] === true ? 'live' : 'neutral'}>
                            {t(group.feature_flags?.[flag.key] === true ? 'admin.accounts.groups.featureOn' : 'admin.accounts.groups.featureOff')}
                        </Badge>
                    </li>)}
                </ul>
            </details>}

            <div className="mt-auto flex gap-2">
                <Button variant="secondary" size="sm" iconLeft={<Icon icon={Pencil} size={14} />} onClick={() => onEdit(group)}>
                    {t('admin.accounts.groups.edit')}
                </Button>
                <Button variant="ghost" size="sm" iconLeft={<Icon icon={Users} size={14} />} onClick={() => onViewMembers(group)}>
                    {t('admin.accounts.groups.viewMembers')}
                </Button>
            </div>
        </Card>
    )
}
