import { useState } from 'react'
import { Gem, Globe, Music, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { featureArt } from '@/assets/marketing'
import { Eyebrow, Icon, Illustration, cx } from '@/ui/primitives'

const tools = [
    { key: 'character', icon: Users },
    { key: 'world', icon: Globe },
    { key: 'item', icon: Gem },
    { key: 'media', icon: Music },
] as const

/** The reader can recognize Lyra's world here without importing a private card. */
export function FeatureGallery() {
    const { t } = useTranslation()
    const [available, setAvailable] = useState(true)
    return (
        <section className={cx('mx-auto grid w-full items-center gap-7 px-5 py-14 sm:px-8 lg:gap-14 lg:py-20',
            available ? 'max-w-[1200px] lg:grid-cols-2' : 'max-w-3xl')}>
            {available && (
                <div onErrorCapture={() => setAvailable(false)}>
                    <Illustration src={featureArt.world} alt={t('landing.gallery.alt')} aspect="aspect-[3/2]" ring="ember" />
                </div>
            )}
            <div>
                <Eyebrow>{t('landing.gallery.eyebrow')}</Eyebrow>
                <h2 className="mt-2 font-display text-h2 font-semibold text-fg">{t('landing.gallery.title')}</h2>
                <ul className="mt-6 space-y-4">
                    {tools.map(tool => (
                        <li key={tool.key} className="flex items-start gap-3">
                            <Icon icon={tool.icon} size={18} className="mt-1 shrink-0 text-ember-400" />
                            <p className="font-narrative text-base text-fg-muted">
                                <strong className="font-ui font-semibold text-fg">{t(`landing.gallery.${tool.key}.title`)}</strong>{' '}
                                {t(`landing.gallery.${tool.key}.body`)}
                            </p>
                        </li>
                    ))}
                </ul>
                <p className="mt-5 text-label text-fg-subtle">{t('landing.gallery.availability')}</p>
            </div>
        </section>
    )
}
