import { novelIntegration, readNovelResponse } from '@/test/novelSmoke'
import { expect } from 'vitest'
import { verifyStory } from './storyContract'
import { isStoryLibraryFilters } from '@/shared/storyLibrary'
novelIntegration('accepts actual MySQL filtered summaries without treating them as editable manuscripts',()=>{
    const value=readNovelResponse('novel-library-wire.json')
    expect(isStoryLibraryFilters(value.filters)).toBe(true)
    expect(value.page.length).toBeGreaterThan(0)
    for(const summary of value.page){expect(verifyStory(summary,undefined,true)).toBe(true);expect(verifyStory(summary)).toBe(false)}
})
