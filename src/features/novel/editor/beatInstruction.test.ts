import { expect, it } from 'vitest'
import { i18n } from '@/app/i18n'
import { BEAT_LENGTHS } from '@/shared/storyDocument'
import { beatInstruction, reusedInstruction } from './beatInstruction'

const en = i18n.getFixedT('en')
const es = i18n.getFixedT('es')
// Verified via the ticket live scene and its full Generation history entry.
const prompt = 'Mara cubre la linterna. Alguien contesta desde la orilla.'
it('sends the length once while preserving the visible instruction across languages', () => {
    expect(beatInstruction('', 'medium', en)).toBe('Write two or three paragraphs.')
    expect(beatInstruction('', 'long', en)).toBe('Write a full scene.')
    expect(beatInstruction(prompt, 'short', en)).toBe(prompt + '\n\nWrite one paragraph.')
    for (const length of BEAT_LENGTHS) {
        expect(reusedInstruction(beatInstruction(prompt, length, en), es)).toBe(prompt)
        expect(reusedInstruction(beatInstruction(prompt, length, es), en)).toBe(prompt)
    }
})
it('recognizes the length sentence on older saved directions without removing ordinary words', () => {
    expect(reusedInstruction('Continua\n\nWrite two or three paragraphs.', es)).toBe('Continua')
    expect(reusedInstruction(prompt + '\n\nWrite about one paragraph.', en)).toBe(prompt)
    expect(reusedInstruction(prompt + '\n\nWrite a full scene.', es)).toBe(prompt)
    expect(reusedInstruction(prompt, es)).toBe(prompt)
})
