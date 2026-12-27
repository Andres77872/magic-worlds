import { useMemo, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, Check, Crosshair, Eye } from 'lucide-react'
import {
    ReferenceHoverCards, hoverCardFromPreview, indexHoverNames,
    type HoverCardRef, type LocalHoverSource,
} from '@/features/appAssistant/hoverCards'
import { Button, Callout, Icon } from '@/ui/primitives'
import { KIND_ICONS, KIND_META } from '../../utils/codexUtils'
import { canIncludeReference, useReferenceContext } from '../hooks/useReferenceContext'
import type { EditorCodexEntry, NovelEditorProps } from '../types'

interface Actions {
    onPreview: NovelEditorProps['onOpenCodexEntry']
    onReveal: NovelEditorProps['onRevealCodexEntry']
    onSetContext: NovelEditorProps['onSetReferenceContext']
    canChangeContext: () => boolean
}

interface Props extends Actions {
    root: RefObject<HTMLElement | null>
    entries: readonly EditorCodexEntry[]
    disabled: boolean
}

function cardRef(entry: EditorCodexEntry): HoverCardRef {
    const kind = entry.kind
    if (kind === 'adventure_template') return { kind: 'adventure', id: entry.id }
    if (kind === 'lorebook_entry' || kind === 'snapshot_card') return { kind: 'lorebook', id: entry.id }
    return { kind, id: entry.id }
}

function buildReferences(entries: readonly EditorCodexEntry[]) {
    const byId = new Map(entries.map(entry => [entry.id, entry]))
    const lore = new Map<string, HoverCardRef>()
    const names: { name: string; ref: HoverCardRef }[] = []
    for (const entry of entries) {
        // An explicit @mention can still read a retained copy. Other sources
        // must never resolve to a removed, shadowed or out-of-scene copy.
        if (!canIncludeReference(entry)) continue
        const ref = cardRef(entry)
        if (entry.kind === 'lorebook_entry' && entry.snapshot) {
            lore.set(`${entry.snapshot.source_lorebook_id ?? ''}:${entry.snapshot.id}`, ref)
        }
        for (const name of [entry.label, ...entry.aliases ?? []]) names.push({ name, ref })
    }
    const resolve = (anchor: HTMLElement) => {
        const data = anchor.dataset
        if (data.hoverLink === 'lore') return lore.get(`${data.loreBook ?? ''}:${data.loreEntry}`) ?? null
        const id = data.hoverLink === 'mention' ? data.id : data.codexId
        const entry = id && byId.get(id)
        return entry ? cardRef(entry) : null
    }
    return { byId, resolve, nameIndex: indexHoverNames(names) }
}

export function ManuscriptHoverCards({ root, entries, disabled, ...actions }: Props) {
    const { t } = useTranslation()
    const { byId, nameIndex, resolve } = useMemo(() => buildReferences(entries), [entries])
    const source: LocalHoverSource = {
        resolve(ref) {
            const entry = byId.get(ref.id)
            if (!entry) return null
            const { snapshot, kind } = entry
            const meta = KIND_META.find(row => row.kind === kind)
            const state = entry.contextState ?? (entry.enabled ? 'enabled' : 'disabled')
            const scope = t(`novelEditor.references.scope.${entry.scope ?? 'novel'}`)
            const preview = hoverCardFromPreview({
                title: entry.label,
                description: entry.description,
                badge: [scope, snapshot?.race || snapshot?.type].filter(Boolean).join(' · '),
                triggers: entry.aliases ?? [],
                imageUrl: snapshot && 'image_url' in snapshot && typeof snapshot.image_url === 'string' ? snapshot.image_url : undefined,
                versionNumber: entry.sourceVersionNumber ?? undefined,
                updatedAt: entry.updatedAt,
            }, ref)
            return {
                ...preview,
                heading: { label: meta ? t(meta.labelKey) : kind, icon: KIND_ICONS[kind] },
                title: entry.label,
                badge: canIncludeReference(entry) && actions.onSetContext && actions.canChangeContext()
                    ? preview.badge : t(`novelEditor.references.state.${state}`),
            }
        },
        renderActions(ref, dismiss) {
            const entry = byId.get(ref.id)
            return entry && <ReferenceActions entry={entry} dismiss={dismiss} {...actions} />
        },
    }
    return <ReferenceHoverCards source={source} nameIndex={nameIndex}
        targets={{ root, resolve, disabled }}
        onView={ref => actions.onPreview?.(ref.id)} />
}

function ReferenceActions({ entry, dismiss, onSetContext, canChangeContext, onPreview, onReveal }: Actions & {
    entry: EditorCodexEntry
    dismiss: () => void
}) {
    const { t } = useTranslation()
    const { eligible, busy, error, changeContext } = useReferenceContext(entry, onSetContext, canChangeContext)
    const hint = t(entry.enabled ? 'novelEditor.references.exclude' : 'novelEditor.references.include')
    return <>
        {error && <Callout tone="danger" role="alert">{error}</Callout>}
        {eligible && canChangeContext() && (
            <Button size="xs" variant={entry.enabled ? 'arcane' : 'secondary'} className="mr-auto"
                aria-pressed={entry.enabled} title={hint} disabled={busy}
                iconLeft={<Icon icon={entry.enabled ? Check : Crosshair} size={14} />}
                onClick={() => void changeContext()}>
                {t('novelEditor.references.context')}
            </Button>
        )}
        {onPreview && <Button size="xs" variant="secondary" title={t('novelEditor.references.preview')}
            iconLeft={<Icon icon={Eye} size={14} />} onClick={() => { dismiss(); onPreview(entry.id) }}>
            {t('appAssistant.hoverCard.view')}
        </Button>}
        {onReveal && canIncludeReference(entry) && <Button size="xs" variant="secondary" title={t('novelEditor.references.reveal')}
            iconLeft={<Icon icon={BookOpen} size={14} />} onClick={() => { dismiss(); onReveal(entry) }}>
            {t('novelWriting.write.codex')}
        </Button>}
    </>
}
