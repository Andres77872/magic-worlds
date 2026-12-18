import { useContext, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { MessageSquareText } from 'lucide-react'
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

interface ShellProps extends PanelProps {
    onOpen: () => void
    launcherLabel: string
    launcherHost?: HTMLElement | null
    /** An inline host owns its layout and focus. Null while its page is hidden. */
    inlineHost?: HTMLElement | null
}

export function AssistantShell({ launcherHost, inlineHost, onOpen, launcherLabel, ...panel }: ShellProps) {
    const { t } = useTranslation()
    if (inlineHost !== undefined) return inlineHost ? createPortal(panel.children, inlineHost) : null
    const button = <Button type="button" variant="arcane" size="sm" aria-label={panel.open ? t('assistantChat.close') : launcherLabel} title={launcherLabel}
        className="min-h-11" aria-haspopup="dialog" aria-expanded={panel.open}
        iconLeft={<Icon icon={MessageSquareText} size={17} />}
        onClick={panel.open ? panel.onClose : onOpen}>
        {t('assistantChat.open')}
    </Button>
    return <>
        {launcherHost ? createPortal(button, launcherHost) : launcherHost === undefined && button}
        <AssistantSurface {...panel} />
    </>
}
