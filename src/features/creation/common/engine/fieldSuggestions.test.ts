import { describe, expect, it } from 'vitest'
import { i18n } from '@/app/i18n'
import { SUPPORTED_LANGUAGE_OPTIONS } from '@/app/i18n/languages'
import type { TFunction } from 'i18next'
import type { SuggestOption } from '@/ui/primitives'
import { getAdventureFields } from '../../adventure/fields'
import { getCharacterFields, getRaceOptions } from '../../character/fields'
import { getItemFields, getItemRarityOptions, getItemTypeOptions } from '../../item/fields'
import { getGenreOptions, getWorldFields } from '../../world/fields'

/** Every list the creators suggest, by the field that shows it. */
function lists(t: TFunction): [field: string, options: readonly SuggestOption[]][] {
    const guided = [...getCharacterFields('character', t), ...getWorldFields(t), ...getItemFields(t), ...getAdventureFields(t)]
    return [
        ['race', getRaceOptions(t)],
        ['genre', getGenreOptions(t)],
        ['item type', getItemTypeOptions(t)],
        ['item rarity', getItemRarityOptions(t)],
        ...guided.flatMap((field): [string, readonly SuggestOption[]][] => (field.options ? [[field.id, field.options]] : [])),
    ]
}

const LANGUAGES = SUPPORTED_LANGUAGE_OPTIONS.map((language) => language.code)

describe.each(LANGUAGES)('the lists of the card creators in %s', (language) => {
    it.each(lists(i18n.getFixedT(language)))('name and explain every option of %s', (_field, options) => {
        expect(options.length).toBeGreaterThan(0)
        for (const option of options) {
            // A text that is missing shows its own key on the page.
            for (const text of [option.label, option.description]) expect(text).toMatch(/^(?!creation\.).+/)
            // The card gets the name the author read.
            expect(option.value).toBe(option.label)
        }
        expect(new Set(options.map((option) => option.value)).size).toBe(options.length)
    })
})

it('a card written in English finds its option in the lists of every language', () => {
    const english = lists(i18n.getFixedT('en'))
    for (const language of LANGUAGES) {
        lists(i18n.getFixedT(language)).forEach(([, options], list) => {
            expect(options.map((option) => option.aliases)).toEqual(english[list][1].map((option) => [option.value]))
        })
    }
})
