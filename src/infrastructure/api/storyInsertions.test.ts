import { novelIntegration, readNovelResponse } from '@/test/novelSmoke'
import { expect } from 'vitest'
import { verifyStory,verifyStoryStructureAcknowledgement } from './storyContract'

novelIntegration('verifies actual after-anchor creation and original receipt replay after later reordering',()=>{
    const {storyId,story,write,ack}=readNovelResponse('novel-insertions-wire.json')
    expect(write.operation.afterId).toBeTypeOf('string');expect(write.operation).not.toHaveProperty('beforeId')
    expect(verifyStory(story,storyId)).toBe(true)
    expect(verifyStoryStructureAcknowledgement(ack,write.expectedStructureRevision,{storyId,write})).toBe(true)
    expect(story.structureRevision).toBeGreaterThan(ack.structureRevision)
})
