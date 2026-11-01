import type { StorySearchResult } from './types/storySearch.types'
import type { StoryOutline } from './types/storyStudio.types'

/** A document-only result is never stored as a full scene in the Studio index. */
export function matchesStorySearchResult(story:StoryOutline,result:StorySearchResult):boolean {
    const match=result.match,chapter=story.chapters.find((item)=>item.id===match.chapterId),part=story.parts.find((item)=>item.id===match.partId)
    const scene=chapter?.scenes.find((item)=>item.id===match.sceneId)
    return story.id===result.storyId&&story.metadataRevision===result.sourceMetadataRevision&&story.structureRevision===result.sourceStructureRevision&&story.contextRevision===result.sourceContextRevision
        &&Boolean(chapter&&!chapter.trashedAt&&chapter.partId===match.partId&&chapter.metadataRevision===match.chapterMetadataRevision
            &&(match.partId===null||part&&!part.trashedAt&&part.metadataRevision===match.partMetadataRevision)
            &&scene&&!scene.trashedAt&&scene.revision===match.revision&&scene.metadataRevision===match.metadataRevision&&scene.contentHash===match.contentHash)
}
