/**
 * The editor of one of the caller's own text models: a provider, the model on
 * it, and their key for it. Saving publishes at once, since nobody else uses it.
 *
 * The key never becomes part of the model. It goes to the key vault under the
 * provider's endpoint, which is known as soon as the provider is (a custom
 * endpoint's only once the server has saved it).
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { apiService } from '@/infrastructure/api'
import { textKeyEndpoint, type KeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import { useCatalogSearch, type CatalogSearch } from '@/features/llmProfiles/catalogSearch'
import type { LlmCompatibilityState } from '@/features/llmProfiles/LlmProfileCompatibilityPanel'
import { configKey, customProfileConfig, customProfileReady, roleFor } from '@/features/llmProfiles/llmProfileModel'
import { errorCode, useProfileError } from '@/features/llmProfiles/profileErrors'
import { useCompatibility } from '@/features/llmProfiles/useCompatibility'
import { modelContext, type ModelContextStore } from '@/shared/ai/modelContext'
import type { LlmCatalogModel, LlmProfileConfig, LlmProfileDetail } from '@/shared/types/llmProfile.types'

/** The provider choice that is not a catalog provider: an OpenAI-compatible endpoint the user names. */
export const CUSTOM_PROVIDER = 'custom'

export interface CustomModelEditorState {
    open: boolean
    /** A saved model is being read. */
    loading: boolean
    /** The saved model; null while adding one. */
    editing: LlmProfileDetail | null
    name: string
    description: string
    /** Null until a model is chosen. */
    config: LlmProfileConfig | null
    /** A catalog provider's key, or `CUSTOM_PROVIDER`. Null until the providers are known. */
    provider: string | null
    providers: string[]
    /** The chosen provider's models, searched by the server. */
    search: CatalogSearch
    modelOf: (key: string | undefined) => LlmCatalogModel | undefined
    /** Where the key for this model goes. Null while it cannot be known yet (a custom endpoint that is not saved). */
    keyEndpoint: KeyEndpoint | null
    busy: boolean
    error: string
    notice: string
    /** Something differs from what is saved. */
    dirty: boolean
    canSave: boolean
    compatibility: LlmCompatibilityState | null
    propsKey: number
    propsInvalid: boolean
    propsServerError?: string
    confirmingArchive: boolean
    actions: {
        add: () => void
        edit: (profileId: string) => void
        close: () => void
        setProvider: (provider: string) => void
        chooseModel: (model: LlmCatalogModel | null) => void
        setName: (name: string) => void
        setDescription: (description: string) => void
        setConfig: (config: LlmProfileConfig) => void
        setPropsValidity: (valid: boolean) => void
        save: () => void
        requestArchive: () => void
        cancelArchive: () => void
        confirmArchive: () => void
    }
}

export function useCustomModelEditor(store: ModelContextStore = modelContext): CustomModelEditorState {
    const { t } = useTranslation()
    const message = useProfileError()
    const context = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot).context
    const [open, setOpen] = useState(false)
    const [loading, setLoading] = useState(false)
    const [editing, setEditing] = useState<LlmProfileDetail | null>(null)
    const [name, setName] = useState('')
    const [description, setDescription] = useState('')
    const [config, setConfig] = useState<LlmProfileConfig | null>(null)
    // Changing provider clears the model while a new one is picked.
    const profileReview = useRef(true)
    const [provider, setProviderState] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [code, setCode] = useState('')
    const [notice, setNotice] = useState('')
    const [propsKey, setPropsKey] = useState(0)
    const [propsInvalid, setPropsInvalid] = useState(false)
    const [confirmingArchive, setConfirmingArchive] = useState(false)
    /** The name the last chosen model filled in: a name the user typed is never replaced. */
    const filledName = useRef('')
    // Bumped whenever the editor closes or opens on another model: an answer from before is dropped.
    const session = useRef(0)

    // With a custom endpoint chosen the list is still read, unfiltered: it says which providers the catalog offers.
    const search = useCatalogSearch('user_byok', provider && provider !== CUSTOM_PROVIDER ? provider : undefined, open && !loading)
    const seen = search.seen
    const modelOf = useCallback((key: string | undefined) => key ? seen.get(key) : undefined, [seen])
    const { providers } = search

    // Adding a model: the first provider the catalog offers, or a custom endpoint when it offers none.
    useEffect(() => {
        if (!open || loading || provider !== null || search.status === 'loading' || search.status === 'idle') return
        if (providers.length > 0) setProviderState(providers[0])
        else { setProviderState(CUSTOM_PROVIDER); setConfig(customProfileConfig()) }
    }, [open, loading, provider, providers, search.status])

    const reset = (detail: LlmProfileDetail | null) => {
        const saved = detail?.current?.config ?? null
        setEditing(detail)
        setName(detail?.name ?? ''); setDescription(detail?.description ?? '')
        profileReview.current = saved?.moderation_enabled ?? true
        setConfig(saved ? structuredClone(saved) : null)
        setProviderState(saved ? saved.custom_provider ? CUSTOM_PROVIDER : saved.provider_target_key : null)
        filledName.current = ''
        setPropsInvalid(false); setPropsKey(key => key + 1); setConfirmingArchive(false)
    }

    const close = () => {
        if (busy) return
        session.current++
        setOpen(false); setLoading(false); setError(''); setCode(''); setNotice('')
        reset(null)
    }

    const run = (action: (started: number) => Promise<void>) => {
        if (busy) return
        const started = session.current
        setBusy(true); setError(''); setCode(''); setNotice('')
        void action(started).catch((failure: unknown) => {
            if (started === session.current) { setError(message(failure)); setCode(errorCode(failure)) }
        }).finally(() => setBusy(false))
    }

    const saved = editing?.current?.config
    const dirty = open && (!editing || propsInvalid || name !== editing.name || description !== editing.description || configKey(config) !== configKey(saved))
    const canSave = Boolean(!busy && !loading && config && name.trim() && !propsInvalid && customProfileReady(config) && dirty)
    const compatibility = useCompatibility(open ? config : null, false)

    // The endpoint the server names for the saved model holds while the provider part is unchanged; a catalog
    // provider's is its target and routing revision, which every one of its models carries.
    const savedEndpoint = editing ? context?.models.find(model => model.profile_id === editing.profile_id)?.key_endpoint ?? null : null
    const sameProviderAsSaved = Boolean(saved && config && saved.provider_target_key === config.provider_target_key
        && saved.routing_revision === config.routing_revision
        && JSON.stringify(saved.custom_provider ?? null) === JSON.stringify(config.custom_provider ?? null))
    const routingRevision = config && !config.custom_provider ? config.routing_revision : search.items[0]?.routing_revision
    const keyEndpoint = savedEndpoint && sameProviderAsSaved ? textKeyEndpoint(savedEndpoint)
        : provider && provider !== CUSTOM_PROVIDER && routingRevision ? textKeyEndpoint({ provider_target_key: provider, routing: routingRevision })
            : null

    return {
        open, loading, editing, name, description, config, provider, providers, search, modelOf, keyEndpoint, busy, error, notice, dirty, canSave,
        compatibility, propsKey, propsInvalid,
        propsServerError: config && code === 'PROFILE_REQUEST_INVALID' && Object.keys(config.provider_options ?? {}).length > 0
            ? t('llmProfiles.editor.propsServer') : undefined,
        confirmingArchive,
        actions: {
            add: () => { session.current++; setError(''); setCode(''); setNotice(''); reset(null); setOpen(true) },
            edit: profileId => {
                session.current++
                const started = session.current
                setError(''); setCode(''); setNotice(''); reset(null); setOpen(true); setLoading(true)
                apiService.getLlmProfile(profileId, false).then(detail => {
                    if (started !== session.current) return
                    if (!detail.current) throw new Error('PROFILE_CONFIG_UNAVAILABLE')
                    reset(detail)
                }).catch((failure: unknown) => { if (started === session.current) setError(message(failure)) })
                    .finally(() => { if (started === session.current) setLoading(false) })
            },
            close,
            setProvider: next => {
                if (next === provider) return
                setProviderState(next)
                // Another provider is another model, and the helper models and custom fields were its own.
                profileReview.current = config?.moderation_enabled ?? profileReview.current
                setConfig(next === CUSTOM_PROVIDER ? { ...customProfileConfig(), moderation_enabled: profileReview.current } : null)
                setPropsInvalid(false); setPropsKey(key => key + 1)
            },
            chooseModel: model => {
                if (!model) return
                const sameTarget = config && config.provider_target_key === model.provider_target_key && config.routing_revision === model.routing_revision
                const roles: LlmProfileConfig['roles'] = { primary: roleFor(model) }
                if (sameTarget) for (const helper of ['metadata', 'preflight'] as const) if (config.roles[helper]) roles[helper] = config.roles[helper]
                const next: LlmProfileConfig = { provider_target_key: model.provider_target_key, routing_revision: model.routing_revision, platform_connection_key: null, roles,
                    moderation_enabled: config?.moderation_enabled ?? profileReview.current }
                if (sameTarget && config.provider_options) next.provider_options = config.provider_options
                setConfig(next)
                if (!name.trim() || name === filledName.current) { setName(model.display_name); filledName.current = model.display_name }
            },
            setName, setDescription,
            setConfig: next => {
                if (config?.custom_provider?.protocol !== next.custom_provider?.protocol) { setPropsKey(key => key + 1); setPropsInvalid(false) }
                setConfig(next)
            },
            setPropsValidity: valid => setPropsInvalid(!valid),
            save: () => run(async started => {
                if (!config || !customProfileReady(config) || propsInvalid) return
                const detail = await apiService.saveLlmProfile({ name: name.trim(), description, config }, false,
                    editing ? { id: editing.profile_id, version: editing.row_version } : undefined)
                if (started !== session.current) return
                reset(detail)
                setNotice(t('aiSettings.custom.saved'))
            }),
            requestArchive: () => setConfirmingArchive(true),
            cancelArchive: () => setConfirmingArchive(false),
            confirmArchive: () => run(async started => {
                if (!editing) return
                try {
                    await apiService.archiveLlmProfile(editing.profile_id, editing.row_version, false)
                    if (started !== session.current) return
                    session.current++
                    setOpen(false); reset(null)
                } finally { setConfirmingArchive(false) }
            }),
        },
    }
}
