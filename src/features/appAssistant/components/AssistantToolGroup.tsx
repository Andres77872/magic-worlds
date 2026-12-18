import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Minus } from 'lucide-react'
import type { AppAssistantTools, McpGroup } from '@/shared/types/appAssistantTools.types'
import { Button, Icon, Switch, cx } from '@/ui/primitives'
import { appGroupTools, MCP_ACTIONS, type ToolGroup } from '../toolCatalog'

type Props = {
    disabled?: boolean
    description?: string
    onChange: (checked: boolean) => void
} & (
    | { mcp?: false; group: ToolGroup; policy: AppAssistantTools; available: boolean | null }
    | { mcp: true; group: McpGroup; checked: boolean }
)

/** Inspecting a group stays available even when its permission cannot be changed. */
export function AssistantToolGroup(props: Props) {
    const { group, disabled, description, onChange } = props
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const id = useId()
    const label = t(`appAssistantTools.${group}`)
    const checked = props.mcp ? props.checked : props.policy.toolsets[props.group]
    const unknown = !props.mcp && props.available === null
    const entries = props.mcp ? null : appGroupTools(props.group, props.policy, props.available === true)
    const active = entries?.filter(entry => entry.enabled).length ?? 0
    const total = entries?.length ?? MCP_ACTIONS[group].length
    const count = entries ? `${unknown ? '–' : active}/${total}` : String(total)
    const summary = props.mcp
        ? t('appAssistantTools.catalog.actions', { label, count })
        : t(unknown ? 'appAssistantTools.catalog.unknown' : 'appAssistantTools.catalog.tools', { label, count })

    return (
        <div className="min-w-0 rounded-lg border border-line-faint bg-surface-raised/70 px-3 py-1.5">
            <div className="flex min-h-9 items-center gap-2">
                <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer wrap-anywhere font-ui text-sm font-semibold text-parchment-50">
                    {label}
                </label>
                <Button variant="ghost" size="xs" aria-label={summary} title={summary}
                    aria-expanded={open} aria-controls={`${id}-details`} onClick={() => setOpen(value => !value)}
                    className="shrink-0 px-1! tabular-nums pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                    iconRight={<Icon icon={ChevronDown} size={14} className={cx('transition-transform', open && 'rotate-180')} />}>
                    {count}
                </Button>
                <Switch id={id} size="sm" checked={checked} disabled={disabled} onChange={onChange}
                    aria-describedby={description ? `${id}-hint` : undefined} />
            </div>
            {description && <p id={`${id}-hint`} className="pb-1 font-ui text-caption text-parchment-300">{description}</p>}
            <div id={`${id}-details`} hidden={!open} className="mt-1 space-y-1.5 border-t border-line-faint pt-2 pb-1 text-caption text-parchment-200">
                {open && (entries ? <>
                    <ul className="space-y-1">
                        {entries.map(({ name, enabled }) => (
                            <li key={name} className="flex items-center gap-2">
                                {!unknown && <>
                                    <Icon icon={enabled ? Check : Minus} size={14} className={cx('shrink-0', enabled && 'text-ember-400')} />
                                    <span className="sr-only">{t(enabled ? 'appAssistantTools.catalog.active' : 'appAssistantTools.catalog.inactive')}</span>
                                </>}
                                <code className="wrap-anywhere font-mono">{name}</code>
                            </li>
                        ))}
                    </ul>
                    {(group === 'cards_edit' || group === 'lorebooks_edit') && <p>{t(`appAssistantTools.catalog.${group}`)}</p>}
                </> : <>
                    <code className="wrap-anywhere font-mono text-arcane-300">mw_{group}</code>
                    <p className="wrap-anywhere">{MCP_ACTIONS[group].join(' · ')}</p>
                </>)}
            </div>
        </div>
    )
}
