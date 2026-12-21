import { useState } from 'react'
import { FileArchive } from 'lucide-react'
import { MARA_ARCHIVE, maraArtwork } from '@/features/charaStudio/maraArtwork'
import { StudioImagePreview } from '@/features/charaStudio/StudioImagePreview'
import { ButtonLink, Card, Icon, SegmentedControl, SwitchRow, TabPanel, Tabs, Tag, cx } from '@/ui/primitives'
import { CopyableBlock } from '../CopyableBlock'
import { HighlightText } from '../HighlightText'
import type { CharaStudioTemplate, DocsCharaStudioGuide } from '../charaStudioContent'
import { MaraDownload } from './MaraDownload'

const TABS_ID = 'studio-layout'

function Positions({ template }: { template: CharaStudioTemplate }) {
    return (
        <>
            <ol className={cx('m-0 grid list-none gap-x-3 gap-y-1.5 p-0 text-label text-fg',
                template.columns === 4 ? 'grid-cols-2 @xs/preview:grid-cols-4' : 'grid-cols-3')}>
                {template.order.map((cell, index) => (
                    <li key={cell} className="flex items-baseline gap-1.5 wrap-anywhere">
                        <span className="font-mono font-semibold text-ember-300">{index + 1}</span>
                        <HighlightText text={cell} />
                    </li>
                ))}
            </ol>
            <p className="m-0 text-label text-fg-muted"><HighlightText text={template.composition} /></p>
        </>
    )
}

function TemplatePrompts({ guide, template, includeMara, onIncludeMara }: {
    guide: DocsCharaStudioGuide
    template: CharaStudioTemplate
    includeMara: boolean
    onIncludeMara: (value: boolean) => void
}) {
    const { labels, layouts } = guide
    const status = { copiedLabel: labels.copied, copyFailedLabel: labels.copyFailed }
    return (
        <div className="flex min-w-0 flex-col gap-3">
            <p className="m-0 text-body text-fg"><HighlightText text={template.body} /></p>
            <CopyableBlock text={template.request} heading={labels.send}
                copyLabel={labels.copyRequest} variant="prompt" {...status} />
            <SwitchRow label={labels.includeMara} checked={includeMara} onChange={onIncludeMara} variant="plain"
                description={<HighlightText text={layouts.adapt} />} />
            <CopyableBlock heading={labels.externalPrompt}
                text={includeMara ? template.prompt : template.referencePrompt}
                copyLabel={labels.copyPrompt} variant="prompt" {...status} />
        </div>
    )
}

export function CharaStudioLayouts({ guide, matches }: { guide: DocsCharaStudioGuide; matches: Set<string> }) {
    const { labels, layouts, templates, bluePortrait } = guide
    const [selected, setSelected] = useState<CharaStudioTemplate['kind']>('expressions')
    const [includeMara, setIncludeMara] = useState(true)
    const [cloak, setCloak] = useState<'green' | 'blue'>('green')

    // A match in the common instructions keeps all templates. Both covers share one Studio tab.
    const show = (id: string) => !matches.size || matches.has(id)
    const useBlue = show('blue') && (cloak === 'blue' || !show('portrait'))
    const available = templates
        .map(template => template.kind === 'portrait' && useBlue ? bluePortrait : template)
        .filter(template => show(template.id))
    const active = available.find(template => template.kind === selected) ?? available[0]
    return (
        <div className="@container flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <ButtonLink href={MARA_ARCHIVE} download="mara.zip" variant="secondary" size="sm"
                    iconLeft={<Icon icon={FileArchive} size={16} />}>
                    {labels.downloadAll}
                </ButtonLink>
                <p className="m-0 text-label text-fg-muted @3xl:flex-1"><HighlightText text={layouts.bundle} /></p>
            </div>
            <Tabs
                idBase={TABS_ID}
                value={active.kind}
                onChange={setSelected}
                aria-label={guide.sections.layouts.title}
                variant="cards"
                className="@container/templates grid-cols-2 @2xl:grid-cols-4"
                options={available.map(template => ({
                    value: template.kind,
                    label: template.title,
                    icon: <img alt="" loading="lazy" src={template.thumbnail}
                        className="block h-16 w-full rounded-md bg-surface-sunken object-contain @xs/templates:h-20 @3xl/templates:h-24" />,
                    trailing: <span aria-hidden className="text-label font-normal text-fg-muted">
                        {template.ratio}
                        {template.order.length
                            ? ` · ${template.columns} × ${template.rows}`
                            : <span className="hidden @xs/templates:inline"> · {labels.single}</span>}
                    </span>,
                }))}
            />
            {available.map(template => (
                <TabPanel key={template.kind} idBase={TABS_ID} value={template.kind} active={active.kind}>
                    {template === active && <Card className="flex min-w-0 flex-col gap-4 p-4 @3xl:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                                <h4 className="m-0 font-display text-h3 font-semibold text-fg"><HighlightText text={template.title} /></h4>
                                <Tag>MCP · <HighlightText text={template.kind} /></Tag>
                                <span className="font-mono text-label text-ember-300">
                                    <HighlightText text={`${template.ratio} · ${template.width} × ${template.height} px`} />
                                </span>
                            </div>
                            <MaraDownload image={template} label={labels.download} />
                        </div>
                        <div className="grid min-w-0 gap-5 @3xl:grid-cols-[2fr_3fr]">
                            <div className="@container/preview flex min-w-0 flex-col gap-3">
                                {template.kind === 'portrait' && show('portrait') && show('blue') && (
                                    <SegmentedControl aria-label={template.title} showLabels value={cloak} onChange={setCloak}
                                        className="self-center"
                                        options={[
                                            { value: 'green', label: labels.green, icon: <img alt="" src={maraArtwork('portrait').thumbnail} className="h-8 rounded-xs" /> },
                                            { value: 'blue', label: labels.blue, icon: <img alt="" src={bluePortrait.thumbnail} className="h-8 rounded-xs" /> },
                                        ]} />
                                )}
                                <StudioImagePreview kind={template.kind} src={template.src} example={template} />
                                {!!template.order.length && <Positions template={template} />}
                            </div>
                            <TemplatePrompts guide={guide} template={template} includeMara={includeMara} onIncludeMara={setIncludeMara} />
                        </div>
                    </Card>}
                </TabPanel>
            ))}
            <div className="grid gap-3 text-body text-fg-muted @3xl:grid-cols-2 @3xl:gap-6">
                <p className="m-0"><HighlightText text={layouts.upload} /></p>
                <p className="m-0"><HighlightText text={layouts.review} /></p>
            </div>
        </div>
    )
}
