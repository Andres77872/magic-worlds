import { useTranslation } from 'react-i18next'
import { Button } from '@/ui/primitives'

interface Props {
    number: number
    previous?: () => void
    next?: () => void
    disabled: boolean
}

export function AssistantPageControls({ number, previous, next, disabled }: Props) {
    const { t } = useTranslation()
    if (!previous && !next) return null
    return <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="secondary" size="sm" disabled={disabled || !previous} onClick={previous}>
            {t('appAssistantTools.previousPage')}
        </Button>
        <span role="status" className="font-ui text-caption text-parchment-300">
            {t('appAssistantTools.pageNumber', { number })}
        </span>
        <Button variant="secondary" size="sm" disabled={disabled || !next} onClick={next}>
            {t('appAssistantTools.nextPage')}
        </Button>
    </div>
}
