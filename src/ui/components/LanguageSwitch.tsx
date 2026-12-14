import { Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/app/hooks/useLanguage'
import { SUPPORTED_LANGUAGE_OPTIONS } from '@/app/i18n'
import { Icon } from '../primitives'

/** A direct switch between the two reader languages, including inside a dialog. */
export function LanguageSwitch() {
    const { t } = useTranslation()
    const { language, isSyncing, setLanguage } = useLanguage()
    const target = SUPPORTED_LANGUAGE_OPTIONS.find(option => option.code !== language)
    if (!target) return null

    return (
        <button type="button" disabled={isSyncing} onClick={() => void setLanguage(target.code)}
            aria-label={t('language.switchTo', { language: target.nativeLabel })}
            className="inline-flex min-h-11 min-w-11 shrink-0 max-sm:min-w-0 items-center justify-center gap-1.5 rounded-md px-1 font-ui text-sm font-medium text-parchment-200 transition-colors hover:text-ember-300">
            <Icon icon={Languages} size={17} className="max-[360px]:hidden" />
            <span lang={target.code} className="hidden sm:inline">{target.nativeLabel}</span>
            <span lang={target.code} className="uppercase sm:hidden">{target.code}</span>
        </button>
    )
}
