/**
 * Item templates — starting shapes offered on the create entry. Templates
 * activate guided fields and install ghost examples; values start empty.
 */
import { Backpack, Fingerprint, FlaskConical, KeyRound, Sparkles } from 'lucide-react'
import type { CardTemplate } from '../common/engine'

export const ITEM_TEMPLATES: CardTemplate[] = [
    {
        id: 'artifact',
        name: 'The Artifact',
        nameKey: 'creation.item.templates.artifact.name',
        tagline: 'Power with a hook in it.',
        taglineKey: 'creation.item.templates.artifact.tagline',
        icon: Sparkles,
        fieldIds: [
            'use.how',
            'use.activation',
            'use.cost',
            'whereabouts.owner',
            'whereabouts.condition',
            'story.truth',
            'story.reveal',
            'story.seekers',
        ],
        examplesKey: 'creatorAids.templates.item.artifact',
        cardFields: ['type', 'rarity', 'description', 'effects', 'requirements', 'limitations', 'origin'],
    },
    {
        id: 'key',
        name: 'The Key',
        nameKey: 'creation.item.templates.key.name',
        tagline: 'It opens one thing, somewhere.',
        taglineKey: 'creation.item.templates.key.tagline',
        icon: KeyRound,
        fieldIds: ['use.how', 'use.activation', 'use.cost', 'whereabouts.location', 'whereabouts.condition', 'story.seekers'],
        examplesKey: 'creatorAids.templates.item.key',
        cardFields: ['type', 'description', 'effects', 'limitations'],
    },
    {
        id: 'clue',
        name: 'The Clue',
        nameKey: 'creation.item.templates.clue.name',
        tagline: 'It knows something; make them earn it.',
        taglineKey: 'creation.item.templates.clue.tagline',
        icon: Fingerprint,
        fieldIds: ['whereabouts.location', 'whereabouts.condition', 'story.truth', 'story.reveal'],
        examplesKey: 'creatorAids.templates.item.clue',
        cardFields: ['type', 'description', 'effects', 'limitations'],
    },
    {
        id: 'equipment',
        name: 'Trusty Equipment',
        nameKey: 'creation.item.templates.equipment.name',
        tagline: 'Worn, reliable, full of stories.',
        taglineKey: 'creation.item.templates.equipment.tagline',
        icon: Backpack,
        fieldIds: ['whereabouts.owner', 'whereabouts.condition'],
        examplesKey: 'creatorAids.templates.item.equipment',
        cardFields: ['type', 'rarity', 'description', 'effects', 'limitations', 'value'],
    },
    {
        id: 'consumable',
        name: 'The Consumable',
        nameKey: 'creation.item.templates.consumable.name',
        tagline: 'One use; make it count.',
        taglineKey: 'creation.item.templates.consumable.tagline',
        icon: FlaskConical,
        fieldIds: ['use.cost', 'whereabouts.condition'],
        examplesKey: 'creatorAids.templates.item.consumable',
        cardFields: ['type', 'description', 'effects', 'requirements', 'limitations'],
    },
]
