import { useTranslation } from 'react-i18next'
import { SwitchRow } from '@/ui/primitives'

interface Props {
    value?: boolean
    disabled: boolean
    onChange: (enabled: boolean) => void
}

export function ProfileModerationSwitch({ value = true, disabled, onChange }: Props) {
    const { t } = useTranslation()
    return <SwitchRow checked={value} disabled={disabled} onChange={onChange}
        label={t('moderation.profile')} description={t('moderation.profileHelp')} />
}
