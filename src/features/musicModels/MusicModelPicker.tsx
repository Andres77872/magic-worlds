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
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Music2 } from 'lucide-react'
import { musicModels, selectedMusicModel, useMusicModels } from '@/shared/ai/musicModels'
import { PickerView } from '@/ui/components/ai/PickerView'
import type { PickerTone } from '@/ui/components/ai/pickerParts'
import { Badge, type ComboboxGroup } from '@/ui/primitives'

export interface MusicModelPickerProps {
    /** `field` sits in a form (inside a `Field`, which labels it); `chip` is the compact trigger. */
    variant?: 'chip' | 'field'
    /** The control's name. Defaults to "Music model". */
    label?: string
    /** Changing is off; the panel still opens, read-only. */
    disabled?: boolean
    /** Told once a pick is saved, with the choice in force before it (to offer the way back). */
    onSaved?: (alias: string, previous: string | null) => void
    /** Told when a pick was not saved; the trigger then shows the server's choice again. */
    onNotSaved?: () => void
    className?: string
}

export function MusicModelPicker({ variant = 'field', label, disabled = false, onSaved, onNotSaved, className }: MusicModelPickerProps) {
    const { t } = useTranslation()
    const { list, status, saving, reload } = useMusicModels()
    const [notSaved, setNotSaved] = useState(false)
    /** Only the latest pick reports back: an earlier one's answer is not this control's news any more. */
    const latestPick = useRef(0)
    const title = label ?? t('aiModels.music.label')
    const unavailable = !list && status === 'unavailable'
    const failed = !list && (status === 'failed' || unavailable)
    const chosen = selectedMusicModel(list)
    const { balance } = useCredits()
    const price = (alias: string) => {
        if (!balance) return ''
        const song = balance.prices.songs[alias]
        return song ? ` · ${song.seconds} s · ${song.credits} cr` : ' · ' + t('accountCredits.unavailable')
    }

    const groups: ComboboxGroup[] = list ? [{
        id: 'models',
        options: list.models.map(model => ({
            value: model.alias, label: model.name + price(model.alias), keywords: [model.alias],
            disabled: !!model.unavailable_reason || (!!balance && !balance.prices.songs[model.alias]),
            description: model.unavailable_reason ? t(`aiModels.music.${model.unavailable_reason}`) : model.description,
            trailing: !model.unavailable_reason && model.alias === list.default_alias
                ? <Badge tone="neutral">{t('aiModels.recommended')}</Badge> : undefined,
        })),
    }] : []

    const shown: { name: string; state?: string; tone?: PickerTone } = failed
        ? { name: t('aiModels.trigger.fallback'), state: t(unavailable ? 'aiModels.music.state.unavailable' : 'aiModels.music.state.failed'), tone: 'muted' }
        : { name: chosen ? chosen.name + price(chosen.alias) : list?.selected_alias ?? '',
            state: saving ? t('aiModels.music.state.saving') : notSaved ? t('aiModels.music.state.notSaved')
                : chosen?.unavailable_reason ? t(`aiModels.music.${chosen.unavailable_reason}`) : undefined,
            tone: (notSaved || chosen?.unavailable_reason) && !saving ? 'amber' : 'model' }

    const pick = (alias: string) => {
        const pickId = ++latestPick.current
        const previous = chosen?.unavailable_reason ? null : list?.selected_alias ?? null
        setNotSaved(false)
        musicModels.choose(alias).then(() => {
            if (pickId === latestPick.current) onSaved?.(alias, previous)
        }, () => {
            if (pickId !== latestPick.current) return
            setNotSaved(true)
            onNotSaved?.()
        })
    }

    return <PickerView variant={variant} label={title} className={className} disabled={disabled}
        status={list ? 'ready' : failed ? 'failed' : 'loading'} icon={Music2} groups={groups}
        value={list?.selected_alias ?? null} shown={shown} saving={saving} onChange={pick}
        announce={next => {
            const model = list?.models.find(item => item.alias === next)
            return model ? t('aiModels.music.changed', { name: model.name }) : ''
        }}
        loadingLabel={t('aiModels.music.loading')}
        failedText={t(unavailable ? 'aiModels.music.unavailable' : 'aiModels.music.failed')}
        emptyText={t('aiModels.music.none')} onRetry={reload} />
}
