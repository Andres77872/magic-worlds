/**
 * State and API calls behind the image model settings: the caller's own image
 * models in **AI settings** (`systemAdmin: false`) and root's console of app
 * image models and the app default (`systemAdmin: true`).
 *
 * The caller's list is the shared image model store's: this hook reads none of
 * its own, and what it saves reaches every picker on the page. The catalog is
 * read when the editor opens. Root's list is its own (every app model, also
 * the unavailable ones), and its writes tell the store the list changed.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/app/hooks'
import { ApiError, apiService } from '@/infrastructure/api'
import { useBuiltinReview, type ReviewState } from '@/features/admin/builtin/useBuiltinAdmin'
import type {
    ImageCatalog,
    ImageCatalogModel,
    ImageProfile,
    ImageProfileList,
    ImageProfileMutation,
    ImageProvider,
} from '@/shared/types/imageProfile.types'
import type { PlatformConnections } from '@/shared/types/builtinSelection.types'
import { imageProfilesEn } from '@/app/i18n/locales/imageProfiles'
import { formatProviderOptions } from '@/features/llmProfiles/llmProfileModel'
import { providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { draftFrom, emptyDraft, imageOptionsParser, trimmedDraft, withModel } from './imageProfileModel'
import { imageModels, useImageModels } from '@/shared/ai/imageModels'
import { useHeldImageKeys } from '@/shared/ai/useProviderKey'

const KNOWN_ERRORS = new Set(Object.keys(imageProfilesEn.errors))

export interface ImageProfileEditorState {
    mode: 'create' | 'edit'
    profile: ImageProfile | null
    draft: ImageProfileMutation
    /** Remounts the custom-field editor when another profile is loaded. */
    propsKey: number
    propsValid: boolean
}

export interface ImageProfilesConsole {
    systemAdmin: boolean
    loading: boolean
    busy: boolean
    error: string | null
    notice: string | null
    catalog: ImageCatalog | null
    connections?: PlatformConnections | null
    list: ImageProfileList | null
    editor: ImageProfileEditorState | null
    confirm: ImageProfile | null
    review?: ReviewState | null
    /** Providers with a key entered in this tab. */
    heldKeys: ImageProvider[]
    actions: {
        refresh: () => void
        openCreate: () => void
        openEdit: (profile: ImageProfile) => void
        closeEditor: () => void
        updateDraft: (patch: Partial<ImageProfileMutation>) => void
        chooseModel: (model: ImageCatalogModel) => void
        setPropsValid: (valid: boolean) => void
        save: () => void
        requestArchive: (profile: ImageProfile) => void
        cancelArchive: () => void
        confirmArchive: () => void
        setUserDefault: (profileId: string | null) => void
        setGlobalDefault: (profileId: string) => void
        seedStarter: () => void
        forgetKeys: () => void
        clearNotice: () => void
    }
}

export function useImageProfilesConsole(systemAdmin: boolean): ImageProfilesConsole & { authorized: boolean } {
    const { t } = useTranslation()
    const { isAuthenticated, user } = useAuth()
    const authorized = isAuthenticated && (!systemAdmin || user?.user_type === 'root')
    const [rootLoading, setRootLoading] = useState(authorized && systemAdmin)
    const [busy, setBusy] = useState(false)
    const { propose, review, cancel } = useBuiltinReview()
    const [error, setError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [catalog, setCatalog] = useState<ImageCatalog | null>(null)
    const [connections, setConnections] = useState<PlatformConnections | null>()
    const [rootList, setRootList] = useState<ImageProfileList | null>(null)
    const [editor, setEditor] = useState<ImageProfileEditorState | null>(null)
    const [confirm, setConfirm] = useState<ImageProfile | null>(null)
    const propsKey = useRef(0)
    const heldKeys = useHeldImageKeys()
    const shared = useImageModels(authorized && !systemAdmin)
    const list = systemAdmin ? rootList : shared.list
    const loading = systemAdmin ? rootLoading : shared.status === 'loading' || shared.status === 'idle' && authorized

    const errorText = useCallback((failure: unknown) => {
        if (!(failure instanceof ApiError) || !failure.code) return t('imageProfiles.failed')
        if (!KNOWN_ERRORS.has(failure.code)) return `${t('imageProfiles.failed')} (${failure.code})`
        const text = t(`imageProfiles.errors.${failure.code}`)
        // The server names the offending setting; its message is safe to show.
        return failure.code === 'IMAGE_PROFILE_SETTINGS_INVALID' && failure.message !== failure.code ? `${text} ${failure.message}` : text
    }, [t])

    /** Independent reads let root diagnose an offline image engine and
     * keep the existing catalog usable with a previous API release. */
    const reads = useRef(0)
    const loadRoot = useCallback(async (isLive: () => boolean = () => true) => {
        const ticket = ++reads.current
        const current = () => isLive() && ticket === reads.current
        await Promise.all([
            Promise.all([apiService.getImageCatalog('system'), apiService.getSystemImageProfiles()]).then(
                ([nextCatalog, nextList]) => { if (current()) { setCatalog(nextCatalog); setRootList(nextList); setError(null) } },
                failure => { if (current()) setError(errorText(failure)) },
            ),
            apiService.getBuiltinConnections().then(
                data => { if (current()) setConnections(data) },
                () => { if (current()) setConnections(null) },
            ),
        ])
        if (current()) setRootLoading(false)
    }, [errorText])

    useEffect(() => {
        if (!authorized || !systemAdmin) return
        let live = true
        void loadRoot(() => live)
        return () => { live = false }
    }, [authorized, systemAdmin, loadRoot])

    /** The catalog, read the first time the editor needs it. */
    const catalogRead = useRef<Promise<ImageCatalog> | null>(null)
    const needCatalog = useCallback((): Promise<ImageCatalog> => {
        if (catalog) return Promise.resolve(catalog)
        catalogRead.current ??= apiService.getImageCatalog(systemAdmin ? 'system' : 'user').then(next => { setCatalog(next); return next },
            failure => { catalogRead.current = null; throw failure })
        return catalogRead.current
    }, [catalog, systemAdmin])

    /** After a write: root reads its list again and tells every picker; the caller's list is the store's. */
    const listChanged = useCallback(async () => {
        if (systemAdmin) { imageModels.invalidate(); setRootList(await apiService.getSystemImageProfiles()) }
        else await imageModels.refresh()
    }, [systemAdmin])

    const run = useCallback(async (work: () => Promise<void>, success?: string) => {
        setBusy(true)
        setError(null)
        try {
            await work()
            if (success) setNotice(success)
        } catch (failure) {
            setError(errorText(failure))
        } finally {
            setBusy(false)
        }
    }, [errorText])

    const openEditor = useCallback((profile: ImageProfile | null) => {
        setError(null)
        setBusy(true)
        needCatalog().then(known => {
            propsKey.current += 1
            setEditor({ mode: profile ? 'edit' : 'create', profile, draft: profile ? draftFrom(profile) : emptyDraft(known),
                propsKey: propsKey.current, propsValid: true })
        }, failure => setError(errorText(failure))).finally(() => setBusy(false))
    }, [needCatalog, errorText])

    const save = () => {
        if (!editor || !editor.propsValid || busy) return
        const profile = editor.mode === 'edit' ? editor.profile : null
        const draft = trimmedDraft(editor.draft)
        const commit = (reviewId?: string) => void run(async () => {
            const approval: [boolean, string?] = reviewId ? [systemAdmin, reviewId] : [systemAdmin]
            if (profile) await apiService.updateImageProfile(profile.profile_id, draft, profile.row_version, ...approval)
            else await apiService.createImageProfile(draft, ...approval)
            setEditor(null)
            await listChanged()
        }, t('imageProfiles.saved'))
        if (!systemAdmin) return commit()
        propose({
            name: draft.name, commit, request: { domain: 'image', version: profile?.row_version ?? 0,
                payload: profile ? { action: 'update', profile_id: profile.profile_id, profile: draft } : { action: 'create', profile: draft } },
        })
    }

    const archive = (profile: ImageProfile, reviewId?: string) => {
        void run(async () => {
            if (systemAdmin) await apiService.archiveImageProfile(profile.profile_id, profile.row_version, true, reviewId)
            else await apiService.archiveImageProfile(profile.profile_id, profile.row_version, false)
            setConfirm(null)
            setEditor(null)
            await listChanged()
        }, t('imageProfiles.archivedNotice'))
    }

    return {
        authorized, systemAdmin, loading, busy, error, review, notice: !systemAdmin && shared.notice ? null : notice, catalog, connections, list, editor, confirm, heldKeys,
        actions: {
            refresh: () => { setError(null); if (systemAdmin) { setRootLoading(true); void loadRoot() } else shared.reload() },
            openCreate: () => openEditor(null),
            openEdit: openEditor,
            closeEditor: () => { cancel(); setEditor(null); setError(null) },
            updateDraft: patch => setEditor(current => current && { ...current, draft: { ...current.draft, ...patch } }),
            chooseModel: model => setEditor(current => {
                if (!current) return current
                const previous = catalog?.models.find(item => item.provider === current.draft.provider && item.model_id === current.draft.model_id)
                propsKey.current += 1
                const draft = withModel(current.draft, model, previous?.display_name)
                // Custom fields carry over; one may now shadow a setting of the new model.
                const propsValid = imageOptionsParser(model)(formatProviderOptions(draft.provider_options)).ok
                return { ...current, draft, propsKey: propsKey.current, propsValid }
            }),
            setPropsValid: valid => setEditor(current => current && { ...current, propsValid: valid }),
            save,
            requestArchive: profile => {
                if (!systemAdmin) return setConfirm(profile)
                propose({
                    name: profile.name, commit: id => archive(profile, id),
                    request: { domain: 'image', version: profile.row_version, payload: { action: 'archive', profile_id: profile.profile_id } },
                })
            },
            cancelArchive: () => setConfirm(null),
            confirmArchive: () => { if (confirm && !systemAdmin) archive(confirm) },
            setUserDefault: profileId => { setError(null); setNotice(null); void imageModels.pick(profileId) },
            setGlobalDefault: profileId => void run(async () => { setRootList(await apiService.setGlobalImageDefault(profileId)); imageModels.invalidate() }, t('imageProfiles.defaultSaved')),
            seedStarter: () => {
                if (!systemAdmin) return
                propose({
                    name: t('imageProfiles.page.profiles'), request: { domain: 'image', version: 0, payload: { action: 'starter' } },
                    commit: id => void run(async () => {
                        setRootList(await apiService.seedStarterImageProfiles(id))
                        imageModels.invalidate()
                    }, t('imageProfiles.starterDone')),
                })
            },
            forgetKeys: () => { for (const endpoint of providerKeyVault.held()) if (endpoint.kind === 'image') providerKeyVault.forget(endpoint) },
            clearNotice: () => setNotice(null),
        },
    }
}
