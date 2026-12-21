import type { TFunction } from 'i18next'
import type { SheetCell, SheetMarker, StudioCandidate, VisualResource, VisualSuggestion } from '@/shared'
import type { FaceLayout } from './faceLayout'
import type { PreviewMode } from './ImageCanvas'
import { canvasRatio, type Ratio, type Template } from './studioModel'

export type Proposal = { id: string; candidate: StudioCandidate; expressionName?: string }
export type Attempt = import('@/features/imageProfiles/portraitSubmission').PortraitAttempt
export type EditingNote = { index: number; marker: SheetMarker }
export interface EditorTarget {
    slot: Template
    source?: VisualResource
    recovered?: Proposal
}

export interface SheetRecipe {
    reference?: string
    expressions?: string[]
    direction: string
    style: string
    ratio: Ratio
    retry?: Attempt
}

/** Only ids and editing decisions live here. No object URLs, image bytes or credentials. */
export interface EditorDraft {
    slot: Template
    source?: VisualResource
    proposal?: Proposal
    mode: PreviewMode
    label: string
    text: string
    ratio: Ratio
    /** Undefined follows the chosen portrait. An empty string is the explicit text-only choice. */
    support?: string
    style: string
    selected?: number
    adjusting?: SheetCell[]
    suggestedCells?: FaceLayout | null
    draft?: EditingNote
    guides?: boolean
    zoom?: boolean
    retry?: Attempt
    suggestion?: VisualSuggestion
    /** A new upload dropped on this template. While it is the selected image, the editor offers its other use. */
    dropped?: string
    /** Sheet-wide directions and uncertain requests never replace the single-cell edit. */
    recipe?: SheetRecipe
    /** A cancelled dialog can be resumed, but its fields must never be saved with an older render. */
    pendingRecipe?: SheetRecipe
    /** One step back before accepting a replacement. Older renders remain in history. */
    previous?: Omit<EditorDraft, 'previous'>
}

export type PatchDraft = (changes: Partial<EditorDraft>) => void
export type Drafts = ReadonlyMap<string, EditorDraft>
export const slotKey = (slot: Template) => slot.id ? 'custom:' + slot.id : slot.kind

export function newDraft({ slot, source, recovered }: EditorTarget, suggestion?: VisualSuggestion): EditorDraft {
    const repeat = suggestion?.operation === 'regenerate' && !!source && !suggestion.position
    const sheet = slot.columns * slot.rows > 1 || !!source?.cells?.length
    // A new version of a single image uses the original for identity only.
    // A whole sheet uses its original portrait and saved order in the review dialog.
    const identity = repeat && !sheet ? source?.asset_id : undefined
    return {
        slot, source, proposal: recovered,
        mode: recovered ? source ? 'compare' : 'proposal' : 'original',
        text: repeat && sheet ? '' : suggestion?.instruction || (source && !repeat ? '' : slot.direction),
        label: source?.label || slot.label,
        style: recovered?.candidate.references?.find(ref => ref.usage === 'style')?.asset_id ?? '',
        support: recovered ? recovered.candidate.references?.find(ref => ref.usage === 'identity')?.asset_id ?? '' : identity,
        pendingRecipe: repeat && sheet ? {
            direction: suggestion.instruction, style: '', expressions: source?.expression_names,
            ratio: canvasRatio(slot),
        } : undefined,
        ratio: source?.cells?.length ? slot.kind === 'expressions' ? '1:1' : '3:4'
            : canvasRatio(slot),
        selected: suggestion?.position ?? recovered?.candidate.position, suggestion,
    }
}

export function nextSheetLabel(slot: Template, versions: VisualResource[], t: TFunction) {
    let n = versions.length + 1
    const labels = new Set(versions.map(v => v.label))
    const name = () => t('charaStudio.versionNumber', { label: slot.label, n })
    while (labels.has(name())) n++
    return name()
}

const EXPRESSIONS = ['emotionCalm', 'emotionJoy', 'emotionSad', 'emotionAngry',
    'emotionSurprise', 'emotionFear', 'emotionDisgust', 'emotionMischief']

export function expressionNames(t: TFunction, count: number, saved?: string[]) {
    if (saved?.length === count) return saved
    if (count === EXPRESSIONS.length) return EXPRESSIONS.map(key => t('charaStudio.' + key))
}

export function previewId(draft?: EditorDraft) {
    return draft?.proposal?.id ?? draft?.source?.asset_id
}

export function unfinished(draft: EditorDraft) {
    return !!draft.draft || !!draft.adjusting || !!draft.pendingRecipe?.retry || !draft.proposal && (
        !!draft.text && draft.text !== draft.slot.direction || draft.label !== (draft.source?.label || draft.slot.label))
}

export function defaultIdentity(drafts: Drafts, images: VisualResource[], primaryId: string | null, coverId?: string) {
    // Follow the current portrait while creating a new view.
    const usable = (item: VisualResource) => !item.cells?.length && item.kind !== 'expressions' && item.kind !== 'poses'
    const face = drafts.get('expressions')?.support
    return previewId(drafts.get('portrait')) ?? (face || undefined)
        ?? images.find(image => image.asset_id === primaryId && usable(image))?.asset_id
        ?? coverId ?? images.find(image => image.kind === 'portrait' && usable(image))?.asset_id
}
