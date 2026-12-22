/** At the top of a form a whole card is going into: that it is being written, and the way to stop it with the chat closed. */
import { useTranslation } from 'react-i18next'
import { Sparkles } from 'lucide-react'
import { Button, Icon } from '@/ui/primitives'
import type { CardCopilot } from './useCardCopilot'

export function CopilotWriting({ copilot }: { copilot: CardCopilot }) {
    const { t } = useTranslation()
    return (
        <div role="status">
            {copilot.writing && (
                <div className="flex items-center gap-2.5 rounded-md border border-arcane-500/40 bg-arcane-500/10 px-3.5 py-2">
                    <Icon icon={Sparkles} size={16} className="shrink-0 animate-pulse text-arcane-300" />
                    <p className="min-w-0 flex-1 font-ui text-label text-parchment-100">{t('copilot.card.writing')}</p>
                    <Button variant="secondary" size="xs" onClick={copilot.stop}>{t('copilot.card.stop')}</Button>
                </div>
            )}
        </div>
    )
}
