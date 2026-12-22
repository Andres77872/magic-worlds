/**
 * Reverie filter chip / pill. `active` lights it ember; the arcane tone is for
 * what the AI does when it is pressed.
 */
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'

const TONES = {
    neutral: 'bg-ink-600 text-parchment-200 border border-parchment-50/[.08] hover:text-parchment-50 hover:border-parchment-50/20',
    arcane: 'bg-arcane-500/15 text-arcane-300 border border-transparent hover:border-arcane-500/40 hover:bg-arcane-500/25',
}

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    active?: boolean
    tone?: keyof typeof TONES
    icon?: ReactNode
}

export function Chip({ active = false, tone = 'neutral', icon, className, children, type = 'button', ...rest }: ChipProps) {
    return (
        <button
            type={type}
            className={cx(
                'inline-flex items-center gap-1.5 whitespace-nowrap text-caption font-medium font-ui px-3 py-1.5 rounded-full cursor-pointer transition-all disabled:pointer-events-none disabled:opacity-50',
                active ? 'bg-ember-500/15 text-ember-300 border border-ember-500/45' : TONES[tone],
                className,
            )}
            {...rest}
        >
            {icon}
            {children}
        </button>
    )
}
