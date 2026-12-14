import { useTranslation } from 'react-i18next'
import { Button, Modal } from '../primitives'
import { LanguageSwitch } from './LanguageSwitch'
import { PreviewNotice } from './PreviewNotice'

interface AppWarningModalProps {
    onAccept: () => void
    onLeave: () => void
}

/** For deep links into app tools. The guest landing and public documents stay readable. */
export function AppWarningModal({ onAccept, onLeave }: AppWarningModalProps) {
    const { t } = useTranslation()
    return (
        <Modal open onClose={onLeave} title={t('warning.title')} showClose={false}
            initialFocus="panel" size="lg" className="[overflow-wrap:anywhere]">
            <div className="flex flex-col gap-4 text-body text-fg-muted">
                <div className="flex items-center justify-between gap-3">
                    <strong className="font-ui text-ember-400">{t('warning.adults')}</strong>
                    <LanguageSwitch />
                </div>
                <p>{t('warning.body')}</p>
                <p>{t('auth.alphaBody')}</p>
                <PreviewNotice />
                <Button full onClick={onAccept} className="whitespace-normal!">{t('warning.accept')}</Button>
                <Button full variant="ghost" className="whitespace-normal!" onClick={onLeave}>{t('warning.leave')}</Button>
            </div>
        </Modal>
    )
}
