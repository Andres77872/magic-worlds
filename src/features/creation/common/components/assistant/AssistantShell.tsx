import { useContext, useEffect, useRef, type ReactNode } from 'react'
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

/** Keep the editor usable side by side on wide screens. Only the narrow overlay traps focus. */
export function AssistantSurface({ open, onClose, dialogLabel, children }: PanelProps) {
    const host = useContext(AssistantDock)
    const wide = useMediaQuery('(min-width: 1440px)')
    const docked = wide && !!host
    const panel = useRef<HTMLElement>(null)
    const inset = useBottomChromeInset('launcher')
    const scrim = useScrimDismiss(onClose)
    useEffect(() => {
        const viewport = window.visualViewport
        const sheet = panel.current?.parentElement
        if (docked || !open || !viewport || !sheet) return
        // Mobile keyboards can reduce only the visual viewport, leaving 100dvh unchanged.
        const resize = () => {
            sheet.style.height = viewport.scale === 1 ? viewport.height + 'px' : ''
            sheet.style.top = viewport.scale === 1 ? viewport.offsetTop + 'px' : ''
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
    }, [open, docked])
    useDismissableLayer({ open: open && !docked, panelRef: panel, onClose, label: 'assistant', initialFocus: 'panel' })
    useEffect(() => {
        if (!open || !docked) return
        const previous = document.activeElement
        const node = panel.current
        const input = node?.querySelector<HTMLTextAreaElement>('textarea:not(:disabled)')
        const first = input ?? node
        first?.focus({ preventScroll: true })
        return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }) }
    }, [open, docked])
    if (!open) return null
    return createPortal(
        <div className={docked ? 'h-dvh w-[28rem]' : 'fixed inset-0 z-50 flex justify-end bg-ink-900/60 backdrop-blur-sm'}
            {...(!docked && scrim)}>
            <section ref={panel} role="dialog" aria-modal={docked ? undefined : true} aria-label={dialogLabel} tabIndex={-1}
                onKeyDown={event => {
                    if (docked && event.key === 'Escape' && !event.defaultPrevented && !openLayerCount()) {
                        event.stopPropagation()
                        onClose()
                    }
                }}
                style={docked && inset ? { paddingBottom: inset } : undefined}
                className={cx('flex h-full min-h-0 w-full flex-col overflow-y-auto overscroll-contain border-l border-line bg-ink-800 text-parchment-50', !docked && 'pb-[env(safe-area-inset-bottom)] sm:max-w-lg')}>
                {children}
            </section>
        </div>, host ?? document.body,
    )
}

/**
 * The panel inside a column of the page. It shares the screen with the editor, so it
 * traps nothing: the focus moves to the message box when it opens and returns when it closes.
 */
function AssistantColumn({ host, onClose, dialogLabel, children }: Omit<PanelProps, 'open'> & { host: HTMLElement }) {
    const panel = useRef<HTMLElement>(null)
    const inset = useBottomChromeInset('launcher')
    useEffect(() => {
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
    launcherHost?: HTMLElement | null
    /** An inline host owns its layout and focus. Null while its page is hidden. */
    inlineHost?: HTMLElement | null
    /**
     * A column of the page that holds the open panel beside the editor. Undefined where the
     * page has none (the panel opens over the page); null while the column is not on the page yet.
     */
    sideHost?: HTMLElement | null
}

export function AssistantShell({ launcherHost, inlineHost, sideHost, onOpen, launcherLabel, ...panel }: ShellProps) {
    const { t } = useTranslation()
    if (inlineHost !== undefined) return inlineHost ? createPortal(panel.children, inlineHost) : null
    const inColumn = sideHost !== undefined
    const button = <Button type="button" variant="arcane" size="sm" aria-label={panel.open ? t('assistantChat.close') : launcherLabel} title={launcherLabel}
        className="min-h-11" aria-haspopup={inColumn ? undefined : 'dialog'} aria-expanded={panel.open}
        iconLeft={<Icon icon={Sparkles} size={16} />}
        onClick={panel.open ? panel.onClose : onOpen}>
        {t('creatorAids.copilot')}
    </Button>
    return <>
        {launcherHost ? createPortal(button, launcherHost) : launcherHost === undefined && button}
        {inColumn
            ? panel.open && sideHost && <AssistantColumn host={sideHost} onClose={panel.onClose} dialogLabel={panel.dialogLabel}>{panel.children}</AssistantColumn>
            : <AssistantSurface {...panel} />}
    </>
}
