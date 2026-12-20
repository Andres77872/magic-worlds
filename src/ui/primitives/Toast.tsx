import { useEffect, useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, X } from 'lucide-react'
import { cx } from './cx'
import { Button } from './Button'
import { IconButton } from './IconButton'
import { useBottomChromeInset } from './bottomChrome'
import { useMediaQuery } from './useMediaQuery'

export type ToastTone = 'success' | 'error'

interface ToastProps {
    open: boolean
    tone: ToastTone
    title: ReactNode
    message?: ReactNode
    onClose: () => void
    autoCloseMs?: number | false
    /** Background work must leave the bottom of a compact form and its picker sheet usable. */
    background?: boolean
    /** Optional follow-up action rendered under the text (e.g. "Open tasks"). */
    action?: { label: string; onClick: () => void }
}

const TONE: Record<ToastTone, string> = {
    success: 'border-verdant-500/30 bg-ink-800/95 shadow-glow-verdant',
    error: 'border-blood-500/35 bg-ink-800/95 shadow-glow-blood',
}

/** Floating app notice for short-lived action feedback. */
export function Toast({ open, tone, title, message, onClose, autoCloseMs, action, background }: ToastProps) {
    const { t } = useTranslation()
    const titleId = useId()
    // Clear any persistent bottom-right chrome (the playlist dock, a creator's
    // assistant launcher) so a notice never lands on live controls.
    const inset = useBottomChromeInset('toast')
    const narrow = useMediaQuery('(max-width: 639px)')
    const above = background && narrow

    useEffect(() => {
        // Errors stay until dismissed — auto-close only ever applies to success notices.
        if (!open || tone === 'error' || autoCloseMs === false || !autoCloseMs) return
        const timer = window.setTimeout(onClose, autoCloseMs)
        return () => window.clearTimeout(timer)
    }, [autoCloseMs, onClose, open, tone])

    if (!open || typeof document === 'undefined') return null

    const isError = tone === 'error'
    const Icon = isError ? AlertTriangle : CheckCircle2

    return createPortal(
        <div data-ui-toast
            className={cx('pointer-events-none fixed inset-x-4 flex justify-center',
                above ? 'top-[max(0.75rem,env(safe-area-inset-top))] z-[90]'
                    : 'bottom-4 z-[110] sm:inset-x-auto sm:right-5 sm:bottom-5')}
            style={!above && inset ? { transform: `translateY(-${inset}px)` } : undefined}
        >
            <div
                role={isError ? 'alert' : 'status'}
                aria-live={isError ? 'assertive' : 'polite'}
                aria-labelledby={titleId}
                className={cx(
                    'pointer-events-auto flex w-full max-w-[min(calc(100vw-2rem),24rem)] items-start rounded-lg border text-parchment-100 ring-1 ring-ink-900/60 backdrop-blur-md',
                    above ? 'max-h-[35dvh] gap-1 overflow-y-auto p-2' : 'gap-3 p-3.5',
                    TONE[tone],
                )}
            >
                <span
                    className={cx(
                        'mt-0.5 h-7 w-7 shrink-0 items-center justify-center rounded-full',
                        above ? 'hidden' : 'flex',
                        isError ? 'bg-blood-500/15 text-blood-500' : 'bg-verdant-500/15 text-verdant-500',
                    )}
                    aria-hidden="true"
                >
                    <Icon size={16} strokeWidth={2} />
                </span>
                <div className={cx('min-w-0 flex-1', above && 'wrap-anywhere')}>
                    <p id={titleId} className="font-ui text-label font-semibold leading-snug text-parchment-50">
                        {title}
                    </p>
                    {message && (
                        <p className="mt-0.5 break-words font-ui text-caption leading-relaxed text-parchment-300">
                            {message}
                        </p>
                    )}
                    {action && (
                        <Button variant="ghost" size="sm" className={cx('mt-1.5',
                            above ? 'max-w-full max-sm:px-1 max-sm:whitespace-normal' : '-ml-2')} onClick={action.onClick}>
                            {action.label}
                        </Button>
                    )}
                </div>
                <IconButton label={t('ui.toast.dismiss')} size="sm" onClick={onClose}>
                    <X size={14} />
                </IconButton>
            </div>
        </div>,
        document.body,
    )
}
