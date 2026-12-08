import type { StoryPlanAcknowledgement,StoryPlanItem,StoryPlanKind,StoryPlanPage,StoryPlanWrite,StoryStashSource,StoryStashSourceRef } from '@/shared/types/storyPlanning.types'
import { isNovelRequestId,isNovelRevision,isRecord } from '@/shared/novelMutationJournal'

const STATES:Record<StoryPlanKind,readonly string[]>={task:['open','done','dismissed','trashed'],fact:['proposed','approved','rejected','trashed'],stash:['kept','trashed']}
const FACT_KINDS=['knowledge','relationship','possession','location','state','trait','event']
const text=(value:unknown,max:number,required=false)=>typeof value==='string'&&Array.from(value).length<=max&&(!required||Boolean(value.trim()))
const optional=(value:unknown,max:number)=>value===undefined||text(value,max)
const id=(value:unknown)=>typeof value==='string'&&value.length>=1&&value.length<=64&&value===value.trim()
const optionalId=(value:unknown)=>value===undefined||id(value)
const optionalRevision=(value:unknown)=>value===undefined||isNovelRevision(value)
/** Prose and titles live in a JSON document: no length limit of their own (the server sets none). */
const ANY=Number.MAX_SAFE_INTEGER
const only=(value:Record<string,unknown>,keys:string[])=>Object.keys(value).every((key)=>keys.includes(key))
const timestamp=(value:unknown)=>typeof value==='string'&&Number.isFinite(Date.parse(value))

const CODEX_FIELDS=['name','alias','race','type','description'],CODEX_CREATIONS=['reference','character','world','item','lorebook_entry']
/** The changed fields of an existing entry, or what was created; either one only with its Codex entry. */
function factCodexDetails(data:Record<string,unknown>){
    const fields=data.codexFields,created=data.codexCreated
    if(fields===undefined&&created===undefined)return true
    if(data.codexRefId===undefined||fields!==undefined&&created!==undefined)return false
    return fields===undefined?CODEX_CREATIONS.includes(created as string)
        :Array.isArray(fields)&&fields.length>0&&fields.every((field)=>CODEX_FIELDS.includes(field as string))&&new Set(fields).size===fields.length
}

const hash=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
/** A stored stash source: a passage, a suggestion, or a version with its parent suggestion. */
function stashSource(value:unknown):value is StoryStashSource {
    if(!isRecord(value))return false
    if(value.type==='passage')return only(value,['type'])
    if(value.type==='generation')return only(value,['type','generationId'])&&id(value.generationId)
    return value.type==='variant'&&only(value,['type','variantId','variantHash','generationId'])&&id(value.variantId)&&hash(value.variantHash)&&id(value.generationId)
}
/** The suggestion or version a write names, or null for a passage. */
export function stashSourceKey(source:StoryStashSource|StoryStashSourceRef):string|null {
    return source.type==='generation'?'generation:'+source.generationId:source.type==='variant'?'variant:'+source.variantId+':'+source.variantHash:null
}

function validData(kind:StoryPlanKind,data:unknown){
    if(!isRecord(data))return false
    if(kind==='task')return only(data,['title','body','sceneId','quote','sourceRevision','resolution','origin','originRef'])&&text(data.title,ANY,true)
        &&optional(data.body,ANY)&&optionalId(data.sceneId)&&optional(data.quote,ANY)&&optionalRevision(data.sourceRevision)&&optional(data.resolution,ANY)
        &&['author','continuity','critique','plan'].includes(data.origin as string)&&optional(data.originRef,128)&&(data.quote===undefined||data.sceneId!==undefined)
    if(kind==='fact')return only(data,['subject','subjectCardId','kind','statement','object','fromSceneId','untilSceneId','sourceSceneId','quote','sourceRevision','origin','originRef','codexRefId','codexRevision','codexFields','codexCreated'])
        &&optionalId(data.codexRefId)&&optionalRevision(data.codexRevision)&&(data.codexRefId===undefined)===(data.codexRevision===undefined)
        &&factCodexDetails(data)
        &&text(data.subject,255,true)&&optionalId(data.subjectCardId)&&FACT_KINDS.includes(data.kind as string)&&text(data.statement,ANY,true)&&optional(data.object,255)
        &&optionalId(data.fromSceneId)&&optionalId(data.untilSceneId)&&optionalId(data.sourceSceneId)&&optional(data.quote,ANY)&&optionalRevision(data.sourceRevision)
        &&['author','assistant'].includes(data.origin as string)&&optional(data.originRef,128)
    return only(data,['kind','title','text','sceneId','sourceRevision','source'])&&['cut','take'].includes(data.kind as string)&&text(data.title,ANY,true)&&text(data.text,ANY,true)
        &&optionalId(data.sceneId)&&optionalRevision(data.sourceRevision)&&stashSource(data.source)&&(data.source.type==='passage'||data.kind==='take')
}

export function verifyPlanItem<K extends StoryPlanKind>(value:unknown,storyId:string,kind:K):value is StoryPlanItem<K> {
    return isRecord(value)&&only(value,['id','storyId','kind','state','sceneId','revision','data','createdAt','updatedAt'])&&id(value.id)&&value.storyId===storyId
        &&value.kind===kind&&STATES[kind].includes(value.state as string)&&(value.sceneId===null||id(value.sceneId))&&isNovelRevision(value.revision)
        &&validData(kind,value.data)&&timestamp(value.createdAt)&&timestamp(value.updatedAt)
}

export function verifyPlanPage<K extends StoryPlanKind>(value:unknown,storyId:string,kind:K):value is StoryPlanPage<K> {
    if(!isRecord(value)||!only(value,['storyId','kind','items','truncated'])||value.storyId!==storyId||value.kind!==kind||typeof value.truncated!=='boolean'||!Array.isArray(value.items)||value.items.length>500)return false
    const seen=new Set<string>()
    return value.items.every((item)=>{
        if(!verifyPlanItem(item,storyId,kind)||seen.has(item.id))return false
        seen.add(item.id);return true
    })
}

export function verifyPlanAck<K extends StoryPlanKind>(value:unknown,storyId:string,write:StoryPlanWrite<K>):value is StoryPlanAcknowledgement<K> {
    if(!isRecord(value)||!only(value,['kind','storyId','requestId','item'])||value.kind!=='plan_item'||value.storyId!==storyId||value.requestId!==write.requestId||!isNovelRequestId(value.requestId))return false
    const item=value.item,operation=write.operation
    if(!verifyPlanItem(item,storyId,operation.kind))return false
    const requested=operation.kind==='stash'&&operation.data?stashSourceKey((operation.data as {source:StoryStashSourceRef}).source):null
    if(requested!==null&&stashSourceKey((item.data as {source:StoryStashSource}).source)!==requested)return false
    // A story keeps one item per suggestion or version: saving one again answers with that item, kept.
    if(operation.op==='create'&&requested!==null)return item.state==='kept'
    if(item.id!==operation.id)return false
    if(operation.op==='create')return item.revision===1&&(operation.state===undefined||item.state===operation.state)
    return item.revision===operation.expectedRevision+1&&(operation.state===undefined||item.state===operation.state)
}
