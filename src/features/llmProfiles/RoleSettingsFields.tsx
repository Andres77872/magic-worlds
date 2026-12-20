/**
 * Advanced settings of one model role: endpoint, limits, context truncation and
 * the sampling parameters the model supports. Each field carries a one-line
 * helper so the numbers explain themselves.
 */
import { useTranslation } from 'react-i18next'
import type { LlmCatalogModel, LlmProfileRole } from '@/shared/types/llmProfile.types'
import { ParameterField } from '@/ui/components/ai/ParameterField'
import { Button } from '@/ui/primitives'
import { bounds, EFFORTS, efforts, ENDPOINTS, excludes, invalidParameter, LIMITS, STRATEGIES } from './builtinParameters'

interface RoleSettingsFieldsProps {
    value: LlmProfileRole
    model: LlmCatalogModel | undefined
    disabled?: boolean
    builtin?: boolean
    custom?: boolean
    onChange: (value: LlmProfileRole) => void
}

export function RoleSettingsFields({ value, model, disabled = false, builtin = false, custom = false, onChange }: RoleSettingsFieldsProps) {
    const { t } = useTranslation()
    const settings = value.settings
    const set = (patch: Partial<LlmProfileRole['settings']>) => onChange({ ...value, settings: { ...settings, ...patch } })
    const numeric = (key: typeof LIMITS[number] | 'temperature' | 'top_p') => {
        const { min, max, positive, integer } = bounds(key, model)
        const sampling = key === 'temperature' || key === 'top_p'
        const optional = sampling && !model?.metadata?.parameters?.[key]?.required
        const current = settings[key]
        const range = min === max ? t('llmProfiles.parameters.only', { value: min })
            : positive && min === 0 ? t('llmProfiles.parameters.positive', { max }) : t('llmProfiles.parameters.range', { min, max })
        const other = builtin && sampling ? excludes(key, settings, model) : null
        const invalid = builtin && invalidParameter(key, settings, model)
        const conflict = other && t('llmProfiles.parameters.conflict', { other: t(`llmProfiles.settings.${other}`) })
        const allowed = !builtin || !sampling || model?.supported_parameters.includes(key)
        return <div key={key} className="flex min-w-0 flex-col gap-1">
            <ParameterField kind={integer || (!builtin && !sampling) ? 'int' : 'float'}
                label={t(`llmProfiles.settings.${key}`)} helper={[t(`llmProfiles.settingHints.${key}`), builtin && range, conflict].filter(Boolean).join(' ')}
                error={invalid ? conflict || (!allowed ? t('llmProfiles.parameters.invalid') : range) : undefined}
                min={builtin ? min : sampling ? 0 : 1} max={builtin ? max : sampling ? key === 'temperature' ? 2 : 1 : undefined}
                step={!builtin && sampling ? 0.1 : undefined} disabled={disabled || !allowed || (!!other && current == null)}
                value={current == null ? '' : String(current)} placeholder={optional ? t('llmProfiles.modelDefault') : undefined}
                onChange={raw => set({ [key]: raw === '' && sampling ? null : Number(raw) })} />
            {invalid && optional && current != null && <Button size="xs" variant="ghost" disabled={disabled}
                onClick={() => set({ [key]: null })}>{t('llmProfiles.parameters.reset')}</Button>}
        </div>
    }
    const show = (key: 'temperature' | 'top_p' | 'reasoning_effort') =>
        custom || model?.supported_parameters.includes(key) || (builtin && settings[key] != null)
    const selected = settings.reasoning_effort
    const allowed = builtin ? efforts(model) : EFFORTS
    const required = builtin && model?.metadata?.parameters?.reasoning_effort?.required
    const other = builtin && excludes('reasoning_effort', settings, model)
    const endpoints = (model?.compatible_endpoints ?? [value.endpoint]).filter(key => !builtin || ENDPOINTS.includes(key))
    const savedOption = (raw: string) => ({ value: raw, label: t('llmProfiles.parameters.saved', { value: raw }), disabled: true })
    return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {LIMITS.map(numeric)}
        <ParameterField kind="enum" label={t('llmProfiles.settings.truncation_strategy')} helper={t('llmProfiles.settingHints.truncation_strategy')}
            value={settings.truncation_strategy} disabled={disabled}
            options={[...(builtin && !STRATEGIES.includes(settings.truncation_strategy) ? [savedOption(settings.truncation_strategy)] : []),
                { value: 'token_budget', label: t('llmProfiles.tokenBudget') }, { value: 'tail', label: t('llmProfiles.tail') }]}
            onChange={strategy => set({ truncation_strategy: strategy as LlmProfileRole['settings']['truncation_strategy'] })} />
        {!custom && <ParameterField kind="enum" label={t('llmProfiles.endpoint')} helper={t('llmProfiles.settingHints.endpoint')}
            value={value.endpoint} disabled={disabled}
            options={[...(builtin && !endpoints.includes(value.endpoint) ? [savedOption(value.endpoint)] : []),
                ...endpoints.map(endpoint => ({ value: endpoint, label: builtin ? t(`llmProfiles.parameters.endpoint.${endpoint}`) : endpoint }))]}
            onChange={endpoint => onChange({ ...value, endpoint: endpoint as LlmProfileRole['endpoint'] })} />}
        {(['temperature', 'top_p'] as const).filter(show).map(numeric)}
        {show('reasoning_effort') &&
            <ParameterField kind="enum" label={t('llmProfiles.settings.reasoning_effort')}
                helper={other ? t('llmProfiles.parameters.conflict', { other: t(`llmProfiles.settings.${other}`) }) : t('llmProfiles.settingHints.reasoning_effort')}
                error={builtin && invalidParameter('reasoning_effort', settings, model) ? t(required ? 'llmProfiles.parameters.required' : 'llmProfiles.parameters.invalid') : undefined}
                value={selected ?? ''} disabled={disabled || (!!other && !selected)}
                options={[...(!required ? [{ value: '', label: t('llmProfiles.modelDefault') }] : []),
                    ...(builtin && selected && !allowed.includes(selected) ? [savedOption(selected)] : []),
                    ...allowed.map(effort => ({ value: effort, label: builtin ? t(`llmProfiles.parameters.effort.${effort}`) : effort }))]}
                onChange={effort => set({ reasoning_effort: (effort || null) as LlmProfileRole['settings']['reasoning_effort'] })} />}
    </div>
}
