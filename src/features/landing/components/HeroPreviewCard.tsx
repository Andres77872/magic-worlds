import { MessagesSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Eyebrow, Icon } from '@/ui/primitives'
import { SHOWCASE_WORLDS } from './landingContent'
import { SampleDialogue } from './SampleDialogue'

export function HeroPreviewCard() {
    const { t } = useTranslation()
    const lead = SHOWCASE_WORLDS[0]
    return (
        <figure className="@container w-full max-w-[30rem] rounded-xl border border-line-strong bg-ink-900/85 p-3 shadow-lg max-[361px]:p-2.5 backdrop-blur-md sm:p-4">
            <figcaption className="mb-2 flex flex-wrap sm:mb-3 items-center gap-2">
                <Eyebrow tone="arcane" className="inline-flex items-center gap-2">
                    <Icon icon={MessagesSquare} size={16} />
                    {t('landing.showcase.sample')}
                </Eyebrow>
                <span aria-hidden className="h-px flex-1 bg-line-strong" />
                <span className="hidden font-display text-lg font-semibold text-parchment-100 @sm:inline">{lead.world}</span>
            </figcaption>
            <SampleDialogue world={lead} excerpt />
        </figure>
    )
}
