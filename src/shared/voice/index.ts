/** Shared readers for stored voice keys and provider capabilities. */
export { keepStoredVoice, parseStoredVoice } from './parseStoredVoice'
export { hasAssignedVoice, isSameVoice, voiceIdentity } from './voiceIdentity'
export { voiceDisplayName } from './voiceDisplay'
export { isEffectiveVoice, isSubstitutionReason, isVoiceBadgeKey, readEffectiveVoice } from './effectiveVoice'
export { VOICE_PROJECTION_KEYS, stripVoiceProjections } from './stripVoiceProjections'
export { THOUGHT_GAIN, clipGainDb, clipVolume } from './clipVolume'
export {
    FAIL_OPEN_VOICE_STATUS,
    SAFEGUARDS_OFF,
    readSafeguards,
    surfaceCapabilitiesFor,
    toVoiceCapabilities,
} from './voiceCapabilities'
export {
    NO_VOICE_NOTES,
    REPLACED_REASONS,
    isCallVoiceReason,
    isReplacedReason,
    turnVoiceNotes,
    type ReplacedVoiceNote,
    type TurnVoiceNotes,
} from './substitution'
export { SPEECH_MARKUP_V1, stripSpeechMarkupV1, type StripSpeechMarkupOptions } from './speechMarkup'
export { voiceWriteErrorKey } from './voiceWriteErrors'
export {
    CATALOG_KEYS_PER_REQUEST,
    CATALOG_PAGE_LIMIT_MAX,
    catalogKeyBatches,
    catalogQueryString,
    toCatalogItems,
    toCatalogPage,
    toCatalogVoice,
} from './voiceCatalog'
