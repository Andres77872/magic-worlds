import { ArrowRight, ArrowUpRight, Download, Plug, Sparkles } from 'lucide-react'
import { Button, ButtonLink, Card, Icon } from '@/ui/primitives'
import archive from '../../../../../docs/chara_studio/magic-worlds-chara-studio.zip?url'
import instructions from '../../../../../docs/chara_studio/magic-worlds-chara-studio/SKILL.md?raw'
import source from '../../../../../docs/chara_studio/magic-worlds-chara-studio/SKILL.md?url'
import { CopyableBlock } from '../CopyableBlock'
import { HighlightText } from '../HighlightText'
import { MCP_ANCHORS } from '../mcpContent'
import type { DocsCharaStudioGuide } from '../charaStudioContent'

export function CharaStudioSkill({ guide, onOpenMcp }: {
    guide: DocsCharaStudioGuide
    onOpenMcp?: (anchor: string) => void
}) {
    const { skill, labels } = guide
    const portrait = guide.templates.find(template => template.id === 'portrait')!
    const status = { copiedLabel: labels.copied, copyFailedLabel: labels.copyFailed }
    return (
        <div className="@container flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
                <ButtonLink href={archive} download={`${skill.name}.zip`} size="sm" iconLeft={<Icon icon={Download} size={16} />}>
                    {skill.download}
                </ButtonLink>
                <ButtonLink href={source} download="SKILL.md" variant="secondary" size="sm" iconLeft={<Icon icon={Download} size={16} />}>
                    SKILL.md
                </ButtonLink>
                <span className="font-mono text-caption text-fg-subtle"><HighlightText text={skill.name} /></span>
            </div>
            <details className="min-w-0 rounded-lg border border-line-faint bg-surface-sunken p-3">
                <summary className="cursor-pointer text-label font-semibold text-ember-300">{skill.source}</summary>
                <div className="mt-3">
                    <CopyableBlock text={instructions} textLang="es" copyLabel={skill.copy} variant="file" {...status} />
                </div>
            </details>
            <div className="grid min-w-0 gap-4 @3xl:grid-cols-2">
                <Card className="flex min-w-0 flex-col gap-3 p-4 text-body wrap-anywhere text-fg-muted @3xl:p-5">
                    <h4 className="m-0 flex items-center gap-2 font-display text-h3 font-semibold text-fg">
                        <Icon icon={Plug} className="text-ember-300" /><HighlightText text={skill.setup} />
                    </h4>
                    <p className="m-0"><HighlightText text={skill.install} /></p>
                    <ButtonLink href={skill.helpUrl} variant="ghost" size="sm"
                        target="_blank" rel="noopener noreferrer" className="self-start" iconRight={<Icon icon={ArrowUpRight} size={15} />}>
                        {skill.help}
                    </ButtonLink>
                    <p className="m-0"><HighlightText text={skill.other} /></p>
                    <p className="m-0"><HighlightText text={skill.permissions} /></p>
                    <CopyableBlock text={skill.address} copyLabel={skill.copyAddress} {...status} />
                    {onOpenMcp && (
                        <Button variant="secondary" size="sm" className="self-start" iconRight={<Icon icon={ArrowRight} size={15} />}
                            onClick={() => onOpenMcp(MCP_ANCHORS.clients)}>
                            {skill.connect}
                        </Button>
                    )}
                </Card>
                <Card className="flex min-w-0 flex-col gap-3 p-4 text-body text-fg-muted @3xl:p-5">
                    <h4 className="m-0 flex items-center gap-2 font-display text-h3 font-semibold text-fg">
                        <Icon icon={Sparkles} className="text-arcane-300" /><HighlightText text={skill.try} />
                    </h4>
                    <CopyableBlock text={skill.prompt} copyLabel={labels.copyPrompt} variant="prompt" {...status} />
                    <p className="m-0"><HighlightText text={skill.card} /></p>
                    <CopyableBlock text={skill.resume} copyLabel={labels.copyPrompt} variant="prompt" {...status} />
                    <p className="m-0"><HighlightText text={skill.image} /></p>
                </Card>
            </div>
            <div className="grid min-w-0 gap-4 text-body wrap-anywhere text-fg-muted @3xl:grid-cols-2">
                <div role="group" aria-label={skill.existing} className="flex min-w-0 flex-col gap-2">
                    <h4 className="m-0 font-semibold text-fg"><HighlightText text={skill.existing} /></h4>
                    <p className="m-0"><HighlightText text={skill.sample} /></p>
                    <ButtonLink href={portrait.src} download={portrait.filename} variant="secondary" size="sm"
                        className="self-start" iconLeft={<Icon icon={Download} size={16} />}>
                        {portrait.filename}
                    </ButtonLink>
                    <CopyableBlock text={skill.attach} copyLabel={labels.copyPrompt} variant="prompt" {...status} />
                </div>
                <div className="flex min-w-0 flex-col gap-2">
                    <h4 className="m-0 font-semibold text-fg"><HighlightText text={skill.files} /></h4>
                    <p className="m-0"><HighlightText text={skill.transfer} /></p>
                    <p className="m-0 text-label"><HighlightText text={skill.formats} /></p>
                    <p className="m-0 text-label"><HighlightText text={skill.limit} /></p>
                </div>
            </div>
        </div>
    )
}
