export {
    LEGAL_PENDING,
    containsLegalPending,
    isShippable,
    legalLanguage,
    shippable,
    type LegalDocStatus,
    type LegalDraft,
    type LegalLanguage,
} from './legalPending'
export {
    CONSENT_COPY,
    CURRENT_CONSENT_VERSION,
    consentCopyFor,
    type ConsentCopy,
    type ConsentVersion,
} from './consentCopy'
export {
    LATEST_TERMS_VERSION,
    TERMS_DOCUMENTS,
    TERMS_VERSION_PATTERN,
    displayedTermsDocument,
    latestTermsDocument,
    termsDocumentFor,
    type TermsDocument,
    type TermsSection,
} from './termsDocuments'
export {
    PRIVACY_VOICE_LOCALE_KEYS,
    PRIVACY_VOICE_VARIANT,
    PRIVACY_VOICE_VARIANTS,
    privacyVoiceCopy,
    type PrivacyVoiceCopy,
    type PrivacyVoiceVariantId,
} from './privacyVoiceCopy'
