import { useTranslation } from 'react-i18next'
import { AlertTriangle, Info, X } from 'lucide-react'
import { Button, cx, Icon, IconButton } from '@/ui/primitives'
import type { AssistantNotice } from './assistantModel'

interface AssistantBannerProps {
    notice: AssistantNotice
    onRetry?: () => void
    onReload?: () => void
    /** Omitted for a standing state the reader cannot dismiss. */
    onDismiss?: () => void
}

/** Error/info strip above the composer with Retry / Check-conversation actions. */
export function AssistantBanner({ notice, onRetry, onReload, onDismiss }: AssistantBannerProps) {
    const { t } = useTranslation()
    const isError = notice.kind === 'error'
    return (
        <div
            role={isError ? 'alert' : 'status'}
            className={cx(
                'flex flex-wrap items-center gap-x-2 gap-y-1 border-t px-3 py-2',
                isError ? 'border-blood-500/30 bg-blood-500/10' : 'border-amber-500/30 bg-amber-500/10',
            )}
        >
            <div className="flex min-w-0 grow basis-56 items-start gap-2">
                <Icon icon={isError ? AlertTriangle : Info} size={16} className={cx('mt-0.5 shrink-0', isError ? 'text-blood-300' : 'text-amber-500')} />
                <p className="font-ui text-label leading-relaxed wrap-anywhere text-parchment-100">{notice.message}</p>
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
                {notice.canRetry && onRetry && (
                    <Button variant="ghost" size="sm" className="px-2 py-1 text-ember-300" onClick={onRetry}>
                        {t('creation.common.assistant.retry')}
                    </Button>
                )}
                {notice.canReload && onReload && (
                    <Button variant="ghost" size="sm" className="px-2 py-1 text-ember-300" onClick={onReload}>
                        {t('creation.common.assistant.checkConversation')}
                    </Button>
                )}
                {onDismiss && (
                    <IconButton label={t('creation.common.assistant.dismissNotice')} size="sm" onClick={onDismiss}>
                        <Icon icon={X} size={14} />
                    </IconButton>
                )}
            </div>
        </div>
    )
}
