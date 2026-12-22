/**
 * CardDepthHeader — heads a creator's optional categories: how far the card is
 * from holding a scene, and the one step that moves it forward. It orients; it
 * never blocks a save.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Plus } from 'lucide-react'
import { Button, Chip, Icon, cx } from '@/ui/primitives'
import { CopilotButton } from '../copilot/copilotParts'
import { CARD_DEPTH_MAX, type CardDepthLevel } from '../engine/cardDepth'

export interface CardDepthStep {
    text: ReactNode
    /** Names the action that takes the author to the step. Without it the step is only read. */
    actionLabel?: string
    onAction?: () => void
    /** The action adds something to the card, and its label is the name of what it adds. */
    adds?: boolean
    /** What the copilot can do about the step. */
    assist?: { label: string; disabled: boolean; onAssist: () => void }
}

export interface CardDepthHeaderProps {
    level: CardDepthLevel
    step: CardDepthStep
    /** Anchor of the heading, for the region it labels. */
    headingId?: string
}

const STEPS = Array.from({ length: CARD_DEPTH_MAX }, (_, index) => index + 1)

export function CardDepthHeader({ level, step, headingId }: CardDepthHeaderProps) {
    const { t } = useTranslation()
    const { actionLabel, onAction, assist } = step
    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                <h2 id={headingId} className="font-ui text-eyebrow font-semibold uppercase text-parchment-300">
                    {t('creation.common.depth.heading')}
                </h2>
                <p className="font-ui text-caption text-parchment-300">{t('creation.common.depth.note')}</p>
                <p className="ml-auto flex items-center gap-2 font-ui text-label font-medium text-parchment-200">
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
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-md border border-line-faint bg-ink-700 px-3 py-2">
                <p className="min-w-48 flex-1 font-ui text-label text-parchment-100">
                    <strong className="mr-2 text-eyebrow font-semibold uppercase text-parchment-300">{t('creation.common.depth.nextStep')}</strong>
                    {step.text}
                </p>
                {(assist || (actionLabel && onAction)) && (
                    <div className="ml-auto flex items-center gap-2.5">
                        {actionLabel && onAction && (step.adds ? (
                            <Chip icon={<Icon icon={Plus} size={13} />} onClick={onAction}>{actionLabel}</Chip>
                        ) : (
                            <Button variant="secondary" size="xs" onClick={onAction} iconRight={<Icon icon={ArrowRight} size={14} />}>
                                {actionLabel}
                            </Button>
                        ))}
                        {assist && <CopilotButton disabled={assist.disabled} onClick={assist.onAssist}>{assist.label}</CopilotButton>}
                    </div>
                )}
            </div>
        </div>
    )
}
