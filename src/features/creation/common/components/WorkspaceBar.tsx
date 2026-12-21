/**
 * The bar on top of a creation workspace, the same one Chara Studio draws: back, the name of what is being made,
 * its state, and the actions on the right. One row on a wide screen; it wraps on a narrow one.
 *
 * The lorebook studio and the card creators open with it, so every editor of the app reads as one product.
 */
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ArrowLeft, MoreHorizontal, Pencil } from 'lucide-react'
import { CardActionMenu, type CardMenuAnchor, type CardOption } from '@/ui/components'
import { Button, Icon, IconButton } from '@/ui/primitives'

interface WorkspaceBarProps {
    /** Where back leads, as the word shown beside the arrow on a wide screen ("Lorebooks"). */
    backText: string
    /** The back button's accessible name ("Back to Lorebooks"). */
    backLabel: string
    onBack: () => void
    backDisabled?: boolean
    /** The name of what is being made. A text is cut to one line; a node (the name's own text box) is shown as given. */
    title: ReactNode
    /** Opens the place where the name is edited. */
    onEditTitle?: () => void
    editTitleLabel?: string
    /** Badges after the title: saved or not, notices. */
    status?: ReactNode
    actions?: ReactNode
}

export function WorkspaceBar({ backText, backLabel, onBack, backDisabled, title, onEditTitle, editTitleLabel, status, actions }: WorkspaceBarProps) {
    return (
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-line px-2 py-2 sm:gap-x-3 sm:px-6 sm:py-3 lg:px-8 lg:py-4">
            <div className="flex min-w-0 grow flex-wrap items-center gap-1 sm:gap-2">
                <Button size="sm" variant="ghost" className="min-h-11 shrink-0 max-sm:px-2!" aria-label={backLabel}
                    iconLeft={<Icon icon={ArrowLeft} size={16} />} onClick={onBack} disabled={backDisabled}>
                    <span className="max-sm:hidden">{backText}</span>
                </Button>
                <h1 className="flex min-w-0 font-display text-h3 font-semibold text-parchment-50 sm:text-h2">
                    {typeof title === 'string' ? <span className="truncate">{title}</span> : title}
                </h1>
                {onEditTitle && editTitleLabel && (
                    <IconButton label={editTitleLabel} onClick={onEditTitle}><Icon icon={Pencil} size={17} /></IconButton>
                )}
                {status && <div className="flex shrink-0 flex-wrap items-center gap-2 sm:border-l sm:border-line-strong sm:pl-3">{status}</div>}
            </div>
            {actions && <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2">{actions}</div>}
        </header>
    )
}

// The width the menu opens with (CardActionMenu's min-width), so it lines up under the right edge of its button.
const MENU_WIDTH = 216

/** The «⋯» button of a workspace: the actions that are not used every time. Renders nothing without options. */
export function WorkspaceMenu({ label, options, size = 'md' }: { label: string; options: CardOption[]; size?: 'sm' | 'md' }) {
    const id = useId()
    const [anchor, setAnchor] = useState<CardMenuAnchor | null>(null)
    const button = useRef<HTMLButtonElement>(null)
    if (!options.length) return null
    const toggle = () => {
        if (anchor) {
            setAnchor(null)
            return
        }
        const rect = button.current?.getBoundingClientRect()
        if (rect) setAnchor({ top: rect.bottom + 8, left: Math.max(8, rect.right - MENU_WIDTH) })
    }
    return (
        <>
            <IconButton ref={button} id={`${id}-trigger`} size={size} label={label} aria-haspopup="menu"
                aria-expanded={Boolean(anchor)} aria-controls={`${id}-menu`} onClick={toggle}>
                <Icon icon={MoreHorizontal} size={size === 'sm' ? 16 : 18} />
            </IconButton>
            <CardActionMenu
                open={Boolean(anchor)}
                anchor={anchor}
                options={options}
                menuId={`${id}-menu`}
                labelledBy={`${id}-trigger`}
                excludeRefs={[button as RefObject<HTMLElement>]}
                returnFocusRef={button as RefObject<HTMLElement>}
                onClose={() => setAnchor(null)}
            />
        </>
    )
}
