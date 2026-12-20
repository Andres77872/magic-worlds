/**
 * Reverie drawer — right-anchored sliding panel over a dim+blur scrim. Mirrors the
 * Modal's candlelit surface and header/footer bands, but slides in from the edge and
 * fills the viewport height. Closes on scrim click or Escape.
 *
 * `phoneSheet`: under 640px the same panel is a bottom sheet (it rises from the bottom
 * edge and is at most 85% of the viewport tall), for a list a thumb has to reach.
 */
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cx } from './cx'
import { IconButton } from './IconButton'
import { useDismissableLayer, useScrimDismiss } from './useDismissableLayer'
import { useMediaQuery } from './useMediaQuery'

export type DrawerSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl'

interface DrawerProps {
    open: boolean
    onClose: () => void
    title?: ReactNode
    /** Accessible name when the content supplies its own visible header. */
    label?: string
    eyebrow?: ReactNode
    icon?: ReactNode
    showClose?: boolean
    size?: DrawerSize
    footer?: ReactNode
    className?: string
    children: ReactNode
    bodyRef?:Ref<HTMLDivElement>
    bodyClassName?: string
    /** Under 640px, present as a bottom sheet instead of a full-height side panel. */
    phoneSheet?: boolean
}

const WIDTH: Record<DrawerSize, string> = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-[600px]',
    '2xl': 'max-w-3xl',
}

const TRANSITION_MS = 220

export function Drawer({
    open,
    onClose,
    title,
    label,
    eyebrow,
    icon,
    showClose = true,
    size = 'md',
    footer,
    className,
    children,
    bodyRef,
    bodyClassName,
    phoneSheet = false,
}: DrawerProps) {
    const { t } = useTranslation()
    const narrow = useMediaQuery('(max-width: 639px)')
    const sheet = phoneSheet && narrow
    const titleId = useId()
    // Keep the panel mounted through the exit animation, then unmount.
    const [mounted, setMounted] = useState(open)
    const [entered, setEntered] = useState(false)
    const panelRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        if (open) {
            setMounted(true)
            const id = requestAnimationFrame(() => setEntered(true))
            return () => cancelAnimationFrame(id)
        }
        setEntered(false)
        const t = window.setTimeout(() => setMounted(false), TRANSITION_MS)
        return () => window.clearTimeout(t)
    }, [open])

    // Escape-to-close, body scroll-lock, focus-trap and focus restoration.
    useDismissableLayer({ open, onClose, panelRef, label: 'drawer' })
    const scrim = useScrimDismiss(onClose)

    // `mounted` lags `open` by one render (it is only set from the enter effect),
    // so gate on either: the panel must be in the DOM in the same commit that
    // opens the layer, or useDismissableLayer's initial focus finds nothing.
    if (!open && !mounted) return null

    // Portal to <body> so the fixed overlay isn't trapped by an ancestor's CSS
    // transform / backdrop-filter (e.g. the interaction left panel), which would
    // otherwise become its containing block and clip the drawer into a column.
    return createPortal(
        <div className={cx('fixed inset-0 z-50 flex', sheet ? 'items-end' : 'justify-end')}>
            <div
                className={cx(
                    'absolute inset-0 bg-ink-900/60 backdrop-blur-sm transition-opacity duration-200',
                    entered ? 'opacity-100' : 'opacity-0',
                )}
                {...scrim}
            />
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                aria-label={title ? undefined : label}
                tabIndex={-1}
                data-presentation={sheet ? 'sheet' : 'side'}
                className={cx(
                    'relative flex w-full flex-col border-parchment-50/10 bg-ink-700 shadow-xl outline-none transition-transform duration-200 ease-out',
                    sheet
                        ? cx('max-h-[85vh] rounded-t-xl border-t', entered ? 'translate-y-0' : 'translate-y-full')
                        : cx('h-full border-l', WIDTH[size], entered ? 'translate-x-0' : 'translate-x-full'),
                    className,
                )}
            >
                {(title || eyebrow || showClose) && (
                    <div className="flex items-start justify-between gap-3 border-b border-parchment-50/10 px-6 py-4">
                        <div className="flex items-center gap-2.5">
                            {icon}
                            <div className="flex flex-col gap-0.5">
                                {eyebrow}
                                {title && (
                                    <h2 id={titleId} className="font-display text-h3 font-semibold leading-tight text-parchment-50">
                                        {title}
                                    </h2>
                                )}
                            </div>
                        </div>
                        {showClose && (
                            <IconButton label={t('common.close')} onClick={onClose}>
                                <X size={18} strokeWidth={1.75} />
                            </IconButton>
                        )}
                    </div>
                )}
                {/* `relative` keeps absolute content (`sr-only` labels) inside this scroller. */}
                <div ref={bodyRef} className={cx('relative min-h-0 flex-1 overflow-y-auto px-6 py-5', bodyClassName)}>{children}</div>
                {footer && (
                    <div className="flex justify-end gap-2 border-t border-parchment-50/10 px-6 py-4">{footer}</div>
                )}
            </div>
        </div>,
        document.body,
    )
}
