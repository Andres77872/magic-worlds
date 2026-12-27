/** Shared interactions for assistant links and references in rich text. */
export { HoverCardsProvider, ReferenceHoverCards, type HoverCardsProviderProps } from './HoverCardsProvider'
export type { LocalHoverSource } from './HoverCard'
export { indexHoverNames, hoverCardFromPreview, type HoverCardModel } from './hoverCardModel'
export type { HoverCardTargets } from './useHoverCardTargets'
export { HoverCardLink, type HoverCardLinkProps } from './HoverCardLink'
export { focusMatchKey, parseHoverCardHref, previewTargetFor, type HoverCardRef } from './hoverCardModel'
