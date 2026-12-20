import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react'
import { Button, Callout, Field, Icon, IconButton, Input, Textarea, cx } from '@/ui/primitives'
import { CELL_EPSILON, type SheetCell, type VisualResource } from '@/shared/types/characterVisual.types'
import { viewLabels } from '@/shared/visualReferences'
import { ImageCrop } from './ImageCanvas'
import { grid, figureNumberKey, markerName, type Template } from './studioModel'
import type { Sheet } from './useSheet'

interface Props {
    sheet: Sheet
    slot: Template
    image: VisualResource
    disabled: boolean
    onSave: (version: VisualResource) => Promise<boolean>
}

export function SheetControls(props: Props) {
    const { t } = useTranslation()
    const { image, sheet, disabled, onSave } = props
    const { position, markers, cells, draft, adjusting, setAdjusting } = sheet
    const label = figureNumberKey(image.kind)
    const updateMarkers = async (remove?: number) => {
        const next = [...markers]
        if (remove !== undefined) next.splice(remove, 1)
        else if (draft?.marker.note.trim()) next[draft.index] = { ...draft.marker, note: draft.marker.note.trim() }
        else return
        if (await onSave({ ...image, markers: next })) sheet.setDraft(undefined)
    }
    return <div className="space-y-3">
        <div className="flex items-center gap-2 rounded-lg border border-line bg-ink-900 p-3">
            {sheet.cell && image.kind === 'expressions'
                ? <ImageCrop id={image.asset_id} cell={sheet.cell} className="h-16 w-14 shrink-0 rounded-md" />
                : <span className="grid size-9 shrink-0 place-items-center rounded-sm bg-ember-500 text-body font-bold text-on-ember">{position}</span>}
            <div className="min-w-0 flex-1">
                <p role="status" className="font-semibold">{t('charaStudio.' + label, { n: position })}</p>
                <p className="text-caption text-parchment-200">{t(image.kind === 'expressions' && image.cells?.length && !adjusting && !draft
                    ? 'charaStudio.preserveOthers' : 'charaStudio.selection')}</p>
            </div>
            <IconButton label={t('charaStudio.prev')} disabled={position <= 1 || !!draft} onClick={() => sheet.choose(position - 1)}>
                <Icon icon={ChevronLeft} />
            </IconButton>
            <IconButton label={t('charaStudio.next')} disabled={position >= cells.length || !!draft} onClick={() => sheet.choose(position + 1)}>
                <Icon icon={ChevronRight} />
            </IconButton>
        </div>
        {(!image.cells?.length || adjusting) ? <GridControls {...props} /> : <>
            {!draft && (image.kind === 'expressions' || image.kind === 'poses') &&
                <ReferenceLabels key={image.asset_id} image={image} disabled={disabled} onSave={onSave} />}
            {!draft && image.kind !== 'expressions' && <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setAdjusting(cells)}>
                {t('charaStudio.adjustCells')}
            </Button>}
            {markers.map((marker, index) => marker.position !== position || index === draft?.index ? null
                : <div key={index} className="flex items-center gap-2 rounded-md border border-line bg-ink-900 p-2">
                    <span className={cx('grid size-7 shrink-0 place-items-center rounded-full text-label font-bold text-on-ember',
                        marker.intent === 'keep' ? 'bg-verdant-500' : 'bg-blood-300')}>{markerName(index)}</span>
                    <div className="min-w-0 flex-1 text-label">
                        <p className="text-caption text-parchment-200">{t('charaStudio.' + marker.intent)}</p>
                        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{marker.note}</p>
                    </div>
                    <IconButton label={t('charaStudio.editMarker', { letter: markerName(index), note: marker.note })}
                        disabled={disabled || !!draft} onClick={() => sheet.edit(index)}>
                        <Icon icon={Pencil} size={16} />
                    </IconButton>
                    <IconButton label={t('charaStudio.removeMarker', { letter: markerName(index) })} disabled={disabled || !!draft}
                        onClick={() => void updateMarkers(index)}><Icon icon={Trash2} size={16} /></IconButton>
                </div>)}
            {draft && <div className="space-y-3 rounded-lg border border-ember-500/50 bg-ink-900 p-3">
                <p className="font-semibold">{t('charaStudio.marker', { letter: markerName(draft.index) })}</p>
                <div className="flex flex-wrap gap-2">
                    {(['keep', 'change'] as const).map(intent => <Button key={intent} variant="secondary" size="sm"
                        aria-pressed={draft.marker.intent === intent} className="aria-pressed:border-ember-500 aria-pressed:bg-ember-500/10"
                        onClick={() => sheet.update({ intent })}>{t('charaStudio.' + intent)}</Button>)}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                    {([['left', ArrowLeft, -1, 0], ['up', ArrowUp, 0, -1], ['down', ArrowDown, 0, 1], ['right', ArrowRight, 1, 0]] as const)
                        .map(([name, glyph, x, y]) => <IconButton key={name} label={t('charaStudio.' + name)} size="sm"
                            onClick={() => sheet.move(x * 0.01, y * 0.01)}><Icon icon={glyph} size={16} /></IconButton>)}
                    <span className="ml-1 text-caption text-parchment-200" role="status">
                        {Math.round(draft.marker.x * 100)}% · {Math.round(draft.marker.y * 100)}%
                    </span>
                </div>
                <Field label={t('charaStudio.note')}>
                    <Textarea value={draft.marker.note} rows={3} onChange={e => sheet.update({ note: e.target.value })}
                        onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                                e.preventDefault()
                                if (!disabled) void updateMarkers()
                            }
                        }} />
                </Field>
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={disabled || !draft.marker.note.trim()} onClick={() => void updateMarkers()}>{t('charaStudio.saveNote')}</Button>
                    <Button size="sm" variant="ghost" onClick={() => sheet.setDraft(undefined)}>{t('charaStudio.cancel')}</Button>
                </div>
            </div>}
        </>}
    </div>
}

/** Optional, author-facing tags. Private edit notes and prompt recipes never become labels. */
function ReferenceLabels({ image, disabled, onSave }: Pick<Props, 'image' | 'disabled' | 'onSave'>) {
    const { t } = useTranslation()
    const [edits, setEdits] = useState<Record<number, string>>({})
    const labels = viewLabels(image, t)
    const values = image.cells?.map((_, i) => edits[i] ?? labels[i] ?? '') ?? []
    const clean = values.map(value => value.trim())
    const changed = clean.some((value, i) => value !== labels[i])
    const write = async () => {
        if (await onSave({ ...image, reference_labels: clean })) setEdits({})
    }
    return <details className="rounded-lg border border-line p-3 text-label">
        <summary className="cursor-pointer font-semibold text-parchment-100">{t('charaStudio.labels.edit')}</summary>
        <p className="my-2 text-caption text-parchment-200">{t('charaStudio.labels.help')}</p>
        <div className="space-y-2">
            {values.map((value, index) => <Field key={index} label={t('charaStudio.labels.label', { n: index + 1 })}>
                <Input value={value} disabled={disabled} onChange={event => {
                    const next = event.target.value
                    setEdits(previous => ({ ...previous, [index]: next }))
                }} />
            </Field>)}
            <Button size="sm" variant="secondary" disabled={disabled || !changed || clean.some(value => !value)}
                onClick={() => void write()}>{t('charaStudio.labels.save')}</Button>
        </div>
    </details>
}

const valid = (cell: SheetCell) => cell.x >= 0 && cell.y >= 0 && cell.width > 0 && cell.height > 0 &&
    cell.x <= 1 && cell.y <= 1 && cell.width <= 1 && cell.height <= 1 &&
    cell.x + cell.width <= 1 + CELL_EPSILON && cell.y + cell.height <= 1 + CELL_EPSILON

function GridControls({ sheet, image, slot, disabled, onSave }: Props) {
    const { t } = useTranslation()
    const { cells, cell, position, setAdjusting } = sheet
    const [reset, setReset] = useState(0)
    const overlap = cells.some((a, index) => cells.some((b, other) => index < other &&
        Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > CELL_EPSILON &&
        Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > CELL_EPSILON))
    const good = !sheet.inspect && cells.length > 0 && cells.every(valid) && !overlap
    const change = (key: keyof SheetCell, n: number) => {
        setAdjusting(cells.map((item, i) => i !== position - 1 ? item : { ...item, [key]: n / 100 }))
    }
    const save = async () => {
        if (good && await onSave({ ...image, cells })) setAdjusting(undefined)
    }
    return <div className="space-y-3">
        {image.kind === 'expressions' && !image.cells?.length &&
            <p className="text-label font-semibold text-ember-300">{t('charaStudio.adjustFacesFirst')}</p>}
        {sheet.suggested && !sheet.adjusting && sheet.suggested.tightPairs.length > 0
            ? <Callout tone="warning">{t('charaStudio.tightBounds', { pairs: sheet.suggested.tightPairs.join(', ') })}</Callout>
            : <p className="text-label text-parchment-200">{t(sheet.suggested && !sheet.adjusting
                ? 'charaStudio.suggestedBounds' : 'charaStudio.verify')}</p>}
        {cell && <div className="grid grid-cols-2 gap-2">
            {(['x', 'y', 'width', 'height'] as const).map(key => <Field key={`${position}-${key}-${reset}-${!!sheet.suggested}`} label={t('charaStudio.' + key)}>
                <Input type="number" disabled={disabled || sheet.inspect} min={0} max={100} step="any" defaultValue={Number((cell[key] * 100).toFixed(4))}
                    onChange={e => change(key, Number(e.target.value))} />
            </Field>)}
        </div>}
        {!good && !sheet.inspect && <Callout tone="warning" role="alert">{t(overlap ? 'charaStudio.overlap' : 'llmProfiles.recovery.VISUAL_CELL_INVALID')}</Callout>}
        <Button size="sm" full disabled={!good || disabled} onClick={() => void save()}>{t('charaStudio.confirmGrid')}</Button>
        <div className="flex flex-wrap gap-2">
            {sheet.suggested && sheet.adjusting && <Button size="sm" variant="secondary" disabled={disabled}
                onClick={() => { setAdjusting(undefined); setReset(v => v + 1) }}>{t('charaStudio.restoreBounds')}</Button>}
            <Button size="sm" variant="ghost" disabled={disabled || sheet.inspect} onClick={() => { setAdjusting(grid(slot.columns, slot.rows)); setReset(v => v + 1) }}>{t('charaStudio.resetGrid')}</Button>
            {!!image.cells?.length && <Button size="sm" variant="ghost" onClick={() => setAdjusting(undefined)}>{t('charaStudio.cancel')}</Button>}
        </div>
    </div>
}
