import { useEffect, useEffectEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, MessageCircle } from 'lucide-react'
import { useData, useNavigation } from '@/app/hooks'
import { useFreshCharacters } from '@/app/hooks/useFreshCharacters'
import { characterChatParticipantIds } from '@/features/characterChat/codexParticipants'
import { characterChatHash } from '@/features/gallery/galleryLinks'
import { canUseImage } from '@/shared/ai/mediaOffers'
import { useCredits } from '@/features/credits/context'
import { ImageModelPicker } from '@/features/imageProfiles/ImageModelPicker'
import { useChatImageProfiles } from '@/features/interaction/hooks/useChatImageProfiles'
import { readChatImagesEnabled } from '@/features/interaction/hooks/useChatImageSettings'
import { useChatModels } from '@/shared/ai/chatModels'
import { readHistory } from '@/features/interaction/chatSessionConfig'
import { supportsReference } from '@/features/imageProfiles/imageProfileModel'
import { visualIdentity } from '@/shared/visualReferences'
import { ReferenceList } from '@/features/interaction/components/SceneReferences'
import { automaticReferenceLimit, prepareScene, subjectsFromReferences } from '@/features/interaction/utils/manualScene'
import type { Character, CharacterChatSession, ChatImageGeneration, VisualSelection } from '@/shared'
import { PersonaPickerDialog } from '@/ui/components'
import { AuthenticatedImage, Button, Callout, Eyebrow, Field, Icon, Select } from '@/ui/primitives'
import { chatDisplayTitle } from '@/utils/chatTitle'
import { formatWhen } from '@/utils/time'
import { resourceUrl, type StudioProps, type StudioApi } from './studioModel'
import type { StudioProfile } from './StudioGenerate'

interface PreviewProps { studio: StudioProps; profile: StudioProfile; onReference: () => void; onBack: () => void }

export function ScenePreview(props: PreviewProps) {
    const { t } = useTranslation()
    const { cardId, visual: { api } } = props.studio
    if (!api || !cardId) return <div className="m-auto max-w-md space-y-4 p-6">
        <Callout>{t('charaStudio.saveFirst')}</Callout>
        <Button onClick={props.onBack}>{t('charaStudio.sheet')}</Button>
    </div>
    return <Rooms {...props} cardId={cardId} api={api} />
}

function Rooms(props: PreviewProps & { cardId: string; api: StudioApi }) {
    const { t } = useTranslation()
    const { characterChats, ensurePlayCatalog } = useData()
    const { cardId, studio: { persona } } = props
    const loadRooms = useEffectEvent(() => ensurePlayCatalog('chats'))
    useEffect(() => { void loadRooms() }, [props.studio.visual.workspaceId])
    const rooms = characterChats.filter(room => cardId && !room.isDraft && (characterChatParticipantIds(room).has(cardId)
        || room.codexCards?.some(card => card.enabled && card.cardId === cardId && card.kind === 'character')))
    const [chosenId, setChosenId] = useState<string>()
    const selected = chosenId === '' ? undefined : rooms.find(room => room.id === chosenId) ?? rooms[0]
    const options = rooms.map(room => {
        const title = chatDisplayTitle(room) || t('characterChat.fallbackTitle')
        const when = formatWhen(room.updatedAt ?? room.createdAt)
        return { value: room.id, label: [title, when, '#' + room.id].filter(Boolean).join(' · ') }
    })
    if (!persona) options.push({ value: '', label: t('charaStudio.newRoom') })
    return <div className="mx-auto w-full max-w-screen-xl flex-1 space-y-5 p-4 sm:p-7 lg:overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
                <Eyebrow tone="ember">{props.studio.name}</Eyebrow>
                <h2 className="font-display text-h1 font-semibold">{t('charaStudio.test')}</h2>
            </div>
            {!!options.length && <Field label={t('charaStudio.room')} className="w-full sm:max-w-xs">
                <Select value={selected?.id ?? ''} options={options} onChange={setChosenId} />
            </Field>}
        </div>
        {persona && !selected ? <Callout>{t('charaStudio.personaRoom')}</Callout>
            : <RoomPreview key={selected?.id ?? 'new'} {...props} room={selected} />}
    </div>
}

function RoomPreview({ studio, room, api, cardId, profile, onReference, onBack }:
    PreviewProps & { room?: CharacterChatSession; api: StudioApi; cardId: string }) {
    const { t } = useTranslation()
    const { setPage } = useNavigation()
    const { characters, startCharacterChat, resumeCharacterChat, ensurePlayCatalog } = useData()
    const [picker, setPicker] = useState(false)
    const personasLoading = useFreshCharacters(picker, ensurePlayCatalog)
    const [confirming, setConfirming] = useState(false)
    const [failure, setFailure] = useState<string>()
    const [roomImages, setRoomImages] = useState<VisualSelection>()
    const [scene, setScene] = useState<ChatImageGeneration>()
    const [version, setVersion] = useState(0)
    const [updating, setUpdating] = useState(false)
    const { balance, failed } = useCredits()
    const { library } = studio.visual
    const primary = visualIdentity(library, studio.cover)
    // A draft room pins only on first send. Describe its expected choice without
    // creating a room or sharing a file just because the preview was opened.
    const local: VisualSelection = { revision: 0, references: primary ? [{
        name: studio.name, card_id: cardId, role: 'character', asset_id: primary,
        views: library.resources?.map(({ asset_id, label, kind, cells, reference_labels }) =>
            ({ asset_id, label, kind, cells, reference_labels })),
    }] : [] }
    const chatId = Number(room?.id)
    const chatModels = useChatImageProfiles(true)
    const roomChoice = useChatModels(room ? { basePath: 'character-chats', sessionId: chatId, workspaceId: studio.visual.workspaceId } : null)
    const [chosen, setChosen] = useState<string | null | undefined>()
    const activeProfile = chosen === undefined ? roomChoice.imageProfileId : chosen
    const imagesEnabled = readChatImagesEnabled('character', room?.id ?? null)
    useEffect(() => {
        if (!chatId) return
        let current = true
        void readHistory({ basePath: 'character-chats', sessionId: chatId, workspaceId: studio.visual.workspaceId }, () => api.getCharacterChatMessages(chatId)).then(history => {
            if (!current) return
            if (history.chat_id !== chatId || !history.visual_selection) throw new Error('Invalid room')
            setRoomImages(history.visual_selection)
            const replies = history.messages.filter(m => m.role === 'assistant' && m.status === 'completed').reverse()
            setScene(replies.map(row => row.image_generations?.slice().reverse().find(item => item.status === 'completed' && item.assets?.[0]))
                .find(Boolean))
            setFailure(undefined)
        }).catch(() => { if (current) setFailure('charaStudio.roomFailed') })
        return () => { current = false }
    }, [api, chatId, studio.visual.workspaceId, version])
    const refresh = async () => {
        if (!roomImages || !room) return
        setUpdating(true)
        try {
            const fresh = await api.refreshCharacterChatImages(chatId, roomImages.revision, [cardId])
            setRoomImages(fresh)
            setFailure(undefined)
        } catch { setFailure('chatImages.visual.refreshError') }
        finally { setUpdating(false) }
    }
    const selection = room ? roomImages : local
    const picked = chatModels.profiles.find(model => model.profile_id === (activeProfile ?? chatModels.defaultId))
    const visual = supportsReference(picked)
    const manualOnly = visual && selection?.automatic_references === false
    const subjects = subjectsFromReferences(selection?.references ?? [], selection)
    const opts = picked && visual && !manualOnly && selection && subjects.length
        ? prepareScene({ profile: picked, balance, selection, chosen: subjects, failed, stale: chatModels.stale,
            automaticLimit: automaticReferenceLimit(selection, picked) }).options : null
    const blocked = studio.readOnly || !selection || updating || !picked || failed || !studio.visual.workspaceId
    const handoff = (session: CharacterChatSession) => {
        if (blocked || !opts || !picked || !selection || !studio.visual.workspaceId) return
        resumeCharacterChat({ ...session, studioScene: { selection, subjects, profileId: picked.profile_id,
            profileVersion: picked.row_version, maximum: opts.maxCredits ?? 0,
            ...(opts.offeringRevision && { offeringRevision: opts.offeringRevision }) } })
        setPage('character-chat', session.isDraft ? undefined : { hash: characterChatHash(studio.visual.workspaceId, session.id) })
    }
    const start = async (persona: Character) => {
        if (confirming) return
        setConfirming(true)
        try {
            const character = characters.find(row => row.id === cardId)
            if (!character) throw new Error('Unavailable character')
            handoff(await startCharacterChat(character, persona))
        } catch { setFailure('charaStudio.roomFailed') }
        finally { setConfirming(false) }
    }
    return <div className="grid min-w-0 gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="min-w-0 space-y-3">
            <Eyebrow tone="muted">{t('charaStudio.previousScene')}</Eyebrow>
            <div className="studio-canvas flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-line">
                {scene?.assets[0] ? <AuthenticatedImage alt={t('charaStudio.previousScene')} src={resourceUrl(scene.assets[0])}
                    className="size-full object-contain" /> : <p className="p-5 text-label text-parchment-300">{t('charaStudio.noScene')}</p>}
            </div>
            {!!scene?.references_used?.length && <div className="space-y-2">
                <Eyebrow tone="muted">{t('chatImages.visual.used')}</Eyebrow>
                <ReferenceList references={scene.references_used}
                    selection={scene.terms?.visual_revision === selection?.revision ? selection : undefined} />
            </div>}
            <Button variant="ghost" onClick={onBack} iconLeft={<Icon icon={ArrowLeft} />}>{t('charaStudio.backSheet')}</Button>
        </div>
        <div className="min-w-0 space-y-3 rounded-xl border border-line bg-ink-700 p-4">
            <h3 className="font-display text-h2 font-semibold">{t('charaStudio.nextScene')}</h3>
            <ImageModelPicker value={activeProfile} onChange={setChosen} scene="character"
                offered={{ models: chatModels.profiles, defaultId: chatModels.defaultId }} disabled={updating || !selection} />
            <p className="text-label text-parchment-200">{t(manualOnly ? 'charaStudio.manualOnly' : 'charaStudio.autoHelp')}</p>
            {!imagesEnabled && <Callout>{t('charaStudio.autoOff')}</Callout>}
            {!visual && <Callout>{t('chatImages.visual.textOnly')}</Callout>}
            {visual && selection && <ReferenceList references={selection.references} />}
            {!room && !primary && <Button variant="secondary" onClick={onReference}>{t('charaStudio.reference')}</Button>}
            {room && <Button size="sm" variant="secondary" disabled={!roomImages || studio.readOnly || updating}
                onClick={() => void refresh()}>{t('chatImages.visual.refresh')}</Button>}
            {failure && <Callout role="alert" tone="warning" action={<Button size="sm" variant="ghost"
                onClick={() => setVersion(v => v + 1)}>{t('common.tryAgain')}</Button>}>{t(failure)}</Callout>}
            <p role="status" className="text-label text-ember-300">
                {opts ? t('charaStudio.visibleMax', { n: opts.maxCredits }) : !selection ? t('common.loading')
                    : !selection.references.length ? t('charaStudio.labels.needsFace') : t(!picked || !canUseImage(picked, 'image_generation') ? 'chatImages.visual.modelMissing' : 'accountCredits.unavailable')}
            </p>
            {opts?.provider && <p className="text-caption text-parchment-200">{t('chatImages.visual.keyCost')}</p>}
            <Button full disabled={blocked || !opts} iconLeft={<Icon icon={MessageCircle} />}
                onClick={() => profile.requestProfile(picked, () => room ? handoff(room) : setPicker(true))}>{t('charaStudio.openChat')}</Button>
        </div>
        <PersonaPickerDialog open={picker} title={t('landing.persona.chatTitle')} actionLabel={t('landing.persona.startChat')}
            description={t('landing.persona.chatDescription')} error={failure && t(failure)} isConfirming={confirming}
            loading={personasLoading} characters={characters} onConfirm={start} onClose={() => setPicker(false)} />
    </div>
}
