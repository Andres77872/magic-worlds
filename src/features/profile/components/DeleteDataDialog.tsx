/**
 * Confirmation for the irreversible "delete all my data" action: the person
 * types their username (it can be copied and pasted) before the destructive
 * button is enabled. The account itself is never deleted, only the user's
 * content (see DELETE /user/data).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TypeToConfirmDialog } from '@/ui/components/TypeToConfirmDialog'

interface DeleteDataDialogProps {
    open: boolean
    /** The username the user must type to enable the confirm button. */
    username: string
    onClose: () => void
    /** Performs the wipe. Rejects to surface an inline error and keep the dialog open. */
    onConfirm: () => Promise<void>
}

export function DeleteDataDialog({ open, username, onClose, onConfirm }: DeleteDataDialogProps) {
    const { t } = useTranslation()
    const [isProcessing, setIsProcessing] = useState(false)
    const [error, setError] = useState<string | null>(null)

    // Single close path, so a reopened dialog never shows a stale failure.
    const close = () => {
        setError(null)
        onClose()
    }

    const handleConfirm = async () => {
        if (isProcessing) return
        setIsProcessing(true)
        setError(null)
        try {
            await onConfirm()
            close()
        } catch (err) {
            setError(err instanceof Error ? err.message : t('profile.danger.deleteError'))
        } finally {
            setIsProcessing(false)
        }
    }

    return (
        <TypeToConfirmDialog
            open={open}
            title={t('profile.danger.dialogTitle')}
            phrase={username}
            confirmLabel={t('profile.danger.deleteAllConfirm')}
            processingLabel={t('profile.danger.deleting')}
            isProcessing={isProcessing}
            error={error ?? undefined}
            onConfirm={() => void handleConfirm()}
            onCancel={close}
        >
            {t('profile.danger.dialogBody')}{' '}
            <span className="font-semibold text-parchment-50">{t('profile.danger.irreversible')}</span>
        </TypeToConfirmDialog>
    )
}
