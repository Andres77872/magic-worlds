import { i18n } from '@/app/i18n'

export const DEFAULT_WORLD_PLACE_TYPE = 'world'
export const CUSTOM_WORLD_PLACE_TYPE = '__custom__'

/** The kinds of place a list offers. A card stores the value; the screen shows its name (`worldPlaceTypeLabel`). */
const WORLD_PLACE_TYPES = [
    'world', 'place', 'continent', 'country', 'region', 'city', 'settlement', 'landmark', 'plane',
] as const

const isListed = (value: string) => (WORLD_PLACE_TYPES as readonly string[]).includes(value)

export interface WorldCategory {
    name: string
    description?: string
    attributes?: Array<Record<string, string>>
}

interface WorldPlaceTypeSource {
    category?: WorldCategory[] | null
}

/** Read the stored Setting / Place type category attribute. */
export function readWorldPlaceType(card?: WorldPlaceTypeSource | null): string {
    const setting = card?.category?.find((group) => group.name?.trim().toLowerCase() === 'setting')
    for (const attributes of setting?.attributes ?? []) {
        const match = Object.entries(attributes).find(([key]) => key.trim().toLowerCase() === 'place type')
        if (typeof match?.[1] === 'string' && match[1].trim()) return match[1].trim()
    }
    return DEFAULT_WORLD_PLACE_TYPE
}

/** Persist place scale in the stored Setting / Place type category field. */
export function withWorldPlaceType(
    category: WorldCategory[] | undefined,
    placeType: string,
    description = 'The kind of place this setting describes.',
): WorldCategory[] {
    const value = placeType.trim() || DEFAULT_WORLD_PLACE_TYPE
    const groups = (category ?? []).map((group) => ({
        ...group,
        attributes: group.attributes?.map((attributes) => ({ ...attributes })),
    }))
    const index = groups.findIndex((group) => group.name?.trim().toLowerCase() === 'setting')
    const setting = index >= 0 ? groups[index] : { name: 'Setting', description, attributes: [] }
    const attributes = setting.attributes ?? []
    let replaced = false
    const nextAttributes = attributes.map((row) => {
        const key = Object.keys(row).find((candidate) => candidate.trim().toLowerCase() === 'place type')
        if (!key) return row
        replaced = true
        return { ...row, [key]: value }
    })
    if (!replaced) nextAttributes.unshift({ 'Place type': value })
    const nextSetting = { ...setting, description: setting.description || description, attributes: nextAttributes }
    if (index >= 0) groups[index] = nextSetting
    else groups.unshift(nextSetting)
    return groups
}

export function worldPlaceTypeOptionValue(placeType: string): string {
    const normalized = placeType.trim().toLowerCase()
    return isListed(normalized) ? normalized : CUSTOM_WORLD_PLACE_TYPE
}

/** The name of a kind of place in the interface language. A kind the author wrote is shown as written. */
export function worldPlaceTypeLabel(placeType: string): string {
    const normalized = placeType.trim().toLowerCase()
    return isListed(normalized) ? i18n.t(`creation.world.options.placeTypeName.${normalized}`) : placeType.trim()
}

/** The kinds of place to choose from, named in the interface language. */
export function worldPlaceTypeOptions(): { value: string; label: string }[] {
    return WORLD_PLACE_TYPES.map((value) => ({ value, label: worldPlaceTypeLabel(value) }))
}
