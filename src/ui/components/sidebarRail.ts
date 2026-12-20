/**
 * Geometry and tone shared by every control on the sidebar rail: nav links, the
 * tasks and status buttons, and their counts.
 *
 * Desktop rows are 36px with 2px between them so the whole rail fits a
 * laptop-height window without scrolling; the touch drawer (`panel`) keeps 40px
 * rows. The base classes are the icon-only state, and the labelled row applies
 * from `lg` only while the rail is expanded, so a control never carries two
 * `lg:` utilities that fight (`cx` joins class names, it does not merge them).
 */
import { cx } from '../primitives'

export const RAIL_CONTROL =
    'relative inline-flex shrink-0 items-center gap-3 rounded-md font-ui text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500'

/** Size and alignment of a rail control: a full row in `panel`, otherwise the responsive rail. */
export function railLayout(panel: boolean, collapsed: boolean): string {
    if (panel) return 'h-10 w-full justify-start px-3'
    return cx('h-9 w-9 justify-center px-0', !collapsed && 'lg:w-full lg:justify-start lg:px-2.5')
}

/** Label visibility: always shown in `panel`, from `lg` on the expanded rail. */
export function railLabel(panel: boolean, collapsed: boolean): string {
    return cx('min-w-0 truncate', panel ? 'inline' : cx('hidden', !collapsed && 'lg:inline'))
}

/** The one-row box a `Tooltip` wraps around a rail control. */
export function railSlot(panel: boolean): string {
    return cx('flex w-full items-center justify-center', panel ? 'h-10' : 'h-9')
}

export type RailTone = 'current' | 'open' | 'idle'

/**
 * `current` is the only ember fill on the rail: it means "you are here". A
 * control whose menu or popover is open gets the neutral highlight instead.
 */
export function railTone(tone: RailTone): string {
    if (tone === 'current') return 'bg-ember-500/15 font-semibold text-ember-400 hover:bg-ember-500/20'
    if (tone === 'open') return 'bg-parchment-50/[.05] font-medium text-parchment-50'
    return 'font-medium text-parchment-200 hover:bg-parchment-50/[.05] hover:text-parchment-50'
}

/**
 * A count on a rail control: at the end of a labelled row, on the control's
 * corner on the icon rail. Ember counts what is unread, arcane what the AI is
 * still working on.
 */
export function railCount(kind: 'unread' | 'running', panel: boolean, collapsed: boolean): string {
    return cx(
        'inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full px-1 font-ui text-meta font-bold leading-none',
        kind === 'unread' ? 'bg-ember-500 text-on-ember' : 'bg-arcane-500 text-ink-900',
        panel ? 'ml-auto' : cx('absolute -right-1 -top-1 ring-2 ring-ink-900', !collapsed && 'lg:static lg:ml-auto lg:ring-0'),
    )
}
