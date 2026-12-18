import { useTranslation } from 'react-i18next'
import { Check, Eye, EyeOff, MapPinPlus, ZoomIn, ZoomOut } from 'lucide-react'
import { AuthenticatedImage, Button, Icon, IconButton, cx } from '@/ui/primitives'
import { ownedImageUrl } from '@/shared/imageAssets'
import type { VisualKind } from '@/shared'
import { markerName } from './studioModel'
import type { Sheet } from './useSheet'

export function SheetBoard({ id, kind, sheet, annotations, disabled, onError }: {
    id: string; kind: VisualKind; sheet: Sheet; annotations: boolean; disabled: boolean; onError: () => void
}) {
    const { t } = useTranslation()
    const { position, cells, markers, draft, zoom, guides } = sheet
    const lettered = [...markers]
    if (draft) lettered[draft.index] = draft.marker
    const label = kind === 'poses' ? 'poseNumber' : kind === 'expressions' ? 'expressionNumber' : 'figureNumber'
    return <div className="w-full min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-h2 font-semibold">{t('charaStudio.' + kind)}</h2>
            <div className="flex items-center gap-2">
                <IconButton label={t(zoom ? 'charaStudio.shrink' : 'charaStudio.zoom')} aria-pressed={zoom}
                    onClick={() => sheet.setZoom(!zoom)}><Icon icon={zoom ? ZoomOut : ZoomIn} /></IconButton>
                <IconButton label={t(guides ? 'charaStudio.hide' : 'charaStudio.show')} aria-pressed={guides}
                    onClick={() => sheet.showGuides(!guides)}><Icon icon={guides ? Eye : EyeOff} /></IconButton>
            </div>
        </div>
        <div role="group" tabIndex={0} aria-label={t('charaStudio.numbered')} aria-keyshortcuts="M"
            className="max-h-[65dvh] overflow-auto rounded-lg border border-line bg-ink-900 p-2"
            onKeyDown={e => {
                if (e.altKey || e.ctrlKey || e.metaKey || disabled) return
                if (draft) {
                    const step = e.shiftKey ? 0.05 : 0.01
                    if (e.key === 'ArrowLeft') sheet.move(-step, 0)
                    else if (e.key === 'ArrowRight') sheet.move(step, 0)
                    else if (e.key === 'ArrowUp') sheet.move(0, -step)
                    else if (e.key === 'ArrowDown') sheet.move(0, step)
                    else if (e.key === 'Escape') sheet.setDraft(undefined)
                    else return
                } else if (/^[1-9]$/.test(e.key)) sheet.choose(Number(e.key))
                else if (e.key.toLowerCase() === 'm' && annotations) sheet.edit(markers.length)
                else return
                e.preventDefault()
            }}>
            <div className={cx('relative', zoom ? 'w-[200%]' : 'w-full')}>
                <AuthenticatedImage src={ownedImageUrl(id)} alt={t('charaStudio.' + kind)} onError={onError}
                    draggable={false} className="block h-auto w-full rounded-md select-none" />
                {guides && <>
                    {cells.map((cell, i) => {
                        const n = i + 1, active = position === n
                        return <button type="button" key={n} aria-pressed={active} aria-label={t('charaStudio.' + label, { n })}
                            style={{ left: cell.x * 100 + '%', top: cell.y * 100 + '%',
                                width: cell.width * 100 + '%', height: cell.height * 100 + '%' }} disabled={disabled || !!draft && !active}
                            className={cx('absolute rounded-md border-2 border-ink-900/50 focus-visible:z-10',
                                active && 'border-ember-500 ring-2 ring-ink-900 ring-inset', draft && active && 'cursor-crosshair')}
                            onClick={e => {
                                if (!draft) return sheet.choose(n)
                                if (!e.detail) return
                                const box = e.currentTarget.getBoundingClientRect()
                                sheet.update({ x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height })
                            }}>
                            <span className={cx('absolute top-1 left-1 grid size-6 place-items-center rounded-xs text-label font-bold sm:top-2 sm:left-2 sm:size-8',
                                active ? 'bg-ember-500 text-ink-900' : 'bg-ink-900/80 text-parchment-50')}>{n}</span>
                            {active && <span className="absolute top-2 right-2 hidden size-6 place-items-center rounded-full bg-ember-500 text-ink-900 sm:grid">
                                <Icon icon={Check} size={15} /></span>}
                        </button>
                    })}
                    {lettered.map((marker, index) => {
                        const base = cells[marker.position - 1]
                        if (!base) return null
                        const letter = markerName(index)
                        return <button type="button" key={index} disabled={disabled || !!draft}
                            onClick={() => sheet.edit(index)}
                            aria-label={t('charaStudio.editMarker', { letter, note: marker.note })}
                            style={{ left: (base.x + marker.x * base.width) * 100 + '%', top: (base.y + marker.y * base.height) * 100 + '%' }}
                            className={cx('absolute grid size-8 -translate-1/2 place-items-center rounded-full border-2 border-ink-900 text-label font-bold text-ink-900 ring-2 ring-parchment-50',
                                marker.intent === 'keep' ? 'bg-verdant-500' : 'bg-blood-300', draft && 'pointer-events-none')}>
                            {letter}
                        </button>
                    })}
                </>}
            </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="max-w-sm flex-1 text-label text-parchment-200">{t(draft ? 'charaStudio.place' : 'charaStudio.keyboard')}</p>
            {annotations && <Button size="sm" variant="secondary" iconLeft={<Icon icon={MapPinPlus} />}
                disabled={disabled || !!draft || !sheet.cell} onClick={() => sheet.edit(markers.length)}>{t('charaStudio.addMarker')}</Button>}
        </div>
    </div>
}
