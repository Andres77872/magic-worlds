import { expect, it } from 'vitest'
import { novel, storyChapter, storyScene } from '@/test/fixtures/story'
import { decorateStory } from './storyCache'

it('keeps inherited defaults visible and scene goals independent in authoring fixtures', () => {
    const current = novel({ details: { narrator: 'Third person' }, chapters: [storyChapter({ wordGoal: 4000, details: { tense: 'Past' }, scenes: [storyScene({ wordGoal: 800 })] })] })
    const scene = decorateStory(current).chapters[0].scenes[0]
    expect(scene.wordGoal).toBe(800)
    expect(scene.inheritance).toMatchObject({ values: { narrator: 'Third person', tense: 'Past' }, origins: { narrator: 'novel', tense: 'chapter' } })
})

it('keeps the novel default POV unless a fixture scene overrides it', () => {
    const current = novel({ details: { povCardId: 'mira', tense: 'past' }, chapters: [storyChapter({ scenes: [storyScene({ id: 'inherited' }), storyScene({ id: 'override', povCardId: 'lena' })] })] })
    const [inherited, override] = decorateStory(current).chapters[0].scenes
    expect(inherited.inheritance).toMatchObject({ values: { povCardId: 'mira', tense: 'past' }, origins: { povCardId: 'novel', tense: 'novel' } })
    expect(override.inheritance).toMatchObject({ values: { povCardId: 'lena' }, origins: { povCardId: 'scene' } })
})
