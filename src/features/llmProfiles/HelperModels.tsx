/**
 * The helper models of a text model: the ones that run before and after the
 * reply in roleplay chats and voice calls. Each defaults to the main model.
 * A catalog model picks them from the provider's list; a custom provider
 * names them by ID.
 */
import { useTranslation } from 'react-i18next'
import type { LlmCatalogModel, LlmProfileConfig, LlmRole } from '@/shared/types/llmProfile.types'
import { Field, Input } from '@/ui/primitives'
import { CatalogModelField } from './CatalogModelField'
import type { CatalogSearch } from './catalogSearch'
import { HELPER_ROLES, MODEL_ID_MAX, customRole, roleFor } from './llmProfileModel'
import { ModelFacts } from './ModelFacts'

interface HelperModelsProps {
    config: LlmProfileConfig
    search: CatalogSearch
    modelOf: (key: string | undefined) => LlmCatalogModel | undefined
    disabled?: boolean
    onChange: (config: LlmProfileConfig) => void
}

export function HelperModels({ config, search, modelOf, disabled = false, onChange }: HelperModelsProps) {
    const { t } = useTranslation()
    const set = (role: Exclude<LlmRole, 'primary'>, value: LlmProfileConfig['roles']['primary'] | null) => {
        const roles = { ...config.roles }
        if (value) roles[role] = value; else delete roles[role]
        onChange({ ...config, roles })
    }
    return <>
        {HELPER_ROLES.map(role => {
            const value = config.roles[role]
            return <div key={role} className="flex flex-col gap-2">
                <Field label={t(`llmProfiles.roles.${role}`)} helper={t(`llmProfiles.editor.${role}Hint`)}>
                    {config.custom_provider ? <Input value={value?.provider_model_id ?? ''} maxLength={MODEL_ID_MAX} disabled={disabled}
                        placeholder={t('llmProfiles.samePrimary')}
                        onChange={event => set(role, event.target.value
                            ? { ...(value ?? customRole('', config.custom_provider!.endpoint)), provider_model_id: event.target.value } : null)} />
                        : <CatalogModelField label={t(`llmProfiles.roles.${role}`)} search={search} catalogRevision={config.catalog_revision}
                            selectedKey={value?.catalog_model_key} none={t('llmProfiles.samePrimary')} disabled={disabled}
                            onChange={model => set(role, model ? roleFor(model) : null)} />}
                </Field>
                {value && !config.custom_provider && <ModelFacts model={modelOf(value.catalog_model_key)} compact />}
            </div>
        })}
        <p className="font-ui text-caption text-parchment-400">{t(config.custom_provider ? 'llmProfiles.custom.sameProvider' : 'llmProfiles.editor.sameProvider')}</p>
    </>
}
