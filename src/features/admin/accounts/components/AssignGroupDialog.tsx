import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Info, Loader2, UserRoundCog } from 'lucide-react'
import { apiService } from '@/infrastructure/api'
import type { Overview } from '@/shared/types/moderationOps.types'
import type { CreditAccount, AccessGroup } from '@/shared'
import { Badge, Button, Callout, Field, Icon, Modal, Select, type SelectOption } from '@/ui/primitives'

interface AssignGroupDialogProps {
    open: boolean
    member: CreditAccount | null
    groups: AccessGroup[]
    assigning: boolean
    onConfirm: (groupCode: string) => void
    onClose: () => void
}

export function AssignGroupDialog({ open, member, groups, assigning, onConfirm, onClose }: AssignGroupDialogProps) {
    const { t } = useTranslation()
    const activeGroups = groups.filter((group) => group.is_active)
    const [groupCode, setGroupCode] = useState<string>(() => member?.group_code ?? '')

    const selected = activeGroups.find((group) => group.group_code === groupCode) ?? null
    const unchanged = member != null && groupCode === member.group_code
    const [snapshot, setSnapshot] = useState<Overview>()
    const [unavailable, setUnavailable] = useState(false)
    useEffect(() => {
        const controller = new AbortController()
        apiService.moderationOps('overview', { period: '1h' }, controller.signal).then(result => {
            if (!controller.signal.aborted) setSnapshot(result)
        }, () => { if (!controller.signal.aborted) setUnavailable(true) })
        return () => controller.abort()
    }, [])
    const source = activeGroups.find(g => g.group_code === member?.group_code)
    const before = snapshot?.cells.filter(c => c.group_code === member?.group_code) ?? []
    const after = snapshot?.cells.filter(c => c.group_code === groupCode) ?? []
    const flags = Object.keys({ ...source?.feature_flags, ...selected?.feature_flags })
        .filter(key => !!source?.feature_flags[key] !== !!selected?.feature_flags[key])
    const restricted = (code?: string) => snapshot?.groups.find(g => g.group_code === code)?.restricted_voices ?? '—'
    const blocked = !snapshot?.capabilities.can_publish && after.some(c => c.enabled)
    const canSubmit = selected != null && !unchanged && !assigning && !blocked && after.length > 0

    const options: SelectOption[] = activeGroups.map((group) => ({
        value: group.group_code,
        label: group.display_name,
        description: group.group_code,
    }))

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!canSubmit || !selected) return
        onConfirm(selected.group_code)
    }

    const name = member ? member.display_name || member.username : ''

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="md"
            icon={<Icon icon={UserRoundCog} size={18} className="text-ember-300" />}
            title={t('admin.accounts.assign.title')}
        >
            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                {member && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-parchment-50/[.08] bg-ink-700/60 px-3.5 py-3">
                        <div className="min-w-0">
                            <p className="font-ui text-[11px] uppercase tracking-[0.08em] text-parchment-500">
                                {t('admin.accounts.assign.subject')}
                            </p>
                            <p className="truncate font-ui text-sm font-semibold text-parchment-50">
                                {name} <span className="font-mono text-meta font-normal text-parchment-400">@{member.username}</span>
                            </p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                            <span className="font-ui text-[11px] uppercase tracking-[0.08em] text-parchment-500">
                                {t('admin.accounts.assign.currentGroup')}
                            </span>
                            <Badge tone="neutral">{member.group_code}</Badge>
                        </div>
                    </div>
                )}

                <Field label={t('admin.accounts.assign.planLabel')}>
                    <Select
                        options={options}
                        value={groupCode || null}
                        onChange={setGroupCode}
                        placeholder={t('admin.accounts.assign.planPlaceholder')}
                        disabled={assigning}
                    />
                </Field>

                {unavailable && <Callout tone="warning">{t('moderation.errors.unavailable')}</Callout>}
                {!unchanged && snapshot && <div className="space-y-2 text-xs text-fg-subtle">
                    <strong>{t('moderation.ops.features')}</strong>
                    <p>{flags.map(k => (selected?.feature_flags[k] ? '+ ' : '− ') + t('featureFlags.labels.' + k, { defaultValue:k })).join(' · ') || t('moderation.ops.same')}</p>
                    <p>{t('moderation.ops.groupVoices')} · {restricted(member?.group_code)} → {restricted(groupCode)}</p>
                    <div className="grid grid-cols-[1fr_auto] gap-1">
                        {after.map(c => {
                            const prev = before.find(x => x.service === c.service)
                            const state = (v: typeof c) => t(!v.enabled ? 'moderation.ops.off' : v.allow_profile_override ? 'moderation.profileOn' : 'moderation.on')
                            return <div className="contents" key={c.service}>
                                <span>{t('moderation.services.' + c.service)}</span>
                                <span>{prev ? state(prev) : '—'} → {state(c)}</span>
                            </div>
                        })}
                    </div>
                    {blocked && <Callout tone="warning">{t('moderation.ops.locked')}</Callout>}
                </div>}
                <Callout tone="info" icon={<Icon icon={Info} size={16} />}>
                    {t('admin.accounts.assign.customNote')}
                </Callout>

                <div className="flex justify-end gap-2 pt-1">
                    <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={assigning}>
                        {t('admin.common.cancel')}
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={!canSubmit}
                        iconLeft={assigning ? <Icon icon={Loader2} size={15} className="animate-spin" /> : undefined}
                    >
                        {t('admin.accounts.assign.confirm')}
                    </Button>
                </div>
            </form>
        </Modal>
    )
}
