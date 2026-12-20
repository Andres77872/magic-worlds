import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { VisualSuggestion } from '@/shared'
import { ConfirmDialog } from '@/ui/components'
import { Drawer } from '@/ui/primitives'
import CharaStudio from './CharaStudio'
import type { StudioProps } from './studioModel'

export type AssistantCharacter = Pick<StudioProps, 'name' | 'race' | 'description' | 'cover' | 'cardId' | 'visual' |
    'persona' | 'imageChoice' | 'readOnly' | 'submitting' | 'onIdentity' | 'onSave' | 'error'>

interface Props {
    character: AssistantCharacter
    idea: VisualSuggestion
    onClose: () => void
    onDirty?: (dirty: boolean) => void
    /** A new draft made here has no separate form to hold it after closing. */
    ownsDraft?: boolean
}

const noop = () => {}

/** The chat and its unsent message stay mounted. Only Studio submits and applies image jobs. */
export default function AssistantStudioDialog({ character, idea, onClose, ownsDraft, onDirty }: Props) {
    const { t } = useTranslation()
    const [suggestion, setSuggestion] = useState<VisualSuggestion | undefined>(idea)
    const [busy, setBusy] = useState(false)
    const [dirty, setDirty] = useState(false)
    const [confirm, setConfirm] = useState(false)
    const scroll = useRef<HTMLDivElement>(null)
    const locked = busy || character.submitting || character.visual.saving
    const pending = !!ownsDraft && (!!(!character.cardId && character.name.trim()) || character.visual.dirty)
    const close = () => {
        if (locked) return
        if (dirty || pending) setConfirm(true)
        else onClose()
    }
    return <>
        <Drawer open onClose={close} showClose={false} label={t('charaStudio.title')} bodyRef={scroll}
            className="max-w-screen-2xl!" bodyClassName="flex flex-col p-0!">
            <CharaStudio {...character} assistant={{ onBusy: setBusy, scroll, onDirty }}
                onHome={close} onBack={close} guided={false} onGuided={noop} onChatHost={noop}
                onDirty={setDirty} suggestion={suggestion} onSuggestion={setSuggestion} />
        </Drawer>
        <ConfirmDialog visible={confirm} title={t('charaStudio.leaveEditor')} variant="danger"
            message={t('charaStudio.assistant.leave')} onCancel={() => setConfirm(false)} onConfirm={onClose}
            confirmLabel={t('charaStudio.leaveEdit')} cancelLabel={t('charaStudio.stayEditor')} />
    </>
}
