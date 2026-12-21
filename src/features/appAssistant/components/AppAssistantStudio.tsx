import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Palette, Plus } from 'lucide-react'
import { useData } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import type { Character } from '@/shared'
import { useUnsavedChangesGuard } from '@/shared/hooks'
import { ConfirmDialog } from '@/ui/components'
import type { StudioProposal } from '@/shared/types/characterVisual.types'
import { useCharacterVisual } from '@/features/creation/character/useCharacterVisual'
import { cardMinimumErrorKey, cardMinimumField } from '@/features/creation/common/engine/cardMinimum'
import AssistantStudioDialog from '@/features/charaStudio/AssistantStudioDialog'
import type { Identity } from '@/features/charaStudio/studioModel'
import { AuthenticatedImage, Button, Callout, Icon, Input, Modal } from '@/ui/primitives'
import { invalidateRemotePreview } from '../hoverCards/hoverCardCache'

interface Props {
    request: StudioProposal
    characters: readonly Character[]
    workspaceId: string
    onClose: () => void
}

type Target = { kind: 'character' | 'persona'; id: string | null }

/** Never infer a person from a name in generated prose. A prepared ref still needs a fresh scoped read. */
export default function AppAssistantStudio(props: Props) {
    const { t } = useTranslation()
    const { request, characters, workspaceId, onClose } = props
    const [target, setTarget] = useState<Target | null>(request.ref)
    const [query, setQuery] = useState('')
    if (target) return <CharacterSession {...props} target={target} />
    const options = characters.filter(card => (!card.organization || card.organization.workspace_id === workspaceId)
        && [card.name, card.race].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    return <Modal open title={t('charaStudio.chooseCharacter')} onClose={onClose} size="lg" icon={<Icon icon={Palette} />}>
        <div className="space-y-3">
            <Input type="search" aria-label={t('charaStudio.search')} placeholder={t('charaStudio.search')}
                value={query} onChange={event => setQuery(event.target.value)} />
            <div className="flex flex-wrap gap-2">
                {(['character', 'persona'] as const).map(kind => <Button variant="secondary" size="sm" key={kind}
                    iconLeft={<Icon icon={Plus} />} onClick={() => setTarget({ kind, id: null })}>
                    {t(kind === 'character' ? 'charaStudio.new' : 'charaStudio.assistant.newPersona')}
                </Button>)}
            </div>
            {!options.length && <p role="status" className="text-label text-parchment-200">{t('charaStudio.noResults')}</p>}
            {options.map(card => {
                const kind = card.role === 'persona' ? 'persona' : 'character'
                return <Button variant="secondary" full title={card.id} className="h-auto min-h-14 justify-start gap-3 text-left" key={card.id}
                    onClick={() => setTarget({ kind, id: card.id })}>
                    {card.image_url && <AuthenticatedImage src={card.image_url} alt="" className="size-11 shrink-0 rounded-md object-cover" />}
                    <span className="min-w-0 flex-1">
                        <span className="block truncate">{card.name}</span>
                        <span className="block truncate text-caption text-parchment-200">
                            {[t('charaStudio.assistant.' + kind), card.race, card.description || card.id].filter(Boolean).join(' · ')}
                        </span>
                    </span>
                </Button>
            })}
        </div>
    </Modal>
}

function CharacterSession({ request, workspaceId, target, onClose }: Props & { target: Target }) {
    const { t } = useTranslation()
    const { loadData } = useData()
    const { capture, isCurrent } = useWorkspace()
    const [id, setId] = useState(target.id)
    const [identity, setIdentity] = useState<Identity>({ name: '', race: '', description: '' })
    const [cover, setCover] = useState<string>()
    const [submitting, setSubmitting] = useState(false)
    const [dirty, setDirty] = useState(false)
    const [error, setError] = useState<string>()
    const persona = target.kind === 'persona'
    const visual = useCharacterVisual(id, workspaceId, false, { url: cover, set: setCover }, card => {
        if ((card.role ?? 'character') !== target.kind || !card.name?.trim()) throw new Error('Character changed')
        setIdentity({ name: card.name, race: card.race ?? '', description: card.description ?? '' })
        setCover(card.image_url ?? undefined)
    })
    const guard = useUnsavedChangesGuard({ when: dirty || visual.dirty || submitting || !!(!id && identity.name) })
    const refresh = (cardId: string) => {
        invalidateRemotePreview({ kind: target.kind, id: cardId }, workspaceId)
        void loadData({ silent: true })
    }
    const save = async (next: Identity) => {
        // Existing characters only use Studio's revisioned media writes. Never save a narrative over a draft.
        // A new card needs its description too (the server refuses it without one); Studio's dialog asks for it.
        if (id || submitting || !visual.api || !next.name.trim() || !next.race.trim() || !next.description.trim()) return
        const origin = capture()
        setSubmitting(true)
        setError(undefined)
        try {
            const saved = await visual.api.createCharacter({ ...next, role: target.kind, image_url: cover ?? null })
            if (!isCurrent(origin)) return
            const newId = saved.id ?? saved.uuid
            if (!newId || saved.organization?.workspace_id && saved.organization.workspace_id !== workspaceId)
                throw new Error('Invalid character')
            if (visual.dirty) await visual.attach(newId)
            if (!isCurrent(origin)) return
            setId(newId)
            refresh(newId)
        } catch (cause) {
            const missing = cardMinimumField(cause)
            if (isCurrent(origin)) setError(t(missing ? cardMinimumErrorKey(missing) : 'creation.character.save.createFailed'))
        } finally {
            if (isCurrent(origin)) setSubmitting(false)
        }
    }
    if (target.id && !identity.name) return <Modal open title={t('charaStudio.title')} onClose={onClose}>
        {visual.problem ? <Callout role="alert" tone="warning">
            {t('charaStudio.assistant.loadFailed')}
            <Button variant="secondary" size="sm" onClick={visual.reload}>{t('common.tryAgain')}</Button>
        </Callout> : <p role="status">{t('chatImages.visual.loading')}</p>}
    </Modal>
    return <>
        <AssistantStudioDialog idea={request.suggestion} ownsDraft onDirty={setDirty} character={{
            ...identity, cardId: id, cover, persona, visual, readOnly: false, submitting, error,
            onIdentity: (next, saving) => {
                if (id) return
                setIdentity(next)
                if (saving) void save(next)
            },
            onSave: () => void save(identity),
        }} onClose={() => {
            if (id && (visual.back || visual.forward)) refresh(id)
            onClose()
        }} />
        <ConfirmDialog {...guard.dialogProps} title={t('common.unsavedChanges.title')} message={t('common.unsavedChanges.body')}
            variant="danger" confirmLabel={t('common.unsavedChanges.leave')} cancelLabel={t('common.unsavedChanges.stay')} />
    </>
}
