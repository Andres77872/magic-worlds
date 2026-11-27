import { beforeEach, expect, it } from 'vitest'
import type { Lorebook } from '@/shared/types/lorebook.types'
import { DEFAULT_LOREBOOK_SETTINGS } from './lorebookTransforms'
import { draftStorageScope, finishLorebookDraft, newLorebookDraftHash, openLorebookDraft, saveLorebookDraft } from './lorebookDraftJournal'

const blank = (): Lorebook => ({id:'',name:'',description:null,tags:[],enabled:true,settings:DEFAULT_LOREBOOK_SETTINGS,
    entries:[],attachments:[],metadata:{resources:[]}})
const owner = draftStorageScope('alice','main')
const chat = '#/lorebook?assistant=7'
beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

it('scopes handoffs by account and workspace, and keeps the original chat association across fresh drafts', () => {
    const original = openLorebookDraft(owner,chat,null,blank)
    const authored = {...original,version:42,draft:{...blank(),name:'Private notes'},dirty:true}
    expect(saveLorebookDraft(owner,authored)).toBe(true)
    const fresh = openLorebookDraft(owner,newLorebookDraftHash(),null,blank)
    expect(fresh.key).not.toBe(authored.key)
    saveLorebookDraft(owner,{...fresh,conversationId:7})
    expect(openLorebookDraft(owner,chat,null,blank)).toEqual(authored)
    for (const scope of [draftStorageScope('bob','main'), draftStorageScope('alice','other')]) {
        const separate = openLorebookDraft(scope,chat,null,blank)
        expect(separate.key).not.toBe(authored.key)
        expect(separate.draft.name).toBe('')
    }
})

it('can locate a lost creation from a second tab without copying the author’s draft into that tab', () => {
    const original = openLorebookDraft(owner,chat,null,blank)
    const sent = {...blank(), name:'Private notes'}
    saveLorebookDraft(owner,{...original,version:17,draft:sent,submitted:sent,dirty:true,pendingCreate:'save'})
    sessionStorage.clear()
    const otherTab = openLorebookDraft(owner,chat,null,blank)
    expect(otherTab).toMatchObject({key:original.key,draft:{name:''},submitted:null,pendingCreate:'lookup'})
    expect(otherTab.version).not.toBe(17)
    finishLorebookDraft(owner,original.key)
    expect(openLorebookDraft(owner,chat,null,blank).key).toBe(original.key)
})
