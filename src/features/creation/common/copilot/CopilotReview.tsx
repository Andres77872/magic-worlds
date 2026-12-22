/**
 * What a review found, one line each: how it stands, what it is and, when it can
 * be settled from here, the button that does it. The rules of the app and the
 * copilot's own review read the same way.
 */
import { useRef } from 'react'
import { Check, Circle, TriangleAlert, type LucideIcon } from 'lucide-react'
import { Button, Icon, cx } from '@/ui/primitives'
import type { ReviewTone } from '../engine/cardReview'
import type { CardReviewItem } from '../components/cardReviewItems'
import { CopilotButton } from './copilotParts'

const TONE: Record<ReviewTone, { icon: LucideIcon; className: string }> = {
    ok: { icon: Check, className: 'text-verdant-500' },
    todo: { icon: Circle, className: 'text-parchment-400' },
    warn: { icon: TriangleAlert, className: 'text-amber-500' },
}

interface ReviewListProps {
    items: readonly CardReviewItem[]
    /** The copilot is busy: what it would write waits. */
    busy: boolean
}

export function ReviewList({ items, busy }: ReviewListProps) {
    const list = useRef<HTMLUListElement>(null)
    /** A fix can settle its own finding: the focus stays in the review instead of falling off the page. */
    const act = (button: HTMLElement, action: () => void) => {
        action()
        requestAnimationFrame(() => {
            if (!button.isConnected && document.activeElement === document.body) list.current?.focus({ preventScroll: true })
        })
    }
    return (
        <ul ref={list} tabIndex={-1} className="flex flex-col gap-2 text-label outline-none">
            {items.map((item) => {
                const { actionLabel, onAction } = item
                return (
                    <li key={item.id} className="grid grid-cols-[1.125rem_minmax(0,1fr)_auto] items-start gap-2">
                        <Icon icon={TONE[item.tone].icon} size={16} className={cx('mt-0.5', TONE[item.tone].className)} />
                        <span className={cx('whitespace-pre-wrap', item.tone === 'ok' && 'text-parchment-300')}>{item.text}</span>
                        {actionLabel && onAction && (item.ai ? (
                            <CopilotButton disabled={busy} aria-label={`${actionLabel}: ${item.text}`} onClick={(event) => act(event.currentTarget, onAction)}>
                                {actionLabel}
                            </CopilotButton>
                        ) : (
                            <Button variant="secondary" size="xs" aria-label={`${actionLabel}: ${item.text}`} onClick={(event) => act(event.currentTarget, onAction)}>
                                {actionLabel}
                            </Button>
                        ))}
                    </li>
                )
            })}
        </ul>
    )
}
