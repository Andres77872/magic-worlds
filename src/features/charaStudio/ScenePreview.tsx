import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, MessageCircle, Sparkles } from 'lucide-react'
import { useData, useNavigation } from '@/app/hooks'
import { characterChatParticipantIds } from '@/features/characterChat/codexParticipants'
import { characterChatHash } from '@/features/gallery/galleryLinks'
import { canUseImage } from '@/shared/ai/mediaOffers'
import { imageInputLimit } from '@/features/credits/imagePrice'
import { useCredits } from '@/features/credits/context'
import { ImageModelPicker } from '@/features/imageProfiles/ImageModelPicker'
import { useChatImageProfiles } from '@/features/interaction/hooks/useChatImageProfiles'
import { readChatImagesEnabled } from '@/features/interaction/hooks/useChatImageSettings'
import { useChatModels } from '@/shared/ai/chatModels'
import { readHistory } from '@/features/interaction/chatSessionConfig'
import { supportsReference } from '@/features/imageProfiles/imageProfileModel'
import { SceneReferences } from '@/features/interaction/components/SceneReferences'
import { ChatImageDetailsDialog } from '@/features/interaction/components/ChatImageDetailsDialog'
import { useChatImages } from '@/features/interaction/hooks/useChatImages'
import { inputCount, sceneOptions, subjectsFromReferences } from '@/features/interaction/utils/manualScene'
import type { Character, CharacterChatSession, ChatImageGeneration, SceneSubject, StoredConversationMessage, VisualSelection } from '@/shared'
import { PersonaPickerDialog } from '@/ui/components'
import { AuthenticatedImage, Button, Callout, Eyebrow, Field, Icon, Select } from '@/ui/primitives'
import { chatDisplayTitle } from '@/utils/chatTitle'
import { resourcesOf, resourceUrl, type StudioProps, type StudioApi } from './studioModel'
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
    useEffect(() => { void ensurePlayCatalog('chats') }, [ensurePlayCatalog])
    const rooms = characterChats.filter(room => cardId && !room.isDraft && (characterChatParticipantIds(room).has(cardId)
        || room.codexCards?.some(card => card.enabled && card.cardId === cardId && card.kind === 'character')))
    const [chosenId, setChosenId] = useState<string>()
    const selected = chosenId === '' ? undefined : rooms.find(room => room.id === chosenId) ?? rooms[0]
    const options = rooms.map(room => ({ value: room.id, label: chatDisplayTitle(room) || t('characterChat.fallbackTitle') }))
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
    const { characters, startCharacterChat, resumeCharacterChat } = useData()
    const [picker, setPicker] = useState(false)
    const [confirming, setConfirming] = useState(false)
    const [review, setReview] = useState(false)
    const [failure, setFailure] = useState<string>()
    const [roomImages, setRoomImages] = useState<VisualSelection>()
    const [last, setLast] = useState<StoredConversationMessage>()
    const [previous, setPrevious] = useState<ChatImageGeneration>()
    const [version, setVersion] = useState(0)
    const [updating, setUpdating] = useState(false)
    const [custom, setCustom] = useState<SceneSubject[]>()
    const { balance, failed } = useCredits()
    const { library } = studio.visual
    const primary = library.primary_asset_id
    // A draft room pins only on first send. Describe its expected choice without
    // creating a room or sharing a file just because the preview was opened.
    const local: VisualSelection = { revision: 0, references: primary ? [{
        name: studio.name, card_id: cardId, role: 'character', asset_id: primary,
        views: resourcesOf(library).map(({ asset_id, label, kind, cells }) => ({ asset_id, label, kind, cells })),
    }] : [] }
    const chatId = Number(room?.id)
    const chatModels = useChatImageProfiles(true)
    const roomChoice = useChatModels(room ? { basePath: 'character-chats', sessionId: chatId, workspaceId: studio.visual.workspaceId } : null)
    const [chosen, setChosen] = useState<string | null | undefined>()
    const activeProfile = chosen === undefined ? roomChoice.imageProfileId : chosen
    const imagesEnabled = readChatImagesEnabled('character', room?.id ?? null)
    const jobs = useChatImages({ api, basePath: 'character-chats', sessionId: chatId, workspaceId: studio.visual.workspaceId ?? undefined,
        active: !!room, enabled: !!room })
    useEffect(() => {
        if (!chatId) return
        let current = true
        void readHistory({ basePath: 'character-chats', sessionId: chatId, workspaceId: studio.visual.workspaceId }, () => api.getCharacterChatMessages(chatId)).then(history => {
            if (!current) return
            if (history.chat_id !== chatId || !history.visual_selection) throw new Error('Invalid room')
            setRoomImages(history.visual_selection)
            const replies = history.messages.filter(m => m.role === 'assistant' && m.status === 'completed').reverse()
            setLast(replies[0])
            setPrevious(replies.map(row => row.image_generations?.slice().reverse().find(item => item.status === 'completed' && item.assets?.[0]))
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
            setCustom(undefined)
            setFailure(undefined)
        } catch { setFailure('chatImages.visual.refreshError') }
        finally { setUpdating(false) }
    }
    const selection = room ? roomImages : local
    const picked = chatModels.profiles.find(model => model.profile_id === (activeProfile ?? chatModels.defaultId))
    const visual = supportsReference(picked)
    const manualOnly = visual && selection?.automatic_references === false
    const pinned = selection?.references.find(r => r.card_id === cardId)
    const subjects = custom ?? subjectsFromReferences(pinned ? [pinned] : [], selection)
    const count = visual ? inputCount(selection, subjects) : 0
    const opts = picked && canUseImage(picked, 'image_generation') && !failed && selection
        ? sceneOptions(picked, balance, undefined, selection, visual ? subjects : []) : null
    const automatic = manualOnly && picked ? sceneOptions(picked, balance) : opts
    const blocked = studio.readOnly || !selection || updating || !picked || failed || !studio.visual.workspaceId
    const handoff = (session: CharacterChatSession) => {
        if (blocked || !automatic || !picked || !selection || !studio.visual.workspaceId) return
        resumeCharacterChat({ ...session, studioScene: { selection, subjects: visual && !manualOnly ? subjects : [], profileId: picked.profile_id,
            profileVersion: picked.row_version, maximum: automatic.maxCredits ?? 0,
            ...(automatic.offeringRevision && { offeringRevision: automatic.offeringRevision }) } })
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
    const job = last ? jobs.views.get(last.message_id) : undefined
    const latest = job?.generations[job.generations.length - 1]
    const scene = latest?.status === 'completed' ? latest : previous
    const prompt = (last?.metadata.turn_metadata as { imagePrompt?: unknown } | undefined)?.imagePrompt
    return <div className="grid min-w-0 gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="min-w-0 space-y-3">
            <Eyebrow tone="muted">{t('charaStudio.previousScene')}</Eyebrow>
            <div className="studio-canvas flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-line">
                {scene?.assets[0] ? <AuthenticatedImage alt={t('charaStudio.previousScene')} src={resourceUrl(scene.assets[0])}
                    className="size-full object-contain" /> : <p className="p-5 text-label text-parchment-300">{t('charaStudio.noScene')}</p>}
            </div>
            {latest && latest.status !== 'completed' && <p role="status" className="text-label text-parchment-200">
                {t('chatImages.details.status.' + latest.status)}
            </p>}
            {last && <Button variant="secondary" disabled={blocked || !opts || !!(latest && ['pending', 'in_progress', 'mirroring'].includes(latest.status))}
                onClick={() => setReview(true)} iconLeft={<Icon icon={Sparkles} />}>{t('charaStudio.manualScene')}</Button>}
            <Button variant="ghost" onClick={onBack} iconLeft={<Icon icon={ArrowLeft} />}>{t('charaStudio.backSheet')}</Button>
        </div>
        <div className="min-w-0 space-y-3 rounded-xl border border-line bg-ink-700 p-4">
            <h3 className="font-display text-h2 font-semibold">{t('charaStudio.nextScene')}</h3>
            <ImageModelPicker value={activeProfile} onChange={setChosen} scene="character"
                offered={{ models: chatModels.profiles, defaultId: chatModels.defaultId }} disabled={updating || !selection} />
            <p className="text-label text-parchment-200">{t(manualOnly ? 'charaStudio.manualOnlyStudio' : 'charaStudio.autoHelp')}</p>
            {!imagesEnabled && <Callout>{t('charaStudio.autoOff')}</Callout>}
            {!visual && <Callout>{t('chatImages.visual.textOnly')}</Callout>}
            {visual && selection && <SceneReferences selection={selection} selected={subjects} onSelect={setCustom}
                disabled={studio.readOnly || updating} confirmText={count === null} />}
            {!room && !primary && <Button variant="secondary" onClick={onReference}>{t('charaStudio.reference')}</Button>}
            {room && <Button size="sm" variant="secondary" disabled={!roomImages || studio.readOnly || updating}
                onClick={() => void refresh()}>{t('chatImages.visual.refresh')}</Button>}
            {failure && <Callout role="alert" tone="warning" action={<Button size="sm" variant="ghost"
                onClick={() => setVersion(v => v + 1)}>{t('common.tryAgain')}</Button>}>{t(failure)}</Callout>}
            <p role="status" className="text-label text-ember-300">
                {opts ? t(manualOnly ? 'charaStudio.manualCost' : 'charaStudio.max', { n: opts.maxCredits }) : !selection ? t('common.loading')
                    : count == null ? t('chatImages.visual.missing') : count > imageInputLimit(picked) ? t('charaStudio.refLimit', { count, max: imageInputLimit(picked) })
                    : t(!picked || !canUseImage(picked, 'image_generation') ? 'chatImages.visual.modelMissing' : 'accountCredits.unavailable')}
            </p>
            {opts?.provider && <p className="text-caption text-parchment-200">{t('chatImages.visual.keyCost')}</p>}
            <Button full disabled={blocked || !automatic} iconLeft={<Icon icon={MessageCircle} />}
                onClick={() => profile.requestProfile(picked, () => room ? handoff(room) : setPicker(true))}>{t(manualOnly ? 'charaStudio.openChat' : 'charaStudio.toChat')}</Button>
        </div>
        {review && last && <ChatImageDetailsDialog scene={{ messageId: last.message_id, prompt: typeof prompt === 'string' ? prompt : '' }}
            generation={null} visual={selection} initialSubjects={subjects} group={room?.kind === 'character_group'}
            profiles={chatModels.profiles} defaultId={chatModels.defaultId} chatProfileId={picked?.profile_id ?? null}
            canGenerate={!studio.readOnly && !chatModels.saving} failure={job?.startFailure} onClose={() => setReview(false)}
            stale={chatModels.stale} onReloadModels={chatModels.reload} onRecover={() => jobs.recover(last.message_id)}
            onRegenerate={options => jobs.regenerate(last.message_id, options)} />}
        <PersonaPickerDialog open={picker} title={t('landing.persona.chatTitle')} actionLabel={t('landing.persona.startChat')}
            description={t('landing.persona.chatDescription')} error={failure && t(failure)} isConfirming={confirming}
            characters={characters} onConfirm={start} onClose={() => setPicker(false)} />
    </div>
}
