import { novelIntegration, readNovelResponse } from '@/test/novelSmoke'
import { expect } from 'vitest'
import { verifyStory } from './storyContract'
import { isStoryCreateWrite,verifyStoryCreationAcknowledgement } from './storyCreationContract'
novelIntegration('verifies actual template creation, recovery and reopened writing against frontend contracts',()=>{
    const {write,ack,story,current}=readNovelResponse('novel-template-wire.json')
    expect(isStoryCreateWrite(write)).toBe(true)
    expect(verifyStoryCreationAcknowledgement(ack,write)).toBe(true)
    expect(verifyStory(story,ack.storyId)).toBe(true)
    expect(verifyStory(current,ack.storyId)).toBe(true)
})
