import type { TFunction } from 'i18next'
import type { CharacterVisual, SceneView } from './types/characterVisual.types'

type Library = Omit<CharacterVisual, 'revision'>

/** Mirrors the server's identity policy without treating a whole contact sheet as a portrait. */
export function visualIdentity(visual?: Library, cover?: string | null) {
    const resources = visual?.resources ?? []
    const single = (id?: string | null) => id && !resources.some(item => item.asset_id === id && item.cells?.length)
        && !visual?.drafts?.some(item => item.asset_id === id) ? id : undefined
    return single(visual?.primary_asset_id) ?? single(cover?.match(/^\/images\/assets\/([a-z0-9][a-z0-9_-]{0,35})$/i)?.[1])
        ?? resources.find(item => item.kind === 'portrait' && !item.cells?.length)?.asset_id
        ?? resources.find(item => item.kind === 'body' && !item.cells?.length)?.asset_id
}

const poses = ['walking', 'map', 'trail']
const expressions = ['emotionCalm', 'emotionJoy', 'emotionSad', 'emotionAngry', 'emotionSurprise', 'emotionFear', 'emotionDisgust', 'emotionMischief']

export function defaultViewLabels(kind: SceneView['kind'], t: TFunction) {
    if (kind === 'expressions') return expressions.map(key => t('charaStudio.' + key))
    if (kind === 'poses') return poses.map(key => t('charaStudio.labels.' + key))
    return []
}

export function viewLabels(view: SceneView, t: TFunction) {
    const count = view.cells?.length
    if (!count) return []
    if (view.reference_labels?.length === count) return view.reference_labels
    const defaults = defaultViewLabels(view.kind, t)
    return defaults.length === count ? defaults : []
}
