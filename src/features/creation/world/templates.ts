/**
 * World templates — starting shapes offered on the create entry. Templates
 * activate guided fields and install ghost examples; values start empty.
 * `placeType`/genre ghosts are structural suggestions the creator applies.
 */
import { Castle, Ghost, Landmark, Rocket } from 'lucide-react'
import type { CardTemplate } from '../common/engine'

/** Place-type the template frames scenes at — applied on pick (still editable). */
export const WORLD_TEMPLATE_PLACE_TYPE: Record<string, string> = {
    'fantasy-realm': 'world',
    'city-of-intrigue': 'city',
    'haunted-place': 'landmark',
    'frontier-colony': 'settlement',
}

export const WORLD_TEMPLATES: CardTemplate[] = [
    {
        id: 'fantasy-realm',
        name: 'Fantasy Realm',
        nameKey: 'creation.world.templates.fantasyRealm.name',
        tagline: 'Old magic, older pacts, a kingdom holding its breath.',
        taglineKey: 'creation.world.templates.fantasyRealm.tagline',
        icon: Castle,
        fieldIds: [
            'sensory.sights',
            'sensory.sounds',
            'factions.ruling',
            'factions.rival',
            'conflict.active',
            'scenes.todo',
            'scenes.landmarks',
        ],
        examplesKey: 'creatorAids.templates.world.fantasyRealm',
        cardFields: ['type', 'description'],
    },
    {
        id: 'city-of-intrigue',
        name: 'City of Intrigue',
        nameKey: 'creation.world.templates.cityOfIntrigue.name',
        tagline: 'Marble above, knives below.',
        taglineKey: 'creation.world.templates.cityOfIntrigue.tagline',
        icon: Landmark,
        fieldIds: [
            'sensory.smells',
            'factions.ruling',
            'factions.rival',
            'factions.wildcard',
            'conflict.active',
            'secrets.truth',
            'secrets.reveal',
            'scenes.todo',
        ],
        examplesKey: 'creatorAids.templates.world.cityOfIntrigue',
        cardFields: ['type', 'description'],
    },
    {
        id: 'haunted-place',
        name: 'The Haunted Place',
        nameKey: 'creation.world.templates.hauntedPlace.name',
        tagline: 'Somewhere that remembers being loved.',
        taglineKey: 'creation.world.templates.hauntedPlace.tagline',
        icon: Ghost,
        fieldIds: [
            'sensory.sights',
            'sensory.sounds',
            'sensory.smells',
            'sensory.weather',
            'secrets.truth',
            'secrets.who',
            'secrets.reveal',
            'scenes.dangers',
            'conflict.changing',
        ],
        examplesKey: 'creatorAids.templates.world.hauntedPlace',
        cardFields: ['type', 'description'],
    },
    {
        id: 'frontier-colony',
        name: 'Frontier Colony',
        nameKey: 'creation.world.templates.frontierColony.name',
        tagline: 'Thin air, thinner promises, a new world underneath.',
        taglineKey: 'creation.world.templates.frontierColony.tagline',
        icon: Rocket,
        fieldIds: [
            'sensory.sights',
            'sensory.sounds',
            'factions.ruling',
            'factions.rival',
            'conflict.scarcity',
            'conflict.active',
            'scenes.todo',
        ],
        examplesKey: 'creatorAids.templates.world.frontierColony',
        cardFields: ['type', 'description'],
    },
]
