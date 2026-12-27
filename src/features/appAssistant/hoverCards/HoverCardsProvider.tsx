/**
 * HoverCardsProvider — turns library links inside its subtree into hover
 * previews (render links with `HoverCardLink`) and paints the open cards in a
 * body portal, so the thread's scroll container cannot clip them.
 *
 * Escape closes the topmost transient card unless a modal or drawer owns it;
 * a press outside every card and link closes the chain. Torn (dragged) cards
 * only close with their own button, or when the page unmounts.
 */
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { openLayerCount } from '@/ui/primitives/layerStack'
import type { FocusRef, KnowledgeLibrary } from '../appKnowledge'
import { HOVER_CARD_ATTR, HOVER_LINK_ATTR, HoverCardController } from './hoverCardController'
import { buildHoverNameIndex, focusMatchKey, type HoverCardRef, type HoverNameIndex } from './hoverCardModel'
import { HoverCardsContext, type HoverCardsContextValue } from './hoverCardsContext'
import { HoverCard, type HoverCardFocusApi, type HoverCardSource } from './HoverCard'
import { useHoverCardTargets, type HoverCardTargets } from './useHoverCardTargets'

export interface HoverCardsProviderProps {
    /** The signed-in user's library: cards in it preview with no request. */
    library: KnowledgeLibrary
    /** The assistant's focus shelf. */
    focus: readonly FocusRef[]
    focusLimit: number
    /** Focus is locked while a reply streams (it is read when a question is sent). */
    focusBusy: boolean
    /** Only a record the current policy can read can join the focus shelf. */
    canFocus: (ref: HoverCardRef) => boolean
    onToggleFocus: (ref: HoverCardRef) => void
    /** Preview a record over the thread (a card's View action, and its nested links). */
    onView: (ref: HoverCardRef) => void
    children: ReactNode
}

export function HoverCardsProvider({ library, focus, focusLimit, focusBusy, canFocus, onToggleFocus, onView, children }: HoverCardsProviderProps) {
    const nameIndex = useMemo(() => buildHoverNameIndex(library), [library])
    const focusKeys = useMemo(() => new Set(focus.map(focusMatchKey)), [focus])

    const focusApi = useMemo<HoverCardFocusApi>(() => ({
        isInFocus: (ref) => focusKeys.has(focusMatchKey(ref)),
        full: focus.length >= focusLimit,
        busy: focusBusy,
        limit: focusLimit,
        canFocus,
    }), [focusKeys, focus.length, focusLimit, focusBusy, canFocus])

    const source = useMemo(() => ({ library, focus: focusApi, onToggleFocus }), [library, focusApi, onToggleFocus])
    return (
        <ReferenceHoverCards source={source} nameIndex={nameIndex} onView={onView}>
            {children}
        </ReferenceHoverCards>
    )
}

/** One portal, interaction model and positioning policy for both rich text
 * references and the assistant's Library links. The host supplies identity,
 * record lookup and the actions that are valid for those records. */
export function ReferenceHoverCards({ source, nameIndex, onView, targets, children }: {
    source: HoverCardSource
    nameIndex: HoverNameIndex
    onView: (ref: HoverCardRef) => void
    targets?: HoverCardTargets
    children?: ReactNode
}) {
    const [controller] = useState(() => new HoverCardController())
    useHoverCardTargets(controller, targets)
    const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
    const hasChain = snapshot.stack.length > 0
    const host = targets?.root

    useEffect(() => () => controller.dispose(), [controller])

    useEffect(() => {
        if (!hasChain) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.isComposing || openLayerCount() > 0) return
            if (controller.closeTop()) {
                event.preventDefault()
                event.stopPropagation()
            }
        }
        const onPointerDown = (event: globalThis.PointerEvent) => {
            const target = event.target instanceof Element ? event.target : null
            if (target?.closest(`[${HOVER_CARD_ATTR}], [${HOVER_LINK_ATTR}]`)) return
            controller.dismissTransient()
        }
        document.addEventListener('keydown', onKeyDown)
        // An editable root handles Escape before the event reaches document.
        // Let a preview close first, leaving the @ selection in place.
        const root = host?.current
        root?.addEventListener('keydown', onKeyDown, true)
        document.addEventListener('pointerdown', onPointerDown, true)
        return () => {
            document.removeEventListener('keydown', onKeyDown)
            root?.removeEventListener('keydown', onKeyDown, true)
            document.removeEventListener('pointerdown', onPointerDown, true)
        }
    }, [hasChain, controller, host])

    const isInFocus = 'library' in source ? source.focus.isInFocus : undefined
    const value = useMemo<HoverCardsContextValue>(() => ({ controller, isInFocus }), [controller, isInFocus])

    const cards = [...snapshot.torn, ...snapshot.stack]
    return (
        <HoverCardsContext.Provider value={value}>
            {children}
            {cards.length > 0 && typeof document !== 'undefined' && createPortal(
                cards.map((entry) => (
                    <HoverCard
                        key={entry.uid}
                        entry={entry}
                        controller={controller}
                        source={source}
                        nameIndex={nameIndex}
                        onView={onView}
                    />
                )),
                document.body,
            )}
        </HoverCardsContext.Provider>
    )
}
