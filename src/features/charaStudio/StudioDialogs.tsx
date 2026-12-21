import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookmarkCheck, CirclePlus, Images, Pencil, RefreshCw } from 'lucide-react'
import { AuthenticatedImage, Button, Callout, Drawer, Field, Icon, Input, Modal, Select, Textarea } from '@/ui/primitives'
import type { ImageJobPublic, VisualKind, VisualResource, VisualTemplate } from '@/shared'
import { generateUUID } from '@/utils/uuid'
import { EXTRA, MAX_GRID_CELLS, preset, resourceUrl, resourcesOf, validGrid, type Identity, type StudioProps } from './studioModel'

export function IdentityDialog({ studio, onClose, save }: { studio: StudioProps; onClose: () => void; save: boolean }) {
    const { t } = useTranslation()
    const [identity, set] = useState<Identity>({ name: studio.name, description: studio.description, race: studio.race })
    // A card that does not exist yet needs its description too: the server refuses it without one.
    const needsText = save && !studio.cardId
    return <Modal open onClose={onClose} title={t('charaStudio.editIdentity')} icon={<Icon icon={Pencil} />}
        footer={<><Button variant="ghost" onClick={onClose}>{t('charaStudio.cancel')}</Button>
            <Button type="submit" form="studio-identity"
                disabled={!identity.name.trim() || save && !identity.race.trim() || needsText && !identity.description.trim()}>
                {t(save ? 'charaStudio.save' : 'charaStudio.apply')}
            </Button></>}>
        <form id="studio-identity" className="space-y-4" onSubmit={e => { e.preventDefault(); studio.onIdentity(identity, save); onClose() }}>
            {save && <p className="text-label text-ember-300">
                {t(needsText ? 'creatorAids.minimum.studioHint' : 'charaStudio.nameAndRace')}
            </p>}
            <Field label={t('creation.character.fieldsForm.nameLabel')}>
                <Input required value={identity.name} onChange={e => set({ ...identity, name: e.target.value })} />
            </Field>
            <Field label={t('creation.character.fieldsForm.raceLabel')}>
                <Input required={save} value={identity.race} onChange={e => set({ ...identity, race: e.target.value })} />
            </Field>
            <Field label={t('creation.character.fieldsForm.descriptionLabel')}>
                <Textarea rows={5} required={needsText} value={identity.description} placeholder={t('charaStudio.details')}
                    onChange={e => set({ ...identity, description: e.target.value })} />
            </Field>
        </form>
    </Modal>
}

export function TemplateDialog({ studio, onClose, onAdd }: {
    studio: StudioProps; onClose: () => void; onAdd: (slot: VisualTemplate) => void
}) {
    const { t } = useTranslation()
    const [draft, set] = useState(() => preset('angles', t))
    const allowed = validGrid(draft.columns, draft.rows)
    const add = async () => {
        const template = { ...draft, id: generateUUID(), label: draft.label.trim(), direction: draft.direction.trim() }
        const { library, write } = studio.visual
        if (await write({ ...library, templates: [...library.templates ?? [], template] })) onAdd(template)
    }
    return <Modal open onClose={onClose} title={t('charaStudio.template')} icon={<Icon icon={CirclePlus} />}
        footer={<><Button variant="ghost" onClick={onClose}>{t('charaStudio.cancel')}</Button>
            <Button disabled={!allowed || !draft.label.trim() || studio.visual.saving} onClick={() => void add()}>
                {t('charaStudio.add')}
            </Button></>}>
        <div className="space-y-4">
            <Field label={t('charaStudio.layout')}>
                <Select value={draft.kind} options={EXTRA.map(kind => ({ value: kind, label: t('charaStudio.' + kind) }))}
                    onChange={kind => set(preset(kind as VisualKind, t))} />
            </Field>
            <Field label={t('charaStudio.label')}>
                <Input value={draft.label} onChange={e => set({ ...draft, label: e.target.value })} />
            </Field>
            <Field label={t('charaStudio.reuse')} helper={t('charaStudio.customHelp')}>
                <Textarea rows={3} value={draft.direction} onChange={e => set({ ...draft, direction: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
                {(['columns', 'rows'] as const).map(key => <Field key={key} label={t('charaStudio.' + key)}>
                    <Input type="number" min={1} value={draft[key] || ''}
                        onChange={e => set({ ...draft, [key]: Number(e.target.value) })} />
                </Field>)}
            </div>
            {!allowed && <p role="alert" className="text-label text-blood-300">{t('charaStudio.gridLimit', { n: MAX_GRID_CELLS })}</p>}
            {studio.visual.problem && <Callout role="alert" tone="warning">{t('chatImages.visual.' + studio.visual.problem)}</Callout>}
        </div>
    </Modal>
}

export function ReferenceDialog({ studio, onClose, onGallery }: { studio: StudioProps; onClose: () => void; onGallery: () => void }) {
    const { t } = useTranslation()
    const { library, write, saving, problem } = studio.visual
    const select = async (image: VisualResource | null) => {
        if (await write({ ...library, primary_asset_id: image?.asset_id ?? null })) onClose()
    }
    const disabled = studio.readOnly || saving || !!problem
    const identities = resourcesOf(library).filter(item => !item.cells?.length)
    return <Modal open onClose={onClose} size="lg" title={t('charaStudio.reference')} icon={<Icon icon={BookmarkCheck} />}
        footer={<><Button variant="secondary" disabled={disabled} onClick={onGallery} iconLeft={<Icon icon={Images} />}>
            {t('charaStudio.gallery')}
        </Button>
            {library.primary_asset_id && <Button variant="ghost" disabled={disabled} onClick={() => void select(null)}>
                {t('charaStudio.unmark')}
            </Button>}</>}>
        <p className="mb-4 text-label text-parchment-200">{t('charaStudio.referenceHelp')}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {identities.map((item, i) => <Button variant="secondary" className="h-auto flex-col p-2 aria-pressed:border-ember-400"
                key={item.asset_id} disabled={disabled} aria-pressed={item.asset_id === library.primary_asset_id} onClick={() => void select(item)}>
                <AuthenticatedImage alt="" src={resourceUrl(item)} className="aspect-square w-full rounded-md object-contain" />
                <span className="w-full truncate">{item.label || t('charaStudio.' + item.kind)} · {identities.length - i}</span>
            </Button>)}
        </div>
        {problem && <Callout role="alert" tone="warning">{t('chatImages.visual.' + problem)}</Callout>}
    </Modal>
}

export function StudioHistory({ studio, onOpen, onClose, savedDrafts, onReview, onVersion }: {
    studio: StudioProps; onOpen: (job: ImageJobPublic) => void; onClose: () => void
    savedDrafts: VisualResource[]
    onReview: (draft: VisualResource) => void
    onVersion: (image: VisualResource) => void
}) {
    const { t } = useTranslation()
    const [items, setItems] = useState<ImageJobPublic[]>([])
    const [next, setNext] = useState<number | null>(null)
    const [page, setPage] = useState({ offset: 0 })
    const [status, setStatus] = useState<'loading' | 'failed' | 'loaded'>('loading')
    const api = studio.visual.api, cardId = studio.cardId
    useEffect(() => {
        if (!api) return
        let active = true
        void api.listImageJobs({ status: 'all', offset: page.offset, ...(cardId && { cardType: 'character', cardId }) }).then(result => {
            if (!active) return
            const jobs = result.items.filter(job => job.studio && (job.card_id ?? null) === cardId &&
                (job.status !== 'completed' || job.assets?.[0]))
            setItems(current => page.offset ? Array.from(new Map([...current, ...jobs].map(job => [job.job_id, job])).values()) : jobs)
            setNext(result.next_offset ?? null)
            setStatus('loaded')
        }).catch(() => { if (active) setStatus('failed') })
        return () => { active = false }
    }, [api, cardId, page])
    // Client files have no Worlds generation job. Keep them accessible even when jobs fail to load.
    const jobAssets = new Set(items.map(job => job.assets?.[0]?.asset_id))
    const versions = resourcesOf(studio.visual.library).filter(image => !jobAssets.has(image.asset_id))
    const group = (images: VisualResource[], isDraft: boolean) => images.length > 0 && <section className="mb-5 space-y-2">
        <h3 className="font-semibold">{t(isDraft ? 'charaStudio.imports.saved' : 'charaStudio.versions')}</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {images.map((image, i) => {
                const label = image.label || t('charaStudio.' + image.kind)
                return <Button key={image.asset_id} variant="secondary" className="h-auto min-w-0 flex-col p-2"
                    disabled={studio.visual.saving || studio.visual.loading || studio.visual.dirty && isDraft}
                    aria-label={t(isDraft ? 'charaStudio.imports.review' : 'charaStudio.openTemplate', { label }) + ' · ' + (i + 1)}
                    onClick={() => isDraft ? onReview(image) : onVersion(image)}>
                    <AuthenticatedImage src={resourceUrl(image)} alt="" className="h-24 w-full rounded-md object-contain" />
                    <span className="block max-w-full truncate">{label}</span>
                </Button>
            })}
        </div>
    </section>
    return <Drawer open onClose={onClose} title={t('charaStudio.history')} size="lg" eyebrow={studio.name}>
        {group(savedDrafts, true)}
        {group(versions, false)}
        <h3 className="mb-1 font-semibold">{t('charaStudio.generatedHere')}</h3>
        <p className="mb-4 text-label text-parchment-200">{t('charaStudio.historyHelp')}</p>
        <Button variant="secondary" size="sm" className="mb-4" disabled={status === 'loading'}
            iconLeft={<Icon icon={RefreshCw} size={15} />} onClick={() => { setStatus('loading'); setPage({ offset: 0 }) }}>
            {t('charaStudio.refreshHistory')}
        </Button>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {items.map(job => {
                const name = t('charaStudio.' + job.studio?.kind) + (job.studio?.position ? ' ' + job.studio.position : '')
                const version = studio.visual.library.resources?.find(item => item.asset_id === job.assets?.[0]?.asset_id)
                const statusLabel = version ? version.label || t('charaStudio.savedSet') : t('charaStudio.proposal')
                return job.status === 'completed' ? <Button key={job.job_id} variant="secondary"
                    aria-label={name} aria-description={statusLabel} className="h-auto min-w-0 flex-col p-2"
                    onClick={() => onOpen(job)}>
                    <AuthenticatedImage src={resourceUrl(job.assets[0])} alt="" className="h-40 w-full rounded-md object-contain" />
                    {name}
                    <span className="block max-w-full truncate text-caption text-parchment-200">{statusLabel}</span>
                </Button> : <div key={job.job_id}
                    className="flex flex-col items-center justify-center gap-2 rounded-lg border border-line bg-ink-900 p-4 text-center text-label">
                    <span>{name}</span>
                    <span className="text-parchment-200">{t('chatImages.details.status.' + job.status)}</span>
                </div>
            })}
        </div>
        {status === 'loading' && <p role="status">{t('common.loading')}</p>}
        {status === 'failed' && <Callout tone="warning">{t('charaStudio.historyFailed')}</Callout>}
        {status === 'loaded' && !items.length && <p role="status">{t('charaStudio.historyEmpty')}</p>}
        {status !== 'loading' && (next != null || status === 'failed') && <Button className="mt-4" variant="secondary"
            onClick={() => { setStatus('loading'); setPage({ offset: next ?? 0 }) }}>
            {t(status === 'failed' ? 'common.tryAgain' : 'playPage.loadMore')}
        </Button>}
    </Drawer>
}
