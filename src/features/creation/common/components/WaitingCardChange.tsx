/**
 * The change a connected app has waiting on the open card. Once it is saved, the
 * form takes it: whole when it had nothing unsaved, and beside the author's own
 * words when it did.
 */
import { useTranslation } from 'react-i18next'
import { WaitingChange } from '@/features/appAssistant/components/WaitingChange'
import type { CardDraftDocument } from '@/shared/types/cardVersion.types'
import type { CardCopilot } from '../copilot'
import type { UseCardDraftApi } from '../engine'

interface WaitingCardChangeProps {
    cardId: string | null
    workspaceId: string | null | undefined
    draft: Pick<UseCardDraftApi, 'loadLatest' | 'catchUp' | 'isHistorical'>
    dirty: boolean
    readOnly: boolean
    copilot: Pick<CardCopilot, 'join'>
    onHydrate: (body: CardDraftDocument) => void
    onNotice: (tone: 'success' | 'error', message: string) => void
}

export function WaitingCardChange({ cardId, workspaceId, draft, dirty, readOnly, copilot, onHydrate, onNotice }: WaitingCardChangeProps) {
    const { t } = useTranslation()
    const take = async () => {
        if (!dirty) {
            const body = await draft.loadLatest()
            return body ? onHydrate(body) : onNotice('error', t('appAssistantTools.mcp.waiting.unread'))
        }
        const moved = await draft.catchUp()
        if (!moved) return onNotice('error', t('appAssistantTools.mcp.waiting.unread'))
        copilot.join(moved.before, moved.now)
        onNotice('success', t('appAssistantTools.mcp.waiting.joined'))
    }
    return <WaitingChange subject="card" id={cardId} workspaceId={workspaceId} readOnly={readOnly || draft.isHistorical} onSaved={() => void take()} />
}
