/** Full-document decoration for authoring fixtures; live Studio state uses storyStudioState. */
import type { Story, StoryChapter, StoryInheritance, StoryScene, StoryUnitMetadata } from '@/shared/types/story.types'

function inheritance(story:Story,chapter:StoryChapter,scene?:StoryScene):StoryInheritance {
    const part=story.parts.find((part)=>part.id===chapter.partId)
    const chain: Array<readonly ['novel'|'part'|'chapter'|'scene',Story|StoryUnitMetadata]> = [['novel',story],...(part ? [['part',part] as const] : []),['chapter',chapter],...(scene ? [['scene',scene] as const] : [])]
    const values:StoryInheritance['values']={includeInAI:true,includeInExport:true}
    const origins:StoryInheritance['origins']={}
    for (const [scope,unit] of chain) {
        for (const key of ['status','povCardId','locationCardId'] as const) {
            const value=scope==='novel'&&key==='povCardId'?story.details.povCardId:key in unit ? unit[key as keyof typeof unit] : null
            if (value != null) {Object.assign(values,{[key]:value});origins[key]=scope}
        }
        for (const key of ['narrator','tense','includeInAI','includeInExport'] as const) {
            const value=unit.details[key as keyof typeof unit.details]
            if (value != null) {Object.assign(values,{[key]:value});origins[key]=scope}
        }
    }
    return {values,origins,readOnly:chain.some(([,unit])=>unit.status==='archived'||Boolean(unit.trashedAt))}
}
export function decorateStory(story:Story):Story {
    const chapters=story.chapters.map((chapter)=>{
        const inherited=story.activeCardRefs.filter((ref)=>ref.sceneId===null&&(ref.chapterId===null||ref.chapterId===chapter.id))
        const scenes=chapter.scenes.map((scene)=>({...scene,inheritance:inheritance(story,chapter,scene),activeCardRefs:[...inherited,...story.activeCardRefs.filter((ref)=>ref.sceneId===scene.id)]}))
        return {...chapter,scenes,inheritance:inheritance(story,chapter),activeCardRefs:inherited,
            body:scenes.filter((scene)=>!scene.trashedAt&&scene.status!=='archived').map((scene)=>scene.body).join('\n\n'),
            generationHistory:scenes.flatMap((scene)=>scene.generationHistory)}
    })
    return {...story,chapters}
}
