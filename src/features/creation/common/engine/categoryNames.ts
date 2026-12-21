/**
 * Category names. A card saves its categories by name, without regard to case,
 * so two categories with one name are saved as one. A category of the author's
 * own therefore cannot take a name another category already saves under.
 */
import type { AttributeCategory } from '@/ui/components/common/AttributeList'
import type { CardFieldDefinition, GuidedSectionDefinition } from './types'

const nameKey = (name: string) => name.trim().toLowerCase()

/**
 * The names the creator's built-in categories save under, each with the title
 * the author sees for it: the guided groups and the default categories.
 */
export function savedNameOwners(
    fields: CardFieldDefinition[],
    sections: GuidedSectionDefinition[],
    defaults: AttributeCategory[],
    defaultsTitle: string,
): Map<string, string> {
    const owners = new Map<string, string>()
    for (const category of defaults) owners.set(nameKey(category.name), defaultsTitle)
    for (const field of fields) {
        const section = sections.find((candidate) => candidate.fieldIds.includes(field.id))
        const key = nameKey(field.binding.group)
        if (!owners.has(key)) owners.set(key, section?.title ?? field.binding.group)
    }
    return owners
}

export interface CategoryNameClash {
    /** The built-in category that saves under the name. Absent when another of the author's categories has it. */
    owner?: string
}

/** What a category name would be saved together with, if anything. */
export function categoryNameClash(
    name: string,
    owners: ReadonlyMap<string, string>,
    customCategories: AttributeCategory[],
    exceptId?: string,
): CategoryNameClash | null {
    const key = nameKey(name)
    if (!key) return null
    const owner = owners.get(key)
    if (owner) return { owner }
    return customCategories.some((category) => category.id !== exceptId && nameKey(category.name) === key) ? {} : null
}
