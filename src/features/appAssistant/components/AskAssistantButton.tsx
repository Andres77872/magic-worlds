import { MessageSquareText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigation } from '@/app/hooks'
import { isAppAssistantFeatureEnabled } from '@/shared/featureFlags'
import { Button, Icon } from '@/ui/primitives'

/** Navigation supplies the origin page. Visiting a gallery never pins its contents. */
export function AskAssistantButton() {
    const { setPage } = useNavigation()
    if (!isAppAssistantFeatureEnabled()) return null
    return <AskAssistantAction onOpen={() => setPage('assistant')} />
}

export function AskAssistantAction({ onOpen }: { onOpen: () => void }) {
    const { t } = useTranslation()
    return <Button variant="arcane" size="sm" className="min-h-11" onClick={onOpen}
        iconLeft={<Icon icon={MessageSquareText} size={17} />}>{t('assistantChat.askGeneral')}</Button>
}
