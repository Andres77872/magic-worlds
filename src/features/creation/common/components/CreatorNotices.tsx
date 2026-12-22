/**
 * The notice a creator shows above its essentials when it opens on a copy of an
 * unfinished card that was put back after a reload.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { History, X } from 'lucide-react'
import { ConfirmDialog } from '@/ui/components'
import { Button, Callout, Icon, IconButton } from '@/ui/primitives'

export interface RestoredCopyNoticeProps {
    /** Drop what was put back and open the creator blank. Runs once the author confirms: it is unsaved work. */
    onStartOver: () => void
    onDismiss: () => void
}

/** Says the form holds what the author had written before the page reloaded. */
export function RestoredCopyNotice({ onStartOver, onDismiss }: RestoredCopyNoticeProps) {
    const { t } = useTranslation()
    const [asking, setAsking] = useState(false)
    return (
        <>
            <Callout
                tone="info"
                role="status"
                icon={<Icon icon={History} size={16} />}
                action={
                    <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>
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
            <ConfirmDialog
                visible={asking}
                variant="danger"
                title={t('creatorAids.journal.confirmTitle')}
                message={t('creatorAids.journal.confirmMessage')}
                confirmLabel={t('creatorAids.journal.startOver')}
                cancelLabel={t('common.cancel')}
                onConfirm={onStartOver}
                onCancel={() => setAsking(false)}
            />
        </>
    )
}
