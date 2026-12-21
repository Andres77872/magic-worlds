import type { ImageChoice } from '@/features/imageProfiles/useImageGenerationProfile'
import type { TFunction } from 'i18next'
import type { RefObject } from 'react'
import { CELL_EPSILON, MAX_GRID_CELLS, type CharacterVisual, type SheetCell, type StudioInput, type StudioRequest, type VisualKind,
    type VisualResource, type VisualSuggestion, type VisualTemplate } from '@/shared/types/characterVisual.types'
import { ownedImageUrl } from '@/shared/imageAssets'
import { isVisualSuggestion } from '@/infrastructure/api/characterVisualContract'
import type { useCharacterVisual } from '@/features/creation/character/useCharacterVisual'

type CharacterMedia = ReturnType<typeof useCharacterVisual>
export type StudioApi = Pick<NonNullable<CharacterMedia['api']>,
    'listMcpOperations' | 'getMcpStudioPreview' | 'decideMcpOperation' | 'saveMcpStudioDraft' |
    'generateCardPortrait' | 'getImageJob' | 'getCreditReceipt' | 'waitForImageJob' | 'listImageJobs' | 'listWorkspaceMedia' |
    'uploadCardImage' | 'getCharacterChatMessages' | 'refreshCharacterChatImages' | 'generateChatMessageImage' | 'listChatMessageImages'>
export type VisualState = Omit<CharacterMedia, 'api'> & { api: StudioApi | null }
export type Library = Omit<CharacterVisual, 'revision'>
export type Ratio = '1:1' | '16:9' | '3:4'
export type Destination = 'link' | 'cover' | 'primary'
export type Template = Omit<VisualTemplate, 'id'> & { id?: string }

/** A whole Studio canvas, before any single-cell edit or manual choice. */
export const canvasRatio = (slot: Template): Ratio =>
    slot.columns > slot.rows || slot.kind === 'scene' ? '16:9' : '3:4'

export interface Identity {
    name: string
    race: string
    description: string
}
export interface StudioProps extends Identity {
    /** The assistant owns the surrounding dialog and the narrative editor. */
    assistant?: { onBusy: (busy: boolean) => void; scroll: RefObject<HTMLDivElement | null>; onDirty?: (dirty: boolean) => void }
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
export { MAX_GRID_CELLS }
/** The 4 × 2 facial study. Its white gaps can be read to tell the faces apart. */
export const readsFaces = (slot: Template) => slot.kind === 'expressions' && slot.columns === 4 && slot.rows === 2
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
function requestedTemplate(words: string): VisualKind | undefined {
    if (/\b(ilustra\w* (?:la |una )?escena|illustrate (?:the |a )?scene)\b/.test(words)) return 'scene'
    if (/\b(cuerpo (?:completo|entero)|full[ -]body|head to toe)\b/.test(words)) return 'body'
    if (/\b(poses|posturas)\b/.test(words)) return 'poses'
    if (/\b(expresiones|gestos|expressions|gestures)\b/.test(words)) return 'expressions'
    if (/\b(retrato|portada|portrait|cover)\b/.test(words)) return 'portrait'
    if (/\b(atuendos?|outfits?)\b/.test(words)) return 'outfits'
    if (/\b(angulos|angles)\b/.test(words)) return 'angles'
    if (/\b(pose|postura)\b/.test(words)) return 'poses'
    if (/\b(expresion|gesto|expression|gesture)\b/.test(words)) return 'expressions'
    if (/\b(chara studio|lamina|image|imagen|ilustracion|illustration)\b/.test(words)) return 'portrait'
}

export function suggestionFromMessage(instruction: string): VisualSuggestion | undefined {
    if (!instruction.trim()) return
    const [first] = namedPositions(instruction)
    if (first?.kind) return { position: first.position, kind: first.kind, instruction }
    const words = instruction.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    const manage = /\b(referencia (?:del |de |para (?:el |los )?)?chats?|chat reference|historial de imagenes|image history|cambiar? (?:de |la )?lamina|switch sheet)\b/.test(words)
        || /\b(usar?|set|use)\b/.test(words) && /\b(portada|cover|usar? en chats|use in chats)\b/.test(words)
        || /\b(organiza\w*|ordena\w*|recupera\w*|restaura\w*|organize|restore|recover)\b/.test(words)
            && /\b(imagenes|retratos?|laminas?|images?|portraits?|sheets?)\b/.test(words)
    const repeat = /\b(regener\w*|rehaz|redraw|redo|repite|vuelve a generar)\b/.test(words)
    // Weak words such as "expression" or "poses" also occur in narrative
    // requests. Never steer a greeting or backstory to Studio on those alone.
    const explicit = /\b(chara studio|retrato|portada|portrait|lamina|images?|imagen|ilustracion|illustration|dibuja\w*|draw)\b/.test(words)
    if (!explicit && !manage && /\b(saludo|historia|trasfondo|dialogo|texto|greeting|story|backstory|dialogue|text)\b/.test(words)) return
    const kind = requestedTemplate(words) ?? (repeat && /\b(los|all) (?:8|ocho|eight)\b/.test(words)
        ? 'expressions' : manage ? 'portrait' : undefined)
    if (!kind) return
    const operation = manage ? 'manage' : repeat ? 'regenerate'
        : /\b(edita\w*|cambia\w*|modifica\w*|retoca\w*|edit|change|modify|retouch)\b/.test(words) ? 'edit'
        : /\b(crea\w*|genera\w*|dibuja\w*|nuev[ao]|draw|new|make)\b/.test(words) ? 'create' : undefined
    return { kind, instruction, ...(operation && { operation }) }
}

/** Explicit composer entry. Unrecognized text stays editable, without a model call. */
export function studioIdea(text: string): VisualSuggestion {
    return suggestionFromMessage(text) ?? { kind: 'portrait', instruction: text.trim() }
}

/** The shared card release also serves older Worlds installations. It supplies
 * the template and art direction. Only the author's own request can fill a
 * missing action. Never infer one from the assistant's prose. */
export function completeStudioIdea(idea: VisualSuggestion | undefined, question?: string) {
    if (!idea || idea.operation || idea.position != null || !question) return idea
    const request = suggestionFromMessage(question)
    if (!request || request.kind !== idea.kind) return idea
    if (request.position != null) return { ...idea, position: request.position }
    return request.operation ? { ...idea, operation: request.operation } : idea
}

/** A card assistant suggestion is data, never an action. Ignore prose, other tools and malformed turns. */
export function readSuggestion(calls: unknown): VisualSuggestion | undefined {
    if (!Array.isArray(calls)) return
    for (const call of calls) {
        if (call?.type !== 'function' || !['mw_no_card_change', 'mw_patch_card', 'mw_replace_card'].includes(call?.function?.name)) continue
        const args = call?.function?.arguments
        try {
            const value = (typeof args === 'string' ? JSON.parse(args) : args)?.visual_suggestion
            if (isVisualSuggestion(value)) return value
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
