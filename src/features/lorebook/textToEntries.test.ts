import { describe, expect, it } from 'vitest'
import { entriesFromText } from './textToEntries'

describe('entriesFromText', () => {
    it('makes one entry per heading, with everything up to the next heading as its text', () => {
        const text = [
            '# The Glass Market',
            'A night bazaar under the Aurelian Bridge.',
            '',
            'Its stalls close at dawn.',
            '',
            '## Captain Mara',
            'She runs the harbor guard.',
        ].join('\n')

        expect(entriesFromText(text)).toEqual({
            headings: true,
            items: [
                {
                    title: 'The Glass Market',
                    content: 'A night bazaar under the Aurelian Bridge.\n\nIts stalls close at dawn.',
                    keys: ['Glass Market', 'Market'],
                },
                { title: 'Captain Mara', content: 'She runs the harbor guard.', keys: ['Captain Mara', 'Mara'] },
            ],
        })
    })

    it('offers the text before the first heading as paragraphs without a title', () => {
        const { items } = entriesFromText('Notes for the campaign.\n\nKeep the tone dark.\n# Aldea\nA hill town.')

        expect(items.map(({ title, content }) => ({ title, content }))).toEqual([
            { title: '', content: 'Notes for the campaign.' },
            { title: '', content: 'Keep the tone dark.' },
            { title: 'Aldea', content: 'A hill town.' },
        ])
        expect(items[0].keys).toEqual([])
    })

    it('splits a text without headings into paragraphs and says it had none', () => {
        const result = entriesFromText('First paragraph,\nstill the first.\n\n\nSecond paragraph.\r\n\r\nThird.')

        expect(result.headings).toBe(false)
        expect(result.items.map((item) => item.content)).toEqual(['First paragraph,\nstill the first.', 'Second paragraph.', 'Third.'])
    })

    it('keeps a heading without text, and reads closing marks and emphasis as formatting', () => {
        const { items } = entriesFromText('# **Bestiary** #\n## The Grey Wolf ##\nHunts in packs.')

        expect(items).toEqual([
            { title: 'Bestiary', content: '', keys: ['Bestiary'] },
            { title: 'The Grey Wolf', content: 'Hunts in packs.', keys: ['Grey Wolf', 'Wolf'] },
        ])
    })

    it('keeps every line of a long text, its indentation and its lists', () => {
        const body = Array.from({ length: 400 }, (_, index) => `- clue ${index}`).join('\n')
        const { items } = entriesFromText(`# Clues\n${body}\n    indented line`)

        expect(items).toHaveLength(1)
        expect(items[0].content).toBe(`${body}\n    indented line`)
    })

    it('does not read a hash without a space, or one indented as code, as a heading', () => {
        const { items, headings } = entriesFromText('#hashtag stays text\n\n    # indented code')

        expect(headings).toBe(false)
        expect(items.map((item) => item.content)).toEqual(['#hashtag stays text', '    # indented code'])
    })

    it('finds nothing in a blank text', () => {
        expect(entriesFromText('  \n\n ')).toEqual({ items: [], headings: false })
    })
})
