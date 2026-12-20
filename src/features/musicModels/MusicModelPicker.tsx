/**
 * The music model picker for theme songs, connected to the shared music model
 * list (`useMusicModels`). Any number of these on a page read the same list;
 * none fetches. The rows, their names and descriptions and the default come
 * from the server (`GET /theme-songs/models`), so a model it adds shows here
 * without a client release.
 *
 * A pick is the caller's remembered music model: it is saved at once (there is
 * no Save button), shown while on its way, and confirmed by the server's
 * answer. A pick that is not saved says so on the trigger, which then shows
 * the server's choice again.
 */
import { useCredits } from '@/features/credits/context'
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Music2 } from 'lucide-react'
import type { ThemeSongModel } from '@/shared/types/media.types'
import { musicProblem, musicTariff } from '@/shared/ai/mediaOffers'
import { musicModels, selectedMusicModel, useMusicModels } from '@/shared/ai/musicModels'
import { MediaPreferenceToast } from '@/ui/components/ai/MediaPreferenceToast'
import { PickerView } from '@/ui/components/ai/PickerView'
import type { PickerTone } from '@/ui/components/ai/pickerParts'
import { Badge, Button, type ComboboxGroup } from '@/ui/primitives'

export interface MusicModelPickerProps {
    /** `field` sits in a form (inside a `Field`, which labels it); `chip` is the compact trigger. */
    variant?: 'chip' | 'field'
    /** The control's name. Defaults to "Music model". */
    label?: string
    /** Changing is off; the panel still opens, read-only. */
    disabled?: boolean
    /** Told once a pick is saved, with the choice in force before it (to offer the way back). */
    onSaved?: (alias: string | null, previous: string | null | undefined) => void
    /** Told when a pick was not saved; the trigger then shows the server's choice again. */
    onNotSaved?: () => void
    savedNotice?: boolean
    className?: string
}

export function MusicModelPicker({ variant = 'field', label, disabled = false, onSaved, onNotSaved, savedNotice, className }: MusicModelPickerProps) {
    const { t } = useTranslation()
    const { list, status, saving, reload, refreshFailed, notice } = useMusicModels()
    const source = useId()
    const triggerRef = useRef<HTMLButtonElement>(null)
    const notSaved = notice?.kind === 'failed' || notice?.kind === 'undoFailed'
    const title = label ?? t('aiModels.music.label')
    const unavailable = !list && status === 'unavailable'
    const failed = !list && (status === 'failed' || unavailable)
    const chosen = selectedMusicModel(list)
    const follow = list?.selection?.pick.kind === 'inherit'
    const retired = list?.selection?.problem === 'model_retired'
    const stale = !!list?.selection && refreshFailed
    const current = list?.models.find(model => model.alias === list.default_alias)
    const { balance } = useCredits()
    const problem = musicProblem(chosen, balance)
    const price = (model: ThemeSongModel) => {
        const song = musicTariff(model, balance)
        const duration = model.offer?.duration_seconds ?? song?.seconds
        const cost = song ? t('accountCredits.price', { amount: song.credits }) : balance ? t('accountCredits.unavailable') : ''
        const length = model.offer?.duration_mode === 'maximum'
            ? t('aiModels.music.upTo', { seconds: duration }) : duration && duration + ' s'
        return [length, cost].filter(Boolean).join(' · ')
    }
    const labelWithPrice = (model: ThemeSongModel) => [model.name, price(model)].filter(Boolean).join(' · ')

    const groups: ComboboxGroup[] = []
    if (list?.selection && current) groups.push({
        id: 'follow', options: [{
            value: '', label: t('aiModels.selection.follow'),
            description: labelWithPrice(current), keywords: [current.name],
        }],
    })
    if (list) groups.push({
        id: 'models',
        options: list.models.map(model => {
            const reason = musicProblem(model, balance)
            return {
                value: model.alias, label: labelWithPrice(model),
                keywords: [model.alias, model.offer?.provider_name ?? ''],
                disabled: !!reason,
                description: model.unavailable_reason && !model.offer ? t(`aiModels.music.${model.unavailable_reason}`)
                    : reason ? t(`aiModels.selection.${reason}`)
                    : [model.offer?.provider_name, !model.supports_instrumental && t('aiModels.music.vocalsOnly'),
                        model.description, model.offer?.duration_mode === 'maximum' && t('aiModels.music.fixedPrice')].filter(Boolean).join(' · '),
                trailing: !reason && model.alias === list.default_alias
                    ? <Badge tone="neutral">{t('aiModels.recommended')}</Badge> : undefined,
            }
        }),
    })

    const savedAlias = list?.selection?.pick.kind === 'model' ? list.selection.pick.alias : undefined
    const amount = musicTariff(chosen, balance)?.credits
    const warning = retired ? t('aiModels.selection.retired') : stale ? t('aiModels.selection.stale')
        : problem ? t(`aiModels.selection.${problem}`) : undefined
    const shown: { name: string; price?: string; state?: string; tone?: PickerTone } = failed
        ? { name: t('aiModels.trigger.fallback'), state: t(unavailable ? 'aiModels.music.state.unavailable' : 'aiModels.music.state.failed'), tone: 'muted' }
        : { name: retired ? t('aiModels.selection.retiredLabel') : chosen ? chosen.offer ? chosen.name : labelWithPrice(chosen) : list?.selected_alias ?? '',
            price: chosen?.offer && amount && !warning ? price(chosen) : undefined,
            state: saving ? t('aiModels.music.state.saving') : notSaved ? t('aiModels.music.state.notSaved')
                : warning ? t('aiModels.selection.blocked') : follow ? t('aiModels.selection.following') : undefined,
            tone: (notSaved || problem || retired || stale) && !saving ? 'amber' : 'model' }

    const pick = async (value: string) => {
        const saved = await musicModels.pick(value || null, { source, onSaved, onNotSaved })
        return savedNotice ? undefined : saved
    }
    const name = notice?.value ? list?.models.find(model => model.alias === notice.value)?.name ?? notice.value
        : t('aiModels.selection.follow')

    const savedText = notice?.value === null ? t('aiModels.music.savedFollow', { name: current?.name })
        : t('aiSettings.voice.music.saved', { name })

    return <>
        <MediaPreferenceToast notice={notice?.source === source ? notice : undefined} trigger={triggerRef} name={name}
            saved={savedNotice ? savedText : undefined}
            failed={t('aiSettings.voice.music.notSaved')} />
        <PickerView triggerRef={triggerRef} variant={variant} label={title} className={className} disabled={disabled} wrapField
            status={list ? 'ready' : failed ? 'failed' : 'loading'} icon={Music2} groups={groups}
            value={follow ? '' : savedAlias ?? list?.selected_alias ?? null} shown={shown} saving={saving} onChange={pick}
            notes={warning && <div className="flex items-center gap-2 px-3 pb-2">
                <p className="font-ui text-caption text-amber-500">{warning}</p>
                {stale && <Button variant="secondary" size="sm" onClick={reload}>{t('aiModels.retry')}</Button>}
            </div>}
            detail={list?.selection && <p className="px-3 py-3 font-ui text-caption text-fg-subtle">{t('aiModels.selection.songs')}</p>}
            announce={next => {
                const model = next ? list?.models.find(item => item.alias === next) : current
                return model ? t('aiModels.music.changed', { name: model.name }) : ''
            }}
            loadingLabel={t('aiModels.music.loading')}
            failedText={t(unavailable ? 'aiModels.music.unavailable' : 'aiModels.music.failed')}
            emptyText={t('aiModels.music.none')} onRetry={reload} />
    </>
}
