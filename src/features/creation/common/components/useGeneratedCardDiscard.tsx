/**
 * A card the AI wrote is saved the moment it is written. The creator says so
 * above its essentials and lets the author discard it.
 */
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Sparkles } from 'lucide-react'
import { ConfirmDialog } from '@/ui/components'
import { Button, Callout, Icon } from '@/ui/primitives'

export interface GeneratedCardDiscardOptions {
    /** The open card, when the AI created it in this visit; null otherwise. */
    cardId: string | null
    cardName: string
    /** A read-only card is not offered for discarding. */
    readOnly: boolean
    /** Deletes the card where it was saved. */
    deleteCard: (cardId: string) => Promise<unknown>
    /** The card is gone: the creator starts over. */
    onDiscarded: () => void
    onError: (message: string) => void
}

/**
 * A card the AI wrote is saved the moment it is written. This says so and lets
 * the author discard it, after asking: discarding deletes the card.
 */
export function useGeneratedCardDiscard({ cardId, cardName, readOnly, deleteCard, onDiscarded, onError }: GeneratedCardDiscardOptions): { notice: ReactNode; dialog: ReactNode } {
    const { t } = useTranslation()
    const [asking, setAsking] = useState(false)
    const [deleting, setDeleting] = useState(false)

    const discard = async () => {
        if (!cardId || deleting) return
        setDeleting(true)
        try {
            await deleteCard(cardId)
            setAsking(false)
            onDiscarded()
        } catch (error) {
            console.error('Failed to discard the generated card:', error)
            setAsking(false)
            onError(t('creatorAids.generated.failed'))
        } finally {
            setDeleting(false)
        }
    }

    const notice = cardId ? (
        <Callout
            tone="info"
            role="status"
            icon={<Icon icon={Sparkles} size={16} />}
            action={
                readOnly ? undefined : (
                    <Button variant="ghost" size="sm" disabled={deleting} onClick={() => setAsking(true)}>
                        {t('creatorAids.generated.discard')}
                    </Button>
                )
            }
        >
            {t('creatorAids.generated.notice')}
        </Callout>
    ) : null

    const dialog = (
        <ConfirmDialog
            visible={asking && cardId !== null}
            variant="danger"
            title={t('creatorAids.generated.confirmTitle', { name: cardName })}
            message={t('creatorAids.generated.confirmMessage')}
            confirmLabel={t('creatorAids.generated.confirm')}
            cancelLabel={t('common.cancel')}
            isProcessing={deleting}
            onConfirm={() => void discard()}
            onCancel={() => setAsking(false)}
        />
    )

    return { notice, dialog }
}
