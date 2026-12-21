import { describe, expect, it } from 'vitest'
import { suggestKeysFromTitle } from './keySuggestions'

describe('suggestKeysFromTitle', () => {
    it('offers the title without its article and its last distinctive word', () => {
        expect(suggestKeysFromTitle('The Kingdom of Aldea')).toEqual(['Kingdom of Aldea', 'Aldea'])
        expect(suggestKeysFromTitle('El Mercado de Cristal')).toEqual(['Mercado de Cristal', 'Cristal'])
    })

    it('offers a one-word title once', () => {
        expect(suggestKeysFromTitle('  Moonwell ')).toEqual(['Moonwell'])
    })

    it('leaves out what the entry already has, whatever its capitals', () => {
        expect(suggestKeysFromTitle('Glass Market', ['glass market'])).toEqual(['Market'])
        expect(suggestKeysFromTitle('Glass Market', ['GLASS MARKET', 'market'])).toEqual([])
    })

    it('never offers a keyword too short to be useful', () => {
        expect(suggestKeysFromTitle('Ox')).toEqual([])
        expect(suggestKeysFromTitle('')).toEqual([])
        // The last word is skipped when it is filler or too short; the one before it is offered.
        expect(suggestKeysFromTitle('Tower of Xi')).toEqual(['Tower of Xi', 'Tower'])
    })

    it('ignores the punctuation around a word', () => {
        expect(suggestKeysFromTitle('The “Silent” Order!')).toEqual(['Silent Order', 'Order'])
    })
})
