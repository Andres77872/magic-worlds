/**
 * The lists a card field suggests (race, genre, tone…). These fields are free
 * text and the card keeps the author's words, so an option is written with its
 * name in the interface language, as if the author had typed it. Nothing else
 * rewrites the field: what a card already says stays as it is.
 *
 * The English names are what these lists wrote before they were translated and
 * what a card written elsewhere may bring. Each option knows its own as an alias,
 * so a card that says "Human" finds "Humano" in the list, shown as chosen.
 */
import type { TFunction } from 'i18next'
import type { SuggestOption } from '@/ui/primitives'

/**
 * The options of one list, in the order of `ids`. In the locale files `list` holds
 * what each option means and `<list>Name` holds what it is called.
 */
export function fieldSuggestions(t: TFunction, list: string, ids: readonly string[]): SuggestOption[] {
    return ids.map((id) => {
        const nameKey = `${list}Name.${id}`
        const name = t(nameKey)
        // English is the bundled language, so its names are at hand in every other one.
        return { value: name, label: name, description: t(`${list}.${id}`), aliases: [t(nameKey, { lng: 'en' })] }
    })
}
