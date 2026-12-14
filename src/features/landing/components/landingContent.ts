/** Stable example IDs and actions. Display text is localized at render time. */
import type { TFunction } from 'i18next'
import type { LucideIcon } from 'lucide-react'
import { BookOpenText, Feather, Gem, Globe, Infinity as InfinityIcon, ScrollText, Swords, Users, UsersRound } from 'lucide-react'
import {
    isAdventuresFeatureEnabled,
    isLorebooksFeatureEnabled,
    isNovelsFeatureEnabled,
} from '@/shared/featureFlags'

export const GITHUB_URL = 'https://github.com/Andres77872/magic-worlds'

/** The "how it works" explainer — the choose → set scene → play-it-out loop. */
export interface HowStep {
    icon: LucideIcon
    titleKey: string
    bodyKey: string
}

export const HOW_IT_WORKS_STEPS: HowStep[] = [
    {
        icon: UsersRound,
        titleKey: 'landing.steps.choose.title',
        bodyKey: 'landing.steps.choose.body',
    },
    {
        icon: Feather,
        titleKey: 'landing.steps.scene.title',
        bodyKey: 'landing.steps.scene.body',
    },
    {
        icon: InfinityIcon,
        titleKey: 'landing.steps.play.title',
        bodyKey: 'landing.steps.play.body',
    },
]

/** The prominent in-page create / access menu. */
export interface CreateAction {
    key: 'character' | 'world' | 'item' | 'adventure' | 'novel' | 'lorebook'
    icon: LucideIcon
    /** Arcane is reserved for AI/magic — the character is the AI persona. */
    tone: 'ember' | 'arcane'
    titleKey: string
    descKey: string
    /** One-breath hook for the compact create band tiles. */
    shortDescKey: string
}

export const CREATE_ACTIONS: CreateAction[] = [
    {
        key: 'character',
        icon: Users,
        tone: 'arcane',
        titleKey: 'landing.create.character.title',
        descKey: 'landing.create.character.desc',
        shortDescKey: 'landing.create.character.shortDesc',
    },
    {
        key: 'world',
        icon: Globe,
        tone: 'ember',
        titleKey: 'landing.create.world.title',
        descKey: 'landing.create.world.desc',
        shortDescKey: 'landing.create.world.shortDesc',
    },
    {
        key: 'item',
        icon: Gem,
        tone: 'ember',
        titleKey: 'landing.create.item.title',
        descKey: 'landing.create.item.desc',
        shortDescKey: 'landing.create.item.shortDesc',
    },
    {
        key: 'adventure',
        icon: Swords,
        tone: 'ember',
        titleKey: 'landing.create.adventure.title',
        descKey: 'landing.create.adventure.desc',
        shortDescKey: 'landing.create.adventure.shortDesc',
    },
    {
        key: 'novel',
        icon: BookOpenText,
        tone: 'ember',
        titleKey: 'landing.create.novel.title',
        descKey: 'landing.create.novel.desc',
        shortDescKey: 'landing.create.novel.shortDesc',
    },
    {
        key: 'lorebook',
        icon: ScrollText,
        tone: 'ember',
        titleKey: 'landing.create.lorebook.title',
        descKey: 'landing.create.lorebook.desc',
        shortDescKey: 'landing.create.lorebook.shortDesc',
    },
]

export function isCreateActionEnabled(action: CreateAction): boolean {
    if (action.key === 'novel') return isNovelsFeatureEnabled()
    if (action.key === 'lorebook') return isLorebooksFeatureEnabled()
    if (action.key === 'adventure') return isAdventuresFeatureEnabled()
    return true
}

/**
 * The "two ways to play" explainer — the one place that spells out Adventure
 * (GM-led party role-play, ember) vs Chat (1:1 conversation, arcane). Icons and
 * labels come from MODE_META so this band teaches the same color language the
 * badges use everywhere else. Body copy resolves from `landing.modes.<mode>`.
 */
export const MODE_EXPLAINER_MODES = [
    { mode: 'adventure', bodyKey: 'landing.modes.adventure' },
    { mode: 'chat', bodyKey: 'landing.modes.chat' },
] as const

/** Editorial examples only. Their stable IDs never identify private cards. */
export const SHOWCASE_WORLDS = [
    { id: 'lyra', name: 'Lyra', world: 'The Ember Coast' },
    { id: 'kael', name: 'Kael', world: "Vael's End" },
    { id: 'soren', name: 'Dr. Soren', world: 'Halcyon Station' },
    { id: 'mira', name: 'Mira', world: 'Saint-Avril' },
    { id: 'vex', name: 'Vex', world: 'Neon Mire' },
    { id: 'wren', name: 'Wren', world: 'The Hollow Wood' },
] as const

export type ShowcaseWorld = typeof SHOWCASE_WORLDS[number]

/** Never mix languages or substitute another story if part of a translation is missing. */
export function hasScript(t: TFunction, world: ShowcaseWorld): boolean {
    return ['genre', 'hook', 'setting', 'opening', 'reply', 'action', 'answer', 'ending'].every(field =>
        t(`landing.showcase.worlds.${world.id}.${field}`, { fallbackLng: false, defaultValue: '' }).trim().length > 0,
    )
}
