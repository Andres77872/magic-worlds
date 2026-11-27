/**
 * Root's console of app models: the models everyone can use, which one each
 * activity runs on, and (collapsed) the catalog and the audit trail.
 *
 * Each part has its own state: the list, the editor, a test and the activity
 * panel load and work independently. The assignment is the same list of
 * pickers players see in their settings, writing the app's policy.
 */
import { useSyncExternalStore, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Bot, Crown, Info, Layers, ListChecks, Loader2, Plus, RefreshCw } from 'lucide-react'
import { ActivityRows } from '@/features/aiSettings/ActivityRows'
import { modelContext, type ModelContextStore } from '@/shared/ai/modelContext'
import { isLlmFeatureEnabled } from '@/shared/featureFlags'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { Button, Callout, Icon, IconTile, PageHeader, SectionHeader, Toast } from '@/ui/primitives'
import { CatalogActivity } from './CatalogActivity'
import { ProfileCard } from './ProfileCard'
import { ProfileEditor } from './ProfileEditor'
import { profileUsage } from './llmProfileModel'
import type { ConsoleActivity } from './useConsoleActivity'
import type { ProfileEditorState } from './useProfileEditor'
import type { ProfileList } from './useProfileList'
import type { ProfileTest } from './useProfileTest'

interface LlmProfilesConsoleViewProps {
    list: ProfileList
    editor: ProfileEditorState
    test: ProfileTest
    activity: ConsoleActivity
    /** The model context to read and write (tests and stories pass their own). */
    store?: ModelContextStore
}

export function LlmProfilesConsoleView({ list, editor, test, activity, store = modelContext }: LlmProfilesConsoleViewProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const context = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot).context
    const policy = context?.policy ?? null
    const [defaultError, setDefaultError] = useState('')
    const [settingDefault, setSettingDefault] = useState(false)
    const { profiles, page, loading } = list
    const ordered = [...profiles].filter(profile => profile.scope === 'system')
        .sort((a, b) => Number(a.status === 'archived') - Number(b.status === 'archived'))
    const activities = (context?.activities ?? []).filter(item => isLlmFeatureEnabled(item.feature)).map(item => ({ feature: item.feature, name: item.name }))
    const makeDefault = (profileId: string) => {
        setSettingDefault(true); setDefaultError('')
        store.setPolicy('default', profileId).catch(() => setDefaultError(t('llmProfiles.page.defaultNotSet')))
            .finally(() => setSettingDefault(false))
    }
    const notice = editor.open ? '' : activity.notice
    const createButton = <Button onClick={editor.actions.create} disabled={loading} iconLeft={<Icon icon={Plus} size={16} />}>{t('llmProfiles.create')}</Button>

    return <div className="relative mx-auto flex w-full max-w-[1200px] flex-col gap-8 px-4 py-8 sm:px-8 sm:py-10">
        <PageHeader eyebrow={t('llmProfiles.page.rootEyebrow')} eyebrowTone="arcane" size="lg" divider
            title={t('llmProfiles.rootTitle')} subtitle={t('llmProfiles.rootSubtitle')} icon={<IconTile icon={Crown} tone="arcane" />}
            actions={<>
                <Button variant="secondary" size="sm" disabled={loading} onClick={() => { void list.reload(); void store.refresh() }}
                    iconLeft={<Icon icon={RefreshCw} size={15} className={loading ? 'animate-spin' : undefined} />}>{t('llmProfiles.refresh')}</Button>
                {createButton}
            </>} />

        {list.error && <Callout tone="danger" role="alert">{list.error}</Callout>}
        {defaultError && <Callout tone="danger" role="alert">{defaultError}</Callout>}
        {policy && !policy.default_profile_id && <Callout tone="warning" role="alert" icon={<Icon icon={AlertTriangle} size={16} />}>
            <span className="block font-semibold text-parchment-50">{t('llmProfiles.page.noDefaultTitle')}</span>
            <span className="block">{t('llmProfiles.page.noDefault')}</span>
        </Callout>}
        {loading && profiles.length === 0 && <p role="status" className="flex items-center gap-2 font-ui text-label text-parchment-300">
            <Icon icon={Loader2} size={15} className="animate-spin" />{t('llmProfiles.loading')}</p>}

        <p className="flex max-w-[80ch] items-start gap-2 font-ui text-label text-parchment-300">
            <Icon icon={Info} size={15} className="mt-0.5 shrink-0 text-arcane-300" />{t('llmProfiles.page.rootHowItWorks')}
        </p>

        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <SectionHeader icon={Layers} title={t('llmProfiles.page.profiles')} />
                <p className="max-w-[72ch] font-ui text-label text-parchment-300">{t('llmProfiles.page.profilesHint')}</p>
            </div>
            {ordered.length > 0 ? <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-4">
                {ordered.map(profile => <ProfileCard key={profile.profile_id} profile={profile} usage={profileUsage(profile.profile_id, policy)}
                    isAppDefault={policy?.default_profile_id === profile.profile_id} disabled={settingDefault}
                    onOpen={() => editor.actions.open(profile)} onSetDefault={policy ? () => makeDefault(profile.profile_id) : undefined} />)}
            </div> : !loading && !list.error && <EmptyState icon={<Icon icon={Bot} size={36} />} message={t('llmProfiles.page.noProfiles')}
                button={{ label: t('llmProfiles.create'), onClick: editor.actions.create }} />}
        </section>

        {page.total > page.size && <nav aria-label={t('llmProfiles.page.profiles')} className="flex flex-wrap items-center justify-end gap-3">
            <Button variant="ghost" size="sm" disabled={page.offset === 0 || loading} onClick={() => list.setOffset(Math.max(0, page.offset - page.size))}>{t('llmProfiles.previous')}</Button>
            <span className="font-ui text-label tabular-nums text-parchment-300">
                {t('llmProfiles.page.range', { from: page.total ? page.offset + 1 : 0, to: Math.min(page.offset + page.size, page.total), total: page.total })}</span>
            <Button variant="ghost" size="sm" disabled={page.offset + page.size >= page.total || loading} onClick={() => list.setOffset(page.offset + page.size)}>{t('llmProfiles.next')}</Button>
        </nav>}

        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <SectionHeader icon={ListChecks} title={t('aiSettings.rows.appTitle')} />
                <p className="max-w-[72ch] font-ui text-label text-parchment-300">{t('aiSettings.rows.appHint')}</p>
            </div>
            <ActivityRows scope="app" isRoot store={store} />
        </section>

        <CatalogActivity modelCount={activity.modelCount} audit={activity.audit} profiles={profiles} loading={activity.loading} error={activity.error}
            busy={activity.syncing} onSync={activity.sync} onShow={activity.show} />

        <ProfileEditor key={editor.editing?.profile_id ?? 'new'} state={editor} test={test} activities={activities} />

        <ConfirmDialog visible={editor.confirm !== null} isProcessing={editor.busy}
            title={t(editor.confirm?.kind === 'archive' ? 'llmProfiles.archive' : 'llmProfiles.publish')}
            message={editor.confirm?.message ?? ''} variant={editor.confirm?.kind === 'archive' ? 'danger' : 'primary'}
            confirmLabel={t(editor.confirm?.kind === 'archive' ? 'llmProfiles.archive' : 'llmProfiles.publish')}
            onCancel={editor.actions.cancelConfirm} onConfirm={editor.actions.confirm} />

        {notice && <Toast open tone="success" title={notice} onClose={activity.clearNotice} autoCloseMs={4000} />}
    </div>
}
