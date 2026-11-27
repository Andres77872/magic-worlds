import { describe, expect, it } from 'vitest'
import { parseAiContext } from '@/infrastructure/api/aiContext'
import memberWire from '@/test/fixtures/aiContext.member.json'
import rootWire from '@/test/fixtures/aiContext.root.json'
import type { AiContext } from '@/shared/types/aiContext.types'
import type { ModelContextSnapshot } from './modelContext'
import { readDefaultChoice, readGroupChoice, readPolicyChoice } from './useModelChoice'

const member = parseAiContext(JSON.parse(JSON.stringify(memberWire)))
const root = parseAiContext(JSON.parse(JSON.stringify(rootWire)))
const named = (context: AiContext, name: string) => context.models.find(model => model.name === name)!
const snapshotOf = (context: AiContext | null, extra: Partial<ModelContextSnapshot> = {}): ModelContextSnapshot =>
    ({ accountKey: 'user:alice:1', context, status: context ? 'ready' : 'loading', offline: false, saving: new Set(), ...extra })
const ids = (models: { profile_id: string }[]) => models.map(model => model.profile_id)

describe('the model everything follows', () => {
    it('names the stored default as the caller’s pick, with the app’s choice as the way back', () => {
        const choice = readDefaultChoice(snapshotOf(member))
        expect(choice).toMatchObject({ status: 'ready', canChoose: true, origin: 'pick', problem: null, saving: false,
            pickedId: named(member, 'App plain').profile_id, current: named(member, 'App plain') })
        expect(choice.fallback).toMatchObject({ origin: 'recommended' })
    })

    it('says recommended with nothing stored, naming the model only when the app’s choice is the same everywhere', () => {
        const none = { ...member, preferences: { ...member.preferences, default_profile_id: null } }
        const varied = readDefaultChoice(snapshotOf(none))
        // The fixture recommends one model for Story Studio and another for the rest.
        expect(varied).toMatchObject({ pickedId: null, current: null, origin: 'recommended', several: 'recommended', problem: null })
        expect(varied.fallback).toMatchObject({ model: null, varies: true })

        const writer = named(member, 'App writer')
        const uniform = { ...none, activities: none.activities.map(activity => ({ ...activity, recommended_profile_id: writer.profile_id })) }
        expect(readDefaultChoice(snapshotOf(uniform))).toMatchObject({ current: writer, origin: 'recommended', several: undefined,
            recommendedId: writer.profile_id, fallback: { model: writer, varies: false } })
    })

    it('offers every model that can run at least one activity that follows it', () => {
        const choice = readDefaultChoice(snapshotOf(member))
        expect(ids(choice.app)).toEqual(ids([named(member, 'App novelist'), named(member, 'App plain'), named(member, 'App writer')]))
        expect(ids(choice.own)).toEqual(ids([named(member, 'My endpoint'), named(member, 'My writer')]))
        // Too small for everything: listed apart, with the reason.
        expect(choice.unavailable).toEqual([{ model: named(member, 'App tiny'), refusal: { code: 'MODEL_CONTEXT_INSUFFICIENT', role: 'primary' } }])
    })

    it('says so when the stored default is no longer listed, and switches nothing', () => {
        const gone = { ...member, preferences: { ...member.preferences, default_profile_id: 'gone-id' } }
        expect(readDefaultChoice(snapshotOf(gone))).toMatchObject({ current: null, origin: null, pickedId: 'gone-id',
            problem: { code: 'PROFILE_UNAVAILABLE', profile_id: 'gone-id', source: 'user_default', model: null } })
    })

    it('is loading, unavailable, saving, and hidden when nothing follows a default', () => {
        expect(readDefaultChoice(snapshotOf(null)).status).toBe('loading')
        expect(readDefaultChoice(snapshotOf(null, { status: 'unavailable' })).status).toBe('unavailable')
        expect(readDefaultChoice(snapshotOf(member, { saving: new Set(['default']) })).saving).toBe(true)
        const appOnly = { ...member, activities: member.activities.filter(activity => activity.user_choice !== 'any') }
        expect(readDefaultChoice(snapshotOf(appOnly)).status).toBe('hidden')
    })
})

describe('several activities on one line', () => {
    it('reads as any one of them while they agree', () => {
        const writer = named(member, 'App writer')
        const agreed = { ...member, activities: member.activities.map(activity => activity.group !== 'roleplay' ? activity : {
            ...activity, pick: { kind: 'profile' as const, profile_id: writer.profile_id }, problem: null,
            effective: { profile_id: writer.profile_id, revision_id: writer.revision_id, source: 'user_feature' as const } }) }
        expect(readGroupChoice(snapshotOf(agreed), ['chat_adventure', 'chat_character', 'chat_group']))
            .toMatchObject({ status: 'ready', current: writer, origin: 'pick', pickedId: writer.profile_id, several: undefined, problem: null })
    })

    it('says mixed and names no model when they are on different ones', () => {
        // The fixture: adventure on "My writer", group on "My endpoint", character stopped on the default.
        const choice = readGroupChoice(snapshotOf(member), ['chat_adventure', 'chat_character', 'chat_group'])
        expect(choice).toMatchObject({ several: 'mixed', current: null, origin: null, pickedId: null, problem: null, canChoose: true })
    })

    it('shows a problem they all share (a default none of them can run on)', () => {
        const choice = readGroupChoice(snapshotOf(member), ['card_assistant', 'lorebook_assistant'])
        expect(choice).toMatchObject({ several: undefined, current: null,
            problem: { code: 'PROFILE_INCOMPATIBLE', source: 'user_default', model: named(member, 'App plain') } })
    })

    it('offers only what can run every one of them, and says why the rest cannot', () => {
        const choice = readGroupChoice(snapshotOf(member), ['novel', 'novel_assistant'])
        // "App novelist" and "App plain" run Story Studio but not its assistant.
        expect(ids(choice.app)).toEqual([named(member, 'App writer').profile_id])
        expect(ids(choice.own)).toEqual(ids([named(member, 'My endpoint'), named(member, 'My writer')]))
        const refused = Object.fromEntries(choice.unavailable.map(item => [item.model.name, item.refusal.code]))
        expect(refused).toEqual({ 'App tiny': 'MODEL_CONTEXT_INSUFFICIENT', 'App novelist': 'PROFILE_INCOMPATIBLE', 'App plain': 'PROFILE_INCOMPATIBLE' })
    })

    it('is saving while any of them is, and skips an activity this account does not have', () => {
        expect(readGroupChoice(snapshotOf(member, { saving: new Set(['novel_assistant']) }), ['novel', 'novel_assistant']).saving).toBe(true)
        const without = { ...member, activities: member.activities.filter(activity => activity.feature !== 'novel_assistant') }
        expect(readGroupChoice(snapshotOf(without), ['novel', 'novel_assistant'])).toMatchObject({ status: 'ready', several: undefined,
            current: named(member, 'App plain'), origin: 'default' })
        expect(readGroupChoice(snapshotOf({ ...member, activities: [] }), ['novel', 'novel_assistant']).status).toBe('hidden')
    })
})

describe('the app’s own assignment (root)', () => {
    const writer = named(root, 'App writer')
    const novelist = named(root, 'App novelist')

    it('is hidden from someone the document carries no assignment for', () => {
        expect(readPolicyChoice(snapshotOf(member), 'default').status).toBe('hidden')
        expect(readPolicyChoice(snapshotOf(member), 'novel').status).toBe('hidden')
    })

    it('reads the app default, which cannot be given up', () => {
        expect(readPolicyChoice(snapshotOf(root), 'default')).toMatchObject({ status: 'ready', current: writer, pickedId: writer.profile_id,
            fallback: null, problem: null, own: [] })
        const unset = { ...root, policy: { ...root.policy!, default_profile_id: null } }
        expect(readPolicyChoice(snapshotOf(unset), 'default')).toMatchObject({ current: null, pickedId: null, problem: { code: 'SYSTEM_PROFILE_NOT_CONFIGURED' } })
    })

    it('reads an activity with a model of its own, and what giving it up leads to', () => {
        const choice = readPolicyChoice(snapshotOf(root), 'novel')
        expect(choice).toMatchObject({ current: novelist, origin: 'pick', pickedId: novelist.profile_id, problem: null })
        // The default cannot run Story Studio in this fixture: the way back says why.
        expect(choice.fallback).toMatchObject({ origin: 'default', model: writer, refusal: { code: 'PROVIDER_MODEL_UNAVAILABLE' } })
    })

    it('says why an activity left on the default cannot run on it', () => {
        expect(readPolicyChoice(snapshotOf(root), 'chat_character')).toMatchObject({ current: null, origin: null, pickedId: null,
            problem: { code: 'PROVIDER_MODEL_UNAVAILABLE', profile_id: writer.profile_id, source: 'system_default', model: writer } })
    })

    it('offers app models only, split by whether they can run the activity', () => {
        const choice = readPolicyChoice(snapshotOf(root), 'novel')
        expect(ids(choice.app)).toEqual(ids([novelist, named(root, 'App plain')]))
        expect(choice.unavailable.map(item => item.model.name).sort()).toEqual(['App tiny', 'App writer'])
        expect(choice.own).toEqual([])
    })
})
