import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Bot, Mic, ShieldCheck, Waves } from 'lucide-react'
import { IN_APP_COPY_DRAFTS, consentCopyFor, legalLanguage, releasedInAppCopy, type ConsentVersion } from '@/features/legal/documents'
import { Badge, Button, Icon, Modal } from '@/ui/primitives'

export interface VoiceConsentModalProps {
    open: boolean
    consentVersion?: ConsentVersion
    staleConsent?: boolean
    isAccepting?: boolean
    /** The call setup (voice, conversation model), shown above the disclosures. */
    setup?: ReactNode
    /** The setup is not ready (no usable voice or model yet): the start waits for it. */
    startDisabled?: boolean
    /**
     * A step of the setup shown in place of the dialog's content (choosing the call's voice):
     * the same dialog, never a second overlay on top of it. Closing the dialog while a step
     * shows goes back to the setup.
     */
    step?: VoiceConsentStep | null
    onAccept: () => void | Promise<void>
    onDecline: () => void
}

export interface VoiceConsentStep {
    title: string
    body: ReactNode
    onBack: () => void
}

/**
 * The disclosures, in order (`interaction.voiceConsent.disclosures.*`). `processing`
 * is not a locale key: it is the consent copy of the version the BFF requires and
 * records (`voice-v2` for everyone, I-68), from the legal registry.
 */
const DISCLOSURES = ['aiInteraction', 'micAccess', 'processing', 'transcripts', 'noRecordings', 'endAnytime'] as const

export function VoiceConsentModal({ open, consentVersion = 'voice-v2', staleConsent = false, isAccepting = false, setup, startDisabled = false, step = null, onAccept, onDecline }: VoiceConsentModalProps) {
    const { t, i18n } = useTranslation()
    const stepRef = useRef<HTMLDivElement>(null)
    const setupRef = useRef<HTMLDivElement>(null)
    // Focus follows the content: into the step when it opens, back to the control that opened it after.
    const stepShowing = step !== null
    const stepWasShowing = useRef(false)
    useEffect(() => {
        if (!open) {
            stepWasShowing.current = false
            return
        }
        if (stepShowing) {
            // The step starts at its top. Focusing a block taller than the dialog would scroll it past the body's
            // padding, and the body may have been left scrolled by the setup.
            stepRef.current?.focus({ preventScroll: true })
            const body = stepRef.current?.parentElement
            if (body) body.scrollTop = 0
        }
        // The control that opened the step is in the setup, which is shown again in this commit.
        else if (stepWasShowing.current) setupRef.current?.querySelector<HTMLElement>('[data-step-return]')?.focus()
        stepWasShowing.current = stepShowing
    }, [open, stepShowing])
    const copy = consentCopyFor(consentVersion)
    const language = legalLanguage(i18n.language)
    // R2-FE-01 (13 §5.8 "With voice-v2"): the scoped retention line, once its draft is final (voice-v2 is, I-71).
    const noRecordings = releasedInAppCopy('consentNoRecordings', language)
    const disclosure = (id: (typeof DISCLOSURES)[number]) => {
        if (id === 'processing') return copy[language].processing
        const key = `interaction.voiceConsent.disclosures.${id}`
        if (noRecordings && key === IN_APP_COPY_DRAFTS.consentNoRecordings.id) return noRecordings
        return t(key)
    }
    return (
        <Modal
            open={open}
            onClose={step ? step.onBack : onDecline}
            title={step ? step.title : staleConsent ? t('interaction.voiceConsent.titleReview') : t('interaction.voiceConsent.titleStart')}
            icon={<Icon icon={Mic} size={22} className="text-ember-400" />}
            size="lg"
            footer={step ? (
                <Button variant="ghost" onClick={step.onBack} iconLeft={<Icon icon={ArrowLeft} size={16} />}>
                    {t('interaction.voiceConsent.backToSetup')}
                </Button>
            ) : (
                <>
                    <Button variant="ghost" onClick={onDecline} disabled={isAccepting}>
                        {t('interaction.voiceConsent.notNow')}
                    </Button>
                    <Button
                        variant="primary"
                        onClick={() => void onAccept()}
                        disabled={isAccepting || startDisabled}
                        iconLeft={<Icon icon={ShieldCheck} size={16} />}
                    >
                        {isAccepting ? t('interaction.voiceConsent.starting') : t('interaction.voiceConsent.consentStart')}
                    </Button>
                </>
            )}
        >
            {/* The step is a focus target of its own, so focus has somewhere to land when the two swap. The setup
                stays mounted under a step (`hidden`, out of the tab order and the accessibility tree), so what was
                set in it is still there when the step goes back. */}
            <div ref={stepRef} tabIndex={-1} hidden={!step} className="focus-visible:shadow-none" data-testid="voice-consent-step">
                {step?.body}
            </div>
            <div ref={setupRef} hidden={Boolean(step)} className="flex flex-col gap-5 text-body text-parchment-200" data-testid="voice-consent-setup">
                {setup}
                <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="ember" icon={<Icon icon={Waves} size={12} />}>{t('interaction.voiceConsent.badgeMicrophone')}</Badge>
                    <Badge tone="arcane" icon={<Icon icon={Bot} size={12} />}>{t('interaction.voiceConsent.badgeAiVoice')}</Badge>
                    {/* What is kept, as the voice-v2 copy and the Privacy page say: never a "transcript only" claim. */}
                    <Badge tone="neutral">{t('interaction.voiceConsent.badgeSavedWithChat')}</Badge>
                    {staleConsent && <Badge tone="danger">{t('interaction.voiceConsent.badgeUpdateRequired')}</Badge>}
                </div>

                {staleConsent && (
                    <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-500">
                        {t('interaction.voiceConsent.staleNotice')}
                    </p>
                )}

                <p className="font-narrative text-narrative text-parchment-100">
                    {t('interaction.voiceConsent.intro')}
                </p>

                {copy.status === 'draft' && (
                    <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-500" data-testid="voice-consent-draft">
                        {t('legal.pages.terms.draftNotice.title')}
                    </p>
                )}

                <ul className="space-y-3">
                    {DISCLOSURES.map((id) => (
                        <li key={id} className="flex gap-3">
                            <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ember-500" />
                            <span>{disclosure(id)}</span>
                        </li>
                    ))}
                </ul>
            </div>
        </Modal>
    )
}
