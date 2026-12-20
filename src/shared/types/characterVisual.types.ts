/** Private image choices. Kept outside of card bodies, drafts and assistant context. */
export const VISUAL_KINDS = ['portrait', 'body', 'expressions', 'poses', 'angles', 'outfits', 'scene', 'custom'] as const
export type VisualKind = typeof VISUAL_KINDS[number]
export const STUDIO_OPERATIONS = ['create', 'edit', 'regenerate', 'manage'] as const
export type StudioOperation = typeof STUDIO_OPERATIONS[number]
// Same DOM and canvas memory budget as the server's interactive sheet.
export const MAX_GRID_CELLS = 1024

// Shared with the API. JSON read/write and summing two normalized coordinates
// each have a rounding step, especially on custom sheets with uneven divisions.
export const CELL_EPSILON = 4 * Number.EPSILON

export interface SheetCell {
    x: number
    y: number
    width: number
    height: number
}

export interface SheetMarker {
    position: number
    x: number
    y: number
    intent: 'keep' | 'change'
    note: string
}

export interface VisualTemplate {
    id: string
    kind: VisualKind
    label: string
    direction: string
    columns: number
    rows: number
}

export interface SceneView {
    reference_labels?: string[]
    asset_id: string
    kind: VisualKind
    label: string
    cells?: SheetCell[]
}

export interface VisualResource extends SceneView {
    template_id?: string
    parent_asset_id?: string
    /** Private set instructions, never included in scene views. */
    expression_names?: string[]
    markers?: SheetMarker[]
}

export interface CharacterVisual {
    revision: number
    primary_asset_id: string | null
    resources?: VisualResource[]
    templates?: VisualTemplate[]
    /** Private client uploads awaiting the author's choice in Chara Studio. */
    drafts?: VisualResource[]
}

export interface VisualMediaChange {
    visual: Omit<CharacterVisual, 'revision'>
    image_url?: string | null
    expected_visual_revision: number
}

export interface ViewChoice {
    asset_id: string
    position: number
}
export interface SceneViews {
    expression?: ViewChoice
    pose?: ViewChoice
}

export interface SceneReference extends SceneViews {
    views?: SceneView[]
    card_id: string
    asset_id: string
    name: string
    role: 'character' | 'persona' | 'codex'
}

export interface VisualSelection {
    /** Live capability of this chat, independent of its pinned media revision. */
    automatic_references?: boolean
    revision: number
    references: SceneReference[]
}

/** Manual requests name a participant in this revision of the room. The server chooses the file. */
export interface SceneSubject extends SceneViews {
    variant_asset_id?: string
    card_id: string
    revision: number
}

/** In-memory handoff. Not part of a persisted conversation or narrative context. */
export interface StudioScene {
    selection: VisualSelection
    subjects: SceneSubject[]
    profileId: string
    profileVersion: number
    offeringRevision?: string
    maximum: number
}

export interface StudioInput {
    asset_id: string
    usage: 'identity' | 'expression' | 'pose' | 'style'
    position?: number
    cell?: SheetCell
}

export interface StudioCandidate {
    kind: VisualKind
    destination: 'candidate'
    template_id?: string
    source_asset_id?: string
    expected_visual_revision?: number
    position?: number
    cell?: SheetCell
    references?: StudioInput[]
}

export interface StudioRequest extends StudioCandidate {
    mode: 'edit' | 'create'
    columns: number
    rows: number
    markers?: SheetMarker[]
}

export interface VisualSuggestion {
    kind: VisualKind
    instruction: string
    position?: number
    operation?: StudioOperation
}

/** A prepared character is suggested by the server. The model cannot address a private file. */
export interface StudioProposal {
    ref: { kind: 'character' | 'persona'; id: string } | null
    suggestion: VisualSuggestion
}

export interface SceneProvenance {
    operation?: 'text_to_image' | 'reference_to_image'
    /** Null or missing on legacy jobs. An empty list means known text-only. */
    references_used?: SceneReference[] | null
}
