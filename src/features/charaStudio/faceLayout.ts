import type { SheetCell } from '@/shared'

/** Look for a white band in the outer quarter of each adjacent cell.
 * A pointy ear can project across the hair of the next head at a different
 * height. Flag that boundary for review instead of promising a clean cut. */
function cuts(ink: Uint32Array, count: number, rowHeight = 0) {
    const span = ink.length / count
    const edges = [0]
    const tight: number[] = []
    for (let i = 1; i < count; i++) {
        const middle = span * i
        const first = Math.ceil(middle - span / 4)
        const end = Math.floor(middle + span / 4)
        let best: number | undefined
        for (let x = first; x < end;) {
            if (ink[x]) { x++; continue }
            const start = x
            while (x < end && !ink[x]) x++
            // An isolated white pixel can be a JPEG artifact, not a margin.
            if (x - start < 2) continue
            const center = Math.round((start + x) / 2)
            if (best === undefined || Math.abs(center - middle) < Math.abs(best - middle)) best = center
        }
        if (best === undefined) {
            if (!rowHeight || first >= end) return
            let least = first
            for (let x = first + 1; x < end; x++) {
                if (ink[x] < ink[least]) least = x
            }
            // A column with more than 6% foreground is too uncertain even
            // for a suggested boundary. Keep the editable regular grid.
            if (ink[least] > rowHeight * 0.06) return
            best = least
            tight.push(i)
        }
        edges.push(best)
    }
    edges.push(ink.length)
    return { edges, tight }
}

export interface FaceLayout {
    cells: SheetCell[]
    tightPairs: string[]
}

/** Suggest the 4 × 2 layout on a white facial study. Rows may have different
 * column boundaries, for example when the ears extend on a surprised face.
 * Return no suggestion for blank, colored or ambiguous sheets. */
export function faceLayout({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>): FaceLayout | undefined {
    const rows = new Uint32Array(height)
    const foreground = (x: number, y: number) => {
        const i = (y * width + x) * 4
        // Allow JPEG noise on nearly white paper and ignore transparent pixels.
        return data[i + 3] > 32 && Math.min(data[i], data[i + 1], data[i + 2]) < 232
    }
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (foreground(x, y)) { rows[y] = 1; break }
        }
    }
    const horizontal = cuts(rows, 2)?.edges
    if (!horizontal) return
    const cells: SheetCell[] = []
    const tightPairs: string[] = []
    for (const row of [0, 1]) {
        const columns = new Uint32Array(width)
        for (let x = 0; x < width; x++) {
            for (let y = horizontal[row]; y < horizontal[row + 1]; y++) {
                if (foreground(x, y)) columns[x]++
            }
        }
        const boundary = cuts(columns, 4, horizontal[row + 1] - horizontal[row])
        if (!boundary) return
        const vertical = boundary.edges
        for (const index of boundary.tight) {
            const n = row * 4 + index
            tightPairs.push(`${n}–${n + 1}`)
        }
        for (let col = 0; col < 4; col++) {
            // Require a subject in every cell before offering the layout.
            const occupied = columns.subarray(vertical[col], vertical[col + 1]).reduce((a, b) => a + Number(b > 0), 0)
            if (occupied < (vertical[col + 1] - vertical[col]) / 2) return
            const x = vertical[col] / width, y = horizontal[row] / height
            cells.push({ x, y, width: vertical[col + 1] / width - x, height: horizontal[row + 1] / height - y })
        }
    }
    return { cells, tightPairs }
}

function inspect(image: CanvasImageSource, width: number, height: number) {
    // Bound the temporary RGBA readback to 16 MiB. The studio always displays
    // the original and still requires a manual review before saving the grid.
    const maxPixels = 16 * 1024 * 1024 / 4
    const scale = Math.min(1, Math.sqrt(maxPixels / (width * height)))
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(width * scale)
    canvas.height = Math.floor(height * scale)
    try {
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
        return faceLayout(ctx.getImageData(0, 0, canvas.width, canvas.height))
    } catch {
        // Browsers can disallow local pixel access. Keep the editable equal grid.
        return
    } finally {
        canvas.width = canvas.height = 0
    }
}

export function inspectFaceSheet(image: HTMLImageElement) {
    return inspect(image, image.naturalWidth, image.naturalHeight)
}

/** Tell a finished facial study from a single portrait before a dropped file is opened.
 * No answer means a portrait, and the author can still open the file as a sheet. */
export async function inspectFaceFile(file: Blob) {
    if (typeof createImageBitmap !== 'function') return
    try {
        const bitmap = await createImageBitmap(file)
        try {
            return inspect(bitmap, bitmap.width, bitmap.height)
        } finally {
            bitmap.close()
        }
    } catch {
        return
    }
}
