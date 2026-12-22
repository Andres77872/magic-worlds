import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Sparkles } from 'lucide-react'
import { Button, Icon, cx } from '@/ui/primitives'
import { useBottomChromeInset } from '@/ui/primitives/bottomChrome'
import { openLayerCount } from '@/ui/primitives/layerStack'
import { useDismissableLayer, useScrimDismiss } from '@/ui/primitives/useDismissableLayer'
import { useMediaQuery } from '@/ui/primitives/useMediaQuery'
import { AssistantDock } from './assistantSession'

interface PanelProps {
    open: boolean
    onClose: () => void
    dialogLabel: string
    children: ReactNode
}

interface SurfaceProps extends PanelProps {
    /**
     * An editor's panel: from a tablet up it opens at the right without covering the whole form, which
     * stays in reach. A phone has no room for both, so there it still takes the screen.
     */
    beside?: boolean
    /** The editor's bar. A panel at the side starts under it, so its actions stay in reach. */
    bar?: HTMLElement | null
}

/** Keep the editor usable side by side on wide screens. Only the overlay that takes the page traps focus. */
export function AssistantSurface({ open, onClose, dialogLabel, children, beside = false, bar }: SurfaceProps) {
    const host = useContext(AssistantDock)
    const wide = useMediaQuery('(min-width: 1440px)')
    const tablet = useMediaQuery('(min-width: 640px)')
    // From here on the editors keep their bar in place and scroll under it (Tailwind's `lg`).
    const fixedBar = useMediaQuery('(min-width: 1024px)')
    const docked = wide && !!host
    const aside = !docked && beside && tablet
    const modal = !docked && !aside
    const under = aside && fixedBar ? bar : null
    const panel = useRef<HTMLElement>(null)
    const inset = useBottomChromeInset('launcher')
    const scrim = useScrimDismiss(onClose)
    useEffect(() => {
        const viewport = window.visualViewport
        const sheet = panel.current?.parentElement
        if (docked || !open || !viewport || !sheet) return
        // Mobile keyboards can reduce only the visual viewport, leaving 100dvh unchanged.
        const resize = () => {
            const top = under?.getBoundingClientRect().bottom ?? 0
            sheet.style.height = viewport.scale === 1 ? viewport.height - top + 'px' : ''
            sheet.style.top = viewport.scale === 1 ? viewport.offsetTop + top + 'px' : ''
        }
        resize()
        viewport.addEventListener('resize', resize)
        viewport.addEventListener('scroll', resize)
        return () => {
            viewport.removeEventListener('resize', resize)
            viewport.removeEventListener('scroll', resize)
            sheet.style.height = ''
            sheet.style.top = ''
        }
    }, [open, docked, under])
    useDismissableLayer({ open: open && modal, panelRef: panel, onClose, label: 'assistant', initialFocus: 'panel' })
    useEffect(() => {
        if (!open || modal) return
        const previous = document.activeElement
        const node = panel.current
        const input = node?.querySelector<HTMLTextAreaElement>('textarea:not(:disabled)')
        const first = input ?? node
        first?.focus({ preventScroll: true })
        return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }) }
    }, [open, modal])
    if (!open) return null
    return createPortal(
        <div className={docked ? 'h-dvh w-[28rem]' : aside ? 'fixed inset-y-0 right-0 z-40 w-[400px] shadow-xl'
            : 'fixed inset-0 z-50 flex justify-end bg-ink-900/60 backdrop-blur-sm'}
            {...(modal && scrim)}>
            <section ref={panel} role="dialog" aria-modal={modal || undefined} aria-label={dialogLabel} tabIndex={-1}
                onKeyDown={event => {
                    if (!modal && event.key === 'Escape' && !event.defaultPrevented && !openLayerCount()) {
                        event.stopPropagation()
                        onClose()
                    }
                }}
                style={!modal && inset ? { paddingBottom: inset } : undefined}
                className={cx('flex h-full min-h-0 w-full flex-col overflow-y-auto overscroll-contain border-l border-line bg-ink-800 text-parchment-50', !docked && 'pb-[env(safe-area-inset-bottom)] sm:max-w-lg')}>
                {children}
            </section>
        </div>, host ?? document.body,
    )
}

/**
 * The panel inside a column of the page. It shares the screen with the editor, so it
 * traps nothing: the focus moves to the message box when the author opens it and returns
 * when it closes. A panel that was there from the start leaves the focus in the form.
 */
function AssistantColumn({ host, onClose, dialogLabel, takeFocus, children }: Omit<PanelProps, 'open'> & { host: HTMLElement; takeFocus: boolean }) {
    const panel = useRef<HTMLElement>(null)
    const inset = useBottomChromeInset('launcher')
    const taking = useRef(takeFocus)
    useEffect(() => {
        if (!taking.current) return
        const previous = document.activeElement
        const node = panel.current
        const first = node?.querySelector<HTMLTextAreaElement>('textarea:not(:disabled)') ?? node
        first?.focus({ preventScroll: true })
        return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }) }
    }, [])
    return createPortal(
        <section ref={panel} role="region" aria-label={dialogLabel} tabIndex={-1}
            onKeyDown={event => {
                if (event.key === 'Escape' && !event.defaultPrevented && !openLayerCount()) {
                    event.stopPropagation()
                    onClose()
                }
            }}
            style={inset ? { paddingBottom: inset } : undefined}
            className="flex h-full min-h-0 w-full flex-col overflow-y-auto overscroll-contain bg-ink-800 text-parchment-50">
            {children}
        </section>, host,
    )
}

interface ShellProps extends PanelProps {
    onOpen: () => void
    launcherLabel: string
    /** What the same button says while the panel is open. */
    closeLabel?: string
    launcherHost?: HTMLElement | null
    /** An inline host owns its layout and focus. Null while its page is hidden. */
    inlineHost?: HTMLElement | null
    /**
     * A column of the page that holds the open panel beside the editor. Undefined where the
     * page has none (the panel opens over the page); null while the column is not on the page yet.
     */
    sideHost?: HTMLElement | null
}

export function AssistantShell({ launcherHost, inlineHost, sideHost, onOpen, launcherLabel, closeLabel, ...panel }: ShellProps) {
    const { t } = useTranslation()
    const [asked, setAsked] = useState(false)
    if (inlineHost !== undefined) return inlineHost ? createPortal(panel.children, inlineHost) : null
    const inColumn = sideHost !== undefined
    const button = <Button type="button" variant="arcane" size="sm" aria-label={panel.open ? closeLabel ?? t('assistantChat.close') : launcherLabel} title={launcherLabel}
        className="min-h-11" aria-haspopup={inColumn ? undefined : 'dialog'} aria-expanded={panel.open}
        iconLeft={<Icon icon={Sparkles} size={16} />}
        onClick={panel.open ? panel.onClose : () => { setAsked(true); onOpen() }}>
        {t('creatorAids.copilot')}
    </Button>
    return <>
        {launcherHost ? createPortal(button, launcherHost) : launcherHost === undefined && button}
        {inColumn
            ? panel.open && sideHost && <AssistantColumn host={sideHost} takeFocus={asked} onClose={panel.onClose} dialogLabel={panel.dialogLabel}>{panel.children}</AssistantColumn>
            : <AssistantSurface {...panel} beside bar={launcherHost?.closest('header')} />}
    </>
}
