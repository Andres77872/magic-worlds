import { useEffect, type RefObject } from 'react'
import { HOVER_LINK_ATTR, type HoverCardController } from './hoverCardController'
import type { HoverCardRef } from './hoverCardModel'

export interface HoverCardTargets {
    root: RefObject<HTMLElement | null>
    resolve: (anchor: HTMLElement) => HoverCardRef | null
    disabled?: boolean
}

/** Rich-text hosts own the descendants. Delegate once instead of mounting
 * links or writing into the document at each match. */
export function useHoverCardTargets(controller: HoverCardController, targets?: HoverCardTargets) {
    const { root, resolve, disabled } = targets ?? {}
    useEffect(() => {
        const host = root?.current
        if (!host || !resolve || disabled) {
            if (disabled) controller.dismissTransient()
            return
        }
        const boundary = (event: PointerEvent) => {
            const anchor = event.target instanceof Element ? event.target.closest<HTMLElement>(`[${HOVER_LINK_ATTR}]`) : null
            if (!anchor || !host.contains(anchor) || (event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget))) return
            if (event.type === 'pointerout') {
                if (event.pointerType !== 'touch') controller.leave(anchor)
                return
            }
            const ref = resolve(anchor)
            if (ref) controller.pointerOver(anchor, ref, event)
        }
        // Never consume the editor's click, selection, IME or keymaps.
        // Escape closes one level through the provider. Detached cards stay.
        const dismiss = () => controller.dismissTransient()
        const typing = (event: KeyboardEvent) => {
            if (!['Escape', 'Control', 'Meta', 'Alt', 'Shift'].includes(event.key)) dismiss()
        }
        host.addEventListener('pointerover', boundary)
        host.addEventListener('pointerout', boundary)
        host.addEventListener('pointerdown', dismiss, true)
        host.addEventListener('beforeinput', dismiss, true)
        host.addEventListener('keydown', typing, true)
        return () => {
            host.removeEventListener('pointerover', boundary)
            host.removeEventListener('pointerout', boundary)
            host.removeEventListener('pointerdown', dismiss, true)
            host.removeEventListener('beforeinput', dismiss, true)
            host.removeEventListener('keydown', typing, true)
        }
    }, [controller, root, resolve, disabled])
}
