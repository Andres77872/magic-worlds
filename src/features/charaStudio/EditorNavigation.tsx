import { useTranslation } from 'react-i18next'
import { History, Images, Plus } from 'lucide-react'
import { Eyebrow, Icon, cx } from '@/ui/primitives'
import { resourceUrl, resourcesOf, belongsTo, type StudioProps, type Template } from './studioModel'
import { previewId, slotKey, type Drafts } from './editorDraft'
import { TemplateImage } from './VisualSheet'
import { DropCue } from './DropCue'
import { useDropZone } from './imageDrop'

export interface NavigationProps {
    studio: StudioProps
    drafts: Drafts
    templates: Template[]
    slot: Template
    onTemplate: (template: Template) => void
    onAdd: () => void
    onGallery: () => void
    onHistory: () => void
}

/** One template in the rail. An image dropped on it opens there, like on its tile in the visual sheet. */
function RailItem({ item, selected, src, disabled, label, onOpen }: {
    item: Template; selected: boolean; src?: string; disabled: boolean; label: string; onOpen: () => void
}) {
    const zone = useDropZone(item)
    return <button type="button" className="group flex w-20 shrink-0 flex-col items-center gap-1"
        disabled={disabled} aria-pressed={selected} onClick={onOpen} {...zone.handlers}>
        <span className={cx('relative block w-16 overflow-hidden rounded-md border bg-ink-900 lg:w-20',
            item.rows * item.columns > 1 ? 'h-12 lg:h-14' : 'h-12 lg:h-20',
            selected ? 'border-ember-500 ring-2 ring-ember-500 ring-offset-2 ring-offset-ink-700' : 'border-line group-hover:border-ember-300')}>
            <TemplateImage kind={item.kind} src={src} compact />
            <DropCue slot={item} zone={zone} compact />
        </span>
        <span className={cx('w-full truncate text-caption', selected ? 'text-ember-400' : 'text-parchment-200')}>{label}</span>
    </button>
}

export function EditorNavigation({ studio, templates, drafts, slot, onTemplate, onAdd, onGallery, onHistory, disabled }:
    NavigationProps & { disabled: boolean }) {
    const { t } = useTranslation()
    const images = resourcesOf(studio.visual.library)
    const controls = [ { label: 'add', action: onAdd, icon: Plus }, { label: 'gallery', action: onGallery, icon: Images },
        { label: 'history', action: onHistory, icon: History } ]
    return <nav className="flex shrink-0 gap-3 overflow-x-auto border-b border-line bg-ink-700 p-3 lg:w-32 lg:flex-col lg:items-center lg:gap-5 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:py-6"
        aria-label={t('charaStudio.templates')}>
        <Eyebrow tone="muted" className="hidden lg:block">{t('charaStudio.templates')}</Eyebrow>
        {templates.map(item => {
            const selected = item.id === slot.id && item.kind === slot.kind
            const id = previewId(drafts.get(slotKey(item)))
            const src = (id && resourceUrl({ asset_id: id })) || (item.kind === 'portrait' && !item.id && studio.cover) || resourceUrl(images.find(image => belongsTo(image, item)))
            return <RailItem key={slotKey(item)} item={item} selected={selected} src={src || undefined} disabled={disabled}
                label={item.kind === 'body' && !item.id ? t('charaStudio.shortBody') : item.label} onOpen={() => onTemplate(item)} />
        })}
        {controls.map(({ label, action, icon }) => <button key={label} type="button" disabled={disabled || studio.readOnly && label !== 'history'}
            className="group flex w-20 shrink-0 flex-col items-center gap-1 text-caption text-parchment-200" onClick={action}>
            <span className="grid h-12 w-16 place-items-center rounded-md border border-dashed border-line-strong group-hover:border-ember-500 lg:size-20">
                <Icon icon={icon} size={21} />
            </span>
            {t('charaStudio.' + label)}
        </button>)}
    </nav>
}
