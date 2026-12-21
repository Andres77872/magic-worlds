import { ImageDown, Upload } from 'lucide-react'
import { Icon, cx } from '@/ui/primitives'
import { useDropHint, type DropZone } from './imageDrop'
import type { Template } from './studioModel'

/** Covers a tile while an image is over the page or on its way up. Pointer only: the same image
 * can always be chosen from the gallery with the keyboard. */
export function DropCue({ slot, zone, compact = false }: { slot: Template; zone: DropZone; compact?: boolean }) {
    const hint = useDropHint(slot, zone)
    if (!hint) return null
    const shape = cx('absolute inset-0 z-[2] flex flex-col items-center justify-center gap-2 overflow-hidden p-3 text-center text-label font-semibold',
        compact ? 'rounded-lg' : 'rounded-xl')
    if (zone.uploading) return <span className={cx(shape, 'bg-ink-900/85 text-parchment-50')}>
        {zone.uploading.preview && <img src={zone.uploading.preview} alt="" className="absolute inset-0 size-full object-cover opacity-30" />}
        <Icon icon={Upload} size={compact ? 18 : 24} className="relative animate-pulse text-ember-300" />
        <span role="status" className={cx('relative', compact && 'sr-only')}>{hint}</span>
    </span>
    return <span aria-hidden className={cx(shape, 'pointer-events-none border-2 border-dashed transition',
        zone.over ? 'border-ember-400 bg-ink-900/90 text-ember-300 shadow-glow-ember' : 'border-ember-500/50 bg-ink-900/70 text-parchment-100')}>
        <Icon icon={ImageDown} size={compact ? 18 : zone.over ? 30 : 24} />
        {!compact && hint}
    </span>
}
