/**
 * Shared trigger, panel and confirmation for the model pickers.
 * A pure view: the caller builds the rows, says what the trigger shows, and
 * receives the pick.
 */
import { useCallback, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ChevronDown, Loader2, RotateCw, X, type LucideIcon } from 'lucide-react'
import {
    Button, Combobox, Icon, IconButton, Popover, controlBaseClass, cx, useFieldContext, type ComboboxGroup,
} from '@/ui/primitives'
import { BOX, CHIP_TONE, DOT, type PickerTone, type PickerVariant } from './pickerParts'

export interface PickerViewProps {
    /** What is chosen here ("Image model"): the panel's title and the start of the trigger's name. */
    label: string
    variant?: PickerVariant
    /** Allow the name, price and state to wrap when all three matter before a purchase. */
    wrapField?: boolean
    /** `loading`: a skeleton of the trigger's size. `failed`: the list could not be read; the panel offers a retry. */
    status?: 'loading' | 'ready' | 'failed'
    /** The glyph that leads the trigger. */
    icon: LucideIcon
    groups: ComboboxGroup[]
    /** The selected row. */
    value: string | null
    /** What the trigger says: the choice in force, and a short state beside it. */
    shown: { name: string; price?: string; state?: string; tone?: PickerTone; origin?: string; struck?: boolean }
    saving?: boolean
    /** Changing is off. The panel still opens, read-only. */
    disabled?: boolean
    /** Above the rows, scrolling with them: what the user should know before picking. */
    notes?: ReactNode | ((pick: (value: string) => void) => ReactNode)
    /** A managed activity has a summary instead of a list. */
    summary?: ReactNode
    /** Optional choice of scope, outside the scrolling list. */
    scope?: ReactNode
    listKey?: string
    onOpen?: () => void
    /** Below the rows, scrolling with them: detail about the choice in force (its key, for example). */
    detail?: ReactNode
    /** Persisted changes announce success only after the host confirms them. */
    onChange: (value: string) => void | Promise<boolean | undefined>
    triggerRef?: RefObject<HTMLButtonElement | null>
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

function PanelNotes({ notes, pick }: { notes: PickerViewProps['notes']; pick: (value: string) => void }) {
    return typeof notes === 'function' ? notes(pick) : notes
}

export function PickerView({ label, variant = 'field', status = 'ready', icon, groups, value, shown, saving = false, disabled = false,
    notes, detail, summary, scope, listKey, onOpen, onChange, keepOpen, loadingLabel, failedText, emptyText, onRetry, manage, searchAbove = 7, onSearch, announce,
    defaultOpen = false, className, triggerRef: anchor, wrapField = false }: PickerViewProps) {
    const { t } = useTranslation()
    const field = useFieldContext()
    const ownTrigger = useRef<HTMLButtonElement>(null)
    const triggerRef = anchor ?? ownTrigger
    const [open, setOpen] = useState(defaultOpen)
    const [announcement, setAnnouncement] = useState('')
    const pickSerial = useRef(0)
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
        if (disabled) return
        if (!keepOpen?.(next)) setOpen(false)
        if (next === value) return
        const serial = ++pickSerial.current
        const saved = onChange(next)
        if (!saved) {
            setAnnouncement(announce?.(next) ?? '')
            return
        }
        setAnnouncement('')
        const report = (ok: boolean | undefined) => {
            if (ok !== undefined && serial === pickSerial.current) setAnnouncement(ok ? announce?.(next) ?? '' : t('aiModels.selection.notSaved'))
        }
        void saved.then(report, () => report(false))
    }

    const wrap = variant === 'field' && wrapField
    const name = <span className={cx('min-w-0', wrap ? 'wrap-anywhere' : 'truncate', shown.struck && 'line-through decoration-fg-faint')}>{shown.name}</span>
    const subtitle = [shown.state, !saving && shown.origin].filter(Boolean).join(' · ')
    const before = notes && <PanelNotes notes={notes} pick={pick} />
    const dot = DOT[tone] && <span aria-hidden className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT[tone])} />
    const chevron = <Icon icon={ChevronDown} size={variant === 'chip' ? 13 : 16}
        className={cx('shrink-0 opacity-70 transition-transform', open && 'rotate-180')} />
    const common = {
        // A server-side filter starts over with the panel: the list it shows is the unfiltered one.
        ref: triggerRef, type: 'button' as const, onClick: () => {
            if (!open) {
                // A pointer press need not focus a button. Give the layer the
                // correct return point even when a different picker had focus.
                triggerRef.current?.focus({ preventScroll: true })
                onOpen?.()
                onSearch?.('')
            }
            setOpen(!open)
        },
        'aria-haspopup': 'dialog' as const, 'aria-expanded': open,
        'aria-label': [[`${label}: ${shown.name}`, shown.price].filter(Boolean).join(' · '), shown.state].filter(Boolean).join(', '),
        ...fieldProps,
    }
    const trigger = variant === 'chip'
        ? <button {...common} title={label} className={cx('inline-flex shrink-0 items-center gap-1.5 border px-2.5 font-ui text-caption transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-arcane-400/60', BOX.chip, CHIP_TONE[tone], className)}>
            {saving ? <Loader2 size={13} aria-hidden className="shrink-0 animate-spin" /> : <Icon icon={leading} size={13} className="shrink-0" />}
            {dot}
            <span className="flex min-w-0 flex-1 text-left">{name}</span>
            {shown.price && <span className="shrink-0 whitespace-nowrap">{shown.price}</span>}
            {chevron}
        </button>
        : variant === 'row' ? <button {...common} className={cx('flex items-center justify-between gap-3 border border-line bg-ink-700 px-3 py-2 text-left font-ui transition-colors hover:bg-ink-600',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-arcane-400/60', BOX.row, className)}>
            <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-body text-fg">{dot}{name}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-caption text-fg-subtle">
                    {saving && <Loader2 size={12} aria-hidden className="shrink-0 animate-spin" />}
                    <span className="min-w-0 truncate">{subtitle}</span>
                </span>
            </span>
            {chevron}
        </button>
        : <button {...common} className={cx(controlBaseClass, 'flex cursor-pointer items-center justify-between gap-2 px-3.5 text-left text-body',
            wrap ? 'min-h-11 py-1.5 max-[24rem]:gap-1 max-[24rem]:px-1.5' : BOX.field, className)}>
            <span className={cx('flex min-w-0 flex-1 items-center gap-2', wrap && 'max-[24rem]:gap-1')}>
                {saving ? <Loader2 size={15} aria-hidden className="shrink-0 animate-spin text-fg-subtle" />
                    : <Icon icon={leading} size={15} className={cx('shrink-0 text-arcane-300', wrap && 'max-[24rem]:hidden')} />}
                {dot}
                <span className={wrap ? 'flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 wrap-anywhere' : 'contents'}>
                    {name}
                    {shown.price && <span className={cx('text-caption', !wrap && 'shrink-0 whitespace-nowrap')}>· {shown.price}</span>}
                    {subtitle && <span className={cx('text-caption text-fg-subtle', !wrap && 'max-w-[45%] shrink-0 truncate')}>· {subtitle}</span>}
                </span>
            </span>
            {chevron}
        </button>

    return <>
        {trigger}
        <span role="status" aria-live="polite" className="sr-only">{announcement}</span>
        <Popover open={open} onClose={close} anchorRef={triggerRef} label={label} contentKey={`${count}|${status}|${value}|${listKey ?? ""}`}>
            <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-2 pt-3">
                <p className="min-w-0 truncate font-ui text-label font-semibold text-fg">{label}</p>
                <IconButton label={t('aiModels.close')} size="sm" onClick={close}><X size={15} /></IconButton>
            </div>
            {failed ? <div className="flex items-center justify-between gap-3 px-3 pb-3">
                <p role="alert" className="font-ui text-caption text-fg-muted">{failedText}</p>
                {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>{t('aiModels.retry')}</Button>}
            </div> : summary ? <div className="min-h-0 overflow-y-auto pb-3 font-ui">{before}{summary}</div> : count > 0 || onSearch
                ? <Combobox key={listKey} label={label} groups={groups} value={value} onChange={pick} disabled={disabled} before={before} after={detail}
                    searchable={onSearch !== undefined || count > searchAbove} onSearch={onSearch}
                    searchPlaceholder={t('aiModels.search')} emptyText={onSearch ? emptyText : t('aiModels.noMatch')} />
                : <div className="min-h-0 overflow-y-auto pb-3 font-ui">
                    {before}
                    {emptyText && <p className="px-3 text-caption text-fg-subtle">{emptyText}</p>}
                    {detail}
                </div>}
            {!failed && scope}
            {manage && <div className="shrink-0 border-t border-line px-1.5 py-1.5">
                <Button variant="ghost" size="sm" onClick={() => { close(); manage.onClick() }}>
                    {manage.label}<Icon icon={ArrowRight} size={14} />
                </Button>
            </div>}
        </Popover>
    </>
}
