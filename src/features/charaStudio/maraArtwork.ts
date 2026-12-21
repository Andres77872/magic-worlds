import type { VisualKind } from '@/shared/types/characterVisual.types'

export type MaraArtworkId = VisualKind | 'blue'

// Public paths stay stable for direct downloads. Only the picker uses the small previews.
const root = '/chara-studio/mara'
export const MARA_ARCHIVE = `${root}.zip`

export function maraArtwork(id: MaraArtworkId) {
    const filename = `mara-${id}.webp`
    return {
        kind: id === 'blue' ? 'portrait' as const : id,
        filename,
        src: `${root}/${filename}`,
        thumbnail: `${root}/previews/${id}.webp`,
    }
}
