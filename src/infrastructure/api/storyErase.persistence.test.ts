import { novelIntegration, readNovelResponse } from '@/test/novelSmoke'
import { expect } from 'vitest'
import { isStoryEraseWrite,verifyStoryEraseAcknowledgement,verifyStoryErasePreview } from './storyEraseContract'

novelIntegration('accepts the deletion preview and receipt for the requested novel',()=>{
    const wire=readNovelResponse('novel-erase-persistence.json')
    expect(isStoryEraseWrite(wire.write)).toBe(true)
    expect(verifyStoryErasePreview(wire.preview,wire.acknowledgement.storyId)).toBe(true)
    expect(verifyStoryEraseAcknowledgement(wire.acknowledgement,wire.preview.storyId,wire.write)).toBe(true)
    expect(wire.otherNovel).not.toBe(wire.preview.storyId)
})
