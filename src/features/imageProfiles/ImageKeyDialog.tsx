/**
 * Asks for the user's own provider key before a personal (BYOK) image profile
 * runs. The entry is the shared `KeyField`: the key never sits in React state,
 * it is handed to `onSubmit` once and the field is cleared.
 */
import { useTranslation } from 'react-i18next'
import { KeyRound } from 'lucide-react'
import type { ImageProvider } from '@/shared/types/imageProfile.types'
import { KeyField } from '@/ui/components/ai/KeyField'
import { Button, Icon, Modal } from '@/ui/primitives'

interface ImageKeyDialogProps {
    provider: ImageProvider | null
    /** Throws the key vault's reason when the key cannot be kept. */
    onSubmit: (key: string) => void
    onCancel: () => void
}

export function ImageKeyDialog({ provider, onSubmit, onCancel }: ImageKeyDialogProps) {
    const { t } = useTranslation()
    const providerName = provider ? t(`imageProfiles.providers.${provider}`) : ''

    return <Modal open={provider !== null} onClose={onCancel} size="sm" icon={<Icon icon={KeyRound} size={18} />}
        title={t('imageProfiles.key.title', { provider: providerName })}>
        <div className="flex flex-col gap-4">
            <p className="text-body text-parchment-200">{t('imageProfiles.key.explanation')}</p>
            <p className="text-label text-parchment-300">{t('imageProfiles.key.billing')}</p>
            {provider && <KeyField key={provider} autoFocus label={t('imageProfiles.key.label')} onSubmit={onSubmit}
                actions={<Button variant="ghost" size="sm" onClick={onCancel}>{t('imageProfiles.cancel')}</Button>} />}
        </div>
    </Modal>
}
