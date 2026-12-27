import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AudioLines, ChevronDown, Image, TriangleAlert, Type } from 'lucide-react'
import { Combobox, Icon, Popover, cx } from '@/ui/primitives'
import type { ModerationConfig, ReviewEngine, ReviewModality, ReviewRow } from '@/shared/types/adminModeration.types'
import { reasonFor, type Draft } from './policy'

const glyph = { text: Type, image: Image, audio: AudioLines }

interface Props {
    config: ModerationConfig
    row: ReviewRow
    draft: Draft
    type: ReviewModality
    disabled: boolean
    onChange: (key: ReviewEngine) => void
}

export function EngineChoice({ config, row, draft, type, disabled, onChange }: Props) {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const button = useRef<HTMLButtonElement>(null)
    const options = row.options[type]!
    const engine = draft.engines[type]!
    const reason = reasonFor(options.find(o => o.engine === engine)!, type, draft, config)
    const label = t('moderation.chooseEngine', { service: t(`moderation.services.${row.service}`), type: t(`moderation.types.${type}`) })
    const choices = options.map(o => {
        const info = config.engines.find(item => item.engine === o.engine)!
        const missing = reasonFor(o, type, draft, config)
        const measured = config.measurements.filter(item =>
            item.modality === type && item.service === row.service && item.engine === o.engine)
        const description = (
            <span className="flex flex-col gap-1 break-words">
                <span>{info.model} · {info.adapter_revision}</span>
                {missing && <span className="text-amber-500">{t(`moderation.reasons.${missing}`)}</span>}
                {o.compatible && <>
                    <span>{t('moderation.coverage', { count: info.coverage[type]!.length })}</span>
                    {!measured.length && <span>{t('moderation.noSamples')}</span>}
                    {measured.map(m => (
                        <span key={m.model ?? 'missing'}>{m.model && m.model !== info.model ? m.model + ' · ' : ''}
                            {t('moderation.measured', { count: m.samples, missing: m.unavailable,
                                median: m.p50_ms === null ? '—' : m.p50_ms + ' ms',
                                p95: m.p95_ms === null ? '—' : m.p95_ms + ' ms' })}</span>
                    ))}
                </>}
            </span>
        )
        return { value: o.engine, label: t(`moderation.providers.${o.engine}`), description, disabled: !o.compatible }
    })
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <button type="button" ref={button} aria-label={label + ' · ' + t(`moderation.providers.${engine}`)}
                aria-expanded={open} aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}
                className="flex w-full min-w-0 items-center gap-2 rounded-md border border-line bg-surface-raised px-3 py-2 text-left text-label text-fg transition-colors hover:border-line-strong disabled:opacity-60">
                <Icon icon={glyph[type]} size={15} className="shrink-0 text-arcane-300" />
                <span className="min-w-0 flex-1">
                    <span className="block text-xs text-fg-subtle">{t(`moderation.types.${type}`)}</span>
                    <span className="font-semibold">{t(`moderation.providers.${engine}`)}</span>
                </span>
                <Icon icon={ChevronDown} size={15} className="shrink-0 text-fg-subtle" />
            </button>
            {reason && (
                <span className={cx('flex items-start gap-1 text-xs', draft.enabled ? 'text-amber-500' : 'text-fg-subtle')}>
                    <Icon icon={TriangleAlert} size={13} className="mt-0.5 shrink-0" />{t(`moderation.reasons.${reason}`)}
                </span>
            )}
            <Popover open={open} onClose={() => setOpen(false)} anchorRef={button} label={label}>
                <Combobox label={label} value={engine} groups={[{ id: type, label, options: choices }]}
                    emptyText={t('moderation.noOptions')} onChange={id => { onChange(id); setOpen(false) }} />
            </Popover>
        </div>
    )
}
