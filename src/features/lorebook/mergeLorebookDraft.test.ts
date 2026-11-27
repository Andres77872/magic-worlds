import { describe, expect, it } from 'vitest'
import { mergeLorebookDraft } from './mergeLorebookDraft'
import { normalizeLorebook } from './lorebookTransforms'

const base = normalizeLorebook({ id:'book', writeStamp:'a'.repeat(64), name:'Original',
    entries:[{id:'entry',title:'Market',content:'Opens at dawn',keys:['market']}] })

describe('merging concurrent lorebook drafts', () => {
    it('retains independent edits within the same entry and uses the new baseline stamp', () => {
        const mine = {...base, entries:[{...base.entries[0],keys:['market','fair']}]}
        const head = {...base, writeStamp:'b'.repeat(64), entries:[{...base.entries[0],content:'Opens at dusk'}]}
        const merged = mergeLorebookDraft(base,mine,head)
        expect(merged).toMatchObject({writeStamp:head.writeStamp,entries:[{id:'entry',content:'Opens at dusk',keys:['market','fair']}]})
    })
    it('refuses overlapping changes, removal versus edit, and uncertain new identities', () => {
        const mine = {...base, entries:[{...base.entries[0],content:'Mine'}]}
        expect(mergeLorebookDraft(base,mine,{...base,entries:[{...base.entries[0],content:'Theirs'}]})).toBeNull()
        expect(mergeLorebookDraft(base,mine,{...base,entries:[]})).toBeNull()
        expect(mergeLorebookDraft(base,{...mine,entries:[...mine.entries,{...base.entries[0],id:'draft-entry-1'}]},
            {...base,entries:[...base.entries,{...base.entries[0],id:'new-server-id'}]})).toBeNull()
    })
})
