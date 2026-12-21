/**
 * The notice a creator shows above its essentials when it opens on a copy of an
 * unfinished card that was put back after a reload.
 */
import { useTranslation } from 'react-i18next'
import { History, X } from 'lucide-react'
import { Button, Callout, Icon, IconButton } from '@/ui/primitives'

export interface RestoredCopyNoticeProps {
    /** Drop what was put back and open the creator blank. */
    onStartOver: () => void
    onDismiss: () => void
}

/** Says the form holds what the author had written before the page reloaded. */
export function RestoredCopyNotice({ onStartOver, onDismiss }: RestoredCopyNoticeProps) {
    const { t } = useTranslation()
    return (
        <Callout
            tone="info"
            role="status"
            icon={<Icon icon={History} size={16} />}
            action={
                <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={onStartOver}>
                        {t('creatorAids.journal.startOver')}
                    </Button>
                    <IconButton label={t('common.close')} size="sm" onClick={onDismiss}>
                        <X size={14} />
                    </IconButton>
                </div>
            }
        >
            {t('creatorAids.journal.restored')}
        </Callout>
    )
}
