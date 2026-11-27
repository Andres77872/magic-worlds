/**
 * The Text tab of AI settings: which model each activity uses, and the
 * caller's own models.
 *
 * Everything on it comes from the model context every picker already shares,
 * so opening the tab asks for nothing more. App models are not listed as
 * cards: they are the rows of every picker.
 */
import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound, ListChecks, Pencil, Plus } from 'lucide-react'
import { useProfileTest } from '@/features/llmProfiles/useProfileTest'
import { providerKeyVault, textKeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import { modelContext, type ModelContextStore } from '@/shared/ai/modelContext'
import { useKeyVaultVersion } from '@/shared/ai/useProviderKey'
import { isLlmFeatureEnabled } from '@/shared/featureFlags'
import type { AiContext, AiModel } from '@/shared/types/aiContext.types'
import { Button, Card, Icon, IconTile, SectionHeader, cx } from '@/ui/primitives'
import { ActivityRows } from './ActivityRows'
import { CustomModelEditor } from './CustomModelEditor'
import { useCustomModelEditor } from './useCustomModelEditor'

/** What a model of the caller's own is used for: their default, and the activities picked onto it. */
function usesOf(model: AiModel, context: AiContext, t: (key: string, options?: Record<string, unknown>) => string): string[] {
    return [
        ...(context.preferences.default_profile_id === model.profile_id ? [t('aiSettings.rows.everything')] : []),
        ...context.activities.filter(activity => isLlmFeatureEnabled(activity.feature) && activity.pick.kind === 'profile' && activity.pick.profile_id === model.profile_id)
            .map(activity => t(`llmProfiles.features.${activity.feature}`, { defaultValue: activity.name })),
    ]
}

function CustomModelCard({ model, uses, onEdit }: { model: AiModel; uses: string[]; onEdit: () => void }) {
    const { t } = useTranslation()
    useKeyVaultVersion()
    const held = model.key_endpoint ? providerKeyVault.has(textKeyEndpoint(model.key_endpoint)) : false
    return <Card className="flex min-w-0 flex-col gap-3 p-5">
        <div className="flex min-w-0 items-start gap-3">
            <IconTile icon={KeyRound} tone="ember" size="sm" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <h3 className="break-words font-display text-h3 font-semibold leading-tight text-parchment-50">{model.name}</h3>
                <p className="break-all font-ui text-caption text-parchment-300">
                    {[model.key_endpoint?.label, model.main_model].filter(Boolean).join(' · ')}</p>
            </div>
        </div>
        <p className={cx('break-words font-ui text-label', uses.length ? 'text-parchment-100' : 'text-parchment-400')}>
            {uses.length ? t('aiSettings.custom.usedFor', { uses: uses.join(', ') }) : t('aiSettings.custom.notUsed')}</p>
        <div className="mt-auto flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-ui text-label text-parchment-200">
                <span aria-hidden className={cx('h-2 w-2 shrink-0 rounded-full', held ? 'bg-verdant-500' : 'border border-parchment-400')} />
                {t(held ? 'aiSettings.custom.keyReady' : 'aiSettings.custom.keyNeeded')}
            </span>
            <Button variant="secondary" size="sm" onClick={onEdit} aria-label={t('aiSettings.custom.editNamed', { name: model.name })}
                iconLeft={<Icon icon={Pencil} size={14} />}>{t('aiSettings.custom.edit')}</Button>
        </div>
    </Card>
}

export function TextTab({ isRoot = false, store = modelContext }: { isRoot?: boolean; store?: ModelContextStore }) {
    const { t } = useTranslation()
    const context = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot).context
    const editor = useCustomModelEditor(store)
    const test = useProfileTest(false)
    const own = (context?.models ?? []).filter(model => model.scope === 'user')

    return <div className="flex flex-col gap-10">
        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <SectionHeader icon={ListChecks} title={t('aiSettings.rows.title')} />
                <p className="max-w-[72ch] font-ui text-label text-parchment-300">{t('aiSettings.rows.hint')}</p>
            </div>
            <ActivityRows scope="personal" isRoot={isRoot} store={store} />
        </section>

        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <SectionHeader icon={KeyRound} tone="ember" title={t('aiSettings.custom.title')}
                    right={<Button size="sm" onClick={editor.actions.add} iconLeft={<Icon icon={Plus} size={15} />}>{t('aiSettings.custom.add')}</Button>} />
                <p className="max-w-[72ch] font-ui text-label text-parchment-300">{t('aiSettings.custom.hint')}</p>
            </div>
            {own.length > 0 ? <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-4">
                {own.map(model => <CustomModelCard key={model.profile_id} model={model} uses={context ? usesOf(model, context, t) : []}
                    onEdit={() => { test.reset(); editor.actions.edit(model.profile_id) }} />)}
            </div> : context && <p className="font-ui text-body text-parchment-300">{t('aiSettings.custom.none')}</p>}
        </section>

        <CustomModelEditor state={editor} test={test} activities={context?.activities ?? []} />
    </div>
}
