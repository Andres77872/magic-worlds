import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth, useData, useNavigation } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { authSession } from '@/infrastructure/api/authSession'
import type { LocalFact } from '@/infrastructure/api/loreContext'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { Button, Field, Select } from '@/ui/primitives'
import { generateUUID } from '@/utils/uuid'
import { draftStorageScope, newDraftVersion, openLorebookDraft, saveLorebookDraft } from '../lorebookDraftJournal'
import { blankEntryDraft, readSavedLorebook } from '../lorebookTransforms'

/** The review is a local Studio draft. The only library write remains the editor's stamped Save. */
export function PublishFact({ fact, workspaceId }: { fact: LocalFact; workspaceId?: string | null }) {
    const { t } = useTranslation()
    const { lorebooks, editLorebook } = useData()
    const { userHash } = useAuth()
    const { setPage } = useNavigation()
    const { selectedWorkspaceId, capture, isCurrent } = useWorkspace()
    const api = useScopedApi(workspaceId)
    const [target, setTarget] = useState('')
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    if (!lorebooks.length || workspaceId && selectedWorkspaceId !== workspaceId || fact.audience !== 'fact') return null
    const prepare = async () => {
        if (!api || !target || busy) return
        const owner = authSession.getSnapshot(), workspace = capture()
        setBusy(true)
        setError('')
        try {
            const head = readSavedLorebook(await api.getLorebookDraft(target), target)
            if (!authSession.isCurrent(owner) || !isCurrent(workspace)) return
            const scope = draftStorageScope(userHash ?? owner.userHash, workspaceId ?? selectedWorkspaceId)
            const checkpoint = openLorebookDraft(scope, '', head, () => head)
            if (checkpoint.dirty) { setError('existing'); return }
            const entry = { ...blankEntryDraft(head.entries.length), id: generateUUID(), lorebookId: head.id,
                title: [fact.subject, fact.property].join(' · '), entryType: 'state' as const,
                content: [fact.subject, fact.property, fact.value].join(' · '), keys: [fact.subject.trim()] }
            const draft = { ...head, entries: [...head.entries, entry] }
            if (!saveLorebookDraft(scope, { ...checkpoint, draft, selectedId: entry.id, dirty: true, version: newDraftVersion() })) {
                setError('storage')
                return
            }
            editLorebook(head)
            setPage('lorebook')
        } catch { setError('error') }
        finally { setBusy(false) }
    }
    return <details>
        <summary className="cursor-pointer text-arcane-300">{t('lorePlan.toBook')}</summary>
        <p className="py-2">{t('lorePlan.publishHelp')}</p>
        <Field label={t('lorePlan.toBook')}><Select size="sm" value={target} onChange={setTarget} options={lorebooks.map(b => ({ value:b.id, label:b.name }))} /></Field>
        <Button size="sm" variant="secondary" disabled={!target || busy} onClick={() => void prepare()}>{t('lorePlan.prepare')}</Button>
        {error && <p role="alert">{t(`lorePlan.${error}`)}</p>}
    </details>
}
