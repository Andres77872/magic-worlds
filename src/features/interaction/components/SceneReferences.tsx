import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ImageOff, RefreshCw } from 'lucide-react'
import { useAuthenticatedMediaUrl } from '@/infrastructure/api/useAuthenticatedMediaUrl'
import type { SceneReference, SceneSubject, SceneView, VisualSelection } from '@/shared'
import { ownedImageUrl } from '@/shared/imageAssets'
import { viewLabels } from '@/shared/visualReferences'
import { AuthenticatedImage, Button, Icon, cx } from '@/ui/primitives'

function ReferenceThumbnail({ reference, views }: { reference: SceneReference; views?: SceneView[] }) {
    const { t } = useTranslation()
    const [missing, setMissing] = useState(false)
    const describe = (kind: 'expression' | 'pose') => {
        const choice = reference[kind]
        if (!choice) return ''
        const view = views?.find(item => item.asset_id === choice.asset_id && item.kind === kind + 's')
        const label = view && viewLabels(view, t)[choice.position - 1]
        const number = t('charaStudio.' + kind + 'Number', { n: choice.position })
        return ' · ' + (label ? number + ' (' + label + ')' : number)
    }
    return <>
        <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-ink-800">
            {missing ? <Icon icon={ImageOff} size={18} /> :
                <AuthenticatedImage src={ownedImageUrl(reference.asset_id)} alt="" className="size-full object-contain"
                    onError={() => setMissing(true)} />}
        </span>
        <span className="min-w-0 text-left">
            <span className="block break-words font-semibold text-parchment-50">{reference.name}</span>
            <span className="block text-caption text-parchment-300">
                {t(missing ? 'chatImages.visual.previewFailed' : `chatImages.visual.${reference.role}`)}
                {describe('expression')}{describe('pose')}
            </span>
        </span>
    </>
}

export function ReferenceList({ references, selection }: { references: SceneReference[]; selection?: VisualSelection }) {
    return <ul className="flex flex-wrap gap-3 text-label">
        {references.map(ref => <li key={ref.card_id + ref.asset_id} className="flex min-w-0 items-center gap-2">
            <ReferenceThumbnail reference={ref} views={selection?.references.find(item => item.card_id === ref.card_id)?.views} />
        </li>)}
    </ul>
}

export function RefreshReferences({ onRefresh, onBusy, disabled }: {
    onRefresh: () => Promise<void>
    onBusy?: (busy: boolean) => void
    disabled?: boolean
}) {
    const { t } = useTranslation()
    const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle')
    const refresh = async () => {
        setStatus('loading')
        onBusy?.(true)
        try {
            await onRefresh()
            setStatus('ready')
        } catch {
            setStatus('failed')
        } finally {
            onBusy?.(false)
        }
    }
    return <div className="space-y-1">
        <Button size="sm" variant="ghost" className="max-w-full whitespace-normal" iconLeft={<Icon icon={RefreshCw} size={14} />}
            disabled={disabled || status === 'loading'} onClick={() => void refresh()}>
            {t(status === 'loading' ? 'chatImages.visual.refreshing' : 'chatImages.visual.refresh')}
        </Button>
        {status === 'ready' && <p role="status" className="text-caption text-parchment-200">{t('chatImages.visual.refreshed')}</p>}
        {status === 'failed' && <p role="alert" className="text-caption text-amber-500">{t('chatImages.visual.refreshError')}</p>}
    </div>
}

interface SceneReferencesProps {
    selection: VisualSelection
    selected: SceneSubject[]
    onSelect: (subjects: SceneSubject[]) => void
    confirmText?: boolean
    disabled?: boolean
}

export function SceneReferences({ selection, selected, onSelect, confirmText, disabled }: SceneReferencesProps) {
    const { t } = useTranslation()
    if (!selection.references.length && !confirmText) return <p className="text-label text-parchment-300">{t('chatImages.visual.noSelection')}</p>
    const textOnly = !selected.length && !confirmText
    const toggle = (ref: SceneReference) => {
        if (!confirmText && selected.some(s => s.card_id === ref.card_id)) onSelect(selected.filter(s => s.card_id !== ref.card_id))
        else onSelect([...(confirmText ? [] : selected), { card_id: ref.card_id, revision: selection.revision }])
    }
    return <fieldset disabled={disabled} className="min-w-0 space-y-3">
        <legend className="mb-2 text-label text-parchment-200">{t('chatImages.visual.select')}</legend>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            {selection.references.map((ref, i) => {
                const match = selected.find(s => s.card_id === ref.card_id)
                const active = !!match && !confirmText
                return <Button key={ref.card_id + ref.asset_id} size="sm" variant="secondary" aria-pressed={active}
                    className={cx('min-h-16 min-w-0 justify-start gap-3 whitespace-normal', active && 'border-ember-500 bg-ember-500/10')}
                    onClick={() => toggle(ref)}>
                    <ReferenceThumbnail key={match?.variant_asset_id ?? ref.asset_id} reference={active && match.variant_asset_id ? { ...ref, asset_id: match.variant_asset_id } : ref} />
                    {selection.references.some(other => other.card_id !== ref.card_id && other.name === ref.name) && <span>#{i + 1}</span>}
                    {active && <Icon icon={Check} size={16} className="ml-auto shrink-0 text-ember-400" />}
                </Button>
            })}
            <Button size="sm" variant="secondary" aria-pressed={textOnly} onClick={() => onSelect([])}
                className={cx('min-h-12 whitespace-normal', textOnly && 'border-ember-500 bg-ember-500/10')}>
                {textOnly && <Icon icon={Check} size={16} className="text-ember-400" />}
                {t('chatImages.visual.none')}
            </Button>
        </div>
        {!confirmText && selected.map(choice => {
            const ref = selection.references.find(item => item.card_id === choice.card_id)
            if (!ref?.views?.length) return null
            const repeated = selection.references.some(item => item.card_id !== ref.card_id && item.name === ref.name)
            const label = repeated ? `${ref.name} #${selection.references.indexOf(ref) + 1}` : ref.name
            return <SubjectViews key={choice.card_id} reference={ref} choice={choice} label={label} showName={selected.length > 1}
                onChange={value => onSelect(selected.map(item => item.card_id === value.card_id ? value : item))} />
        })}
    </fieldset>
}

/** Only an immutable view id and position are sent. The room keeps the original boundaries. */
function SubjectViews({ reference, choice, onChange, label, showName }: {
    label: string; showName: boolean
    reference: SceneReference; choice: SceneSubject; onChange: (value: SceneSubject) => void
}) {
    const { t } = useTranslation()
    const variants = reference.views?.filter(v => !v.cells?.length && v.asset_id !== reference.asset_id) ?? []
    const sheets = reference.views?.filter(v => v.cells?.length && (v.kind === 'expressions' || v.kind === 'poses')) ?? []
    if (!variants.length && !sheets.length) return null
    const style = 'flex min-w-0 flex-col items-center gap-1 rounded-md border border-line bg-ink-900 p-1 text-caption text-parchment-200 hover:border-ember-400 aria-pressed:border-ember-500 aria-pressed:text-ember-300'
    return <div role="group" aria-label={label} className="space-y-3 rounded-lg border border-line bg-ink-800 p-3">
        {showName && <p className="text-label font-semibold text-ember-300 [overflow-wrap:anywhere]">
            {label} · {t('chatImages.visual.' + reference.role)}
        </p>}
        {!!variants.length && <div>
            <p className="mb-1 text-label">{t('charaStudio.identityRef')}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[{ asset_id: reference.asset_id, label: t('charaStudio.primary') }, ...variants].map((view, index) =>
                    <button type="button" className={style} key={view.asset_id}
                        aria-pressed={(choice.variant_asset_id || reference.asset_id) === view.asset_id} onClick={() => {
                            const next = { ...choice }
                            if (index) next.variant_asset_id = view.asset_id
                            else delete next.variant_asset_id
                            onChange(next)
                        }}>
                        <AuthenticatedImage alt="" src={ownedImageUrl(view.asset_id)} className="h-14 w-full rounded-sm object-contain" />
                        <span className="w-full whitespace-normal [overflow-wrap:anywhere]">{view.label || t('charaStudio.variant', { n: index + 1 })}</span>
                    </button>)}
            </div>
        </div>}
        {sheets.map(view => <SheetChoices key={view.asset_id} view={view} choice={choice} onChange={onChange} />)}
    </div>
}

/** Fetch the protected sheet once for all of its local thumbnails. */
function SheetChoices({ view, choice, onChange }: {
    view: SceneView; choice: SceneSubject; onChange: (value: SceneSubject) => void
}) {
    const { t } = useTranslation()
    const key = view.kind === 'poses' ? 'pose' : 'expression'
    const pick = choice[key]
    const { src, error } = useAuthenticatedMediaUrl(ownedImageUrl(view.asset_id), 'image/*')
    const style = 'flex min-w-0 flex-col items-center gap-1 rounded-sm border border-line bg-ink-900 p-0.5 text-caption text-parchment-200 hover:border-ember-400 aria-pressed:border-ember-500 aria-pressed:text-ember-300'
    return <div>
        <p className="mb-1 text-label">{view.label || t('charaStudio.' + view.kind)}</p>
        {error && <p role="status" className="text-caption text-amber-500">{t('chatImages.visual.previewFailed')}</p>}
        <div className={cx('grid gap-1', key === 'pose' ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-4 sm:grid-cols-8')}>
            {view.cells?.map((cell, index) => {
                const position = index + 1
                const active = pick?.asset_id === view.asset_id && pick.position === position
                const label = t('charaStudio.' + key + 'Number', { n: position })
                return <button key={position} type="button" className={style} aria-pressed={active} aria-label={label}
                    onClick={() => {
                        const next = { ...choice }
                        if (active) delete next[key]
                        else next[key] = { asset_id: view.asset_id, position }
                        onChange(next)
                    }}>
                    <span className={cx('relative block w-full overflow-hidden rounded-xs', key === 'pose' ? 'aspect-[2/3]' : 'aspect-square')}>
                        {src && <img src={src} alt="" className="absolute max-w-none" style={{
                            left: -100 * cell.x / cell.width + '%', top: -100 * cell.y / cell.height + '%',
                            width: 100 / cell.width + '%', height: 100 / cell.height + '%',
                        }} />}
                    </span>
                    <span>{position}{active && ' ✓'}</span>
                </button>
            })}
        </div>
    </div>
}
