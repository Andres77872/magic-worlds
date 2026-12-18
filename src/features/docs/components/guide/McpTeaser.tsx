/**
 * The Guide's "MCP connections" section (`#mcp`): keeps the copyable connector
 * address and a concise overview right inside the Guide, and hands off to the
 * full MCP tab (`#/docs?view=mcp`) for client setup, capabilities, and workflows.
 */
import { ArrowRight, ArrowUpRight, Plug, Search } from 'lucide-react'
import { Badge, Button, Card, Icon, IconTile, Tag } from '@/ui/primitives'
import { HighlightText } from '../HighlightText'
import type { DocsContent } from '../docsContent'
import { MCP_ANCHORS, type DocsMcpGuide } from '../mcpContent'
import { ConnectorAddress } from './GuideBlocks'

interface McpTeaserProps {
    mcp: DocsContent['mcp']
    guide: DocsMcpGuide
    sectionNote?: string
    /** While searching in the Guide: "N MCP entries match". */
    matches?: string
    onOpenMcp: (anchor?: string) => void
    onOpenAssistant: () => void
}

export function McpTeaser({ mcp, guide, sectionNote, matches, onOpenMcp, onOpenAssistant }: McpTeaserProps) {
    const shortcuts = [
        { anchor: MCP_ANCHORS.clients, label: guide.sections.clients.jump },
        { anchor: MCP_ANCHORS.capabilities, label: guide.sections.capabilities.jump },
        { anchor: MCP_ANCHORS.workflows, label: guide.sections.workflows.jump },
        { anchor: MCP_ANCHORS.safety, label: guide.sections.safety.jump },
    ]

    return (
        <div className="@container flex min-w-0 flex-col gap-5">
            {matches && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-arcane-500/30 bg-arcane-500/[.08] px-4 py-3">
                    <p className="m-0 inline-flex items-center gap-2 font-ui text-sm text-fg-muted">
                        <Icon icon={Search} size={15} className="text-arcane-300" />
                        {matches}
                    </p>
                    <Button variant="secondary" size="sm" iconRight={<Icon icon={ArrowRight} size={14} />} onClick={() => onOpenMcp()}>
                        {guide.showMatches}
                    </Button>
                </div>
            )}

            <ConnectorAddress mcp={mcp} />

            <Card className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-start gap-3">
                    <IconTile icon={Plug} tone="arcane" size="sm" />
                    <div className="min-w-0 flex-1">
                        <p className="m-0 font-ui text-body leading-relaxed text-fg-muted">
                            <HighlightText text={guide.teaser.summary} />
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                            <Badge tone="arcane">{guide.teaser.clientsBadge}</Badge>
                            <Tag>{guide.teaser.readBadge}</Tag>
                            <Tag>{guide.teaser.editBadge}</Tag>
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
                            onClick={() => onOpenMcp(shortcut.anchor)}
                        >
                            {shortcut.label}
                        </Button>
                    ))}
                </div>
            </Card>

            <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" size="sm" iconRight={<Icon icon={ArrowRight} size={15} />} onClick={() => onOpenMcp()}>
                    {guide.openGuide}
                </Button>
                {!sectionNote && (
                    <Button
                        variant="secondary"
                        size="sm"
                        iconRight={<Icon icon={ArrowUpRight} size={15} />}
                        onClick={onOpenAssistant}
                    >
                        {guide.openAssistant}
                    </Button>
                )}
            </div>
        </div>
    )
}
