/**
 * The image profile drawer: name, provider and catalog model, the model's own
 * settings and custom provider fields. Purely presentational: the page owns the
 * draft, the API calls and the busy flag.
 */
import { ProfileModerationSwitch } from '@/ui/components/ai/ProfileModerationSwitch'
import { useTranslation } from 'react-i18next'
import { Archive, ImageIcon, KeyRound, Save } from 'lucide-react'
import type { ImageCatalog, ImageCatalogModel, ImageCatalogSetting, ImageProfileMutation } from '@/shared/types/imageProfile.types'
import { Button, Callout, Drawer, Field, Icon, Input, Select, Textarea } from '@/ui/primitives'
import { CatalogPicker } from '@/ui/components/ai/CatalogPicker'
import { ParameterField } from '@/ui/components/ai/ParameterField'
import { ProviderPropsField } from '@/features/llmProfiles/ProviderPropsField'
import { acceptsPersonalImageKey } from '@/shared/ai/mediaOffers'
import { catalogModel, imageOptionsParser, nameIssue, settingIssue, settingLabel, settingValue } from './imageProfileModel'

export interface ImageProfileEditorProps {
    open: boolean
    mode: 'create' | 'edit'
    systemAdmin: boolean
    catalog: ImageCatalog | null
    draft: ImageProfileMutation
    propsKey: number
    propsValid: boolean
    busy: boolean
    error: string | null
    onChange: (patch: Partial<ImageProfileMutation>) => void
    onChooseModel: (model: ImageCatalogModel) => void
    onPropsValidity: (valid: boolean) => void
    onSave: () => void
    onArchive?: () => void
    onClose: () => void
}

export function ImageProfileEditor({ open, mode, systemAdmin, catalog, draft, propsKey, propsValid, busy, error,
    onChange, onChooseModel, onPropsValidity, onSave, onArchive, onClose }: ImageProfileEditorProps) {
    const { t } = useTranslation()
    const model = catalogModel(catalog, draft.provider, draft.model_id)
    const providers = (catalog?.providers ?? []).filter(item => systemAdmin
        || (acceptsPersonalImageKey(item.provider) && item.personal_allowed !== false))
    const label = (provider: string) => providers.find(item => item.provider === provider)?.provider_name
        ?? t(`imageProfiles.providers.${provider}`, { defaultValue: provider })
    const providerName = label(draft.provider)
    const platformAvailable = catalog?.providers.find(item => item.provider === draft.provider)?.platform_available ?? false
    const identity = (item: Pick<ImageCatalogModel, 'provider' | 'model_id'>) => JSON.stringify([item.provider, item.model_id])
    const models = catalog?.models.filter(item => item.provider === draft.provider) ?? []
    const settingIssues = model ? Object.keys(model.settings).filter(key => settingIssue(model, key, draft.settings[key])) : []
    const unknown = systemAdmin && model ? [...new Set([
        ...Object.keys(draft.settings).filter(key => !Object.prototype.hasOwnProperty.call(model.settings, key)),
        ...Object.keys(model.settings).filter(key => !['bool', 'int', 'float', 'enum'].includes(model.settings[key].kind)),
    ])] : []
    const nameProblem = nameIssue(draft.name)
    const canSave = !unknown.length && providers.some(p => p.provider === draft.provider) && !busy && !!model && nameProblem === null && propsValid && settingIssues.length === 0

    const chooseProvider = (provider: string) => {
        const first = catalog?.models.find(item => item.provider === provider)
        if (first) onChooseModel(first)
    }
    const chooseModel = (modelId: string) => {
        const next = models.find(item => item.model_id === modelId)
        if (next) onChooseModel(next)
    }
    const setSetting = (key: string, value: ImageProfileMutation['settings'][string] | undefined) => {
        const settings = { ...draft.settings }
        if (value === undefined) delete settings[key]
        else settings[key] = value
        onChange({ settings })
    }
    const defaultLabel = (setting: ImageCatalogSetting) => setting.default === null ? t('imageProfiles.editor.providerDefault')
        : t('imageProfiles.editor.useDefault', {
            value: typeof setting.default === 'boolean' ? t(setting.default ? 'imageProfiles.editor.on' : 'imageProfiles.editor.off') : String(setting.default),
        })

    const settingField = (key: string, setting: ImageCatalogSetting) => {
        const current = draft.settings[key]
        if (unknown.includes(key)) return null
        const label = systemAdmin ? t(`imageProfiles.editor.labels.${key}`, { defaultValue: settingLabel(key) }) : settingLabel(key)
        const value = current === undefined ? '' : String(current)
        if (setting.kind === 'bool' || setting.kind === 'enum') {
            const options = [
                { value: '', label: defaultLabel(setting) },
                ...(setting.kind === 'bool'
                    ? [{ value: 'true', label: t('imageProfiles.editor.on') }, { value: 'false', label: t('imageProfiles.editor.off') }]
                    : setting.choices.map(choice => ({ value: String(choice), label: String(choice) }))),
            ]
            if (systemAdmin && settingIssues.includes(key)) {
                options.push({ value, label: t('llmProfiles.parameters.saved', { value }) })
            }
            return <ParameterField key={key} kind={setting.kind} label={label} size="sm" value={value}
                options={options} disabled={busy} error={settingIssues.includes(key) ? t('imageProfiles.editor.invalidSetting') : undefined}
                onChange={raw => setSetting(key, settingValue(setting.kind, raw, setting.choices))} />
        }
        const range = setting.minimum !== null && setting.maximum !== null
            ? t('imageProfiles.editor.range', { min: setting.minimum, max: setting.maximum }) : undefined
        return <ParameterField key={key} kind={setting.kind} label={label} helper={range} value={value}
            error={settingIssues.includes(key) ? range ?? t('imageProfiles.editor.invalidSetting') : undefined}
            min={setting.minimum ?? undefined} max={setting.maximum ?? undefined} disabled={busy} placeholder={defaultLabel(setting)}
            onChange={raw => setSetting(key, systemAdmin && raw !== '' ? Number(raw) : settingValue(setting.kind, raw))} />
    }

    return <Drawer open={open} onClose={onClose} size="xl"
        eyebrow={t(systemAdmin ? 'imageProfiles.editor.eyebrowSystem' : 'imageProfiles.editor.eyebrowUser')}
        title={t(mode === 'create' ? 'imageProfiles.editor.createTitle' : 'imageProfiles.editor.editTitle')}
        icon={<Icon icon={systemAdmin ? ImageIcon : KeyRound} size={18} />}
        footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div>{mode === 'edit' && onArchive && <Button variant="danger-ghost" size="sm" disabled={busy} onClick={onArchive}
                iconLeft={<Icon icon={Archive} size={14} />}>{t('imageProfiles.archive')}</Button>}</div>
            <div className="flex gap-2">
                <Button variant="ghost" onClick={onClose}>{t('imageProfiles.cancel')}</Button>
                <Button disabled={!canSave} onClick={onSave} iconLeft={<Icon icon={Save} size={15} />}>{t('imageProfiles.save')}</Button>
            </div>
        </div>}>
        <div className="flex flex-col gap-5">
            {unknown.length > 0 && <Callout role="alert" tone="warning">
                {t('llmProfiles.parameters.unknown', { fields: unknown.join(', ') })}
                <pre className="mt-2 whitespace-pre-wrap break-all text-caption">{JSON.stringify(draft.settings, null, 2)}</pre>
            </Callout>}
            {error && <Callout tone="danger" role="alert">{error}</Callout>}
            <Field label={t('imageProfiles.editor.name')} error={nameProblem === 'text' ? t('imageProfiles.editor.nameInvalid') : undefined}>
                <Input value={draft.name} maxLength={160} disabled={busy} onChange={event => onChange({ name: event.target.value })} />
            </Field>
            <Field label={t('imageProfiles.editor.description')}>
                <Textarea value={draft.description} rows={2} maxLength={2000} disabled={busy}
                    onChange={event => onChange({ description: event.target.value })} />
            </Field>
            <ProfileModerationSwitch value={draft.moderation_enabled} disabled={busy}
                onChange={enabled => onChange({ moderation_enabled: enabled })} />
            {systemAdmin ? <Field label={t('imageProfiles.editor.model')}>
                <CatalogPicker label={t('imageProfiles.editor.model')} icon={ImageIcon} disabled={busy || !!unknown.length}
                    selectedKey={draft.model_id ? identity(draft) : undefined}
                    selectedName={[providerName, draft.model_id].filter(Boolean).join(' · ')}
                    options={(catalog?.models ?? []).map(item => ({
                        item, key: identity(item), name: item.display_name, source: label(item.provider), model: item.model_id,
                        detail: [item.vendor, item.summary].filter(Boolean).join(' · '),
                    }))}
                    onChange={next => { if (next) onChooseModel(next) }} />
            </Field> : <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <Field label={t('imageProfiles.editor.provider')}>
                    <Select value={draft.provider} disabled={busy || !!unknown.length}
                        options={providers.map(({ provider }) => ({ value: provider, label: label(provider) }))}
                        onChange={chooseProvider} />
                </Field>
                <Field label={t('imageProfiles.editor.model')}>
                    <Select value={draft.model_id} disabled={busy || !!unknown.length} onChange={chooseModel}
                        options={models.map(item => ({ value: item.model_id, label: item.display_name, description: `${item.vendor} · ${item.summary}` }))} />
                </Field>
            </div>}
            {model && <p className="font-ui text-label text-parchment-300">
                {model.summary} · {t(model.supports_negative_prompt ? 'imageProfiles.editor.negativePrompt' : 'imageProfiles.editor.noNegativePrompt')}
            </p>}
            {systemAdmin ? !platformAvailable && <Callout tone="warning" role="note">{t('imageProfiles.editor.connectionMissing', { provider: providerName })}</Callout>
                : <Callout tone="info" role="note">{t('imageProfiles.editor.byokNote', { provider: providerName })}</Callout>}
            {model && Object.keys(model.settings).length > 0 && <section className="flex flex-col gap-3">
                <div className="flex flex-col gap-0.5">
                    <h3 className="font-ui text-sm font-semibold text-parchment-50">{t('imageProfiles.editor.settings')}</h3>
                    <p className="font-ui text-caption text-parchment-300">{t('imageProfiles.editor.settingsHint')}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    {Object.entries(model.settings).map(([key, setting]) => settingField(key, setting))}
                </div>
            </section>}
            <section className="flex flex-col gap-2">
                <h3 className="font-ui text-sm font-semibold text-parchment-50">{t('imageProfiles.editor.customFields')}</h3>
                <ProviderPropsField key={propsKey} value={draft.provider_options} disabled={busy}
                    parse={imageOptionsParser(model)} hint={t('imageProfiles.editor.customFieldsHint')}
                    onChange={provider_options => onChange({ provider_options })} onValidityChange={onPropsValidity} />
            </section>
        </div>
    </Drawer>
}
