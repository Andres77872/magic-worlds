/**
 * AI settings: the one page for the models the caller uses. Four tabs —
 * **Text** (what each activity uses, their own models), **Images** (the image
 * model, their own image models), **Voice** (their saved voices and the music
 * model) and **Keys and usage** (their provider keys, the request usage table).
 *
 * The tab is part of the address (`#/ai-settings?tab=images`), so a link can
 * open one and Back returns to it. Root also gets a way to the console where
 * the app's own models are managed: that is a different job.
 */
import { useTranslation } from 'react-i18next'
import { ArrowRight, Crown, Sparkles } from 'lucide-react'
import { useAuth, useNavigation } from '@/app/hooks'
import { Button, Icon, IconTile, PageHeader, TabPanel, Tabs } from '@/ui/primitives'
import { AI_SETTINGS_TABS, aiSettingsHash, aiSettingsTabFromHash, type AiSettingsTab } from './aiSettingsLinks'
import { ImagesTab } from './ImagesTab'
import { KeysTab } from './KeysTab'
import { TextTab } from './TextTab'
import { VoiceTab } from './VoiceTab'

const TABS = 'ai-settings'

export function AiSettingsPage() {
    const { t } = useTranslation()
    const { isAuthenticated, user, openLoginModal } = useAuth()
    const { currentHash, replaceHash, setPage } = useNavigation()
    const isRoot = user?.user_type === 'root'
    const tab = aiSettingsTabFromHash(currentHash)

    if (!isAuthenticated) return <div className="relative mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-8 sm:px-8">
        <PageHeader title={t('aiSettings.title')} subtitle={t('aiSettings.loginRequired')} icon={<IconTile icon={Sparkles} tone="arcane" />} />
        <div><Button onClick={() => openLoginModal()}>{t('admin.common.logIn')}</Button></div>
    </div>

    return <div className="relative mx-auto flex w-full max-w-[1100px] flex-col gap-8 px-4 py-8 sm:px-8 sm:py-10">
        <PageHeader size="lg" title={t('aiSettings.title')} subtitle={t('aiSettings.subtitle')} icon={<IconTile icon={Sparkles} tone="arcane" />}
            actions={isRoot ? <Button variant="arcane" size="sm" onClick={() => setPage(tab === 'images' ? 'admin-image-profiles' : 'admin-llm-profiles')}
                iconLeft={<Icon icon={Crown} size={15} />} iconRight={<Icon icon={ArrowRight} size={15} />}>{t('aiSettings.manageApp')}</Button> : undefined} />
        <Tabs idBase={TABS} aria-label={t('aiSettings.title')} value={tab} className="min-w-0 max-w-full shrink-0 overflow-x-auto"
            onChange={(next: AiSettingsTab) => replaceHash(aiSettingsHash(next))}
            options={AI_SETTINGS_TABS.map(value => ({ value, label: t(`aiSettings.tabs.${value}`) }))} />
        <TabPanel idBase={TABS} value="text" active={tab}><TextTab isRoot={isRoot} /></TabPanel>
        <TabPanel idBase={TABS} value="images" active={tab} mountOnEnter><ImagesTab /></TabPanel>
        <TabPanel idBase={TABS} value="voice" active={tab} mountOnEnter><VoiceTab /></TabPanel>
        <TabPanel idBase={TABS} value="keys" active={tab} mountOnEnter><KeysTab /></TabPanel>
    </div>
}
