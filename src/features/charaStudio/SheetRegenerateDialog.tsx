import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Images, RefreshCw } from 'lucide-react'
import { ImageModelPicker } from '@/features/imageProfiles/ImageModelPicker'
import { OwnedImagePickerDrawer } from '@/features/gallery/media/components/OwnedImagePickerDrawer'
import type { StudioRequest, VisualResource } from '@/shared'
import { ownedImageUrl } from '@/shared/imageAssets'
import { AuthenticatedImage, Button, Callout, Field, Icon, Input, Modal, Select, Textarea } from '@/ui/primitives'
import { StudioGenerate, type StudioProfile } from './StudioGenerate'
import { resourceUrl, resourcesOf, type Ratio, type StudioApi, type StudioProps, type Template } from './studioModel'
import { expressionNames, type SheetRecipe } from './editorDraft'

interface Props {
    studio: StudioProps
    slot: Template
    image: VisualResource
    portrait?: string
    profile: StudioProfile
    initial: SheetRecipe
    onChange: (recipe: SheetRecipe) => void
    onClose: () => void
    onName: () => void
    onBusy: (busy: boolean) => void
    onComplete: (id: string, request: StudioRequest, recipe: SheetRecipe) => void
}

// An edit of one cell usually has no portrait input. Follow the linked
// sheet versions back to the full generation instead of guessing from a
// different card, label, gallery position or the current public cover.
async function originalReference(api: StudioApi, image: VisualResource, versions: VisualResource[]) {
    const visited = new Set<string>()
    let item: VisualResource | undefined = image
    while (item && !visited.has(item.asset_id)) {
        const id: string = item.asset_id
        visited.add(id)
        const page = await api.listImageJobs({ assetId: id, limit: 1 })
        const job = page.items.find(job => job.assets.some(asset => asset.asset_id === id))
        const request = job?.studio
        const identity = request?.references?.find(input => input.usage === 'identity')
        if (identity) return identity.asset_id
        const parent: string | undefined = request?.position ? request.source_asset_id : item.parent_asset_id
        item = versions.find(r => r.asset_id === parent && r.kind === image.kind)
    }
}

export function SheetRegenerateDialog({ studio, slot, image, portrait, profile, initial,
    onChange, onClose, onName, onComplete, onBusy }: Props) {
    const { t } = useTranslation()
    const { api, workspaceId, library } = studio.visual
    const [busy, setBusy] = useState(false)
    const [picker, setPicker] = useState(false)
    const [failed, setFailed] = useState(false)
    const [lookup, setLookup] = useState<{ id?: string; error?: boolean }>()
    const [versions] = useState(() => resourcesOf(library))
    const [source] = useState(image)
    const update = (changes: Partial<SheetRecipe>) => onChange({ ...initial, ...changes })
    const count = slot.columns * slot.rows
    const facial = slot.kind === 'expressions'
    const expressions = facial ? expressionNames(t, count, initial.expressions) : undefined
    const invalid = expressions?.some(name => !name.trim())
    const known = initial.reference
    useEffect(() => {
        if (known !== undefined || !api) return
        let active = true
        // Let a dismissed dialog or the first StrictMode mount clean up
        // before starting a chain of history reads.
        void Promise.resolve().then(() => active ? originalReference(api, source, versions) : undefined).then(id => {
            if (active) setLookup({ id })
        }).catch(() => { if (active) setLookup({ error: true }) })
        return () => { active = false }
    }, [api, source, known, versions])
    const loading = known === undefined && !!api && !lookup
    const original = lookup?.id || portrait
    const reference = known ?? original ?? image.asset_id
    const select = (id: string) => {
        setFailed(false)
        update({ reference: id })
    }
    const direction = [
        expressions && t('charaStudio.orderedExpressions', {
            expressions: expressions.map((name, i) => (i + 1) + '. ' + name.trim()).join(', '),
        }),
        initial.direction.trim(),
    ].filter(Boolean).join(' ')
    const request: StudioRequest = {
        kind: slot.kind, mode: 'create', template_id: slot.id, destination: 'candidate',
        columns: slot.columns, rows: slot.rows,
        expected_visual_revision: studio.cardId ? studio.visual.saved?.revision : undefined,
        references: [
            ...(reference ? [{ asset_id: reference, usage: 'identity' as const }] : []),
            ...(initial.style ? [{ asset_id: initial.style, usage: 'style' as const }] : []),
        ],
    }
    const disabled = busy || studio.submitting || studio.readOnly || !!studio.visual.saving || !!studio.visual.problem
    const title = facial ? t('charaStudio.regenFacesTitle', { n: count }) : t('charaStudio.regenerateSet')
    return <>
        <Modal open onClose={() => { if (!busy && !picker) onClose() }} showClose={!busy} size="lg"
            initialFocus="panel" icon={<Icon icon={RefreshCw} size={19} className="text-arcane-300" />} title={title}
            footer={<div className="flex w-full items-start gap-2">
                <Button variant="secondary" disabled={busy} onClick={onClose}>{t('charaStudio.cancel')}</Button>
                <div className="min-w-0 flex-1">
                    {loading ? <p role="status" className="text-label text-parchment-200">{t('charaStudio.refPending')}</p>
                        : <StudioGenerate studio={studio} profile={profile} ratio={initial.ratio} request={request}
                            retry={initial.retry} setRetry={retry => update({ retry })}
                            instruction={direction} disabled={!!(disabled || invalid || failed)}
                            actionLabel={facial ? t('charaStudio.createFaces', { n: count }) : t('charaStudio.createReplacement')}
                            onBusy={value => { setBusy(value); onBusy(value) }} onName={onName}
                            onComplete={(id, spec) => onComplete(id, spec, { ...initial, reference, expressions, retry: undefined })} />}
                </div>
            </div>}>
            <div className="space-y-4">
                <p className="text-label text-parchment-200">{t('charaStudio.regenSafety')}</p>
                <div className="flex items-center gap-3">
                    <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-ink-900">
                        {!loading && reference && <AuthenticatedImage key={reference} src={ownedImageUrl(reference)} alt={t('charaStudio.identityRef')}
                            className="size-full object-contain" onError={() => setFailed(true)} />}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="mb-1 text-label font-semibold">{t(reference === image.asset_id ? 'charaStudio.currentSet'
                            : reference === original ? 'charaStudio.sourcePortrait' : reference ? 'charaStudio.identityRef' : 'charaStudio.textOnly')}</p>
                        <Button variant="secondary" size="sm" disabled={disabled || !workspaceId}
                            iconLeft={<Icon icon={Images} size={15} />} onClick={() => setPicker(true)}>
                            {t('charaStudio.otherImage')}
                        </Button>
                    </div>
                    <AuthenticatedImage src={resourceUrl(image)} alt={t('charaStudio.currentSet')}
                        className="hidden h-16 w-28 rounded-md bg-ink-900 object-contain sm:block" />
                </div>
                {(failed || lookup?.error && known === undefined) && <Callout tone="warning">{t('charaStudio.refMissing')}</Callout>}
                {expressions && <fieldset className="space-y-2">
                    <legend className="text-label font-semibold">{t('charaStudio.expressionOrder')}</legend>
                    <div className="grid grid-cols-2 gap-2">
                        {expressions.map((name, i) => <label key={i} className="flex min-w-0 items-center gap-1.5">
                            <span className="w-4 shrink-0 text-center text-label font-semibold text-ember-300">{i + 1}</span>
                            <Input aria-label={t('charaStudio.expressionInput', { n: i + 1 })} disabled={disabled}
                                value={name} onChange={event => update({ expressions: expressions.map((v, n) => n === i ? event.target.value : v) })} />
                        </label>)}
                    </div>
                    <p role={invalid ? 'alert' : undefined} className="text-caption text-parchment-200">
                        {t(invalid ? 'charaStudio.missingExpression' : 'charaStudio.sheetNotes')}
                    </p>
                </fieldset>}
                <Field label={t('charaStudio.directionSet')}>
                    <Textarea rows={2} disabled={disabled} value={initial.direction} placeholder={t('charaStudio.directionExample')}
                        onChange={event => update({ direction: event.target.value })} />
                </Field>
                <ImageModelPicker variant="chip" priceNote={t('charaStudio.priceAtAction')} value={profile.chosen} onChange={profile.select} disabled={disabled} />
                <details>
                    <summary className="cursor-pointer text-label text-parchment-200">{t('charaStudio.settings')} · {initial.ratio}</summary>
                    <div className="mt-2 space-y-3">
                        <Field label={t('charaStudio.format')}>
                            <Select value={initial.ratio} size="sm" disabled={disabled}
                                options={['16:9', '3:4', '1:1'].map(value => ({ value, label: value }))}
                                onChange={ratio => update({ ratio: ratio as Ratio })} />
                        </Field>
                        <div className="flex flex-wrap gap-1">
                            {reference !== image.asset_id && <Button variant="secondary" size="sm" disabled={disabled}
                                onClick={() => select(image.asset_id)}>{t('charaStudio.useSheetAsRef')}</Button>}
                            {original && reference !== original && <Button variant="secondary" size="sm" disabled={disabled}
                                onClick={() => select(original)}>{t('charaStudio.usePortrait')}</Button>}
                            {reference && <Button variant="ghost" size="sm" disabled={disabled}
                                onClick={() => select('')}>{t('charaStudio.textOnly')}</Button>}
                            {initial.style && <Button variant="secondary" size="sm" disabled={disabled}
                                onClick={() => update({ style: '' })}>{t('charaStudio.removeStyle')}</Button>}
                        </div>
                    </div>
                </details>
            </div>
        </Modal>
        {api && workspaceId && picker && <OwnedImagePickerDrawer open purpose="studio" api={api} workspaceId={workspaceId}
            sessionKey={studio.cardId ?? 'new'} initialAssetId={reference} onChoose={select} onClose={() => setPicker(false)} />}
    </>
}
