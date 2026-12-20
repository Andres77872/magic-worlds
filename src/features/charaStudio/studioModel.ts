import type { ImageChoice } from '@/features/imageProfiles/useImageGenerationProfile'
import type { TFunction } from 'i18next'
import { CELL_EPSILON, VISUAL_KINDS, type CharacterVisual, type SheetCell, type StudioInput, type StudioRequest, type VisualKind,
    type VisualResource, type VisualSuggestion, type VisualTemplate } from '@/shared/types/characterVisual.types'
import { ownedImageUrl } from '@/shared/imageAssets'
import type { useCharacterVisual } from '@/features/creation/character/useCharacterVisual'

type CharacterMedia = ReturnType<typeof useCharacterVisual>
export type StudioApi = Pick<NonNullable<CharacterMedia['api']>,
    'generateCardPortrait' | 'getImageJob' | 'getCreditReceipt' | 'waitForImageJob' | 'listImageJobs' | 'listWorkspaceMedia' |
    'uploadCardImage' | 'getCharacterChatMessages' | 'refreshCharacterChatImages' | 'generateChatMessageImage' | 'listChatMessageImages'>
export type VisualState = Omit<CharacterMedia, 'api'> & { api: StudioApi | null }
export type Library = Omit<CharacterVisual, 'revision'>
export type Ratio = '1:1' | '16:9' | '3:4'
export type Destination = 'link' | 'cover' | 'primary'
export type Template = Omit<VisualTemplate, 'id'> & { id?: string }

export interface Identity {
    name: string
    race: string
    description: string
}
export interface StudioProps extends Identity {
    imageChoice?: ImageChoice
    cardId: string | null
    cover?: string
    persona: boolean
    visual: VisualState
    readOnly: boolean
    submitting: boolean
    error?: string | null
    onIdentity: (identity: Identity, save: boolean) => void
    onSave: () => void
    onBack: () => void
    onHome: () => void
    guided: boolean
    onGuided: (value: boolean) => void
    onChatHost: (node: HTMLDivElement | null) => void
    suggestion?: VisualSuggestion
    onSuggestion: (change?: VisualSuggestion) => void
    onDirty: (dirty: boolean) => void
}

export const BASICS: VisualKind[] = ['portrait', 'expressions', 'body', 'poses']
export const EXTRA: VisualKind[] = ['angles', 'outfits', 'scene', 'custom']
// Each selectable cell needs an accessible DOM target. Guard the editor against
// exhausting the tab's memory before allocating a grid from numeric user input.
export const MAX_GRID_CELLS = 1024
export const validGrid = (columns: number, rows: number) => Number.isSafeInteger(columns)
    && Number.isSafeInteger(rows) && columns > 0 && rows > 0 && columns * rows <= MAX_GRID_CELLS

export function preset(kind: VisualKind, t: TFunction): Template {
    const columns = kind === 'expressions' || kind === 'angles' ? 4 : kind === 'poses' || kind === 'outfits' ? 3 : 1
    return { kind, label: t('charaStudio.' + kind), columns, rows: kind === 'expressions' ? 2 : 1,
        direction: t('charaStudio.' + kind + 'Direction') }
}
export function grid(columns: number, rows: number): SheetCell[] {
    if (!validGrid(columns, rows)) return []
    return Array.from({ length: columns * rows }, (_, i) => {
        const col = i % columns, row = Math.floor(i / columns)
        const x = col / columns, y = row / rows
        return { x, y, width: (col + 1) / columns - x, height: (row + 1) / rows - y }
    })
}
export const assetFromUrl = (url?: string) => url?.match(/^\/images\/assets\/([a-z0-9][a-z0-9_-]{0,35})$/i)?.[1]
export const resourceUrl = (image?: { asset_id: string } | null) => image?.asset_id ? ownedImageUrl(image.asset_id) : undefined
export function resource(id: string, template: Template): VisualResource {
    return { asset_id: id, label: template.label, kind: template.kind, ...(template.id && { template_id: template.id }) }
}
export function resourcesOf(library: Library): VisualResource[] {
    if (library.resources) return library.resources
    // A pre-studio character may have chosen a reference without a collection.
    return library.primary_asset_id ? [{ asset_id: library.primary_asset_id, label: '', kind: 'portrait' }] : []
}
export function withImage(library: Library, image: VisualResource, primary = false): Library {
    const entries = resourcesOf(library)
    return { ...library, primary_asset_id: primary ? image.asset_id : library.primary_asset_id,
        resources: [image, ...entries.filter(r => r.asset_id !== image.asset_id)] }
}
export function withoutImage(library: Library, id: string): Library {
    return { ...library, primary_asset_id: library.primary_asset_id === id ? null : library.primary_asset_id,
        resources: resourcesOf(library).filter(r => r.asset_id !== id)
            .map(r => r.parent_asset_id === id ? { ...r, parent_asset_id: undefined } : r) }
}
export function belongsTo(image: VisualResource, template: Template) {
    return image.kind === template.kind && image.template_id === template.id
}

export function templateFor(image: VisualResource, library: Library, t: TFunction): Template {
    return library.templates?.find(item => item.id === image.template_id) ?? preset(image.kind, t)
}

export const sameCell = (a?: SheetCell, b?: SheetCell) => a && b
    ? Math.abs(a.x - b.x) <= CELL_EPSILON && Math.abs(a.y - b.y) <= CELL_EPSILON
        && Math.abs(a.width - b.width) <= CELL_EPSILON && Math.abs(a.height - b.height) <= CELL_EPSILON
    : a === b

export function studioImages(spec: StudioRequest) {
    const images: (Omit<StudioInput, 'usage'> & { usage?: StudioInput['usage'] })[] = spec.source_asset_id
        ? [{ asset_id: spec.source_asset_id, cell: spec.cell, position: spec.position }] : []
    for (const ref of spec.references ?? []) {
        if (!images.some(r => r.asset_id === ref.asset_id && sameCell(r.cell, ref.cell))) images.push(ref)
    }
    return images
}

/** A local, editable shortcut for the person's own explicit request. Never dispatches a model. */
export function namedPositions(message: string) {
    const re = /\b(pose|postura|expresi[oó]n|gesto|expression|gesture|panel|figura|figure|viñeta)\s*(?:n[úu]mero|number|n[º°.]?)?\s*#?\s*(\d+)\b/giu
    return Array.from(message.matchAll(re), ([phrase, word, number]) => ({
        phrase,
        kind: /^(pose|postura)$/i.test(word) ? 'poses' as const
            : /^(expresi|gest|express)/i.test(word) ? 'expressions' as const : undefined,
        position: Number(number),
    }))
}
export function suggestionFromMessage(instruction: string): VisualSuggestion | undefined {
    if (!instruction.trim()) return
    const [first] = namedPositions(instruction)
    if (first?.kind) return { position: first.position, kind: first.kind, instruction }
    const kind = /\b(poses?|posturas?)\b/i.test(instruction) ? 'poses'
        : /\b(expresiones|expresi[oó]n|gestos?|expressions?)\b/i.test(instruction) ? 'expressions'
        : /\b(cuerpo (?:completo|entero)|full[ -]body|head to toe)\b/i.test(instruction) ? 'body'
        : /\b(retrato|portada|portrait|cover)\b/i.test(instruction) ? 'portrait' : undefined
    return kind ? { kind, instruction } : undefined
}
/** A card assistant suggestion is data, never an action. Ignore prose, other tools and malformed turns. */
export function readSuggestion(calls: unknown): VisualSuggestion | undefined {
    if (!Array.isArray(calls)) return
    for (const call of calls) {
        if (call?.type !== 'function' || !['mw_no_card_change', 'mw_patch_card', 'mw_replace_card'].includes(call?.function?.name)) continue
        const args = call?.function?.arguments
        try {
            const value = (typeof args === 'string' ? JSON.parse(args) : args)?.visual_suggestion
            if (!value || !VISUAL_KINDS.includes(value.kind) || typeof value.instruction !== 'string' || !value.instruction.trim()) continue
            if (value.position != null && (!Number.isSafeInteger(value.position) || value.position < 1
                || value.kind !== 'expressions' && value.kind !== 'poses')) continue
            return { kind: value.kind, instruction: value.instruction, ...(value.position && { position: value.position }) }
        } catch { /* A partial streamed tool call has no action. */ }
    }
}
export function figureNumberKey(kind: VisualKind) {
    return kind === 'poses' ? 'poseNumber' : kind === 'expressions' ? 'expressionNumber' : 'figureNumber'
}

export function markerName(index: number): string {
    let result = ''
    for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result
    return result
}
