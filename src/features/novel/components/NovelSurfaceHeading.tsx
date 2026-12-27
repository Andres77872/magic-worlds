import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from 'lucide-react'
import { Button, Icon } from '@/ui/primitives'

export function NovelSurfaceHeading({
    id,
    title,
    actions,
    onBack,
}: {
    id: string
    title: string
    actions?: ReactNode
    onBack: () => void
}) {
    const { t } = useTranslation()
    return (
        <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
            <h2 id={id} className="min-w-0 font-display text-h1 font-semibold leading-tight text-fg">
                {title}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="ghost" iconLeft={<Icon icon={ArrowLeft} size={16} />} onClick={onBack}>
                    {t('novelEditor.surfaces.backToWrite')}
                </Button>
                {actions}
            </div>
        </header>
    )
}
