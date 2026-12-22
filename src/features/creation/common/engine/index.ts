/** Guided-field engine — config-driven enriched card creation over the same `category` contract. */
export {
    hydrate,
    makeCategory,
    rowsFromApi,
    toCategoryPayload,
    type ApiCategory,
    type AttrMap,
    type AttrRow,
    type EntityWithCategory,
} from './categorySerialization'
export type {
    CardFieldDefinition,
    CardTemplate,
    GuidedBinding,
    GuidedInputKind,
    GuidedMirror,
    GuidedSectionDefinition,
} from './types'
export { useGuidedCard, readCategoryAttribute, type GuidedCardApi } from './useGuidedCard'
export { templateCardExamples } from './templateExamples'
export {
    useCardDraft,
    isDraftChanged,
    type CardDraftConflict,
    type CardDraftState,
    type UseCardDraftApi,
    type UseCardDraftOptions,
} from './useCardDraft'
export {
    useCardEditorRoute,
    type UseCardEditorRouteOptions,
    type UseCardEditorRouteResult,
} from './useCardEditorRoute'
export { useDirtyPayload, type DirtyPayloadApi } from './useDirtyPayload'
export { useCreatorWorkspace, workspaceSaveErrorKey, type CreatorWorkspaceApi } from './useCreatorWorkspace'
export { cardMinimumErrorKey, cardMinimumField, type CardMinimumField } from './cardMinimum'
export {
    CARD_DEPTH_MAX,
    DESCRIPTION_SUBSTANCE_CHARS,
    cardDepthLevel,
    hasSubstance,
    type CardDepthLevel,
    type CardDepthRules,
} from './cardDepth'
export {
    reviewCard,
    type CardReviewFacts,
    type ReviewCategory,
    type ReviewFinding,
    type ReviewTone,
    type SharedReviewCode,
} from './cardReview'
export { categoryNameClash, savedNameOwners, type CategoryNameClash } from './categoryNames'
export {
    clearNewCardCopy,
    newCardJournalScope,
    readNewCardCopy,
    useNewCardJournal,
    writeNewCardCopy,
    type NewCardCopy,
    type NewCardJournalApi,
    type NewCardJournalOptions,
} from './newCardJournal'
export {
    useHiddenCategories,
    readHiddenCategories,
    saveHiddenCategories,
    type CreatorCardType,
    type HiddenCategoriesApi,
} from './useHiddenCategories'
export { GuidedFieldRow, type GuidedFieldRowProps } from './GuidedFieldRow'
export { FieldPalette, type FieldPaletteProps } from './FieldPalette'
export { GuidedSection, type GuidedSectionProps } from './GuidedSection'
export { UseExampleLink, type UseExampleLinkProps } from './UseExampleLink'
