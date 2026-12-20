import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Eye, EyeOff, MapPin, MapPinPlus, ZoomIn, ZoomOut } from 'lucide-react'
import { AuthenticatedImage, Button, Icon, IconButton, cx } from '@/ui/primitives'
import { ownedImageUrl } from '@/shared/imageAssets'
import type { VisualKind } from '@/shared'
import { inspectFaceSheet } from './faceLayout'
import { figureNumberKey, markerName } from './studioModel'
import type { Sheet } from './useSheet'
import { PreviewStatus } from './ImageCanvas'

export function SheetBoard({ id, kind, sheet, annotations, disabled, readOnly, onError, onRetry }: {
    id: string; kind: VisualKind; sheet: Sheet; annotations: boolean; disabled: boolean; readOnly: boolean; onError: () => void; onRetry: () => void
}) {
    const { t } = useTranslation()
    const { position, cells, markers, draft, zoom, guides } = sheet
    const blockSelection = disabled && !readOnly
    const [ratio, setRatio] = useState(1)
    const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
    // Scale the bitmap and all hit targets as a unit. On wide screens the
    // height of the work area determines the maximum width of the sheet.
    const bounds = { maxWidth: 'calc(min(60dvh, max(14rem, 100dvh - 24rem)) * ' + ratio + ' + 1.125rem)' }
    const lettered = [...markers]
    if (draft) lettered[draft.index] = draft.marker
    const noted = new Set(markers.map(marker => marker.position))
    const label = figureNumberKey(kind)
    return <div className="mx-auto w-full min-w-0 space-y-3" style={bounds}>
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-h2 font-semibold">{t('charaStudio.' + kind)}</h2>
            <div className="flex items-center gap-2">
                <IconButton label={t(zoom ? 'charaStudio.shrink' : 'charaStudio.zoom')} aria-pressed={zoom}
                    onClick={() => sheet.setZoom(!zoom)}><Icon icon={zoom ? ZoomOut : ZoomIn} /></IconButton>
                <IconButton label={t(guides ? 'charaStudio.hide' : 'charaStudio.show')} aria-pressed={guides}
                    onClick={() => sheet.showGuides(!guides)}><Icon icon={guides ? Eye : EyeOff} /></IconButton>
            </div>
        </div>
        <div role="group" tabIndex={0} aria-label={t('charaStudio.numbered')} aria-keyshortcuts={annotations && !disabled ? 'M' : undefined}
            className={cx('relative overflow-auto rounded-lg border border-line bg-ink-900 p-2', zoom && 'max-h-[65dvh]', status !== 'ready' && 'min-h-40')}
            onKeyDown={e => {
                if (e.altKey || e.ctrlKey || e.metaKey || blockSelection) return
                if (draft) {
                    const step = e.shiftKey ? 0.05 : 0.01
                    if (e.key === 'ArrowLeft') sheet.move(-step, 0)
                    else if (e.key === 'ArrowRight') sheet.move(step, 0)
                    else if (e.key === 'ArrowUp') sheet.move(0, -step)
                    else if (e.key === 'ArrowDown') sheet.move(0, step)
                    else if (e.key === 'Escape') sheet.setDraft(undefined)
                    else return
                } else if (/^[1-9]$/.test(e.key)) sheet.choose(Number(e.key))
                else if (e.key.toLowerCase() === 'm' && annotations && !disabled) sheet.edit(markers.length)
                else return
                e.preventDefault()
            }}>
            {status !== 'ready' && <PreviewStatus failed={status === 'failed'} retry={onRetry} />}
            <div className={cx('relative @container/board', zoom ? 'w-[200%]' : 'w-full')}>
                <AuthenticatedImage src={ownedImageUrl(id)} alt={t('charaStudio.' + kind)} onError={() => { setStatus('failed'); onError() }}
                    draggable={false} className="block h-auto w-full rounded-md select-none"
                    onLoad={({ currentTarget: image }) => {
                        if (image.naturalWidth > 1 && image.naturalHeight > 1) {
                            setStatus('ready')
                            setRatio(image.naturalWidth / image.naturalHeight)
                            if (sheet.inspect) sheet.propose(inspectFaceSheet(image))
                        }
                    }} />
                {guides && <>
                    {cells.map((cell, i) => {
                        const n = i + 1, active = position === n
                        return <button type="button" key={n} aria-pressed={active} aria-label={t('charaStudio.' + label, { n })}
                            aria-description={noted.has(n) ? t('charaStudio.hasNotes') : undefined}
                            style={{ left: cell.x * 100 + '%', top: cell.y * 100 + '%',
                                width: cell.width * 100 + '%', height: cell.height * 100 + '%' }} disabled={blockSelection || !!draft && !active}
                            className={cx('absolute rounded-md border-2 focus-visible:z-10',
                                active ? 'border-ember-500 ring-2 ring-ink-900 ring-inset' : 'border-ink-900/50', draft && active && 'cursor-crosshair')}
                            onClick={e => {
                                if (!draft) return sheet.choose(n)
                                if (!e.detail) return
                                const box = e.currentTarget.getBoundingClientRect()
                                sheet.update({ x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height })
                            }}>
                            <span className={cx('absolute top-0.5 left-0.5 grid size-5 place-items-center rounded-xs text-caption font-bold @min-[30rem]/board:top-1 @min-[30rem]/board:left-1 @min-[30rem]/board:size-6 @min-[30rem]/board:text-label @min-[48rem]/board:size-8',
                                active ? 'bg-ember-500 text-ink-900' : 'bg-ink-900/80 text-parchment-50')}>{n}</span>
                            {!active && noted.has(n) && <span className="pointer-events-none absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-ink-900/80 text-ember-300">
                                <Icon icon={MapPin} size={14} />
                            </span>}
                            {active && <span className="absolute top-2 right-2 hidden size-6 place-items-center rounded-full bg-ember-500 text-ink-900 @min-[30rem]/board:grid">
                                <Icon icon={Check} size={15} /></span>}
                        </button>
                    })}
                    {lettered.map((marker, index) => {
                        const base = cells[marker.position - 1]
                        // An existing pin must not steal the first click on another face.
                        if (!base || !annotations || marker.position !== position) return null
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
            <p className="max-w-sm flex-1 text-label text-parchment-200">{t(readOnly ? 'charaStudio.inspectFigure' : !annotations ? 'charaStudio.gridHint' : draft ? 'charaStudio.place'
                : kind === 'expressions' ? 'charaStudio.pickExpression' : 'charaStudio.keyboard')}</p>
            {annotations && <Button size="sm" variant="secondary" iconLeft={<Icon icon={MapPinPlus} />}
                disabled={disabled || !!draft || !sheet.cell} onClick={() => sheet.edit(markers.length)}>{t('charaStudio.addMarker')}</Button>}
        </div>
    </div>
}
