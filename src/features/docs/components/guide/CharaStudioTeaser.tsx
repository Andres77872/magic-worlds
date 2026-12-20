/**
 * The Guide's "Chara Studio" section (`#character-images`): a short overview of
 * what the studio keeps for a character, with shortcuts into the full Chara
 * Studio tab (`#/docs?view=chara-studio`) and a way to open the studio itself.
 */
import { ArrowRight, ArrowUpRight, Palette, Search } from 'lucide-react'
import { Badge, Button, Card, Icon, IconTile, Tag } from '@/ui/primitives'
import { HighlightText } from '../HighlightText'
import { CHARA_STUDIO_ANCHORS, type DocsCharaStudioGuide } from '../charaStudioContent'

interface CharaStudioTeaserProps {
    guide: DocsCharaStudioGuide
    /** While searching in the Guide: "N Chara Studio entries match". */
    matches?: string
    onOpenGuide: (anchor?: string) => void
    /** Absent when the account cannot open the studio. */
    onOpenStudio?: () => void
}

export function CharaStudioTeaser({ guide, matches, onOpenGuide, onOpenStudio }: CharaStudioTeaserProps) {
    const shortcuts = [
        { anchor: CHARA_STUDIO_ANCHORS.start, label: guide.sections.start.jump },
        { anchor: CHARA_STUDIO_ANCHORS.sheet, label: guide.sections.sheet.jump },
        { anchor: CHARA_STUDIO_ANCHORS.workflows, label: guide.sections.workflows.jump },
        { anchor: CHARA_STUDIO_ANCHORS.rules, label: guide.sections.rules.jump },
    ]

    return (
        <div className="@container flex min-w-0 flex-col gap-5">
            {matches && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ember-500/30 bg-ember-500/[.08] px-4 py-3">
                    <p className="m-0 inline-flex items-center gap-2 font-ui text-sm text-fg-muted">
                        <Icon icon={Search} size={15} className="text-ember-300" />
                        {matches}
                    </p>
                    <Button variant="secondary" size="sm" iconRight={<Icon icon={ArrowRight} size={14} />} onClick={() => onOpenGuide()}>
                        {guide.showMatches}
                    </Button>
                </div>
            )}

            <Card className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-start gap-3">
                    <IconTile icon={Palette} tone="ember" size="sm" />
                    <div className="min-w-0 flex-1">
                        <p className="m-0 font-ui text-body leading-relaxed text-fg-muted">
                            <HighlightText text={guide.teaser.summary} />
                        </p>
                        <p className="m-0 mt-2 font-ui text-caption leading-relaxed text-fg-subtle">
                            <HighlightText text={guide.entryBody} />
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                            <Badge tone="ember">{guide.teaser.templatesBadge}</Badge>
                            <Tag>{guide.teaser.editBadge}</Tag>
                            <Tag>{guide.teaser.chatBadge}</Tag>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-line-faint pt-4">
                    {shortcuts.map((shortcut) => (
                        <Button
                            key={shortcut.anchor}
                            variant="ghost"
                            size="sm"
                            iconRight={<Icon icon={ArrowRight} size={14} />}
                            onClick={() => onOpenGuide(shortcut.anchor)}
                        >
                            {shortcut.label}
                        </Button>
                    ))}
                </div>
            </Card>

            <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" size="sm" iconRight={<Icon icon={ArrowRight} size={15} />} onClick={() => onOpenGuide()}>
                    {guide.openGuide}
                </Button>
                {onOpenStudio && (
                    <Button variant="secondary" size="sm" iconRight={<Icon icon={ArrowUpRight} size={15} />} onClick={onOpenStudio}>
                        {guide.open}
                    </Button>
                )}
            </div>
        </div>
    )
}
