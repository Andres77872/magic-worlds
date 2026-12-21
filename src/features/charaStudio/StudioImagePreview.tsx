import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize2 } from 'lucide-react'
import type { VisualKind } from '@/shared/types/characterVisual.types'
import { Icon, ImageLightbox, SwitchRow } from '@/ui/primitives'
import { canvasRatio, preset } from './studioModel'

/** Docs and image drafts show the same initial cuts over the complete original. */
export function StudioImagePreview({ src, kind, example }: {
    src: string
    kind: VisualKind
    example?: { alt: string; width: number; height: number }
}) {
    const { t } = useTranslation()
    const [expanded, setExpanded] = useState(false)
    const [guides, setGuides] = useState(true)
    const slot = preset(kind, t)
    const { columns, rows, label } = slot
    const sheet = columns * rows > 1
    const alt = example?.alt ?? label
    const enlarge = t('charaStudio.imports.enlarge')
    return <div className="space-y-2">
        {!example && <p className="text-caption text-parchment-300">
            {t(sheet ? 'charaStudio.imports.sheet' : 'charaStudio.imports.single', { ratio: canvasRatio(slot), columns, rows })}
        </p>}
        <div className="flex justify-center rounded-lg bg-ink-900">
            <button type="button" className="relative min-w-0 cursor-zoom-in overflow-hidden rounded-lg" aria-label={example ? `${enlarge} · ${alt}` : enlarge}
                onClick={() => setExpanded(true)}>
                <img src={src} alt={alt} loading={example ? 'lazy' : undefined} width={example?.width} height={example?.height}
                    className="block max-h-[50dvh] w-auto max-w-full object-contain" />
                {sheet && guides && <span aria-hidden className="pointer-events-none absolute inset-0 grid"
                    style={{
                        gridTemplateColumns: `repeat(${columns}, 1fr)`,
                        gridTemplateRows: `repeat(${rows}, 1fr)`,
                    }}>
                    {Array.from({ length: columns * rows }, (_, index) =>
                        <span key={index} className="border border-ink-900/60 p-1 text-left ring-1 ring-inset ring-parchment-50/60">
                            <span className="rounded-xs bg-ink-900/80 px-1 font-mono text-caption text-parchment-50">{index + 1}</span>
                        </span>)}
                </span>}
                <Icon icon={Maximize2} size={18} className="absolute right-2 bottom-2 rounded-xs bg-ink-900/80 text-parchment-50" />
            </button>
        </div>
        {sheet && <SwitchRow label={t('charaStudio.imports.guides')} checked={guides} onChange={setGuides} />}
        {expanded && <ImageLightbox open src={example ? new URL(src, document.baseURI).href : src} alt={alt} onClose={() => setExpanded(false)} />}
    </div>
}
