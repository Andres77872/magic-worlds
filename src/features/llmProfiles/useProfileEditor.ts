/**
 * Root's editor of one app model: the draft, saving it, publishing it, going
 * back to an earlier version and archiving it. Its own busy state: nothing
 * else on the console waits for it.
 *
 * The catalog and the platform connections are read when the editor opens, not
 * with the page.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiService } from '@/infrastructure/api'
import type {
    LlmCatalogModel, LlmConnection, LlmProfileDetail, LlmProfileMutation, LlmProfileRole, LlmProfileSummary,
} from '@/shared/types/llmProfile.types'
import { useCatalogSearch, type CatalogSearch } from './catalogSearch'
import type { LlmCompatibilityState } from './LlmProfileCompatibilityPanel'
import { configKey, customProfileReady, roleFor, usableModels } from './llmProfileModel'
import { errorCode, useProfileError } from './profileErrors'
import { useCompatibility } from './useCompatibility'

export interface ProfileEditorState {
    open: boolean
    /** Null while a new model waits for the catalog, or a saved one is being read. */
    draft: LlmProfileMutation | null
    /** The saved model; null while creating. */
    editing: LlmProfileDetail | null
    busy: boolean
    error: string
    notice: string
    /** Local edits differ from the saved draft: checking and publishing act on what is saved. */
    unsaved: boolean
    compatibility: LlmCompatibilityState | null
    propsKey: number
    propsInvalid: boolean
    propsServerError?: string
    /** Every platform model, searched by the server. */
    mainSearch: CatalogSearch
    /** The models of the main model's provider, for the helper roles. */
    helperSearch: CatalogSearch
    connections: LlmConnection[]
    modelOf: (key: string | undefined) => LlmCatalogModel | undefined
    confirm: { kind: 'publish' | 'archive'; message: string } | null
    actions: {
        create: () => void
        open: (profile: LlmProfileSummary) => void
        close: () => void
        update: (draft: LlmProfileMutation) => void
        /** `null` clears a helper role; the main model cannot be cleared. */
        /** Changes the main model. Helper models are changed with `update` (see `HelperModels`). */
        chooseModel: (model: LlmCatalogModel | null) => void
        setPropsValidity: (valid: boolean) => void
        /** The helper roles are about to be shown: their models are read now. */
        showHelpers: () => void
        save: () => void
        validate: () => void
        rollback: (revisionId: string) => void
        requestPublish: () => void
        requestArchive: () => void
        cancelConfirm: () => void
        confirm: () => void
        clearNotice: () => void
    }
}

/** `onChanged`: something was saved, published or archived, so the list and the model context are no longer current. */
export function useProfileEditor(onChanged: () => void): ProfileEditorState {
    const { t } = useTranslation()
    const message = useProfileError()
    const [open, setOpen] = useState(false)
    const [mode, setMode] = useState<'create' | 'edit'>('create')
    const [draft, setDraft] = useState<LlmProfileMutation | null>(null)
    const [editing, setEditing] = useState<LlmProfileDetail | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [code, setCode] = useState('')
    const [notice, setNotice] = useState('')
    const [propsKey, setPropsKey] = useState(0)
    const [propsInvalid, setPropsInvalid] = useState(false)
    const [confirming, setConfirming] = useState<'publish' | 'archive' | null>(null)
    const [connections, setConnections] = useState<LlmConnection[] | null>(null)
    const [helpersWanted, setHelpersWanted] = useState(false)
    const running = useRef(false)
    // Bumped whenever the editor is closed or opened for another model: an answer from before is dropped.
    const session = useRef(0)

    const mainSearch = useCatalogSearch('platform', undefined, open)
    const provider = draft?.config.provider_target_key
    const helperSearch = useCatalogSearch('platform', provider, open && Boolean(provider)
        && (helpersWanted || Boolean(draft?.config.roles.metadata || draft?.config.roles.preflight)))
    const mainSeen = mainSearch.seen, helperSeen = helperSearch.seen
    const modelOf = useCallback((key: string | undefined) => key ? mainSeen.get(key) ?? helperSeen.get(key) : undefined, [mainSeen, helperSeen])

    useEffect(() => {
        if (!open || connections) return
        let live = true
        apiService.getLlmConnections().then(answer => { if (live) setConnections(answer.connections) }, () => { if (live) setConnections([]) })
        return () => { live = false }
    }, [open, connections])

    const connectionFor = useCallback((target: string) =>
        connections?.find(value => value.available && value.provider_target_key === target)?.connection_key ?? null, [connections])

    // A new model starts on the first model the catalog offers, once the catalog and the connections are known.
    const creating = open && mode === 'create' && !draft
    useEffect(() => {
        if (!creating || mainSearch.status === 'loading' || mainSearch.status === 'idle' || !connections) return
        const model = usableModels(mainSearch.items)[0]
        if (!model) { setError(t('llmProfiles.catalogUnavailable')); return }
        setDraft({ name: '', description: '', config: { provider_target_key: model.provider_target_key, routing_revision: model.routing_revision,
            platform_connection_key: connectionFor(model.provider_target_key), roles: { primary: roleFor(model) } } })
    }, [creating, mainSearch.status, mainSearch.items, connections, connectionFor, t])

    const act = (action: () => Promise<void>) => {
        if (running.current) return
        running.current = true
        const started = session.current
        setBusy(true); setError(''); setCode(''); setNotice('')
        void action().catch((failure: unknown) => {
            if (started === session.current) { setError(message(failure)); setCode(errorCode(failure)) }
        }).finally(() => { running.current = false; setBusy(false) })
    }

    const start = (next: LlmProfileMutation | null, detail: LlmProfileDetail | null) => {
        setEditing(detail); setDraft(next); setOpen(true)
        setPropsInvalid(false); setPropsKey(key => key + 1); setConfirming(null); setHelpersWanted(false)
    }

    const close = () => {
        if (busy) return
        session.current++
        setOpen(false); setDraft(null); setEditing(null); setConfirming(null); setError(''); setCode(''); setNotice(''); setPropsInvalid(false)
    }

    const chooseModel = (model: LlmCatalogModel | null) => {
        if (!draft || !model) return
        const before = draft.config
        // Helper models and custom fields only carry over while the provider and its catalog stay the same.
        const sameTarget = before.provider_target_key === model.provider_target_key && before.routing_revision === model.routing_revision
        const roles: LlmProfileMutation['config']['roles'] = { primary: roleFor(model) }
        if (sameTarget) for (const helper of ['metadata', 'preflight'] as const) if (before.roles[helper]) roles[helper] = before.roles[helper] as LlmProfileRole
        const config: LlmProfileMutation['config'] = { provider_target_key: model.provider_target_key, routing_revision: model.routing_revision,
            platform_connection_key: connectionFor(model.provider_target_key), roles }
        if (sameTarget && before.provider_options) config.provider_options = before.provider_options
        else if (!sameTarget && (propsInvalid || Object.keys(before.provider_options ?? {}).length > 0)) { setPropsKey(key => key + 1); setPropsInvalid(false) }
        setDraft({ ...draft, config })
    }

    const unsaved = Boolean(draft && (!editing || propsInvalid || draft.name !== editing.name || draft.description !== editing.description
        || configKey(draft.config) !== configKey(editing.draft_config)))
    const compatibility = useCompatibility(open ? draft?.config : null, true)
    const blocked = useMemo(() => !unsaved && compatibility?.status === 'ready' && editing?.impact
        ? compatibility.report.features.filter(row => !row.compatible && editing.impact!.affected_features.includes(row.feature)).map(row => row.feature) : [],
    [unsaved, compatibility, editing])
    const impactCount = editing?.impact ? editing.impact.system_defaults + editing.impact.system_features + editing.impact.user_defaults + editing.impact.user_features : 0
    const confirmMessage = confirming === 'publish'
        ? [t('llmProfiles.publishImpact', { count: impactCount }),
            ...(blocked.length ? [t('llmProfiles.compatibility.publishBlocked', { features: blocked.map(item => t(`llmProfiles.features.${item}`)).join(', ') })] : [])].join(' ')
        : confirming === 'archive' ? t('llmProfiles.editor.archiveConfirm', { name: editing?.name ?? draft?.name ?? '' }) : ''

    return {
        open, draft, editing, busy, error, notice, unsaved, compatibility, propsKey, propsInvalid,
        propsServerError: draft && code === 'PROFILE_REQUEST_INVALID' && Object.keys(draft.config.provider_options ?? {}).length > 0
            ? t('llmProfiles.editor.propsServer') : undefined,
        mainSearch, helperSearch, connections: connections ?? [], modelOf,
        confirm: confirming ? { kind: confirming, message: confirmMessage } : null,
        actions: {
            create: () => { session.current++; setError(''); setCode(''); setNotice(''); setMode('create'); start(null, null) },
            open: profile => {
                session.current++
                const started = session.current
                setMode('edit'); start(null, null)
                act(async () => {
                    const detail = await apiService.getLlmProfile(profile.profile_id, true)
                    if (started !== session.current) return
                    if (!detail.draft_config) throw new Error('PROFILE_CONFIG_UNAVAILABLE')
                    start({ name: detail.name, description: detail.description, config: structuredClone(detail.draft_config) }, detail)
                })
            },
            close,
            update: setDraft,
            chooseModel,
            setPropsValidity: valid => setPropsInvalid(!valid),
            showHelpers: () => setHelpersWanted(true),
            save: () => act(async () => {
                if (!draft || propsInvalid || !customProfileReady(draft.config)) return
                const started = session.current
                const detail = await apiService.saveLlmProfile(draft, true, editing ? { id: editing.profile_id, version: editing.row_version } : undefined)
                onChanged()
                if (started !== session.current) return
                start({ name: detail.name, description: detail.description, config: structuredClone(detail.draft_config!) }, detail)
                setNotice(t('llmProfiles.saved'))
            }),
            validate: () => act(async () => {
                if (!editing) return
                const result = await apiService.validateLlmProfile(editing.profile_id)
                setNotice(result.affected_features.length
                    ? t('llmProfiles.editor.validAssigned', { features: result.affected_features.map(item => t(`llmProfiles.features.${item}`)).join(', ') })
                    : t('llmProfiles.editor.validUnassigned'))
            }),
            rollback: revisionId => act(async () => {
                if (!editing || !revisionId) return
                const started = session.current
                const next = await apiService.rollbackLlmProfile(editing.profile_id, revisionId, editing.row_version)
                onChanged()
                if (started === session.current) setEditing(next)
            }),
            requestPublish: () => setConfirming('publish'),
            requestArchive: () => setConfirming('archive'),
            cancelConfirm: () => setConfirming(null),
            confirm: () => {
                const kind = confirming
                act(async () => {
                    if (!editing) return
                    const started = session.current
                    try {
                        if (kind === 'publish') {
                            const next = await apiService.publishLlmProfile(editing.profile_id, editing.row_version)
                            onChanged()
                            if (started === session.current) { setEditing(next); setNotice(t('llmProfiles.editor.published', { n: next.current?.revision_number ?? '' })) }
                        } else if (kind === 'archive') {
                            await apiService.archiveLlmProfile(editing.profile_id, editing.row_version, true)
                            onChanged()
                            if (started === session.current) { session.current++; setOpen(false); setDraft(null); setEditing(null) }
                        }
                    } finally { setConfirming(null) }
                })
            },
            clearNotice: () => setNotice(''),
        },
    }
}
