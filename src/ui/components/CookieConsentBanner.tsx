import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Cookie } from 'lucide-react'
import { useCookieConsent } from '@/app/hooks/useCookieConsent'
import { Button, Icon, Modal } from '../primitives'

/** Opened on demand from the footer. Reading public content never implies a choice. */
export function CookieConsentBanner() {
    const { consent, isPreferencesOpen, acceptEssential, closePreferences } = useCookieConsent()
    if (!isPreferencesOpen) return null
    return <StorageDetails legacy={!!consent?.categories.analytics} onWithdraw={acceptEssential} onClose={closePreferences} />
}

function StorageDetails({ legacy, onWithdraw, onClose }: { legacy: boolean; onWithdraw: () => boolean; onClose: () => void }) {
    const { t } = useTranslation()
    const [saveError, setSaveError] = useState(false)
    return (
        <Modal open onClose={onClose} title={t('cookieConsent.title')}
            icon={<Icon icon={Cookie} size={20} className="text-ember-400" />}>
            <div className="flex flex-col items-start gap-4 text-sm text-fg-muted">
                <p>{t('cookieConsent.body')}</p>
                <p>{t('cookieConsent.essential')}</p>
                <a href="#/privacy" target="_blank" rel="noopener noreferrer"
                    className="font-semibold text-ember-400 underline underline-offset-2">
                    {t('cookieConsent.viewPolicy')}
                </a>
                {legacy && (
                    <>
                        <p>{t('cookieConsent.legacy')}</p>
                        <Button variant="secondary" className="max-w-full whitespace-normal!" onClick={() => setSaveError(!onWithdraw())}>
                            {t('cookieConsent.essentialOnly')}
                        </Button>
                        {saveError && <p role="alert" className="text-blood-300">{t('cookieConsent.saveFailed')}</p>}
                    </>
                )}
            </div>
        </Modal>
    )
}
