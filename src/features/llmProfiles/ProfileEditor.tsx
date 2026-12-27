/**
 * Root's editor of one app model, in the three steps the job has:
 *
 * 1. **Configure**: name, main model, connection, and under disclosures the
 *    helper models, the limits and the custom provider fields. Ends in a
 *    saved draft.
 * 2. **Check**: what the saved draft can run (the server's own answer), and a
 *    short test request through it.
 * 3. **Publish**: what publishing changes for everyone, the versions already
 *    published, and archiving.
 *
 * Checking and publishing act on the saved draft, so both wait for it: the
 * step says so instead of hiding buttons. Purely presentational over
 * `useProfileEditor` and `useProfileTest`.
 */
import { ProfileModerationSwitch } from '@/ui/components/ai/ProfileModerationSwitch'
import { useCredits } from '@/features/credits/context'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, Bot, Loader2, Play, Save, Send, ShieldCheck } from 'lucide-react'
import type { LlmFeature } from '@/shared/types/llm.types'
import type { LlmProfileRole, LlmRole } from '@/shared/types/llmProfile.types'
import { Badge, Button, Callout, Drawer, Eyebrow, Field, Icon, Input, Select, TabPanel, Tabs, Textarea, cx } from '@/ui/primitives'
import { CatalogModelField } from './CatalogModelField'
import { Disclosure } from './Disclosure'
import { HelperModels } from './HelperModels'
import { LlmProfileCompatibilityPanel } from './LlmProfileCompatibilityPanel'
import { ModelFacts } from './ModelFacts'
import { ProviderPropsField } from './ProviderPropsField'
import { checkBuiltin } from './builtinParameters'
import { RoleSettingsFields } from './RoleSettingsFields'
import { HELPER_ROLES, PROFILE_DESCRIPTION_MAX, PROFILE_NAME_MAX, ROLE_ORDER, customProfileReady, providerOptionCount, withProviderOptions } from './llmProfileModel'
import type { ProfileEditorState } from './useProfileEditor'
import type { ProfileTest } from './useProfileTest'

export type ProfileEditorStep = 'configure' | 'check' | 'publish'
const STEPS: readonly ProfileEditorStep[] = ['configure', 'check', 'publish']
const TABS = 'app-model-editor'

interface ProfileEditorProps {
    state: ProfileEditorState
    test: ProfileTest
    /** The activities a test can run as, with their names. */
    activities: { feature: LlmFeature; name: string }[]
    /** Starts on this step (stories and visual review). */
    defaultStep?: ProfileEditorStep
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
    return <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-0.5">
            <h3 className="font-ui text-sm font-semibold text-parchment-50">{title}</h3>
            {hint && <p className="font-ui text-caption text-parchment-300">{hint}</p>}
        </div>
        {children}
    </section>
}

export function ProfileEditor({ state, test, activities, defaultStep = 'configure' }: ProfileEditorProps) {
    const { t, i18n } = useTranslation()
    const locale = i18n.resolvedLanguage
    const { draft, editing, busy, unsaved, actions } = state
    const [step, setStep] = useState<ProfileEditorStep>(defaultStep)
    const { balance, failed: creditsFailed } = useCredits()
    const [testFeature, setTestFeature] = useState<LlmFeature | ''>('')
    const [rollback, setRollback] = useState('')
    const config = draft?.config
    const check = config && checkBuiltin(config, state.modelOf)
    const readOnly = !!check?.unknown.length
    const current = editing?.current ?? null
    const archived = editing?.status === 'archived'
    const feature = activities.some(item => item.feature === testFeature) ? testFeature as LlmFeature : activities[0]?.feature
    const testPrice = feature ? balance?.prices.text[feature] : undefined
    const probesBlocked = creditsFailed || balance?.mode === 'paused'
    const draftAhead = Boolean(editing && current && !unsaved && editing.draft_config && JSON.stringify(editing.draft_config) !== JSON.stringify(current.config))

    const status = !editing ? t('llmProfiles.editor.status.new')
        : unsaved ? t('llmProfiles.editor.status.unsaved')
            : !current ? t('llmProfiles.editor.status.draftSaved')
                : draftAhead ? t('llmProfiles.editor.status.draftAhead', { n: current.revision_number })
                    : t('llmProfiles.editor.status.published', { n: current.revision_number })
    const statusTone = !editing || unsaved ? 'text-ember-300' : current && !draftAhead ? 'text-verdant-500' : 'text-parchment-200'
    const canSave = Boolean(draft && !check?.blocked && !busy && draft.name.trim() && !state.propsInvalid && customProfileReady(draft.config))
    const saveButton = <Button variant="primary" disabled={!canSave} onClick={actions.save}
        iconLeft={<Icon icon={busy ? Loader2 : Save} size={15} className={busy ? 'animate-spin' : undefined} />}>{t('llmProfiles.editor.saveDraft')}</Button>
    // One primary action per step: what moves the model forward from here.
    const primary = step === 'configure' ? unsaved || !editing ? saveButton
        : <Button variant="primary" onClick={() => setStep('check')}>{t('llmProfiles.editor.steps.toCheck')}</Button>
        : step === 'check' ? <Button variant="primary" disabled={unsaved} onClick={() => setStep('publish')}>{t('llmProfiles.editor.steps.toPublish')}</Button>
            // Nothing to publish while the live version is the saved draft.
            : <Button variant="primary" disabled={busy || unsaved || check?.blocked || !editing || archived || Boolean(current && !draftAhead)} onClick={actions.requestPublish}
                iconLeft={<Icon icon={Send} size={15} />}>{t('llmProfiles.publish')}</Button>
    const footer = <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p role="status" className={cx('font-ui text-label font-semibold', statusTone)}>{draft ? status : ''}</p>
        <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={actions.close} disabled={busy}>{t('llmProfiles.close')}</Button>
            {draft && primary}
        </div>
    </div>
    /** Checking and publishing act on what is saved. */
    const needsSave = <Callout tone="info" role="note">
        <span className="block">{t(editing ? 'llmProfiles.editor.steps.saveFirst' : 'llmProfiles.editor.steps.saveNew')}</span>
        <span className="mt-2 flex flex-wrap gap-2">
            {step !== 'configure' && <Button variant="secondary" size="sm" onClick={() => setStep('configure')}>{t('llmProfiles.editor.steps.backToConfigure')}</Button>}
            {draft && editing && saveButton}
        </span>
    </Callout>

    return <Drawer open={state.open} onClose={actions.close} size="2xl" footer={footer}
        title={editing ? editing.name || t('llmProfiles.edit') : t('llmProfiles.create')}
        eyebrow={<Eyebrow tone="arcane">{t('llmProfiles.editor.eyebrowApp')}</Eyebrow>}
        icon={<Icon icon={Bot} size={18} className="text-arcane-300" />}>
        <div className="flex flex-col gap-6">
            <Tabs idBase={TABS} className="flex-wrap max-sm:*:grow max-sm:*:px-1! max-sm:*:text-caption!" aria-label={t('llmProfiles.editor.steps.label')} variant="pill" value={step} onChange={setStep}
                options={STEPS.map((value, index) => ({ value, label: `${index + 1}. ${t(`llmProfiles.editor.steps.${value}`)}` }))} />
            {state.error && <Callout tone="danger" role="alert">{state.error}</Callout>}
            {check && readOnly && <Callout tone="warning" role="alert">
                {t('llmProfiles.parameters.unknown', { fields: check.unknown.join(', ') })}
                <pre className="mt-2 whitespace-pre-wrap break-all text-caption">{JSON.stringify(config?.roles, null, 2)}</pre>
            </Callout>}
            {check && !readOnly && check.missing.length > 0 && <Callout tone="warning" role="status">
                {t('llmProfiles.parameters.missing', { models: check.missing.join(', ') })}
            </Callout>}
            {check && !readOnly && check.invalid.length > 0 && <Callout tone="warning" role="alert">
                {t('llmProfiles.parameters.check', { roles: check.invalid.map(role => t(`llmProfiles.roles.${role}`)).join(', ') })}
            </Callout>}
            {state.notice && <Callout tone="success" role="status">{state.notice}</Callout>}
            {!draft && !state.error && <p role="status" className="flex items-center gap-2 font-ui text-label text-parchment-300">
                <Icon icon={Loader2} size={15} className="animate-spin" />{t('llmProfiles.loading')}</p>}

            {draft && config && !readOnly && <TabPanel idBase={TABS} value="configure" active={step} className="flex flex-col gap-6">
                <Section title={t('llmProfiles.editor.basics')}>
                    <Field label={t('llmProfiles.name')} helper={t('llmProfiles.editor.nameHint')}>
                        <Input value={draft.name} maxLength={PROFILE_NAME_MAX} disabled={busy} placeholder={t('llmProfiles.editor.namePlaceholder')}
                            onChange={event => actions.update({ ...draft, name: event.target.value })} />
                    </Field>
                    <Field label={t('llmProfiles.description')} helper={t('llmProfiles.editor.descriptionHint')}>
                        <Textarea value={draft.description} maxLength={PROFILE_DESCRIPTION_MAX} rows={2} disabled={busy}
                            onChange={event => actions.update({ ...draft, description: event.target.value })} />
                    </Field>
                    <ProfileModerationSwitch value={config.moderation_enabled} disabled={busy}
                        onChange={enabled => actions.update({ ...draft, config: { ...config, moderation_enabled: enabled } })} />
                </Section>

                <Section title={t('llmProfiles.editor.responseModel')} hint={t('llmProfiles.editor.responseModelHint')}>
                    <Field label={t('llmProfiles.editor.model')}>
                        <CatalogModelField label={t('llmProfiles.editor.model')} search={state.mainSearch} disabled={busy}
                            selectedKey={config.roles.primary.catalog_model_key} selectedName={state.modelOf(config.roles.primary.catalog_model_key)?.display_name ?? editing?.main_model}
                            onChange={actions.chooseModel} />
                    </Field>
                    <ModelFacts model={state.modelOf(config.roles.primary.catalog_model_key)} compact />
                    <Field label={t('llmProfiles.connection')} helper={t('llmProfiles.editor.connectionHint')}>
                        <Select value={config.platform_connection_key ?? ''} disabled={busy}
                            options={state.connections.filter(connection => connection.provider_target_key === config.provider_target_key)
                                .map(connection => ({ value: connection.connection_key, label: connection.connection_key, disabled: !connection.available }))}
                            onChange={value => actions.update({ ...draft, config: { ...config, platform_connection_key: value } })} />
                    </Field>
                </Section>

                <Disclosure title={t('llmProfiles.editor.separate')} hint={t('llmProfiles.editor.separateHint')}
                    defaultOpen={HELPER_ROLES.some(role => config.roles[role])} onToggle={open => { if (open) actions.showHelpers() }}
                    trailing={HELPER_ROLES.some(role => config.roles[role]) ? <Badge tone="arcane">{HELPER_ROLES.filter(role => config.roles[role]).length}</Badge> : undefined}>
                    <HelperModels config={config} search={state.helperSearch} modelOf={state.modelOf} disabled={busy}
                        onChange={next => actions.update({ ...draft, config: next })} />
                </Disclosure>

                <Disclosure title={t('llmProfiles.editor.advanced')} hint={t('llmProfiles.editor.advancedHint')} defaultOpen={!!check?.invalid.length}>
                    {ROLE_ORDER.filter(role => config.roles[role]).map((role: LlmRole, _, roles) => <div key={role} className="flex flex-col gap-3">
                        {roles.length > 1 && <h4 className="font-ui text-label font-semibold text-parchment-100">
                            {t('llmProfiles.editor.roleSettings', { role: t(`llmProfiles.roles.${role}`) })}</h4>}
                        <RoleSettingsFields builtin value={config.roles[role]!} model={state.modelOf(config.roles[role]!.catalog_model_key)} disabled={busy}
                            onChange={(value: LlmProfileRole) => actions.update({ ...draft, config: { ...config, roles: { ...config.roles, [role]: value } } })} />
                    </div>)}
                </Disclosure>

                <Disclosure title={t('llmProfiles.editor.props')} defaultOpen={providerOptionCount(config) > 0 || Boolean(state.propsServerError)}
                    trailing={providerOptionCount(config) > 0 ? <Badge tone="neutral">{providerOptionCount(config)}</Badge> : undefined}>
                    <ProviderPropsField key={state.propsKey} value={config.provider_options} disabled={busy} serverError={state.propsServerError}
                        onValidityChange={actions.setPropsValidity}
                        onChange={value => actions.update({ ...draft, config: withProviderOptions(config, value) })} />
                </Disclosure>
            </TabPanel>}

            {draft && config && <TabPanel idBase={TABS} value="check" active={step} className="flex flex-col gap-6">
                {(unsaved || !editing) && needsSave}
                {state.compatibility && <LlmProfileCompatibilityPanel state={state.compatibility} />}
                {editing && <Section title={t('llmProfiles.editor.testTitle')} hint={balance ? t('accountCredits.profileTest', { amount: testPrice ?? 0 }) : t('llmProfiles.testExplanation')}>
                    <Field label={t('llmProfiles.testFeature')}>
                        <Select value={feature ?? ''} disabled={test.busy || activities.length === 0} onChange={value => setTestFeature(value as LlmFeature)}
                            options={activities.map(item => ({ value: item.feature, label: t(`llmProfiles.features.${item.feature}`, { defaultValue: item.name }) }))} />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" disabled={test.busy || probesBlocked || check?.blocked || unsaved || !feature} onClick={() => feature && test.run(editing, 'draft', feature)}
                            iconLeft={<Icon icon={test.busy ? Loader2 : Play} size={15} className={test.busy ? 'animate-spin' : undefined} />}>{t('llmProfiles.testDraft')}</Button>
                        <Button variant="secondary" disabled={test.busy || probesBlocked || !current || !feature} onClick={() => feature && test.run(editing, 'published', feature)}
                            iconLeft={<Icon icon={Play} size={15} />}>{t('llmProfiles.test')}</Button>
                        <Button variant="ghost" disabled={busy || unsaved || readOnly} onClick={actions.validate}
                            iconLeft={<Icon icon={ShieldCheck} size={15} />}>{t('llmProfiles.validate')}</Button>
                    </div>
                    {test.error && <Callout tone="danger" role="alert">{test.error}</Callout>}
                    {test.result && <Callout tone="success" role="status">
                        <span className="block font-semibold text-parchment-50">{t('llmProfiles.editor.testPassed')}</span>
                        <span className="block break-words">{t('llmProfiles.testResult', { target: t(`llmProfiles.testTarget.${test.result.target}`),
                            feature: t(`llmProfiles.features.${test.result.feature}`),
                            roles: test.result.roles.map(role => t(`llmProfiles.roles.${role}`)).join(', '), output: test.result.output })}</span>
                    </Callout>}
                </Section>}
            </TabPanel>}

            {draft && <TabPanel idBase={TABS} value="publish" active={step} className="flex flex-col gap-6">
                {(unsaved || !editing) && needsSave}
                {editing && <Section title={t('llmProfiles.editor.steps.publishTitle')} hint={t('llmProfiles.editor.steps.publishHint')}>
                    <p className="font-ui text-body text-parchment-200">{archived ? t('llmProfiles.editor.steps.archived')
                        : !current ? t('llmProfiles.editor.steps.neverPublished')
                            : draftAhead || unsaved ? t('llmProfiles.editor.steps.draftAhead', { n: current.revision_number })
                                : t('llmProfiles.editor.steps.upToDate', { n: current.revision_number })}</p>
                </Section>}

                {editing && editing.revisions.length > 0 && <Section title={t('llmProfiles.editor.history')} hint={t('llmProfiles.editor.historyHint')}>
                    <ul className="flex flex-col divide-y divide-line-faint">
                        {editing.revisions.map(revision => <li key={revision.revision_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                            <span className="font-ui text-label font-semibold text-parchment-100">v{revision.revision_number}</span>
                            <span className="flex items-center gap-2">
                                <span className="font-mono text-meta text-parchment-400">{new Date(revision.created_at).toLocaleString(locale)}</span>
                                {revision.revision_id === current?.revision_id && <Badge tone="live">{t('llmProfiles.editor.live')}</Badge>}
                            </span>
                        </li>)}
                    </ul>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                        <Field label={t('llmProfiles.editor.restoreLabel')} className="min-w-0 flex-1">
                            <Select value={rollback} disabled={busy} onChange={setRollback}
                                options={editing.revisions.filter(revision => revision.revision_id !== current?.revision_id)
                                    .map(revision => ({ value: revision.revision_id, label: `v${revision.revision_number}` }))} />
                        </Field>
                        <Button variant="secondary" disabled={busy || !rollback || readOnly} onClick={() => actions.rollback(rollback)}>{t('llmProfiles.rollback')}</Button>
                    </div>
                </Section>}

                {editing && !archived && <section className="flex flex-col gap-3 rounded-lg border border-blood-500/30 p-4">
                    <div className="flex flex-col gap-0.5">
                        <h3 className="font-ui text-sm font-semibold text-blood-300">{t('llmProfiles.editor.danger')}</h3>
                        <p className="font-ui text-caption text-parchment-300">{t('llmProfiles.editor.archiveHint')}</p>
                    </div>
                    <div>
                        <Button variant="danger-ghost" disabled={busy} onClick={actions.requestArchive} iconLeft={<Icon icon={Archive} size={15} />}>
                            {t('llmProfiles.archive')}</Button>
                    </div>
                </section>}
            </TabPanel>}
        </div>
    </Drawer>
}
