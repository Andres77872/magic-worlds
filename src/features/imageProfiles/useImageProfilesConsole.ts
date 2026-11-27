/**
 * State and API calls behind the image model settings: the caller's own image
 * models in **AI settings** (`systemAdmin: false`) and root's console of app
 * image models, their prices and the app default (`systemAdmin: true`).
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
import type {
    ImageCatalog,
    ImageCatalogModel,
    ImageProfile,
    ImageProfileList,
    ImageProfileMutation,
    ImageProvider,
} from '@/shared/types/imageProfile.types'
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
    list: ImageProfileList | null
    editor: ImageProfileEditorState | null
    confirm: ImageProfile | null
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
    const [error, setError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [catalog, setCatalog] = useState<ImageCatalog | null>(null)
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

    /** Root: the catalog (which platform keys are missing) and every app model. */
    const loadRoot = useCallback((isLive: () => boolean = () => true) => Promise.all([
        apiService.getImageCatalog(), apiService.getSystemImageProfiles(),
    ]).then(
        ([nextCatalog, nextList]) => { if (isLive()) { setCatalog(nextCatalog); setRootList(nextList); setError(null) } },
        failure => { if (isLive()) setError(errorText(failure)) },
    ).finally(() => { if (isLive()) setRootLoading(false) }), [errorText])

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
        catalogRead.current ??= apiService.getImageCatalog().then(next => { setCatalog(next); return next },
            failure => { catalogRead.current = null; throw failure })
        return catalogRead.current
    }, [catalog])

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
            setEditor({ mode: profile ? 'edit' : 'create', profile, draft: profile ? draftFrom(profile, systemAdmin) : emptyDraft(known, systemAdmin),
                propsKey: propsKey.current, propsValid: true })
        }, failure => setError(errorText(failure))).finally(() => setBusy(false))
    }, [needCatalog, systemAdmin, errorText])

    const save = useCallback(() => {
        if (!editor || !editor.propsValid) return
        const system = systemAdmin
        const draft = trimmedDraft(editor.draft)
        void run(async () => {
            if (editor.mode === 'create' || !editor.profile) await apiService.createImageProfile(draft, system)
            else await apiService.updateImageProfile(editor.profile.profile_id, draft, editor.profile.row_version, system)
            setEditor(null)
            await listChanged()
        }, t('imageProfiles.saved'))
    }, [editor, systemAdmin, run, t, listChanged])

    const confirmArchive = useCallback(() => {
        const profile = confirm
        if (!profile) return
        void run(async () => {
            await apiService.archiveImageProfile(profile.profile_id, profile.row_version, profile.scope === 'system')
            setConfirm(null)
            setEditor(null)
            // Archiving drops a default that pointed at it: the list is read again.
            await listChanged()
        }, t('imageProfiles.archivedNotice'))
    }, [confirm, run, t, listChanged])

    return {
        authorized, systemAdmin, loading, busy, error, notice, catalog, list, editor, confirm, heldKeys,
        actions: {
            refresh: () => { setError(null); if (systemAdmin) { setRootLoading(true); void loadRoot() } else shared.reload() },
            openCreate: () => openEditor(null),
            openEdit: openEditor,
            closeEditor: () => { setEditor(null); setError(null) },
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
            requestArchive: profile => setConfirm(profile),
            cancelArchive: () => setConfirm(null),
            confirmArchive,
            setUserDefault: profileId => void run(() => imageModels.setDefault(profileId), t('imageProfiles.defaultSaved')),
            setGlobalDefault: profileId => void run(async () => { setRootList(await apiService.setGlobalImageDefault(profileId)); imageModels.invalidate() }, t('imageProfiles.defaultSaved')),
            seedStarter: () => void run(async () => { setRootList(await apiService.seedStarterImageProfiles()); imageModels.invalidate() }, t('imageProfiles.starterDone')),
            forgetKeys: () => { for (const endpoint of providerKeyVault.held()) if (endpoint.kind === 'image') providerKeyVault.forget(endpoint) },
            clearNotice: () => setNotice(null),
        },
    }
}
