import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Images } from 'lucide-react'
import type { ImageProfile, SceneSubject, VisualSelection } from '@/shared'
import { Button, Callout, Icon, Modal } from '@/ui/primitives'
import { useCredits } from '@/features/credits/context'
import { imageInputLimit } from '@/features/credits/imagePrice'
import { inputCount, sceneOptions } from '../utils/manualScene'
import { SceneReferences } from './SceneReferences'

interface Props {
    selection: VisualSelection
    selected: SceneSubject[]
    onChoose: (next: SceneSubject[] | undefined) => void
    profile: ImageProfile
    once: boolean
    disabled: boolean
}

export function NextScene(props: Props) {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    return <div className="flex flex-wrap items-center gap-1">
        <Button size="sm" variant="secondary" iconLeft={<Icon icon={Images} size={15} />}
            disabled={props.disabled} onClick={() => setOpen(true)}>
            {t('charaStudio.nextScene')} · {props.selected.length}
        </Button>
        {props.once && <Button variant="ghost" size="sm" disabled={props.disabled} onClick={() => props.onChoose(undefined)}>
            {t('charaStudio.resetScene')}
        </Button>}
        {open && <EditScene {...props} onClose={() => setOpen(false)} />}
    </div>
}

function EditScene({ selection, selected, onChoose, profile, onClose }: Props & { onClose: () => void }) {
    const { t } = useTranslation()
    const [choices, setChoices] = useState(selected)
    const { balance, failed } = useCredits()
    const count = inputCount(selection, choices)
    const terms = failed ? null : sceneOptions(profile, balance, undefined, selection, choices)
    return <Modal open onClose={onClose} title={t('charaStudio.nextScene')} size="lg"
        footer={<>
            <Button variant="ghost" onClick={onClose}>{t('charaStudio.cancel')}</Button>
            <Button disabled={!terms} onClick={() => { onChoose(choices); onClose() }}>{t('charaStudio.useOnce')}</Button>
        </>}>
        <p className="mb-4 text-label text-parchment-200">{t('charaStudio.autoHelp')}</p>
        <SceneReferences selection={selection} selected={choices} onSelect={setChoices} confirmText={count === null} />
        {count === null ? <Callout tone="warning">{t('chatImages.visual.missing')}</Callout>
            : count > imageInputLimit(profile) ? <Callout tone="warning">{t('charaStudio.refLimit', { count, max: imageInputLimit(profile) })}</Callout>
            : <p className="mt-4 text-label text-ember-300">{terms ? t('charaStudio.max', { n: terms.maxCredits }) : t('accountCredits.unavailable')}</p>}
    </Modal>
}
