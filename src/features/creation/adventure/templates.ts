/**
 * Adventure templates — starting shapes offered on the create entry. Every
 * adventure is a promise about the first hour of play; templates activate the
 * guided fields that make that promise and install ghost examples.
 */
import { Coffee, MoonStar, Search, Sword } from 'lucide-react'
import type { CardTemplate } from '../common/engine'

export const ADVENTURE_TEMPLATES: CardTemplate[] = [
    {
        id: 'heroic-quest',
        name: 'Heroic Quest',
        nameKey: 'creation.adventure.templates.heroicQuest.name',
        tagline: 'A relic lost, a road dark, a deadline of moons.',
        taglineKey: 'creation.adventure.templates.heroicQuest.tagline',
        icon: Sword,
        fieldIds: [
            'opening.scene',
            'opening.incident',
            'stakes.what',
            'stakes.clock',
            'stakes.fail',
            'opposition.antagonist',
            'opposition.goal',
            'scenes.beats',
            'direction.tone',
        ],
        examplesKey: 'creatorAids.templates.adventure.heroicQuest',
        cardFields: ['description'],
    },
    {
        id: 'investigation',
        name: 'The Investigation',
        nameKey: 'creation.adventure.templates.investigation.name',
        tagline: 'A locked door, a dead man, one wrong star.',
        taglineKey: 'creation.adventure.templates.investigation.tagline',
        icon: Search,
        fieldIds: [
            'opening.scene',
            'opening.incident',
            'opening.choice',
            'stakes.what',
            'stakes.clock',
            'stakes.fail',
            'opposition.antagonist',
            'opposition.move',
            'scenes.beats',
            'direction.tone',
        ],
        examplesKey: 'creatorAids.templates.adventure.investigation',
        cardFields: ['description'],
    },
    {
        id: 'long-night',
        name: 'The Long Night',
        nameKey: 'creation.adventure.templates.longNight.name',
        tagline: 'Eleven travelers, one storm, something knocking.',
        taglineKey: 'creation.adventure.templates.longNight.tagline',
        icon: MoonStar,
        fieldIds: [
            'opening.scene',
            'stakes.what',
            'stakes.clock',
            'stakes.fail',
            'opposition.antagonist',
            'opposition.move',
            'scenes.places',
            'direction.tone',
            'direction.pacing',
            'direction.agency',
        ],
        examplesKey: 'creatorAids.templates.adventure.longNight',
        cardFields: ['description'],
    },
    {
        id: 'quiet-days',
        name: 'Quiet Days',
        nameKey: 'creation.adventure.templates.quietDays.name',
        tagline: 'Small stakes that feel enormous.',
        taglineKey: 'creation.adventure.templates.quietDays.tagline',
        icon: Coffee,
        fieldIds: [
            'opening.scene',
            'stakes.what',
            'stakes.clock',
            'scenes.beats',
            'direction.tone',
            'direction.pacing',
            'direction.agency',
        ],
        examplesKey: 'creatorAids.templates.adventure.quietDays',
        cardFields: ['description'],
    },
]
