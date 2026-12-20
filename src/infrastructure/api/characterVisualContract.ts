import { CELL_EPSILON, MAX_GRID_CELLS, STUDIO_OPERATIONS, VISUAL_KINDS, type VisualSuggestion, type CharacterVisual, type SceneReference, type VisualSelection, type SceneView,
    type VisualResource, type SheetCell, type ViewChoice, type VisualTemplate } from '@/shared/types/characterVisual.types'

// job_file.asset_id and tb_card.card_id. The client builds protected paths from ids only.
const ASSET_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,35}$/
const CARD_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

function revision(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

const asset = (v: unknown): v is string => typeof v === 'string' && ASSET_ID.test(v)
const positive = (v: unknown): v is number => revision(v) && v > 0

/** Both assistants use the same schema. A proposal cannot supply files or a budget. */
export function isVisualSuggestion(value: unknown): value is VisualSuggestion {
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || Object.keys(value).some(key => !['kind', 'instruction', 'position', 'operation'].includes(key))) return false
    const { kind, instruction, position, operation } = value as VisualSuggestion
    return VISUAL_KINDS.includes(kind) && typeof instruction === 'string' && !!instruction.trim()
        && (operation === undefined || STUDIO_OPERATIONS.includes(operation))
        && (position === undefined || positive(position) && position <= MAX_GRID_CELLS
            && (kind === 'expressions' || kind === 'poses') && operation !== 'create' && operation !== 'manage')
}
const relative = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1
const cell = (r: SheetCell) => r && relative(r.x) && relative(r.y) && relative(r.width) && relative(r.height)
    && r.width > 0 && r.height > 0 && r.x + r.width <= 1 + CELL_EPSILON && r.y + r.height <= 1 + CELL_EPSILON
const view = (r: SceneView) => r && asset(r.asset_id)
    && (r.reference_labels === undefined || Array.isArray(r.reference_labels) &&
        r.reference_labels.length === r.cells?.length && r.reference_labels.every(s => typeof s === 'string' && s.trim())) && VISUAL_KINDS.includes(r.kind) && typeof r.label === 'string'
    && (r.cells === undefined || Array.isArray(r.cells) && r.cells.every(cell))
const choice = (r: unknown): r is ViewChoice => !!r && asset((r as ViewChoice).asset_id) && positive((r as ViewChoice).position)
const identifier = (v: unknown): v is string => typeof v === 'string' && CARD_ID.test(v)
const resource = (r: VisualResource) => view(r) && (r.parent_asset_id === undefined || asset(r.parent_asset_id))
    && (r.template_id === undefined || identifier(r.template_id))
    && (r.expression_names === undefined || r.kind === 'expressions' && Array.isArray(r.expression_names)
        && (!r.cells?.length || r.expression_names.length === r.cells.length)
        && r.expression_names.every(name => typeof name === 'string' && name.trim()))
    && (r.markers === undefined || Array.isArray(r.markers) && r.markers.every(m => m && relative(m.x) && relative(m.y)
        && (m.intent === 'keep' || m.intent === 'change') && typeof m.note === 'string' && m.note.trim()
        && positive(m.position) && m.position <= (r.cells?.length ?? 0)))
const template = (t: VisualTemplate) => t && identifier(t.id) && VISUAL_KINDS.includes(t.kind)
    && typeof t.label === 'string' && typeof t.direction === 'string' && positive(t.columns) && positive(t.rows)

export function readCharacterVisual(value: unknown): CharacterVisual | null {
    if (!value || typeof value !== 'object') return null
    const { primary_asset_id, revision: version } = value as Record<string, unknown>
    if (!revision(version) || (primary_asset_id !== null &&
        (typeof primary_asset_id !== 'string' || !ASSET_ID.test(primary_asset_id)))) return null
    const { resources, templates, drafts } = value as CharacterVisual
    if (resources !== undefined && (!Array.isArray(resources) || !resources.every(resource)
        || new Set(resources.map(item => item.asset_id)).size !== resources.length
        || primary_asset_id && !resources.some(item => item.asset_id === primary_asset_id))) return null
    if (templates !== undefined && (!Array.isArray(templates) || !templates.every(template)
        || new Set(templates.map(item => item.id)).size !== templates.length)) return null
    if (drafts !== undefined) {
        if (!Array.isArray(drafts) || !drafts.every(resource)) return null
        const ids = new Set(drafts.map(image => image.asset_id))
        if (ids.size !== drafts.length || primary_asset_id && ids.has(primary_asset_id)
            || resources?.some(image => ids.has(image.asset_id))) return null
    }
    return { primary_asset_id, revision: version, ...(resources && { resources }), ...(templates && { templates }),
        ...(drafts && { drafts }) }
}

export function readSceneReferences(value: unknown): SceneReference[] | undefined {
    if (!Array.isArray(value)) return undefined
    const references: SceneReference[] = []
    const seen = new Set<string>()
    for (const row of value) {
        if (!row || typeof row !== 'object') return undefined
        const { card_id, name, role, asset_id } = row as Record<string, unknown>
        if (typeof card_id !== 'string' || !CARD_ID.test(card_id) || seen.has(card_id) ||
            typeof asset_id !== 'string' || !ASSET_ID.test(asset_id) || typeof name !== 'string' ||
            (role !== 'character' && role !== 'persona' && role !== 'codex')) return undefined
        const { views, pose, expression } = row as SceneReference
        if (views !== undefined && (!Array.isArray(views) || !views.every(view)
            || new Set(views.map(v => v.asset_id)).size !== views.length)) return undefined
        if ((pose !== undefined && !choice(pose)) || (expression !== undefined && !choice(expression))) return undefined
        seen.add(card_id)
        references.push({ card_id, name, role, asset_id, ...(views && { views }),
            ...(expression && { expression }), ...(pose && { pose }) })
    }
    return references
}

export function readVisualSelection(value: unknown): VisualSelection | undefined {
    if (!value || typeof value !== 'object') return undefined
    const { references, revision: version, automatic_references } = value as Record<string, unknown>
    const parsed = readSceneReferences(references)
    return revision(version) && parsed ? { revision: version, references: parsed,
        ...(typeof automatic_references === 'boolean' && { automatic_references }) } : undefined
}
