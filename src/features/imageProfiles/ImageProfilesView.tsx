/**
 * Root's console of app image models, fed by `useImageProfilesConsole` (or
 * fixtures in Storybook): the app default → missing platform keys → the
 * models. A player's own image models live in **AI settings**.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import { AlertTriangle, Cable, Crown, ImageIcon, Info, Layers, Loader2, Plus, RefreshCw, Sparkles, Star } from 'lucide-react'
import type { ImageProfile } from '@/shared/types/imageProfile.types'
import { Badge, Button, Callout, Icon, IconTile, PageHeader, SectionHeader, Toast } from '@/ui/primitives'
import { OperatorCatalogButton, PublicationDialog } from '@/features/admin/builtin/BuiltinAdmin'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { ImageProfileCard } from './ImageProfileCard'
import { ImageProfileEditor } from './ImageProfileEditor'
import { ImageModelPickerView, type ImageModelKeys } from './ImageModelPickerView'
import type { ImageProfilesConsole } from './useImageProfilesConsole'

const NO_KEYS: ImageModelKeys = { held: [], canHold: false, onEnter: () => {}, onForget: () => {} }

interface ImageProfilesViewProps {
    state: ImageProfilesConsole
}

export function ImageProfilesView({ state }: ImageProfilesViewProps) {
    const { t } = useTranslation()
    const { loading, busy, catalog, connections, list, editor, actions } = state
    const items = list?.items ?? []
    const order = (profiles: ImageProfile[]) => [...profiles].sort((a, b) => Number(a.status === 'archived') - Number(b.status === 'archived'))
    const app = order(items.filter(profile => profile.scope === 'system'))
    const systemDefault = list?.system_default_profile_id ?? null
    // Only worth saying when an active app model actually needs the missing key.
    const missingKeys = catalog?.providers.filter(provider => !provider.platform_available
        && app.some(profile => profile.status === 'active' && profile.provider === provider.provider)) ?? []
    const providerName = (provider: string) => catalog?.providers.find(p => p.provider === provider)?.provider_name
        ?? t(`imageProfiles.providers.${provider}`, { defaultValue: provider })

    const sectionHead = (icon: LucideIcon, title: string, hint: string, right?: ReactNode) => <div className="flex flex-col gap-1">
        <SectionHeader icon={icon} title={title} right={right} />
        <p className="max-w-[72ch] font-ui text-label text-parchment-300">{hint}</p>
    </div>
    const grid = (profiles: ImageProfile[]) => <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-4">
        {profiles.map(profile => <ImageProfileCard key={profile.profile_id} profile={profile} providerLabel={providerName(profile.provider)} disabled={busy} isDefault={profile.profile_id === systemDefault}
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
                <OperatorCatalogButton />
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
                <ImageModelPickerView systemDefault isRoot label={t('imageProfiles.page.globalDefault')}
                    models={globalChoices} status="ready" value={systemDefault} defaultId={null} follows="recommended"
                    keys={NO_KEYS} disabled={busy || loading} onChange={async value => {
                        if (value && value !== systemDefault) actions.setGlobalDefault(value)
                        return undefined
                    }} />
            </div>}
        </section>
        {connections && <section className="flex flex-col gap-3">
            {sectionHead(Cable, t('imageProfiles.routes.title'), t('imageProfiles.routes.hint'))}
            <div className="divide-y divide-line-faint border-y border-line-faint">
                {connections.providers.map(provider => <div key={provider.provider_id}
                    className="grid gap-3 py-3 md:grid-cols-[minmax(8rem,1fr)_5fr]">
                    <h3 className="break-words font-ui text-label font-semibold text-parchment-50">{provider.provider_name}</h3>
                    <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                        {provider.operations.map(row => <div key={row.operation}
                            className="flex flex-wrap items-center justify-between gap-1.5 sm:flex-col sm:items-start">
                            <dt className="font-ui text-caption text-parchment-300">{t(`imageProfiles.routes.${row.operation}`)}</dt>
                            <dd><Badge tone={row.status === 'configured' ? 'live' : row.status === 'delegated' ? 'arcane'
                                : row.status === 'unsupported_use' ? 'neutral' : 'warning'}>
                                {t(`imageProfiles.routes.${row.status}`)}
                            </Badge></dd>
                        </div>)}
                    </dl>
                </div>)}
            </div>
        </section>}
        {connections === null && <Callout tone="warning" role="status">{t('imageProfiles.routes.failed')}</Callout>}
        {!connections && missingKeys.map(provider => <Callout key={provider.provider} tone="warning" role="note">
            {t('imageProfiles.editor.connectionMissing', { provider: providerName(provider.provider) })}</Callout>)}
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

        {state.review && <PublicationDialog review={state.review} />}

        {state.notice && <Toast open tone="success" title={state.notice} onClose={actions.clearNotice} autoCloseMs={4000} />}
    </div>
}
