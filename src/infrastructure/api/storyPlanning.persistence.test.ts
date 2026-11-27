import { novelIntegration, readNovelResponse } from '@/test/novelSmoke'
import { expect } from 'vitest'
import { verifyStory,verifyStoryScene } from './storyContract'
import { isStoryWritingTemplate } from '@/shared/storyWritingTemplate'
import { verifyStoryCreationAcknowledgement } from './storyCreationContract'

novelIntegration('reads actual reopened MySQL plans and the exact template creation receipt through frontend guards',()=>{
    const value=readNovelResponse('novel-planning-persistence.json')
    expect(verifyStory(value.story)).toBe(true)
    expect(verifyStoryScene(value.scene,value.story.id,value.scene.id)).toBe(true)
    expect(isStoryWritingTemplate(value.template)).toBe(true)
    expect(verifyStoryCreationAcknowledgement(value.creation,value.creation.write)).toBe(true)
})
