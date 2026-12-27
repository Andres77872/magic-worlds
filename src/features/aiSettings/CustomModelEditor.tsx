/**
 * The editor of one of the caller's own text models, in the order they know
 * the answers: the provider, their key for it, the model. Everything else
 * (limits, helper models, custom provider fields) is under **Advanced**, and
 * what the model can be used for is one line under the form.
 *
 * Purely presentational over `useCustomModelEditor` and `useProfileTest`.
 */
import { ProfileModerationSwitch } from '@/ui/components/ai/ProfileModerationSwitch'
import { useId, type ReactNode } from 'react'
import { useCredits } from '@/features/credits/context'
import { useTranslation } from 'react-i18next'
import { Archive, CircleCheck, CircleSlash, KeyRound, Loader2, Play, Save } from 'lucide-react'
import { CatalogModelField } from '@/features/llmProfiles/CatalogModelField'
import { Disclosure } from '@/features/llmProfiles/Disclosure'
import { HelperModels } from '@/features/llmProfiles/HelperModels'
import { LlmProfileCompatibilityPanel, type LlmCompatibilityState } from '@/features/llmProfiles/LlmProfileCompatibilityPanel'
import {
    BASE_URL_MAX, MODEL_ID_MAX, PROFILE_DESCRIPTION_MAX, PROFILE_NAME_MAX, ROLE_ORDER, providerOptionCount, withProviderOptions,
} from '@/features/llmProfiles/llmProfileModel'
import { ModelFacts } from '@/features/llmProfiles/ModelFacts'
import { ProviderPropsField } from '@/features/llmProfiles/ProviderPropsField'
import { RoleSettingsFields } from '@/features/llmProfiles/RoleSettingsFields'
import type { ProfileTest } from '@/features/llmProfiles/useProfileTest'
import { useProviderKey } from '@/shared/ai/useProviderKey'
import { isLlmFeatureEnabled } from '@/shared/featureFlags'
import { isCustomProviderBaseUrl } from '@/shared/llmCustomProvider'
import type { AiActivity } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import type { LlmProfileRole } from '@/shared/types/llmProfile.types'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { KeyField } from '@/ui/components/ai/KeyField'
import { useRefusalReason } from '@/ui/components/ai/refusalReason'
import { Badge, Button, Callout, Drawer, Eyebrow, Field, Icon, Input, Select, Textarea, cx } from '@/ui/primitives'
import { CUSTOM_PROVIDER, type CustomModelEditorState } from './useCustomModelEditor'

interface CustomModelEditorProps {
    state: CustomModelEditorState
    test: ProfileTest
    /** The activities the caller chooses a model for: what the model is checked and tested against. */
    activities: readonly AiActivity[]
}

function Step({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
    return <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
            <h3 className="flex items-center gap-2 font-ui text-sm font-semibold text-parchment-50">
                <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ember-500/15 font-mono text-meta text-ember-300">{n}</span>{title}
            </h3>
            {hint && <p className="font-ui text-caption text-parchment-300">{hint}</p>}
        </div>
        {children}
    </section>
}

/** "Works for: … · Not for: … (reason)", with the per-activity list behind it. */
function CompatibilityLine({ state, activities, custom }: { state: LlmCompatibilityState; activities: readonly AiActivity[]; custom: boolean }) {
    const { t } = useTranslation()
    const reason = useRefusalReason()
    const id = useId()
    if (state.status !== 'ready') return <p role="status" className="font-ui text-label text-parchment-300">
        {t(state.status === 'checking' ? 'llmProfiles.compatibility.checking' : 'llmProfiles.compatibility.unavailable')}</p>
    if (state.report.configuration_issue) return <LlmProfileCompatibilityPanel state={state} custom={custom} />
    const name = (feature: LlmFeature) => t(`llmProfiles.features.${feature}`, { defaultValue: activities.find(item => item.feature === feature)?.name ?? feature })
    // Only what the caller chooses a model for: the activities the app assigns are not theirs to fill.
    const mine = new Set(activities.filter(item => item.user_choice !== 'none' && isLlmFeatureEnabled(item.feature)).map(item => item.feature))
    const rows = state.report.features.filter(row => mine.has(row.feature))
    const works = rows.filter(row => row.compatible)
    const blocked = rows.filter(row => !row.compatible)
    return <details className="group flex flex-col gap-2">
        <summary aria-describedby={id} className="flex cursor-pointer list-none flex-col gap-1 rounded-md font-ui text-label marker:hidden">
            <span id={id} className="flex flex-col gap-1">
                <span className="flex items-start gap-1.5 text-parchment-100">
                    <Icon icon={CircleCheck} size={14} className="mt-0.5 shrink-0 text-verdant-500" />
                    {works.length > 0 ? t('aiSettings.custom.worksFor', { activities: works.map(row => name(row.feature)).join(', ') }) : t('aiSettings.custom.worksForNone')}
                </span>
                {blocked.length > 0 && <span className="flex items-start gap-1.5 text-parchment-200">
                    <Icon icon={CircleSlash} size={14} className="mt-0.5 shrink-0 text-blood-300" />
                    {t('aiSettings.custom.notFor', { activities: blocked.map(row => row.issue
                        ? `${name(row.feature)} (${reason({ code: row.issue.code })})` : name(row.feature)).join(', ') })}
                </span>}
            </span>
            <span className="font-ui text-caption text-arcane-300 underline-offset-2 group-open:hidden hover:underline">{t('aiSettings.custom.showEach')}</span>
        </summary>
        <LlmProfileCompatibilityPanel state={state} custom={custom} />
    </details>
}

export function CustomModelEditor({ state, test, activities }: CustomModelEditorProps) {
    const { t } = useTranslation()
    const { editing, config, provider, busy, actions } = state
    const key = useProviderKey(state.keyEndpoint)
    const custom = provider === CUSTOM_PROVIDER
    const providerLabel = (value: string) => value === CUSTOM_PROVIDER ? t('aiSettings.custom.customProvider') : value
    const keyOwner = state.keyEndpoint?.label ?? (provider ? providerLabel(provider) : '')
    // A test runs the saved model as one of the activities it can serve with the caller's key.
    const testFeature = state.compatibility?.status === 'ready'
        ? activities.find(item => item.user_choice === 'any' && isLlmFeatureEnabled(item.feature)
            && state.compatibility?.report?.features.some(row => row.feature === item.feature && row.compatible))?.feature
        : undefined
    const { balance, failed: creditFailure } = useCredits()
    const canTest = Boolean(editing?.current && !state.dirty && key.held && testFeature)
    const status = state.loading ? '' : !editing ? t('aiSettings.custom.status.new') : state.dirty ? t('aiSettings.custom.status.unsaved') : t('aiSettings.custom.status.saved')

    const footer = <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p role="status" className={cx('font-ui text-label font-semibold', !editing || state.dirty ? 'text-ember-300' : 'text-verdant-500')}>{status}</p>
        <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={actions.close} disabled={busy}>{t('aiSettings.custom.close')}</Button>
            <Button variant="primary" disabled={!state.canSave} onClick={actions.save}
                iconLeft={<Icon icon={busy ? Loader2 : Save} size={15} className={busy ? 'animate-spin' : undefined} />}>{t('aiSettings.custom.save')}</Button>
        </div>
    </div>

    return <>
        <Drawer open={state.open} onClose={actions.close} size="xl" footer={footer}
            title={t(editing ? 'aiSettings.custom.editTitle' : 'aiSettings.custom.addTitle')}
            eyebrow={<Eyebrow tone="ember">{t('aiSettings.custom.eyebrow')}</Eyebrow>}
            icon={<Icon icon={KeyRound} size={18} className="text-ember-300" />}>
            <div className="flex flex-col gap-6">
                {state.error && <Callout tone="danger" role="alert">{state.error}</Callout>}
                {state.notice && <Callout tone="success" role="status">{state.notice}</Callout>}
                {state.loading || provider === null ? <p role="status" className="flex items-center gap-2 font-ui text-label text-parchment-300">
                    <Icon icon={Loader2} size={15} className="animate-spin" />{t('aiSettings.custom.loading')}</p> : <>
                    <Step n={1} title={t('aiSettings.custom.provider')}>
                        <Select value={provider} disabled={busy} aria-label={t('aiSettings.custom.provider')} onChange={actions.setProvider}
                            options={[...new Set([...state.providers, ...(custom ? [] : [provider])])].map(value => ({ value, label: value }))
                                .concat([{ value: CUSTOM_PROVIDER, label: t('aiSettings.custom.customProvider') }])} />
                        {custom && config?.custom_provider && <Field label={t('llmProfiles.custom.url')} helper={t('llmProfiles.custom.urlHint')}
                            error={config.custom_provider.base_url && !isCustomProviderBaseUrl(config.custom_provider.base_url) ? t('llmProfiles.custom.invalidUrl') : undefined}>
                            <Input type="url" maxLength={BASE_URL_MAX} value={config.custom_provider.base_url} disabled={busy} placeholder="https://provider.example/v1"
                                onChange={event => actions.setConfig({ ...config, custom_provider: { ...config.custom_provider!, base_url: event.target.value } })} />
                        </Field>}
                    </Step>

                    <Step n={2} title={t('aiSettings.custom.key')} hint={t('aiSettings.custom.keyHint')}>
                        {!state.keyEndpoint ? <p className="font-ui text-label text-parchment-300">{t('aiSettings.custom.keyAfterSave')}</p>
                            : !key.canHold ? <Callout tone="warning" role="note">{t('aiModels.key.noTransport')}</Callout> : <>
                                <p className="flex items-center gap-2 font-ui text-label text-parchment-200">
                                    <span aria-hidden className={cx('h-2 w-2 shrink-0 rounded-full', key.held ? 'bg-verdant-500' : 'border border-parchment-400')} />
                                    {key.held ? t('aiSettings.keys.ready') : t('aiSettings.keys.notEntered')}
                                </p>
                                <KeyField label={t('aiModels.key.label', { provider: keyOwner })} onSubmit={key.enter} disabled={busy}
                                    submitLabel={key.held ? t('aiSettings.keys.replace') : undefined}
                                    actions={key.held ? <Button variant="ghost" size="sm" onClick={key.forget}>{t('aiModels.key.forget')}</Button> : undefined} />
                                <div className="flex flex-wrap items-center gap-3">
                                    <Button variant="secondary" size="sm" disabled={!canTest || test.busy || creditFailure || balance?.mode === 'paused'}
                                        onClick={() => { if (editing && testFeature) test.run(editing, 'published', testFeature) }}
                                        iconLeft={<Icon icon={test.busy ? Loader2 : Play} size={14} className={test.busy ? 'animate-spin' : undefined} />}>{t('aiSettings.custom.test')}</Button>
                                    {balance && testFeature && <span className="font-ui text-caption text-parchment-300">
                                        {t(`llmProfiles.features.${testFeature}`)} · {t('accountCredits.user_byok')}
                                    </span>}
                                    {!canTest && <span className="font-ui text-caption text-parchment-400">{t(!editing?.current || state.dirty ? 'aiSettings.custom.testAfterSave'
                                        : !key.held ? 'aiSettings.custom.testNeedsKey' : 'aiSettings.custom.testNoActivity')}</span>}
                                </div>
                                {test.error && <Callout tone="danger" role="alert">{test.error}</Callout>}
                                {test.result && <Callout tone="success" role="status">
                                    <span className="block font-semibold text-parchment-50">{t('llmProfiles.editor.testPassed')}</span>
                                    <span className="block break-words">{test.result.output}</span>
                                </Callout>}
                            </>}
                    </Step>

                    <Step n={3} title={t('aiSettings.custom.model')}>
                        {custom ? config && <Field label={t('llmProfiles.custom.model')} helper={t('llmProfiles.custom.modelHint')}>
                            <Input value={config.roles.primary.provider_model_id ?? ''} maxLength={MODEL_ID_MAX} disabled={busy}
                                onChange={event => actions.setConfig({ ...config, roles: { ...config.roles, primary: { ...config.roles.primary, provider_model_id: event.target.value } } })} />
                        </Field> : <>
                            <CatalogModelField label={t('aiSettings.custom.model')} search={state.search} disabled={busy}
                                selectedKey={config?.roles.primary.catalog_model_key} selectedName={editing?.main_model} onChange={actions.chooseModel} />
                            {config && <ModelFacts model={state.modelOf(config.roles.primary.catalog_model_key)} compact />}
                        </>}
                        <Field label={t('aiSettings.custom.name')} helper={t('aiSettings.custom.nameHint')}>
                            <Input value={state.name} maxLength={PROFILE_NAME_MAX} disabled={busy} onChange={event => actions.setName(event.target.value)} />
                        </Field>
                    </Step>

                    {config && <ProfileModerationSwitch value={config.moderation_enabled} disabled={busy}
                        onChange={enabled => actions.setConfig({ ...config, moderation_enabled: enabled })} />}

                    {config && <Disclosure title={t('aiSettings.custom.advanced')} hint={t('aiSettings.custom.advancedHint')}
                        defaultOpen={Boolean(state.propsServerError)}
                        trailing={providerOptionCount(config) > 0 ? <Badge tone="neutral">{providerOptionCount(config)}</Badge> : undefined}>
                        <Field label={t('llmProfiles.description')} helper={t('llmProfiles.editor.descriptionHint')}>
                            <Textarea value={state.description} maxLength={PROFILE_DESCRIPTION_MAX} rows={2} disabled={busy}
                                onChange={event => actions.setDescription(event.target.value)} />
                        </Field>
                        {config.custom_provider && <Field label={t('llmProfiles.custom.api')}>
                            <Select value={config.custom_provider.endpoint} disabled={busy}
                                options={[{ value: 'chat_completions', label: 'Chat Completions' }, { value: 'responses', label: 'Responses' }]}
                                onChange={value => {
                                    const endpoint = value as LlmProfileRole['endpoint']
                                    const roles = { ...config.roles }
                                    for (const role of ROLE_ORDER) if (roles[role]) roles[role] = { ...roles[role]!, endpoint }
                                    actions.setConfig({ ...config, roles, custom_provider: { ...config.custom_provider!, endpoint } })
                                }} />
                        </Field>}
                        {ROLE_ORDER.filter(role => config.roles[role]).map((role, _, roles) => <div key={role} className="flex flex-col gap-3">
                            {roles.length > 1 && <h4 className="font-ui text-label font-semibold text-parchment-100">
                                {t('llmProfiles.editor.roleSettings', { role: t(`llmProfiles.roles.${role}`) })}</h4>}
                            <RoleSettingsFields value={config.roles[role]!} model={state.modelOf(config.roles[role]!.catalog_model_key)} disabled={busy}
                                custom={Boolean(config.custom_provider)}
                                onChange={value => actions.setConfig({ ...config, roles: { ...config.roles, [role]: value } })} />
                        </div>)}
                        <div className="flex flex-col gap-4 border-t border-line-faint pt-4">
                            <div className="flex flex-col gap-0.5">
                                <h4 className="font-ui text-label font-semibold text-parchment-100">{t(config.custom_provider ? 'llmProfiles.custom.separate' : 'llmProfiles.editor.separate')}</h4>
                                <p className="font-ui text-caption text-parchment-300">{t(config.custom_provider ? 'llmProfiles.custom.separateHint' : 'llmProfiles.editor.separateHint')}</p>
                            </div>
                            <HelperModels config={config} search={state.search} modelOf={state.modelOf} disabled={busy} onChange={actions.setConfig} />
                        </div>
                        <div className="flex flex-col gap-2 border-t border-line-faint pt-4">
                            <h4 className="font-ui text-label font-semibold text-parchment-100">{t('llmProfiles.editor.props')}</h4>
                            <ProviderPropsField key={state.propsKey} value={config.provider_options} disabled={busy} serverError={state.propsServerError}
                                onValidityChange={actions.setPropsValidity} onChange={value => actions.setConfig(withProviderOptions(config, value))} />
                        </div>
                    </Disclosure>}

                    {state.compatibility && <CompatibilityLine state={state.compatibility} activities={activities} custom={custom} />}

                    {editing && editing.status !== 'archived' && <section className="flex flex-col gap-3 rounded-lg border border-blood-500/30 p-4">
                        <p className="font-ui text-caption text-parchment-300">{t('aiSettings.custom.archiveHint')}</p>
                        <div>
                            <Button variant="danger-ghost" disabled={busy} onClick={actions.requestArchive} iconLeft={<Icon icon={Archive} size={15} />}>
                                {t('aiSettings.custom.archive')}</Button>
                        </div>
                    </section>}
                </>}
            </div>
        </Drawer>
        <ConfirmDialog visible={state.confirmingArchive} isProcessing={busy} variant="danger" title={t('aiSettings.custom.archive')}
            confirmLabel={t('aiSettings.custom.archive')} message={t('aiSettings.custom.archiveConfirm', { name: editing?.name ?? '' })}
            onCancel={actions.cancelArchive} onConfirm={actions.confirmArchive} />
    </>
}
