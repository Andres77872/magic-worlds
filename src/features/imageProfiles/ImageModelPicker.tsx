/**
 * The image model picker, connected to the shared image model list and the
 * key vault. Any number of these on a page read the same list; none fetches.
 *
 * With `value` and `onChange` the host keeps the pick itself (one generation,
 * one chat). Without them the pick is the caller's saved default image model.
 */
import { useContext, useId, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { MediaPreferenceToast } from '@/ui/components/ai/MediaPreferenceToast'
import { AuthContext } from '@/app/providers/AuthProvider'
import { aiSettingsHash } from '@/features/aiSettings/aiSettingsLinks'
import { NavigationContext } from '@/app/providers/NavigationProvider'
import { imageKeyEndpoint, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { imageModels, useImageModels } from '@/shared/ai/imageModels'
import { useHeldImageKeys } from '@/shared/ai/useProviderKey'
import type { ImageProfile, ImageProfileList, ImageProvider } from '@/shared/types/imageProfile.types'
import { ImageModelPickerView, type ImageModelKeys, type ImageModelPickerViewProps } from './ImageModelPickerView'
import { pickableProfiles } from './imageProfileModel'

/** Key status and entry for image providers, from the vault. */
export function useImageModelKeys(): ImageModelKeys {
    const held = useHeldImageKeys()
    return {
        held,
        canHold: providerKeyVault.canHold(imageKeyEndpoint('fal')),
        onEnter: (provider: ImageProvider, key: string) => providerKeyVault.remember(imageKeyEndpoint(provider), key),
        onForget: (provider: ImageProvider) => providerKeyVault.forget(imageKeyEndpoint(provider)),
    }
}

interface ImageOffer {
    models: readonly ImageProfile[]
    defaultId: string | null
}

interface ImageModelPickerProps {
    variant?: 'chip' | 'field'
    scene?: ImageModelPickerViewProps['scene']
    /** Use the host's pricing guidance when the tariff depends on the selected operation and inputs. */
    priceNote?: string
    label?: string
    /** The pick a host keeps itself. With `onChange`, the picker reads and changes that instead of the saved default. */
    value?: string | null
    onChange?: (profileId: string | null) => void
    /** Saved default only: told once a change is saved, with what was stored before (to offer the way back). */
    onSaved?: (profileId: string | null, previous: string | null) => void
    /** Saved default only: told when a change was not saved. */
    onNotSaved?: () => void
    /** What this host can run on, and what it runs on with no pick. Defaults to every runnable model and the list's own default. */
    offered?: ImageOffer | ((list: ImageProfileList) => ImageOffer)
    disabled?: boolean
    note?: string
    extra?: ReactNode
    className?: string
}

export function ImageModelPicker({ variant, scene, priceNote, label, value, onChange, onSaved, onNotSaved, offered, disabled, note, extra, className }: ImageModelPickerProps) {
    const { t } = useTranslation()
    const source = useId()
    const trigger = useRef<HTMLButtonElement>(null)
    // Both optional: the picker also renders outside the app shell (tests, stories).
    const navigation = useContext(NavigationContext)
    const isRoot = useContext(AuthContext)?.user?.user_type === 'root'
    // A chat already holds its filtered slice of the same shared list.
    const supplied = typeof offered === 'object' ? offered : null
    const { list, status, saving, reload, notice, refreshFailed } = useImageModels(!supplied)
    const keys = useImageModelKeys()
    const held = onChange !== undefined
    const scope = supplied ?? (list && typeof offered === 'function' ? offered(list) : {
        models: list ? pickableProfiles(list.items) : [],
        defaultId: list?.effective_default_profile_id ?? null,
    })
    // Saved mode: the first row is the app's choice and the pick is the caller's default. Held mode: the first row is the default in force.
    const savedPick = list?.user_default_profile_id ?? null
    const followed = held ? scope.defaultId
        : list && scope.models.some(profile => profile.profile_id === list.system_default_profile_id) ? list.system_default_profile_id : null
    const name = list?.items.find(item => item.profile_id === notice?.value)?.name ?? ''
    return <>
        {!held && <MediaPreferenceToast notice={!notice?.source || notice.source === source ? notice : undefined} trigger={trigger} name={notice?.value ? name : t('aiModels.selection.follow')}
            saved={notice?.value ? t('aiSettings.images.saved', { name }) : t('aiSettings.images.savedFollow')}
            failed={t('aiSettings.images.notSaved')} />}
        <ImageModelPickerView triggerRef={trigger} variant={variant} label={label} className={className} disabled={disabled} isRoot={isRoot} note={note} extra={extra}
            scene={scene} priceNote={priceNote} refreshFailed={!!list?.selection && refreshFailed}
            status={supplied || list ? 'ready' : status === 'failed' || status === 'unavailable' ? 'failed' : 'loading'}
            models={scope.models} known={list?.items} keys={keys} saving={!held && saving}
            value={held ? value ?? null : savedPick} defaultId={followed}
            follows={held && list?.user_default_profile_id && list.user_default_profile_id === scope.defaultId ? 'default' : 'recommended'}
            problem={list?.default_problem}
            onChange={held ? onChange : async profileId => {
                await imageModels.pick(profileId, { source, onSaved: (value, previous) => onSaved?.(value, previous ?? null), onNotSaved })
                return undefined // The shared toast announces the final result once.
            }}
            onRetry={reload}
            onManage={navigation ? () => navigation.setPage('ai-settings', { hash: aiSettingsHash('images') }) : undefined} />
    </>
}
