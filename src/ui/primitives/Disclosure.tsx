/**
 * Reverie disclosure row — a header that opens and closes the panel under it.
 * Closed, it shows a title and, at its right, a one-line summary of what the
 * panel holds; `keepSummary` keeps a short one (a count) while it is open too.
 * The chevron sits before the title and turns when the row opens.
 *
 * The panel stays mounted while closed, so whatever lives in it (a form field,
 * a running job) keeps its state. The row says whether it is open in `data-open`,
 * so a grid of rows can give an open one the full width.
 */
import { useId, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { cx } from './cx'
import { Icon } from './Icon'

export interface DisclosureProps {
    title: ReactNode
    /** One line shown beside the title while the row is closed. */
    summary?: ReactNode
    /** Keep the summary while the row is open: for a short one, such as how many of its fields hold something. */
    keepSummary?: boolean
    icon?: ReactNode
    /** Controlled state. Leave it out and the row keeps its own. */
    open?: boolean
    defaultOpen?: boolean
    onOpenChange?: (open: boolean) => void
    /** Controls at the right of the header, outside the toggle (a menu, a remove button). */
    actions?: ReactNode
    /** Anchor id of the row. */
    id?: string
    /** Heading level of the title. */
    headingLevel?: 2 | 3 | 4
    className?: string
    children: ReactNode
}

export function Disclosure({
    title,
    summary,
    keepSummary = false,
    icon,
    open,
    defaultOpen = false,
    onOpenChange,
    actions,
    id,
    headingLevel = 3,
    className,
    children,
}: DisclosureProps) {
    const [ownOpen, setOwnOpen] = useState(defaultOpen)
    const isOpen = open ?? ownOpen
    const reactId = useId()
    const titleId = `${reactId}-title`
    const summaryId = `${reactId}-summary`
    const panelId = `${reactId}-panel`
    const showSummary = summary != null && (keepSummary || !isOpen)
    const Heading = `h${headingLevel}` as 'h2' | 'h3' | 'h4'

    const toggle = () => {
        if (open === undefined) setOwnOpen(!isOpen)
        onOpenChange?.(!isOpen)
    }

    return (
        <section
            id={id}
            data-open={isOpen}
            className={cx(
                'min-w-0 rounded-md border border-line-faint transition-colors',
                isOpen ? 'bg-ink-700' : 'bg-ink-700/70',
                className,
            )}
        >
            <div className="flex items-center gap-1">
                <Heading className="min-w-0 flex-1">
                    <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        aria-labelledby={titleId}
                        aria-describedby={showSummary ? summaryId : undefined}
                        onClick={toggle}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-parchment-50/5"
                    >
                        <Icon
                            icon={ChevronRight}
                            size={16}
                            className={cx('shrink-0 text-parchment-400 transition-transform', isOpen && 'rotate-90')}
                        />
                        {icon && <span className="flex shrink-0 text-ember-400">{icon}</span>}
                        <span id={titleId} className="min-w-0 flex-1 font-ui text-label font-semibold text-parchment-100">
                            {title}
                        </span>
                        {/* Keeps the title and the summary apart in the heading's text. */}
                        {showSummary && ' '}
                        {/* The title wraps before the summary is cut: the summary keeps up to half the row. */}
                        {showSummary && (
                            <span id={summaryId} className="ml-auto max-w-1/2 shrink-0 truncate pl-2 text-right font-ui text-caption font-normal text-parchment-300">
                                {summary}
                            </span>
                        )}
                    </button>
                </Heading>
                {actions && <div className="flex shrink-0 items-center gap-1 pr-2">{actions}</div>}
            </div>
            <div
                id={panelId}
                role="region"
                aria-labelledby={titleId}
                hidden={!isOpen}
                className="px-3.5 pb-3.5 pt-1"
            >
                {children}
            </div>
        </section>
    )
}
