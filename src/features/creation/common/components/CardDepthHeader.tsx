/**
 * CardDepthHeader — heads a creator's optional categories: how far the card is
 * from holding a scene, the one step that moves it forward, and a review of
 * everything the card is missing. It orients; it never blocks a save.
 */
import { useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Check, Circle, ListChecks, TriangleAlert, type LucideIcon } from 'lucide-react'
import { Button, Icon, cx } from '@/ui/primitives'
import { CARD_DEPTH_MAX, type CardDepthLevel } from '../engine/cardDepth'
import type { ReviewTone } from '../engine/cardReview'

export interface CardDepthStep {
    text: ReactNode
    /** Names the action that takes the author to the step. Without it the step is only read. */
    actionLabel?: string
    onAction?: () => void
}

/** One line of the review: what was found and, when the author can act on it here, the button that does. */
export interface CardReviewItem {
    id: string
    tone: ReviewTone
    text: string
    /** Names what the button does. Without it the finding is only read. */
    actionLabel?: string
    onAction?: () => void
}

export interface CardDepthHeaderProps {
    level: CardDepthLevel
    step: CardDepthStep
    /** Anchor of the heading, for the region it labels. */
    headingId?: string
    /** The findings of the local review. Without it the header offers no review. */
    review?: CardReviewItem[]
}

const STEPS = Array.from({ length: CARD_DEPTH_MAX }, (_, index) => index + 1)

const TONE: Record<ReviewTone, { icon: LucideIcon; className: string }> = {
    ok: { icon: Check, className: 'text-verdant-500' },
    todo: { icon: Circle, className: 'text-parchment-400' },
    warn: { icon: TriangleAlert, className: 'text-amber-500' },
}

function CardReviewList({ id, items }: { id: string; items: CardReviewItem[] }) {
    const { t } = useTranslation()
    const region = useRef<HTMLElement>(null)
    const open = items.filter((item) => item.tone !== 'ok').length
    return (
        <section
            ref={region}
            id={id}
            tabIndex={-1}
            aria-label={t('creatorAids.review.title')}
            className="rounded-md border border-line-faint bg-ink-700 px-3 py-2.5"
        >
            <p className="font-ui text-label font-semibold text-parchment-100">
                {open > 0 ? t('creatorAids.review.open', { count: open }) : t('creatorAids.review.clear')}
            </p>
            <ul className="mt-1 flex flex-col divide-y divide-line-faint">
                {items.map((item, index) => {
                    const tone = TONE[item.tone]
                    const { onAction } = item
                    return (
                        <li key={item.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 py-2">
                            <Icon icon={tone.icon} size={16} className={cx('shrink-0', tone.className)} />
                            <span id={`${id}-${index}`} className="min-w-40 flex-1 font-ui text-label text-parchment-100">
                                {item.text}
                            </span>
                            {item.actionLabel && onAction && (
                                <Button
                                    variant="secondary"
                                    size="xs"
                                    aria-describedby={`${id}-${index}`}
                                    onClick={(event) => {
                                        const button = event.currentTarget
                                        onAction()
                                        // A fix can settle its own finding: the focus stays in the review.
                                        requestAnimationFrame(() => {
                                            if (!button.isConnected) region.current?.focus()
                                        })
                                    }}
                                >
                                    {item.actionLabel}
                                </Button>
                            )}
                        </li>
                    )
                })}
            </ul>
            <p className="mt-1.5 font-ui text-caption text-parchment-400">{t('creatorAids.review.local')}</p>
        </section>
    )
}

export function CardDepthHeader({ level, step, headingId, review }: CardDepthHeaderProps) {
    const { t } = useTranslation()
    const [reviewOpen, setReviewOpen] = useState(false)
    const reviewId = useId()
    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                <h2 id={headingId} className="font-ui text-eyebrow font-semibold uppercase text-parchment-300">
                    {t('creation.common.depth.heading')}
                </h2>
                <p className="font-ui text-caption text-parchment-300">{t('creation.common.depth.note')}</p>
                {/* The level and its review wrap as one, so the button never ends up alone on a line. */}
                <div className="ml-auto flex items-center gap-2">
                    <p className="flex items-center gap-2 font-ui text-label font-medium text-parchment-200">
                        <span>
                            {t('creation.common.depth.level')}{' '}
                            <strong className="font-medium">{t(`creation.common.depth.levels.${level}`)}</strong>
                        </span>
                        <span
                            role="img"
                            aria-label={t('creation.common.depth.levelOf', { level, max: CARD_DEPTH_MAX })}
                            className="flex items-center gap-1"
                        >
                            {STEPS.map((position) => (
                                <span
                                    key={position}
                                    className={cx('size-2 rounded-full', position <= level ? 'bg-ember-500' : 'bg-ink-500')}
                                />
                            ))}
                        </span>
                    </p>
                    {review && (
                        <Button
                            variant="ghost"
                            size="xs"
                            aria-expanded={reviewOpen}
                            aria-controls={reviewOpen ? reviewId : undefined}
                            onClick={() => setReviewOpen((open) => !open)}
                            iconLeft={<Icon icon={ListChecks} size={14} />}
                        >
                            {t('creatorAids.review.button')}
                        </Button>
                    )}
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-md border border-line-faint bg-ink-700 px-3 py-2">
                <p className="min-w-48 flex-1 font-ui text-label text-parchment-100">
                    <strong className="mr-2 text-eyebrow font-semibold uppercase text-parchment-300">{t('creation.common.depth.nextStep')}</strong>
                    {step.text}
                </p>
                {step.actionLabel && step.onAction && (
                    <Button variant="secondary" size="xs" onClick={step.onAction} iconRight={<Icon icon={ArrowRight} size={14} />}>
                        {step.actionLabel}
                    </Button>
                )}
            </div>
            {review && reviewOpen && <CardReviewList id={reviewId} items={review} />}
        </div>
    )
}
