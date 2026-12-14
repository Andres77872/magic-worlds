import { useTranslation } from 'react-i18next'
import { Button, GlowBackdrop } from '@/ui/primitives'

export function ClosingCTA({ onAction }: { onAction: () => void }) {
    const { t } = useTranslation()
    return (
        <section className="relative w-full overflow-hidden border-t border-line px-5 py-14 sm:py-20">
            <GlowBackdrop variant="center" />
            <div className="relative mx-auto max-w-xl text-center">
                <h2 className="font-display text-h1 font-semibold text-fg">{t('landing.closing.title')}</h2>
                <p className="mb-6 mt-3 font-narrative text-narrative text-fg-muted">{t('landing.closing.subtitle')}</p>
                <Button size="lg" className="max-w-full whitespace-normal!" onClick={onAction}>{t('landing.closing.action')}</Button>
            </div>
        </section>
    )
}
