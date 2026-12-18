/**
 * The image model picker: which image model a generation runs on, and its
 * change. The same trigger and panel as the text model picker (`PickerView`),
 * over the image model list.
 *
 * The first row follows a default (the caller's own, or the app's); the rest
 * are the app's models, which cost credits, and the caller's own, which run on
 * their provider key. The panel also takes that key, says when a stored default
 * was passed over, and what is used instead and what it costs.
 *
 * A pure view: the host says what is picked and receives the change.
 */
import { useMemo, type ReactNode } from 'react'
import { imagePriceText, imageTariff } from '@/features/credits/imagePrice'
import { useCredits } from '@/features/credits/context'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ImageIcon, KeyRound } from 'lucide-react'
import type { ImageDefaultProblem, ImageProfile, ImageProvider } from '@/shared/types/imageProfile.types'
import { KeyField } from '@/ui/components/ai/KeyField'
import { PickerView } from '@/ui/components/ai/PickerView'
import type { PickerTone } from '@/ui/components/ai/pickerParts'
import { Badge, Button, Callout, Icon, type ComboboxGroup, type ComboboxOption } from '@/ui/primitives'

/** The value of the row that follows the default. A profile id is never empty. */
const FOLLOW = ''

export interface ImageModelKeys {
    /** The providers whose key is held in this tab. */
    held: readonly ImageProvider[]
    /** False when this connection cannot carry a key (no HTTPS). */
    canHold: boolean
    /** Keeps the key. Throws an Error whose message is the reason code. */
    onEnter: (provider: ImageProvider, key: string) => void
    onForget: (provider: ImageProvider) => void
}

export interface ImageModelPickerViewProps {
    variant?: 'chip' | 'field'
    /** Show text and reference prices only where a character scene can use both. */
    forCharacterScene?: boolean
    /** The control's name. Defaults to "Image model". */
    label?: string
    status: 'loading' | 'ready' | 'failed'
    /** What can be picked here, app models first. Every one of them can run. */
    models: readonly ImageProfile[]
    /** Every profile the list names, to name a default that was passed over. Defaults to `models`. */
    known?: readonly ImageProfile[]
    /** The pick: a profile id, or null to follow the default. A pick that is no longer offered reads as following. */
    value: string | null
    /** What a generation runs on while following: null when nothing can run. */
    defaultId: string | null
    /** What the first row follows: the caller's own default, or the app's choice. */
    follows: 'default' | 'recommended'
    /** A stored default that was passed over, or the absence of any. */
    problem?: ImageDefaultProblem | null
    keys: ImageModelKeys
    saving?: boolean
    disabled?: boolean
    isRoot?: boolean
    /** Said under the rows: what the pick applies to. */
    note?: string
    /** More detail under the rows (root: the model that writes the prompt). */
    extra?: ReactNode
    onChange: (profileId: string | null) => void
    onRetry?: () => void
    onManage?: () => void
    defaultOpen?: boolean
    className?: string
}

export function ImageModelPickerView({ variant = 'field', forCharacterScene, label, status, models, known, value, defaultId, follows, problem = null, keys,
    saving = false, disabled = false, isRoot = false, note, extra, onChange, onRetry, onManage, defaultOpen = false, className }: ImageModelPickerViewProps) {
    const { t } = useTranslation()
    const title = label ?? t('aiModels.image.label')
    const chosen = value ? models.find(profile => profile.profile_id === value) : undefined
    const fallback = defaultId ? models.find(profile => profile.profile_id === defaultId) : undefined
    const active = chosen ?? fallback
    const providerName = (profile: ImageProfile) => profile.key_endpoint?.label ?? t(`imageProfiles.providers.${profile.provider}`)
    const { balance } = useCredits()
    const price = (profile: ImageProfile) => {
        if (profile.credential_mode === 'user_byok') return t('aiModels.image.byok')
        return imagePriceText(balance, profile, t, forCharacterScene)
    }
    const needsKey = (profile: ImageProfile | undefined) => profile?.credential_mode === 'user_byok' && !keys.held.includes(profile.provider)

    const groups = useMemo((): ComboboxGroup[] => {
        const option = (profile: ImageProfile): ComboboxOption => ({
            value: profile.profile_id, label: profile.name,
            disabled: !!balance && profile.credential_mode === 'platform' && !imageTariff(balance, profile),
            description: `${profile.model_display_name ?? profile.model_id} · ${price(profile)}`,
            keywords: [profile.model_display_name ?? '', profile.model_id, profile.provider],
            trailing: profile.credential_mode === 'user_byok' && !keys.held.includes(profile.provider)
                ? <Badge tone="neutral" icon={<Icon icon={KeyRound} size={11} />}>{t('aiModels.image.state.needsKey')}</Badge> : undefined,
        })
        // The model the first row leads to is not listed a second time, unless it is also the pick.
        const listed = (profile: ImageProfile) => profile.profile_id !== fallback?.profile_id || profile.profile_id === value
        return [
            { id: 'follow', label: t(`aiModels.image.groups.${follows}`), options: [{
                value: FOLLOW,
                label: fallback?.name ?? t(`aiModels.origin.${follows}`),
                description: fallback ? `${t(`aiModels.image.follow.${follows}`)} · ${fallback.model_display_name ?? fallback.model_id} · ${price(fallback)}`
                    : t('aiModels.image.follow.none'),
                keywords: [fallback?.model_display_name ?? '', t(`aiModels.origin.${follows}`)],
                disabled: !fallback || (!!balance && fallback.credential_mode === 'platform' && !imageTariff(balance, fallback)),
            }] },
            { id: 'app', label: t('aiModels.image.groups.app'), options: models.filter(profile => profile.scope === 'system' && listed(profile)).map(option) },
            { id: 'own', label: t('aiModels.image.groups.own'), options: models.filter(profile => profile.scope === 'user' && listed(profile)).map(option) },
        ]
    // eslint-disable-next-line react-hooks/exhaustive-deps -- price reads the current balance and translator
    }, [models, fallback, value, follows, keys.held, t, balance, forCharacterScene])

    const shown: { name: string; state?: string; tone?: PickerTone } = status === 'failed'
        ? { name: t('aiModels.trigger.fallback'), state: t('aiModels.image.state.failed'), tone: 'muted' }
        : !active ? { name: t('aiModels.image.notSet'), state: t('aiModels.image.state.notSet'), tone: 'red' }
            // Character scenes show both prices in the menu and at confirmation.
            // Keep the closed control readable on small screens.
            : { name: balance && (!forCharacterScene || active.credential_mode === 'user_byok')
                    ? active.name + ' · ' + price(active) : active.name,
                state: saving ? t('aiModels.image.state.saving') : needsKey(active) ? t('aiModels.image.state.needsKey')
                    : chosen ? undefined : t(`aiModels.image.state.${follows}`),
                tone: needsKey(active) ? 'amber' : 'model' }

    const reason = (code: string) => t(`aiModels.image.reason.${code}`, { defaultValue: t('aiModels.image.reason.other') })
    // A default that was passed over matters while it is what would run: when a model is picked here, it is not.
    const passed = problem?.profile_id ? (known ?? models).find(profile => profile.profile_id === problem.profile_id) : undefined
    const problemText = !problem || chosen ? null
        : problem.source === 'user_default' && fallback
            ? passed ? t('aiModels.image.problem.passed', { name: passed.name, reason: reason(problem.code), used: fallback.name, price: price(fallback) })
                : t('aiModels.image.problem.passedUnknown', { used: fallback.name, price: price(fallback) })
            : problem.source === 'user_default' && passed ? t('aiModels.image.problem.stopped', { name: passed.name, reason: reason(problem.code) })
                : problem.profile_id ? t('aiModels.image.problem.app', { reason: reason(problem.code) })
                    : t(isRoot ? 'aiModels.image.problem.notSetRoot' : 'aiModels.image.problem.notSet')

    const notes = problemText && <Callout tone={fallback ? 'warning' : 'danger'} role="status" className="mx-3 mb-2 shrink-0"
        icon={<Icon icon={AlertTriangle} size={14} />}>{problemText}</Callout>

    const ownKey = active?.credential_mode === 'user_byok' ? active : undefined
    const detail = (ownKey || note || extra) && <div className="flex flex-col gap-2 px-3 pb-2 pt-1">
        {ownKey && <>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-ui text-caption text-fg-subtle">
                <Icon icon={KeyRound} size={13} className="shrink-0" />
                <span className="min-w-0 flex-1">{t(!needsKey(ownKey) ? 'aiModels.image.key.held'
                    : keys.canHold ? 'aiModels.image.key.needed' : 'aiModels.image.key.noTransport', { provider: providerName(ownKey) })}</span>
                {!needsKey(ownKey) && <Button variant="ghost" size="sm" onClick={() => keys.onForget(ownKey.provider)}>{t('aiModels.key.forget')}</Button>}
            </p>
            {needsKey(ownKey) && keys.canHold && <>
                <KeyField key={ownKey.provider} label={t('aiModels.key.label', { provider: providerName(ownKey) })}
                    onSubmit={key => keys.onEnter(ownKey.provider, key)} />
                <p className="font-ui text-caption text-fg-faint">{t('aiModels.key.note')}</p>
            </>}
        </>}
        {note && <p className="font-ui text-caption text-fg-subtle">{note}</p>}
        {extra}
    </div>

    return <PickerView variant={variant} label={title} status={status} icon={ImageIcon} groups={groups}
        value={chosen ? chosen.profile_id : FOLLOW} shown={shown} saving={saving} disabled={disabled}
        notes={notes || undefined} detail={detail || undefined}
        onChange={next => onChange(next === FOLLOW ? null : next)}
        // A model that still needs its key keeps the panel open: the key is entered right there.
        keepOpen={next => needsKey(next === FOLLOW ? fallback : models.find(profile => profile.profile_id === next)) && keys.canHold}
        announce={next => { const profile = next === FOLLOW ? fallback : models.find(item => item.profile_id === next); return profile ? t('aiModels.image.changed', { name: profile.name }) : '' }}
        loadingLabel={t('aiModels.image.loading')} failedText={t('aiModels.image.failed')} emptyText={t('aiModels.image.none')}
        onRetry={onRetry} manage={onManage ? { label: t('aiModels.image.manage'), onClick: onManage } : undefined}
        defaultOpen={defaultOpen} className={className} />
}
