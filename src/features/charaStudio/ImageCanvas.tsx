import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, RefreshCw } from 'lucide-react'
import type { SheetCell } from '@/shared'
import { AuthenticatedImage, Button, Icon, cx } from '@/ui/primitives'
import { ownedImageUrl } from '@/shared/imageAssets'

/** A preview of the clean, oriented original. The API does the actual crop from storage. */
export function ImageCrop({ id, cell, alt = '', className, onError, onRatio }: {
    id: string; cell?: SheetCell; alt?: string; className?: string; onError?: () => void; onRatio?: (ratio: number) => void
}) {
    return <span className={cx('relative block overflow-hidden', className)}>
        <AuthenticatedImage src={ownedImageUrl(id)} alt={alt} className="absolute max-w-none select-none"
            draggable={false} onError={onError}
            onLoad={event => {
                const { naturalWidth: w, naturalHeight: h } = event.currentTarget
                if (w > 1 && h > 1) onRatio?.((w * (cell?.width ?? 1)) / (h * (cell?.height ?? 1)))
            }}
            style={cell ? { left: -100 * cell.x / cell.width + '%', top: -100 * cell.y / cell.height + '%',
                width: 100 / cell.width + '%', height: 100 / cell.height + '%' }
                : { inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
    </span>
}

/** The retry action only reloads the protected files, even when their first GET is still pending. */
export function PreviewStatus({ failed, retry }: { failed: boolean; retry: () => void }) {
    const { t } = useTranslation()
    return <div className="absolute inset-0 z-10 grid place-content-center gap-3 rounded-lg bg-ink-800/90 p-4 text-center">
        <p role="status" className="text-label text-parchment-100">
            {t(failed ? 'chatImages.visual.previewFailed' : 'charaStudio.loadingPreview')}
        </p>
        <Button variant="secondary" size="sm" iconLeft={<Icon icon={RefreshCw} size={16} />} onClick={retry}>
            {t('charaStudio.retryPreview')}
        </Button>
    </div>
}

export type PreviewMode = 'original' | 'compare' | 'proposal'
export function ImageCanvas({ before, after, mode, crop, label, onError, onRetry }: {
    before?: string; after?: string; mode: PreviewMode; crop?: SheetCell; label: string; onError: () => void; onRetry: () => void
}) {
    const { t } = useTranslation()
    const [ready, setReady] = useState(false)
    const [secondReady, setSecondReady] = useState(false)
    const [failure, setFailure] = useState(false)
    const [split, setSplit] = useState(50)
    const [ratio, setRatio] = useState(3 / 4)
    const compare = mode === 'compare' && !!after && !!before
    const single = mode === 'original' ? before : after ?? before
    const first = compare ? before : single
    if (!first) return null
    const failed = () => { setFailure(true); onError() }
    return <div className={cx('relative mx-auto w-full overflow-hidden rounded-lg bg-ink-800 shadow-card-hover', compare && 'studio-comparison')}
        style={{ aspectRatio: ratio, maxWidth: 'calc(68dvh * ' + ratio + ')' }}>
        <ImageCrop key={first} id={first} alt={compare ? t('charaStudio.before') : label} className="size-full"
            cell={compare ? crop : undefined} onError={failed} onRatio={next => { setRatio(next); setReady(true) }} />
        {compare && <div className="absolute inset-0">
            <div className="absolute inset-0" style={{ clipPath: 'inset(0 0 0 ' + split + '%)' }}>
                <ImageCrop id={after} alt={t('charaStudio.after')} className="size-full" cell={crop} onError={failed} onRatio={() => setSecondReady(true)} />
            </div>
            <div aria-hidden className="absolute inset-y-0 w-0.5 bg-parchment-50" style={{ left: split + '%' }}>
                <span className="absolute top-1/2 left-1/2 grid size-10 -translate-1/2 place-items-center rounded-full bg-parchment-50 text-ink-900">
                    <Icon icon={ArrowLeftRight} />
                </span>
            </div>
            <span className="absolute bottom-3 left-3 rounded-md bg-ink-900/85 px-2 py-1 text-label">{t('charaStudio.before')}</span>
            <span className="absolute right-3 bottom-3 rounded-md bg-ink-900/85 px-2 py-1 text-label">{t('charaStudio.after')}</span>
            <input type="range" min="0" max="100" step="1" value={split} className="absolute inset-0 size-full touch-pan-y"
                aria-label={t('charaStudio.compare')} aria-valuetext={t('charaStudio.split', { n: split })}
                onChange={event => setSplit(Number(event.target.value))} />
        </div>}
        {(failure || !ready || compare && !secondReady) && <PreviewStatus failed={failure} retry={onRetry} />}
    </div>
}
