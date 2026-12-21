import { StudioImagePreview } from '@/features/charaStudio/StudioImagePreview'
import { Card, cx } from '@/ui/primitives'
import { CopyableBlock } from '../CopyableBlock'
import { HighlightText } from '../HighlightText'
import type { DocsCharaStudioGuide } from '../charaStudioContent'
import { MaraDownload } from './MaraDownload'

export function CharaStudioExamples({ guide }: { guide: DocsCharaStudioGuide }) {
    const { examples, labels } = guide
    const status = { copiedLabel: labels.copied, copyFailedLabel: labels.copyFailed }
    return (
        <div className="@container flex min-w-0 flex-col gap-4">
            <CopyableBlock text={examples.description} heading={examples.descriptionLabel} copyLabel={labels.copyDescription}
                variant="prompt" {...status} />
            <div className="grid grid-cols-6 gap-4">
                {examples.images.map((image, index) => (
                    <Card key={image.id} role="group" aria-label={image.title}
                        className={cx('col-span-6 flex min-w-0 flex-col gap-3 p-4',
                            image.columns > 1 ? '@3xl:col-span-3' : '@2xl:col-span-2')}>
                        <h4 className="m-0 flex items-baseline gap-2 font-display text-xl font-semibold leading-snug text-fg">
                            <span className="font-mono text-label text-ember-300">{index + 1}</span>
                            <span><HighlightText text={image.title} /></span>
                        </h4>
                        <StudioImagePreview kind={image.kind} src={image.src} example={image} />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-caption text-fg-muted">{image.ratio} · {image.width} × {image.height} px</span>
                            <MaraDownload image={image} label={labels.download} />
                        </div>
                        <p className="m-0 text-body text-fg-muted"><HighlightText text={image.body} /></p>
                        {image.id === 'expressions' && (
                            <>
                                <p className="m-0 text-body text-fg-muted"><HighlightText text={examples.editFace} /></p>
                                <CopyableBlock text={examples.editPrompt} copyLabel={labels.copyDirection} variant="prompt" {...status} />
                            </>
                        )}
                    </Card>
                ))}
            </div>
            <p className="m-0 max-w-prose text-body text-fg-muted"><HighlightText text={examples.chat} /></p>
            <CopyableBlock text={examples.message} copyLabel={labels.copyPrompt} variant="prompt" {...status} />
        </div>
    )
}
