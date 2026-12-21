import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useData, useNavigation } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import type { Character } from '@/shared'
import { useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { Button, Field, Input, Modal, Select, Textarea } from '@/ui/primitives'
import { transformCharacters } from '@/utils/cardTransforms'
import {
    defaultPersona, defaultPersonaForCharacter, isAiCharacterCard, sessionPersonaCandidates, type CharacterRole,
} from '@/utils/characterRoles'

interface NewRole {
    name: string
    race: string
    description: string
}

interface RoleFormProps {
    role: CharacterRole
    saving: boolean
    onSave: (fields: NewRole) => void
}

/** Suggestions are editable and only the visible role can be saved. */
function RoleForm({ role, saving, onSave }: RoleFormProps) {
    const { t } = useTranslation()
    const input = useRef<HTMLInputElement>(null)
    const [name, setName] = useState('')
    const [race, setRace] = useState('')
    const [description, setDescription] = useState('')

    function fillExample() {
        setName(t(`landing.setup.${role}.exampleName`))
        setRace(t('landing.setup.human'))
        setDescription(t(`landing.setup.${role}.exampleDescription`))
        input.current?.focus()
    }

    return (
        <form className="flex flex-col gap-3" onSubmit={event => {
            event.preventDefault()
            // A new card needs its description: the server refuses one without it.
            if (!saving && name.trim() && race.trim() && description.trim()) onSave({ name: name.trim(), race: race.trim(), description })
        }}>
            <p className="text-sm text-fg-muted">{t(`landing.setup.${role}.hint`)}</p>
            {!name && !race && !description && (
                <Button size="sm" variant="secondary" className="self-start" onClick={fillExample}>
                    {t('landing.setup.example')}
                </Button>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t('landing.setup.name')}>
                    <Input ref={input} value={name} required autoComplete="off" disabled={saving} onChange={e => setName(e.target.value)} />
                </Field>
                <Field label={t('landing.setup.race')}>
                    <Input value={race} required autoComplete="off" disabled={saving} onChange={e => setRace(e.target.value)} />
                </Field>
            </div>
            <Field label={t('landing.setup.description')}>
                <Textarea value={description} rows={3} required disabled={saving} onChange={e => setDescription(e.target.value)} />
            </Field>
            <Button type="submit" className="whitespace-normal!" disabled={saving || !name.trim() || !race.trim() || !description.trim()}>
                {t(saving ? 'landing.setup.saving' : `landing.setup.${role}.save`)}
            </Button>
        </form>
    )
}

function validId(card: Character) {
    return typeof card.id === 'string' && !!card.id && card.id.trim() === card.id
}

/** A missing or removed manual choice must never silently select a different card. */
function selected(cards: Character[], id: string | null, preferred?: Character) {
    if (id !== null) return cards.find(card => card.id === id)
    return preferred ?? (cards.length === 1 ? cards[0] : undefined)
}

/** Uses the same scoped card API and local draft path as the full creators and chatroom. */
export function FirstChatSetup({ onClose }: { onClose: () => void }) {
    const { t } = useTranslation()
    const { setPage } = useNavigation()
    const { characters, setCharacters, startCharacterChat, ensurePlayCatalog, loadingState } = useData()
    const { api, capture, isCurrent, status } = useWorkspace()
    const readOnly = useWorkspaceReadOnly()
    const [ready, setReady] = useState(false)
    const [characterId, setCharacterId] = useState<string | null>(null)
    const [personaId, setPersonaId] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [savedName, setSavedName] = useState('')
    const savedRef = useRef<HTMLParagraphElement>(null)
    const pending = useRef(false)
    // Read again as it opens: another tab or a connected app may have saved a card since this tab read the list.
    const readCards = useEffectEvent(() => ensurePlayCatalog('characters', { fresh: true }))

    useEffect(() => {
        let current = true
        void readCards().then(() => {
            if (current) setReady(true)
        }).catch(() => {
            if (current) setError('landing.access.unavailable')
        })
        return () => { current = false }
    }, [])
    useEffect(() => {
        if (savedName) savedRef.current?.focus()
    }, [savedName])

    const personas = sessionPersonaCandidates(characters)
    const cast = characters.filter(card => isAiCharacterCard(card) && validId(card))
    const character = selected(cast, characterId)
    const preferred = character ? defaultPersonaForCharacter(character, personas) : defaultPersona(personas)
    const persona = selected(personas, personaId, preferred)
    const missing = !personas.length ? 'persona' : !cast.length ? 'character' : null
    const unavailable = readOnly || !api || status !== 'ready' || !!loadingState.error

    function choose(role: CharacterRole, id: string) {
        setError('')
        setSavedName('')
        if (role === 'persona') setPersonaId(id)
        else setCharacterId(id)
    }

    async function save(role: CharacterRole, fields: NewRole) {
        const scope = capture()
        if (pending.current || unavailable || !api || !scope || !isCurrent(scope)) return
        pending.current = true
        setBusy(true)
        setError('')
        try {
            const result = await api.createCharacter({ ...fields, role, is_default_persona: false })
            if (!isCurrent(scope)) return
            const card = result ? transformCharacters([result])[0] : undefined
            if (!card || !validId(card) || result.role !== role || !card.name ||
                (card.organization?.workspace_id && card.organization.workspace_id !== scope.workspaceId)) {
                setError('landing.setup.verifyFailed')
                return
            }
            setCharacters(previous => [card, ...previous.filter(item => item.id !== card.id)])
            choose(role, card.id)
            setSavedName(card.name)
        } catch {
            if (isCurrent(scope)) setError('landing.setup.saveFailed')
        } finally {
            pending.current = false
            if (isCurrent(scope)) setBusy(false)
        }
    }

    async function openChat() {
        const scope = capture()
        if (pending.current || unavailable || !character || !persona || !scope || !isCurrent(scope)) return
        pending.current = true
        setBusy(true)
        setError('')
        try {
            await startCharacterChat(character, persona)
            if (isCurrent(scope)) setPage('character-chat')
        } catch {
            if (isCurrent(scope)) setError('landing.persona.startChatError')
        } finally {
            pending.current = false
            if (isCurrent(scope)) setBusy(false)
        }
    }

    function roleSection(role: CharacterRole, options: Character[], choice: Character | undefined) {
        const label = t(`landing.setup.${role}.label`)
        return (
            <div className="space-y-2">
                {options.length ? (
                    <Field label={label}>
                        <Select
                            value={choice?.id ?? null} disabled={busy} placeholder={t('landing.setup.choose')}
                            options={options.map(card => ({ value: card.id, label: card.name, description: card.race }))}
                            onChange={id => choose(role, id)}
                        />
                    </Field>
                ) : (
                    <>
                        <h3 className={role === 'persona' ? 'font-semibold text-ember-300' : 'font-semibold text-arcane-300'}>{label}</h3>
                        {missing === role
                            ? <RoleForm key={role} role={role} saving={busy} onSave={fields => void save(role, fields)} />
                            : <p className="text-sm text-fg-muted">{t('landing.setup.next')}</p>}
                    </>
                )}
            </div>
        )
    }

    return (
        <Modal open size="lg" className="[overflow-wrap:anywhere] [&_button]:whitespace-normal!" title={t('landing.setup.open')} initialFocus="panel" showClose={!busy}
            onClose={() => { if (!pending.current) onClose() }}>
            <div className="flex flex-col gap-4">
                {unavailable ? <p role="alert">{t('landing.access.unavailable')}</p> : !ready ? (
                    !error && <p role="status">{t('landing.loading')}</p>
                ) : (
                    <>
                        <p className="text-sm text-fg-muted">{t('landing.setup.intro')}</p>
                        {savedName && <p role="status" tabIndex={-1} ref={savedRef} className="break-words text-sm text-ember-300">
                            {t('landing.setup.saved', { name: savedName })}
                        </p>}
                        {roleSection('persona', personas, persona)}
                        {roleSection('character', cast, character)}
                        {character && persona && (
                            <div className="space-y-3 border-t border-line pt-4">
                                <p className="break-words font-narrative text-lg text-fg">
                                    {t('landing.setup.pair', { persona: persona.name, character: character.name })}
                                </p>
                                <p className="text-sm text-fg-muted">{t('landing.setup.usage')}</p>
                                <Button full onClick={() => void openChat()} disabled={busy}>{t('landing.setup.confirm')}</Button>
                            </div>
                        )}
                    </>
                )}
                {error && <p role="alert" className="text-sm text-blood-300">{t(error)}</p>}
                <Button variant="ghost" disabled={busy} onClick={onClose}>{t('landing.setup.skip')}</Button>
            </div>
        </Modal>
    )
}
