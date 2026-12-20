import { describe, expect, it } from 'vitest'
import { faceLayout } from './faceLayout'

function sheet() {
    const width = 160, height = 80
    const data = new Uint8ClampedArray(width * height * 4).fill(255)
    const ink = (x: number, y: number, w: number, h: number) => {
        for (let r = y; r < y + h; r++) {
            for (let c = x; c < x + w; c++) data[(r * width + c) * 4] = 30
        }
    }
    // Two rows with different spacing. A fixed cut at x=40 would
    // intersect the first face in the top row and the sixth below it.
    for (const [x, w] of [[3, 39], [46, 30], [85, 30], [124, 31]]) ink(x, 4, w, 30)
    for (const [x, w] of [[2, 29], [36, 38], [83, 32], [122, 32]]) ink(x, 42, w, 34)
    return { image: { width, height, data }, ink }
}

describe('Reviewing face positions on a white sheet', () => {
    it('fits the two rows independently with adjoining, normalized frames in reading order', () => {
        const { image } = sheet()
        const layout = faceLayout(image)!
        expect(layout.tightPairs).toEqual([])
        expect(layout.cells).toHaveLength(8)
        expect(layout.cells[0]).toMatchObject({ x: 0, y: 0, width: 44 / 160, height: 38 / 80 })
        expect(layout.cells[5].x).toBe(34 / 160)
        expect(layout.cells[5].y).toBe(38 / 80)
        for (const [i, cell] of layout.cells.entries()) {
            expect(cell.x + cell.width).toBeCloseTo(i % 4 === 3 ? 1 : layout.cells[i + 1].x)
            expect(cell.y + cell.height).toBeCloseTo(i >= 4 ? 1 : layout.cells[i + 4].y)
        }
    })

    it('flags the relevant adjacent expressions when an ear extends across a narrow margin', () => {
        const { image, ink } = sheet()
        ink(115, 13, 11, 1)
        ink(74, 58, 10, 1)
        expect(faceLayout(image)?.tightPairs).toEqual(['3–4', '6–7'])
    })

    it('keeps the manual grid for blank frames, dark backgrounds and overlapping subjects', () => {
        const { image, ink } = sheet()
        ink(26, 4, 32, 30)
        expect(faceLayout(image)).toBeUndefined()
        image.data.fill(255)
        expect(faceLayout(image)).toBeUndefined()
        ink(0, 0, image.width, image.height)
        expect(faceLayout(image)).toBeUndefined()
    })
})
