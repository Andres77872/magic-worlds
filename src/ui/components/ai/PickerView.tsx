/**
 * The picker over a plain list of choices: the trigger and the panel of the
 * model picker, for the choices that are not a text model (an image model, a
 * music model). Same box from first paint, same panel, same list.
 *
 * A pure view: the caller builds the rows, says what the trigger shows, and
 * receives the pick.
 */
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ChevronDown, Loader2, RotateCw, X, type LucideIcon } from 'lucide-react'
import {
    Button, Combobox, Icon, IconButton, Popover, controlBaseClass, cx, useFieldContext, type ComboboxGroup,
} from '@/ui/primitives'
import { BOX, CHIP_TONE, DOT, type PickerTone } from './pickerParts'

export interface PickerViewProps {
    /** What is chosen here ("Image model"): the panel's title and the start of the trigger's name. */
    label: string
    variant?: 'chip' | 'field'
    /** `loading`: a skeleton of the trigger's size. `failed`: the list could not be read; the panel offers a retry. */
    status?: 'loading' | 'ready' | 'failed'
    /** The glyph that leads the trigger. */
    icon: LucideIcon
    groups: ComboboxGroup[]
    /** The selected row. */
    value: string | null
    /** What the trigger says: the choice in force, and a short state beside it. */
    shown: { name: string; state?: string; tone?: PickerTone }
    saving?: boolean
    /** Changing is off. The panel still opens, read-only. */
    disabled?: boolean
    /** Above the rows, scrolling with them: what the user should know before picking. */
    notes?: ReactNode
    /** Below the rows, scrolling with them: detail about the choice in force (its key, for example). */
    detail?: ReactNode
    onChange: (value: string) => void
    /** A pick that leaves something to do in the panel (a key to enter) keeps it open. */
    keepOpen?: (value: string) => boolean
    loadingLabel: string
    failedText: string
    emptyText: string
    onRetry?: () => void
    /** A way to the settings of what is chosen here, at the foot of the panel. */
    manage?: { label: string; onClick: () => void }
    /** The filter appears above this many rows. */
    searchAbove?: number
    /** The caller answers the filter (a search the server runs): the filter is always shown, and `groups` are shown as given. */
    onSearch?: (query: string) => void
    /** Announced to screen readers after a pick ("Image model changed to …"). */
    announce?: (value: string) => string
    /** Starts open (stories and visual review). */
    defaultOpen?: boolean
    className?: string
}

export function PickerView({ label, variant = 'field', status = 'ready', icon, groups, value, shown, saving = false, disabled = false,
    notes, detail, onChange, keepOpen, loadingLabel, failedText, emptyText, onRetry, manage, searchAbove = 7, onSearch, announce,
    defaultOpen = false, className }: PickerViewProps) {
    const { t } = useTranslation()
    const field = useFieldContext()
    const triggerRef = useRef<HTMLButtonElement>(null)
    const [open, setOpen] = useState(defaultOpen)
    const [announcement, setAnnouncement] = useState('')
    const close = useCallback(() => setOpen(false), [])
    const count = groups.reduce((total, group) => total + group.options.length, 0)

    const fieldProps = variant === 'field' && field ? { id: field.id, 'aria-describedby': field.describedById } : {}
    if (status === 'loading') {
        return <span role="status" aria-label={loadingLabel} {...fieldProps}
            className={cx('inline-block shrink-0 bg-ink-700 shimmer-arcane', BOX[variant], variant !== 'chip' && 'block', className)} />
    }

    const failed = status === 'failed'
    const tone: PickerTone = failed ? 'muted' : shown.tone ?? 'model'
    const leading = failed ? RotateCw : icon
    const pick = (next: string) => {
        if (!keepOpen?.(next)) setOpen(false)
        if (next === value) return
        setAnnouncement(announce?.(next) ?? '')
        onChange(next)
    }

    const dot = DOT[tone] && <span aria-hidden className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT[tone])} />
    const chevron = <Icon icon={ChevronDown} size={variant === 'chip' ? 13 : 16}
        className={cx('shrink-0 opacity-70 transition-transform', open && 'rotate-180')} />
    const common = {
        // A server-side filter starts over with the panel: the list it shows is the unfiltered one.
        ref: triggerRef, type: 'button' as const, onClick: () => { if (!open) onSearch?.(''); setOpen(!open) },
        'aria-haspopup': 'dialog' as const, 'aria-expanded': open,
        'aria-label': [`${label}: ${shown.name}`, shown.state].filter(Boolean).join(', '),
        ...fieldProps,
    }
    const trigger = variant === 'chip'
        ? <button {...common} title={label} className={cx('inline-flex shrink-0 items-center gap-1.5 border px-2.5 font-ui text-caption transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-arcane-400/60', BOX.chip, CHIP_TONE[tone], className)}>
            {saving ? <Loader2 size={13} aria-hidden className="shrink-0 animate-spin" /> : <Icon icon={leading} size={13} className="shrink-0" />}
            {dot}
            <span className="flex min-w-0 flex-1 text-left"><span className="min-w-0 truncate">{shown.name}</span></span>
            {chevron}
        </button>
        : <button {...common} className={cx(controlBaseClass, 'flex cursor-pointer items-center justify-between gap-2 px-3.5 text-left text-body', BOX.field, className)}>
            <span className="flex min-w-0 flex-1 items-center gap-2">
                {saving ? <Loader2 size={15} aria-hidden className="shrink-0 animate-spin text-fg-subtle" />
                    : <Icon icon={leading} size={15} className="shrink-0 text-arcane-300" />}
                {dot}<span className="min-w-0 truncate">{shown.name}</span>
                {shown.state && <span className="shrink-0 text-caption text-fg-subtle">· {shown.state}</span>}
            </span>
            {chevron}
        </button>

    return <>
        {trigger}
        <span role="status" aria-live="polite" className="sr-only">{announcement}</span>
        <Popover open={open} onClose={close} anchorRef={triggerRef} label={label} contentKey={`${count}|${status}|${value}`}>
            <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-2 pt-3">
                <p className="min-w-0 truncate font-ui text-label font-semibold text-fg">{label}</p>
                <IconButton label={t('aiModels.close')} size="sm" onClick={close}><X size={15} /></IconButton>
            </div>
            {failed ? <div className="flex items-center justify-between gap-3 px-3 pb-3">
                <p role="alert" className="font-ui text-caption text-fg-muted">{failedText}</p>
                {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>{t('aiModels.retry')}</Button>}
            </div> : count > 0 || onSearch
                ? <Combobox label={label} groups={groups} value={value} onChange={pick} disabled={disabled} before={notes} after={detail}
                    searchable={onSearch !== undefined || count > searchAbove} onSearch={onSearch}
                    searchPlaceholder={t('aiModels.search')} emptyText={onSearch ? emptyText : t('aiModels.noMatch')} />
                : <div className="min-h-0 overflow-y-auto pb-3 font-ui">
                    {notes}
                    <p className="px-3 text-caption text-fg-subtle">{emptyText}</p>
                </div>}
            {manage && <div className="shrink-0 border-t border-line px-1.5 py-1.5">
                <Button variant="ghost" size="sm" onClick={() => { close(); manage.onClick() }}>
                    {manage.label}<Icon icon={ArrowRight} size={14} />
                </Button>
            </div>}
        </Popover>
    </>
}
