import { afterEach, describe, expect, it } from 'vitest'
import { i18n } from '@/app/i18n'
import { readWorldPlaceType, withWorldPlaceType, worldPlaceTypeLabel, worldPlaceTypeOptions } from './worldPlaceTypes'

describe('world place type category contract', () => {
    it('reads place scale only from the stored Setting category', () => {
        expect(readWorldPlaceType({
            category: [{ name: 'Setting', attributes: [{ 'Place type': 'city' }] }],
        })).toBe('city')
        expect(readWorldPlaceType({ category: [] })).toBe('world')
    })

    it('upserts the stored attribute without discarding other category data', () => {
        const result = withWorldPlaceType([
            { name: 'Setting', description: 'Scale and genre.', attributes: [{ Climate: 'dry' }, { 'Place type': 'region' }] },
            { name: 'Secrets', attributes: [{ Truth: 'buried' }] },
        ], 'city')

        expect(readWorldPlaceType({ category: result })).toBe('city')
        expect(result[0].attributes).toContainEqual({ Climate: 'dry' })
        expect(result[1].attributes).toContainEqual({ Truth: 'buried' })
    })
})

describe('names of the kinds of place', () => {
    afterEach(async () => { await i18n.changeLanguage('en') })

    it('are in the interface language, over the value the card stores', async () => {
        expect(worldPlaceTypeLabel('city')).toBe('City')
        await i18n.changeLanguage('es')
        expect(worldPlaceTypeLabel('city')).toBe('Ciudad')
        expect(worldPlaceTypeOptions().find(({ value }) => value === 'world')?.label).toBe('Mundo')
    })

    it('leave a kind the author wrote as they wrote it', () => {
        expect(worldPlaceTypeLabel(' Floating Market ')).toBe('Floating Market')
    })
})
