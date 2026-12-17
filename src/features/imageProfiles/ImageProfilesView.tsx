/**
 * Root's console of app image models, fed by `useImageProfilesConsole` (or
 * fixtures in Storybook): the app default → missing platform keys → the
 * models. A player's own image models live in **AI settings**.
 */
import type { ReactNode } from 'react'
import { useCredits } from '@/features/credits/context'
import { imagePriceText } from '@/features/credits/imagePrice'
import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import { AlertTriangle, Crown, ImageIcon, Info, Layers, Loader2, Plus, RefreshCw, Sparkles, Star } from 'lucide-react'
import type { ImageProfile } from '@/shared/types/imageProfile.types'
import { Button, Callout, Icon, IconTile, PageHeader, SectionHeader, Select, Toast } from '@/ui/primitives'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { ImageProfileCard } from './ImageProfileCard'
import { ImageProfileEditor } from './ImageProfileEditor'
import { PLATFORM_KEY_ENV } from './imageProfileModel'
import type { ImageProfilesConsole } from './useImageProfilesConsole'

interface ImageProfilesViewProps {
    state: ImageProfilesConsole
}

export function ImageProfilesView({ state }: ImageProfilesViewProps) {
    const { t } = useTranslation()
    const { balance } = useCredits()
    const { loading, busy, catalog, list, editor, actions } = state
    const items = list?.items ?? []
    const order = (profiles: ImageProfile[]) => [...profiles].sort((a, b) => Number(a.status === 'archived') - Number(b.status === 'archived'))
    const app = order(items.filter(profile => profile.scope === 'system'))
    const systemDefault = list?.system_default_profile_id ?? null
    // Only worth saying when an active app model actually needs the missing key.
    const missingKeys = catalog?.providers.filter(provider => !provider.platform_available
        && app.some(profile => profile.status === 'active' && profile.provider === provider.provider)) ?? []
    const providerName = (provider: string) => t(`imageProfiles.providers.${provider}`)

    const sectionHead = (icon: LucideIcon, title: string, hint: string, right?: ReactNode) => <div className="flex flex-col gap-1">
        <SectionHeader icon={icon} title={title} right={right} />
        <p className="max-w-[72ch] font-ui text-label text-parchment-300">{hint}</p>
    </div>
    const grid = (profiles: ImageProfile[]) => <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-4">
        {profiles.map(profile => <ImageProfileCard key={profile.profile_id} profile={profile} disabled={busy} isDefault={profile.profile_id === systemDefault}
            defaultLabel={t('imageProfiles.card.globalDefault')} makeDefaultLabel={t('imageProfiles.card.makeGlobalDefault')}
            onMakeDefault={() => actions.setGlobalDefault(profile.profile_id)}
            onEdit={() => actions.openEdit(profile)} onArchive={() => actions.requestArchive(profile)} />)}
    </div>
    // Like the cards' "Make app default": an unavailable model cannot run, so it is listed but not offered.
    const globalChoices = app.filter(profile => profile.status === 'active')

    return <div className="relative mx-auto flex w-full max-w-[1200px] flex-col gap-8 px-4 py-8 sm:px-8 sm:py-10">
        <PageHeader eyebrow={t('imageProfiles.rootEyebrow')} eyebrowTone="arcane" size="lg" divider
            title={t('imageProfiles.rootTitle')} subtitle={t('imageProfiles.rootSubtitle')} icon={<IconTile icon={Crown} tone="arcane" />}
            actions={<>
                <Button variant="secondary" size="sm" disabled={loading || busy} onClick={actions.refresh}
                    iconLeft={<Icon icon={RefreshCw} size={15} className={loading ? 'animate-spin' : undefined} />}>{t('imageProfiles.refresh')}</Button>
                <Button variant="secondary" size="sm" disabled={loading || busy} onClick={actions.seedStarter}
                    iconLeft={<Icon icon={Sparkles} size={15} />}>{t('imageProfiles.starter')}</Button>
                <Button onClick={actions.openCreate} disabled={loading || busy} iconLeft={<Icon icon={Plus} size={16} />}>{t('imageProfiles.create')}</Button>
            </>} />

        {state.error && !editor && <Callout tone="danger" role="alert">{state.error}</Callout>}
        {loading && <p role="status" className="flex items-center gap-2 font-ui text-label text-parchment-300">
            <Icon icon={Loader2} size={15} className="animate-spin" />{t('imageProfiles.loading')}</p>}

        <section className="flex flex-col gap-4">
            {sectionHead(Star, t('imageProfiles.page.globalDefault'), t('imageProfiles.page.globalDefaultHint'))}
            {list && !systemDefault && <Callout tone="warning" role="note" icon={<Icon icon={AlertTriangle} size={16} />}>
                {t('imageProfiles.page.noDefault')}</Callout>}
            {globalChoices.length > 0 && <div className="max-w-md">
                <Select value={systemDefault ?? ''} disabled={busy || loading} aria-label={t('imageProfiles.page.globalDefault')}
                    placeholder={t('imageProfiles.page.globalDefault')} options={globalChoices.map(profile => ({ value: profile.profile_id, label: profile.name,
                        disabled: !profile.available,
                        description: `${profile.model_display_name ?? profile.model_id} · ${profile.available
                            ? imagePriceText(balance, profile, t) : t('imageProfiles.card.unavailable')}` }))}
                    onChange={value => { if (value && value !== systemDefault) actions.setGlobalDefault(value) }} />
            </div>}
        </section>
        {missingKeys.map(provider => <Callout key={provider.provider} tone="warning" role="note">
            {t('imageProfiles.page.noPlatformKey', { provider: providerName(provider.provider), env: PLATFORM_KEY_ENV[provider.provider] })}</Callout>)}
        <p className="flex max-w-[80ch] items-start gap-2 font-ui text-label text-parchment-300">
            <Icon icon={Info} size={15} className="mt-0.5 shrink-0 text-arcane-300" />{t('imageProfiles.page.rootHowItWorks')}
        </p>
        <section className="flex flex-col gap-4">
            {sectionHead(Layers, t('imageProfiles.page.profiles'), t('imageProfiles.page.profilesHint'))}
            {app.length > 0 ? grid(app) : !loading && list && <EmptyState icon={<Icon icon={ImageIcon} size={36} />}
                message={t('imageProfiles.page.noProfiles')} button={{ label: t('imageProfiles.starter'), onClick: actions.seedStarter }} />}
        </section>

        {editor && <ImageProfileEditor open mode={editor.mode} systemAdmin catalog={catalog} draft={editor.draft}
            propsKey={editor.propsKey} propsValid={editor.propsValid} busy={busy} error={state.error}
            onChange={actions.updateDraft} onChooseModel={actions.chooseModel} onPropsValidity={actions.setPropsValid}
            onSave={actions.save} onClose={actions.closeEditor}
            onArchive={editor.profile && editor.profile.profile_id !== systemDefault
                ? () => actions.requestArchive(editor.profile!) : undefined} />}

        <ConfirmDialog visible={state.confirm !== null} isProcessing={busy} variant="danger"
            title={t('imageProfiles.confirmArchiveTitle')} confirmLabel={t('imageProfiles.archive')} cancelLabel={t('imageProfiles.cancel')}
            message={t('imageProfiles.confirmArchive', { name: state.confirm?.name ?? '' })}
            onCancel={actions.cancelArchive} onConfirm={actions.confirmArchive} />

        {state.notice && <Toast open tone="success" title={state.notice} onClose={actions.clearNotice} autoCloseMs={4000} />}
    </div>
}
