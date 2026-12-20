/**
 * Reverie combobox — a grouped list that only accepts listed values, with an
 * optional filter.
 *
 * It is the open list itself, not a trigger: place it in a `Popover`, a
 * dialog or a page. With `searchable` it follows the APG combobox-with-listbox
 * pattern (focus stays in the input, `aria-activedescendant` tracks the row);
 * without it the listbox takes focus and the arrow keys move through it.
 * A disabled option can be reached with the keys, so its reason can be read,
 * but it cannot be chosen.
 */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, Search } from 'lucide-react'
import { cx } from './cx'
import { Icon } from './Icon'

export interface ComboboxOption<T extends string = string> {
    value: T
    label: string
    /** A spoken label when an option needs more than its visible first line to be identified. */
    accessibleLabel?: string
    /** A second line: what the option is, or why it cannot be chosen. */
    description?: ReactNode
    /** Text the filter also matches (a vendor, an ID). */
    keywords?: string[]
    /** Shown at the end of the row, before the check. */
    trailing?: ReactNode
    disabled?: boolean
}

export interface ComboboxGroup<T extends string = string> {
    id: string
    label?: string
    options: ComboboxOption<T>[]
}

interface ComboboxProps<T extends string> {
    /** Accessible name of the list. */
    label: string
    groups: ComboboxGroup<T>[]
    value: T | null
    onChange: (value: T) => void
    searchable?: boolean
    searchPlaceholder?: string
    /** Shown when the filter matches nothing. */
    emptyText: string
    /** Read-only: the rows can be moved through, none can be chosen. */
    disabled?: boolean
    /** Content that scrolls with the list, above it (a notice about the list). The filter stays in place over both. */
    before?: ReactNode
    /** Content that scrolls with the list, below it (for example a disclosure of what is not offered). */
    after?: ReactNode
    /**
     * The caller answers the filter (a search the server runs): called with what was typed, and `groups` are
     * shown as given. Without it the list filters what it was handed.
     */
    onSearch?: (query: string) => void
    className?: string
}

export function Combobox<T extends string>({ label, groups, value, onChange, searchable = false, searchPlaceholder,
    emptyText, disabled = false, before, after, onSearch, className }: ComboboxProps<T>) {
    const baseId = useId()
    const listRef = useRef<HTMLDivElement>(null)
    const scrollerRef = useRef<HTMLDivElement>(null)
    const [query, setQuery] = useState('')
    const [active, setActive] = useState<T | null>(value)

    const visible = useMemo(() => {
        const needle = query.trim().toLowerCase()
        if (!needle || onSearch) return groups.filter(group => group.options.length > 0)
        return groups.map(group => ({
            ...group,
            options: group.options.filter(option => [option.label, ...(option.keywords ?? [])].some(text => text.toLowerCase().includes(needle))),
        })).filter(group => group.options.length > 0)
    }, [groups, query, onSearch])
    const flat = useMemo(() => visible.flatMap(group => group.options), [visible])
    // The active row is always one that is on screen: the one moved to, else the selected one, else the first that can be chosen.
    const current = flat.find(option => option.value === active) ?? flat.find(option => option.value === value)
        ?? flat.find(option => !option.disabled) ?? flat[0] ?? null
    const optionId = (optionValue: T) => `${baseId}-option-${flat.findIndex(option => option.value === optionValue)}`

    // The active row is scrolled into view when the list opens on a selected row, and after the keys or the
    // filter moved it. A row under the pointer is already in view, and a list that opens with nothing selected
    // stays at its top, where `before` is.
    const reveal = useRef(value !== null && groups.some(group => group.options.some(option => option.value === value)))
    // True from a reveal until the reader scrolls on their own.
    const following = useRef(false)
    const showActiveRow = () => {
        const row = listRef.current?.querySelector<HTMLElement>('[data-active]')
        row?.scrollIntoView?.({ block: 'nearest' })
        // The first row of a group brings the group's heading with it.
        const heading = row?.previousElementSibling
        if (heading instanceof HTMLElement && heading.dataset.heading !== undefined) heading.scrollIntoView?.({ block: 'nearest' })
    }
    useEffect(() => {
        if (!current || !reveal.current) return
        reveal.current = false
        following.current = true
        showActiveRow()
    }, [current?.value, flat.length]) // eslint-disable-line react-hooks/exhaustive-deps -- the row to reveal is identified by its value and position
    // A host that sizes the list after its first paint (a popover measuring the room it has) must not
    // leave the revealed row outside it.
    useEffect(() => {
        const scroller = scrollerRef.current
        if (!scroller || typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(() => { if (following.current) showActiveRow() })
        observer.observe(scroller)
        return () => observer.disconnect()
    }, [])
    const stopFollowing = () => { following.current = false }

    const choose = (option: ComboboxOption<T> | null) => {
        if (!option || option.disabled || disabled) return
        onChange(option.value)
    }

    const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        const index = current ? flat.indexOf(current) : -1
        const move = (next: number) => {
            event.preventDefault()
            const target = flat[Math.max(0, Math.min(flat.length - 1, next))]
            if (!target) return
            reveal.current = true
            setActive(target.value)
        }
        if (event.key === 'ArrowDown') move(index + 1)
        else if (event.key === 'ArrowUp') move(index - 1)
        // In the filter these two move the caret, as in any text field.
        else if (event.key === 'Home' && !searchable) move(0)
        else if (event.key === 'End' && !searchable) move(flat.length - 1)
        else if (event.key === 'Enter' || (event.key === ' ' && !searchable)) {
            event.preventDefault()
            choose(current)
        }
    }

    const listId = `${baseId}-list`
    const activeId = current ? optionId(current.value) : undefined

    return <div className={cx('flex min-h-0 flex-col', className)}>
        {searchable && <div className="relative shrink-0 px-3 pb-2">
            <Icon icon={Search} size={15} className="pointer-events-none absolute left-5.5 top-2.5 text-fg-faint" />
            <input type="text" role="combobox" data-autofocus aria-label={searchPlaceholder ?? label} aria-expanded="true" aria-controls={listId}
                aria-activedescendant={activeId} aria-autocomplete="list" autoComplete="off" spellCheck={false}
                placeholder={searchPlaceholder} value={query} onKeyDown={onKeyDown}
                onChange={event => { reveal.current = true; setQuery(event.target.value); setActive(null); onSearch?.(event.target.value) }}
                className="h-9 w-full rounded-md border border-line bg-ink-700 pl-8 pr-3 font-ui text-label text-fg placeholder:text-fg-faint" />
        </div>}
        {/* One scroll area for the list and what surrounds it; the filter stays in place above. */}
        <div ref={scrollerRef} onWheel={stopFollowing} onTouchMove={stopFollowing} onPointerDown={stopFollowing}
            className="min-h-0 flex-1 overflow-y-auto">
            {before}
            <div ref={listRef} id={listId} role="listbox" aria-label={label} aria-disabled={disabled || undefined}
                {...(searchable ? {} : { tabIndex: 0, 'data-autofocus': true, 'aria-activedescendant': activeId, onKeyDown })}
                className="px-1.5 pb-1.5 outline-none focus-visible:outline-none">
                {flat.length === 0 && <p role="status" className="px-2 py-3 text-caption text-fg-subtle">{emptyText}</p>}
                {visible.map(group => {
                    const headingId = `${baseId}-group-${group.id}`
                    return <div key={group.id} role="group" aria-labelledby={group.label ? headingId : undefined}>
                        {group.label && <p id={headingId} data-heading className="px-2 pb-1 pt-2.5 font-ui text-eyebrow uppercase text-fg-subtle">{group.label}</p>}
                        {group.options.map(option => {
                            const selected = option.value === value
                            const isActive = option.value === current?.value
                            return <div key={option.value} id={optionId(option.value)} role="option" aria-selected={selected} aria-label={option.accessibleLabel}
                                data-active={isActive || undefined}
                                aria-disabled={option.disabled || disabled || undefined}
                                onPointerMove={() => { if (!isActive) setActive(option.value) }}
                                onClick={() => choose(option)}
                                className={cx('flex items-start gap-2 rounded-sm px-2 py-2 font-ui',
                                    option.disabled || disabled ? 'cursor-default' : 'cursor-pointer',
                                    isActive && 'bg-ink-700 ring-1 ring-inset ring-line',
                                    option.disabled ? 'text-fg-faint' : 'text-fg')}>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-label">{option.label}</span>
                                    {option.description && <span className={cx('mt-0.5 block text-caption leading-snug',
                                        option.disabled ? 'text-fg-faint' : 'text-fg-subtle')}>{option.description}</span>}
                                </span>
                                {option.trailing}
                                {selected && <Icon icon={Check} size={15} className="mt-0.5 shrink-0 text-ember-400" />}
                            </div>
                        })}
                    </div>
                })}
            </div>
            {after}
        </div>
    </div>
}
