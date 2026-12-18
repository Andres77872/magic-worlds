/**
 * The Docs "MCP" view (`#/docs?view=mcp`): complete guide to delegating
 * workspace reads, research, and human-reviewed card/lorebook edits to
 * Claude, Codex / ChatGPT, and Gemini over the Model Context Protocol.
 *
 * Shares the page search (`useDocsQuery`), highlights matches in place,
 * preserves anchor deep-links (`#/docs?view=mcp&section=mcp-workflows`),
 * and stays readable regardless of the account's `appAssistant` grant.
 */
import { useMemo, useState } from 'react'
import {
    ArrowDown,
    ArrowUpRight,
    Check,
    Copy,
    Info,
    Link2,
    Plug,
    ShieldCheck,
    Sparkles,
} from 'lucide-react'
import { Badge, Button, Callout, Card, Eyebrow, Icon, IconTile, PageHeader, Tag, cx } from '@/ui/primitives'
import { writeClipboardText } from '@/ui/components/common/clipboard'
import { HighlightText } from '../HighlightText'
import { matchesDocsQuery, useDocsQuery } from '../docsQuery'
import { AvailabilityNote } from '../guide/GuideBlocks'
import {
    MCP_ANCHORS,
    mcpCapabilitySearchText,
    mcpClientSearchText,
    mcpLimitSearchText,
    mcpSafetySearchText,
    mcpWorkflowSearchText,
    type DocsMcpGuide,
    type McpCapability,
    type McpClientGuide,
    type McpWorkflow,
} from '../mcpContent'

interface McpViewProps {
    mcp: DocsMcpGuide
    /** Scroll to an in-view anchor (and record it in the URL). */
    onJump: (anchor: string) => void
    /** Open the General assistant page (hidden when account lacks access). */
    onOpenAssistant: () => void
}

function CopyableBlock({
    text,
    copyLabel,
    copiedLabel,
    copyFailedLabel,
    variant = 'code',
}: {
    text: string
    copyLabel: string
    copiedLabel: string
    copyFailedLabel: string
    variant?: 'code' | 'prompt'
}) {
    const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
    const copy = async () => {
        try {
            await writeClipboardText(text)
            setStatus('copied')
        } catch {
            setStatus('failed')
        }
    }

    return (
        <div className="flex flex-col gap-2 rounded-lg border border-line-faint bg-ink-900/90 p-3">
            <div className="flex items-start justify-between gap-3">
                <p
                    className={cx(
                        'm-0 min-w-0 flex-1 select-all wrap-anywhere',
                        variant === 'code'
                            ? 'font-mono text-caption leading-relaxed text-parchment-100'
                            : 'font-narrative text-body leading-relaxed text-parchment-100',
                    )}
                >
                    <HighlightText text={text} />
                </p>
                <Button
                    size="xs"
                    variant="secondary"
                    className="shrink-0"
                    onClick={copy}
                    iconLeft={<Icon icon={status === 'copied' ? Check : Copy} size={14} />}
                >
                    <span aria-live="polite">{status === 'copied' ? copiedLabel : copyLabel}</span>
                </Button>
            </div>
            {status === 'failed' && (
                <p role="status" className="m-0 font-ui text-caption text-amber-500">
                    {copyFailedLabel}
                </p>
            )}
        </div>
    )
}

function ServerAddressBanner({ mcp }: { mcp: DocsMcpGuide }) {
    const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
    const copy = async () => {
        try {
            await writeClipboardText(mcp.address)
            setStatus('copied')
        } catch {
            setStatus('failed')
        }
    }

    return (
        <Callout
            className="flex-wrap"
            icon={<Icon icon={Link2} size={18} />}
            action={
                <Button
                    size="sm"
                    variant="secondary"
                    onClick={copy}
                    iconLeft={<Icon icon={status === 'copied' ? Check : Copy} size={16} />}
                >
                    <span aria-live="polite">{status === 'copied' ? mcp.copied : mcp.copy}</span>
                </Button>
            }
        >
            <span className="font-semibold text-fg">
                <HighlightText text={mcp.addressTitle} />
            </span>
            <span className="mt-1 block select-all font-mono text-label text-parchment-50 wrap-anywhere">
                <HighlightText text={mcp.address} />
            </span>
            <span className="mt-1 block font-ui text-caption text-fg-subtle">
                <HighlightText text={mcp.addressNote} />
            </span>
            {status === 'failed' && (
                <p role="status" className="m-0 mt-1 text-amber-500">
                    {mcp.copyFailed}
                </p>
            )}
        </Callout>
    )
}

function ClientCard({
    client,
    labels,
    hidden,
}: {
    client: McpClientGuide
    labels: DocsMcpGuide['labels']
    hidden?: boolean
}) {
    return (
        <li hidden={hidden} data-mcp-client={client.id} className="min-w-0">
            <Card className="flex h-full flex-col gap-3 p-5">
                <div className="flex flex-wrap items-center gap-2.5">
                    <IconTile icon={client.icon} tone="arcane" size="sm" />
                    <div className="min-w-0 flex-1">
                        <h4 className="m-0 font-display text-xl font-semibold leading-snug text-fg">
                            <HighlightText text={client.title} />
                        </h4>
                    </div>
                    <Badge tone="neutral">{client.badge}</Badge>
                </div>
                <p className="m-0 font-ui text-body leading-relaxed text-fg-muted">
                    <HighlightText text={client.body} />
                </p>
                <div className="mt-auto pt-1">
                    <CopyableBlock
                        text={client.command}
                        copyLabel={labels.copyCommand}
                        copiedLabel={labels.copied}
                        copyFailedLabel={labels.copyFailed}
                        variant="code"
                    />
                </div>
            </Card>
        </li>
    )
}

function CapabilityCard({
    item,
    labels,
    hidden,
}: {
    item: McpCapability
    labels: DocsMcpGuide['labels']
    hidden?: boolean
}) {
    const isEdit = item.kind !== 'read'
    return (
        <li
            hidden={hidden}
            data-mcp-capability={item.id}
            className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-line-faint bg-surface-raised p-4 sm:p-5"
        >
            <div className="flex flex-wrap items-start gap-3">
                <IconTile icon={item.icon} tone={isEdit ? 'arcane' : 'ember'} size="sm" />
                <div className="min-w-0 flex-1">
                    <h5 className="m-0 font-display text-xl font-semibold leading-snug text-fg">
                        <HighlightText text={item.title} />
                    </h5>
                    <p className="m-0 mt-0.5 font-mono text-caption text-fg-subtle">
                        <HighlightText text={item.tool} />
                    </p>
                </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
                <Badge tone={isEdit ? 'arcane' : 'live'}>
                    {item.kind === 'organize' ? labels.directWrite : isEdit ? labels.reviewedWrite : labels.readOnly}
                </Badge>
                <Tag>{item.defaultOn ? labels.defaultOn : labels.optIn}</Tag>
            </div>
            <p className="m-0 font-ui text-body leading-relaxed text-fg-muted">
                <HighlightText text={item.body} />
            </p>
        </li>
    )
}

function WorkflowCard({
    workflow,
    labels,
    hidden,
}: {
    workflow: McpWorkflow
    labels: DocsMcpGuide['labels']
    hidden?: boolean
}) {
    return (
        <li
            hidden={hidden}
            data-mcp-workflow={workflow.id}
            className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line-faint bg-surface-raised p-5 sm:p-6"
        >
            <div className="flex items-start gap-3">
                <IconTile icon={workflow.icon} tone={workflow.tone} size="sm" />
                <div className="min-w-0 flex-1">
                    <h4 className="m-0 font-display text-h3 font-semibold leading-tight text-fg">
                        <HighlightText text={workflow.title} />
                    </h4>
                    <p className="m-0 mt-1.5 font-ui text-body text-fg-muted">
                        <HighlightText text={workflow.summary} />
                    </p>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-ui text-caption font-semibold uppercase tracking-[0.08em] text-fg-subtle">
                    {labels.requires}:
                </span>
                {workflow.requires.map((req) => (
                    <Tag key={req}>
                        <HighlightText text={req} />
                    </Tag>
                ))}
            </div>

            <div className="flex flex-col gap-1.5">
                <Eyebrow tone={workflow.tone}>{labels.prompt}</Eyebrow>
                <CopyableBlock
                    text={workflow.prompt}
                    copyLabel={labels.copyPrompt}
                    copiedLabel={labels.copied}
                    copyFailedLabel={labels.copyFailed}
                    variant="prompt"
                />
            </div>

            <div className="flex flex-col gap-2">
                <Eyebrow tone="muted">{labels.steps}</Eyebrow>
                <ol className="m-0 flex list-none flex-col gap-2 p-0">
                    {workflow.steps.map((step, index) => (
                        <li key={step} className="flex gap-2.5 font-ui text-body text-fg-muted">
                            <span
                                aria-hidden
                                className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ember-500/15 font-mono text-caption font-semibold text-ember-300"
                            >
                                {index + 1}
                            </span>
                            <span className="min-w-0">
                                <HighlightText text={step} />
                            </span>
                        </li>
                    ))}
                </ol>
            </div>
        </li>
    )
}

export function McpView({ mcp, onJump, onOpenAssistant }: McpViewProps) {
    const needles = useDocsQuery()
    const searching = needles.length > 0

    const visibleClients = useMemo(
        () => new Set(mcp.clients.filter((c) => !searching || matchesDocsQuery(mcpClientSearchText(c), needles)).map((c) => c.id)),
        [mcp.clients, needles, searching],
    )
    const visibleCapabilities = useMemo(
        () => new Set(mcp.capabilities.filter((c) => !searching || matchesDocsQuery(mcpCapabilitySearchText(c), needles)).map((c) => c.id)),
        [mcp.capabilities, needles, searching],
    )
    const visibleLimits = useMemo(
        () => new Set(mcp.limits.filter((l) => !searching || matchesDocsQuery(mcpLimitSearchText(l), needles)).map((l) => l.id)),
        [mcp.limits, needles, searching],
    )
    const visibleWorkflows = useMemo(
        () => new Set(mcp.workflows.filter((w) => !searching || matchesDocsQuery(mcpWorkflowSearchText(w), needles)).map((w) => w.id)),
        [mcp.workflows, needles, searching],
    )
    const visibleSafety = useMemo(
        () => new Set(mcp.safety.filter((s) => !searching || matchesDocsQuery(mcpSafetySearchText(s), needles)).map((s) => s.id)),
        [mcp.safety, needles, searching],
    )

    const readCapabilities = useMemo(() => mcp.capabilities.filter((c) => c.kind === 'read'), [mcp.capabilities])
    const editCapabilities = useMemo(() => mcp.capabilities.filter((c) => c.kind !== 'read'), [mcp.capabilities])

    const showReadGroup = readCapabilities.some((c) => visibleCapabilities.has(c.id))
    const showEditGroup = editCapabilities.some((c) => visibleCapabilities.has(c.id))
    const showLimitsGroup = visibleLimits.size > 0
    const showCapabilities = showReadGroup || showEditGroup || showLimitsGroup
    const showClients = visibleClients.size > 0
    const showWorkflows = visibleWorkflows.size > 0
    const showSafety = visibleSafety.size > 0

    const headerMatched =
        !searching ||
        matchesDocsQuery(
            [mcp.title, mcp.intro, mcp.addressTitle, mcp.address, mcp.addressNote, mcp.firstStep.title, mcp.firstStep.body]
                .join(' ')
                .normalize('NFD')
                .replace(/\p{M}/gu, '')
                .toLowerCase(),
            needles,
        )
    const nothing = searching && !headerMatched && !showClients && !showCapabilities && !showWorkflows && !showSafety

    const jumps = [
        ...(showClients ? [{ anchor: MCP_ANCHORS.clients, label: mcp.sections.clients.jump }] : []),
        ...(showCapabilities ? [{ anchor: MCP_ANCHORS.capabilities, label: mcp.sections.capabilities.jump }] : []),
        ...(showWorkflows ? [{ anchor: MCP_ANCHORS.workflows, label: mcp.sections.workflows.jump }] : []),
        ...(showSafety ? [{ anchor: MCP_ANCHORS.safety, label: mcp.sections.safety.jump }] : []),
    ]

    return (
        <div id="docs-mcp" className="flex min-w-0 flex-col gap-10">
            <header className="flex flex-col gap-5">
                <PageHeader
                    as="h2"
                    size="md"
                    eyebrow={mcp.eyebrow}
                    eyebrowTone="arcane"
                    title={<HighlightText text={mcp.title} />}
                    subtitle={<HighlightText text={mcp.intro} />}
                    icon={<IconTile icon={Plug} tone="arcane" size="sm" />}
                    actions={
                        !mcp.note ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                iconRight={<Icon icon={ArrowUpRight} size={15} />}
                                onClick={onOpenAssistant}
                            >
                                {mcp.openAssistant}
                            </Button>
                        ) : undefined
                    }
                />
                {mcp.note && <AvailabilityNote note={mcp.note} className="max-w-prose" />}
                <ServerAddressBanner mcp={mcp} />
                {jumps.length > 0 && (
                    <nav aria-label={mcp.jump} className="flex flex-wrap items-center gap-x-1 gap-y-2">
                        <span className="mr-2 font-ui text-eyebrow font-semibold uppercase text-fg-subtle">{mcp.jump}</span>
                        {jumps.map((jump) => (
                            <button
                                key={jump.anchor}
                                type="button"
                                onClick={() => onJump(jump.anchor)}
                                className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2.5 font-ui text-label font-semibold text-ember-300 transition-colors hover:bg-ember-500/10 hover:text-ember-200"
                            >
                                <Icon icon={ArrowDown} size={14} />
                                {jump.label}
                            </button>
                        ))}
                    </nav>
                )}
            </header>

            {nothing && (
                <div className="rounded-xl border border-line-faint bg-surface-raised p-8 text-center">
                    <h3 className="m-0 font-display text-xl font-semibold text-fg">{mcp.emptyTitle}</h3>
                    <p className="m-0 mt-2 font-ui text-body text-fg-muted">{mcp.emptyBody}</p>
                </div>
            )}

            <section
                id={MCP_ANCHORS.clients}
                aria-labelledby={`${MCP_ANCHORS.clients}-title`}
                hidden={!showClients}
                className="flex min-w-0 scroll-mt-8 flex-col gap-5"
            >
                <div className="flex flex-col gap-1.5">
                    <Eyebrow tone="arcane">{mcp.sections.clients.eyebrow}</Eyebrow>
                    <h3 id={`${MCP_ANCHORS.clients}-title`} tabIndex={-1} className="m-0 font-display text-h3 font-semibold text-fg">
                        <HighlightText text={mcp.sections.clients.title} />
                    </h3>
                    <p className="m-0 max-w-prose font-ui text-body text-fg-subtle">
                        <HighlightText text={mcp.sections.clients.intro} />
                    </p>
                </div>
                <ul className="m-0 grid list-none gap-4 p-0 xl:grid-cols-3">
                    {mcp.clients.map((client) => (
                        <ClientCard
                            key={client.id}
                            client={client}
                            labels={mcp.labels}
                            hidden={!visibleClients.has(client.id)}
                        />
                    ))}
                </ul>
                <Callout tone="info" icon={<Icon icon={Info} size={16} />} role="note">
                    <span className="font-semibold text-fg">
                        <HighlightText text={mcp.firstStep.title} />
                    </span>
                    <span className="mt-1 block text-fg-muted">
                        <HighlightText text={mcp.firstStep.body} />
                    </span>
                </Callout>
            </section>

            <section
                id={MCP_ANCHORS.capabilities}
                aria-labelledby={`${MCP_ANCHORS.capabilities}-title`}
                hidden={!showCapabilities}
                className="flex min-w-0 scroll-mt-8 flex-col gap-6"
            >
                <div className="flex flex-col gap-1.5">
                    <Eyebrow tone="arcane">{mcp.sections.capabilities.eyebrow}</Eyebrow>
                    <h3 id={`${MCP_ANCHORS.capabilities}-title`} tabIndex={-1} className="m-0 font-display text-h3 font-semibold text-fg">
                        <HighlightText text={mcp.sections.capabilities.title} />
                    </h3>
                    <p className="m-0 max-w-prose font-ui text-body text-fg-subtle">
                        <HighlightText text={mcp.sections.capabilities.intro} />
                    </p>
                </div>

                {showReadGroup && (
                    <div className="flex flex-col gap-3">
                        <h4 className="m-0 flex items-center gap-2 font-ui text-label font-semibold uppercase tracking-[0.12em] text-fg-muted">
                            <Icon icon={Sparkles} size={15} className="text-ember-300" />
                            {mcp.labels.readGroup}
                            <span className="font-mono text-caption font-normal normal-case tracking-normal text-fg-subtle">
                                {readCapabilities.filter((c) => visibleCapabilities.has(c.id)).length}
                            </span>
                        </h4>
                        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 xl:grid-cols-3">
                            {readCapabilities.map((item) => (
                                <CapabilityCard
                                    key={item.id}
                                    item={item}
                                    labels={mcp.labels}
                                    hidden={!visibleCapabilities.has(item.id)}
                                />
                            ))}
                        </ul>
                    </div>
                )}

                {showEditGroup && (
                    <div className="flex flex-col gap-3">
                        <h4 className="m-0 flex items-center gap-2 font-ui text-label font-semibold uppercase tracking-[0.12em] text-fg-muted">
                            <Icon icon={ShieldCheck} size={15} className="text-arcane-300" />
                            {mcp.labels.editGroup}
                            <span className="font-mono text-caption font-normal normal-case tracking-normal text-fg-subtle">
                                {editCapabilities.filter((c) => visibleCapabilities.has(c.id)).length}
                            </span>
                        </h4>
                        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
                            {editCapabilities.map((item) => (
                                <CapabilityCard
                                    key={item.id}
                                    item={item}
                                    labels={mcp.labels}
                                    hidden={!visibleCapabilities.has(item.id)}
                                />
                            ))}
                        </ul>
                    </div>
                )}

                {showLimitsGroup && (
                    <div className="flex flex-col gap-3 rounded-xl border border-line-faint bg-surface-sunken/70 p-5">
                        <h4 className="m-0 font-ui text-eyebrow font-semibold uppercase text-fg-subtle">
                            {mcp.labels.limitsGroup}
                        </h4>
                        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
                            {mcp.limits.map((limit) => (
                                <li
                                    key={limit.id}
                                    hidden={!visibleLimits.has(limit.id)}
                                    data-mcp-limit={limit.id}
                                    className="flex min-w-0 gap-3"
                                >
                                    <Icon icon={limit.icon} size={16} className="mt-0.5 shrink-0 text-fg-subtle" />
                                    <div className="min-w-0">
                                        <p className="m-0 font-ui text-body font-semibold text-fg">
                                            <HighlightText text={limit.title} />
                                        </p>
                                        <p className="m-0 mt-1 font-ui text-caption leading-relaxed text-fg-muted">
                                            <HighlightText text={limit.body} />
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </section>

            <section
                id={MCP_ANCHORS.workflows}
                aria-labelledby={`${MCP_ANCHORS.workflows}-title`}
                hidden={!showWorkflows}
                className="flex min-w-0 scroll-mt-8 flex-col gap-5"
            >
                <div className="flex flex-col gap-1.5">
                    <Eyebrow tone="ember">{mcp.sections.workflows.eyebrow}</Eyebrow>
                    <h3 id={`${MCP_ANCHORS.workflows}-title`} tabIndex={-1} className="m-0 font-display text-h3 font-semibold text-fg">
                        <HighlightText text={mcp.sections.workflows.title} />
                    </h3>
                    <p className="m-0 max-w-prose font-ui text-body text-fg-subtle">
                        <HighlightText text={mcp.sections.workflows.intro} />
                    </p>
                </div>
                <ul className="m-0 grid list-none gap-5 p-0 xl:grid-cols-2">
                    {mcp.workflows.map((workflow) => (
                        <WorkflowCard
                            key={workflow.id}
                            workflow={workflow}
                            labels={mcp.labels}
                            hidden={!visibleWorkflows.has(workflow.id)}
                        />
                    ))}
                </ul>
            </section>

            <section
                id={MCP_ANCHORS.safety}
                aria-labelledby={`${MCP_ANCHORS.safety}-title`}
                hidden={!showSafety}
                className="flex min-w-0 scroll-mt-8 flex-col gap-5"
            >
                <div className="flex flex-col gap-1.5">
                    <Eyebrow tone="arcane">{mcp.sections.safety.eyebrow}</Eyebrow>
                    <h3 id={`${MCP_ANCHORS.safety}-title`} tabIndex={-1} className="m-0 font-display text-h3 font-semibold text-fg">
                        <HighlightText text={mcp.sections.safety.title} />
                    </h3>
                    <p className="m-0 max-w-prose font-ui text-body text-fg-subtle">
                        <HighlightText text={mcp.sections.safety.intro} />
                    </p>
                </div>
                <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
                    {mcp.safety.map((item) => (
                        <li
                            key={item.id}
                            hidden={!visibleSafety.has(item.id)}
                            data-mcp-safety={item.id}
                            className="flex min-w-0 gap-3.5 rounded-xl border border-line-faint bg-surface-raised p-4 sm:p-5"
                        >
                            <IconTile icon={item.icon} tone="arcane" size="sm" />
                            <div className="min-w-0 flex-1">
                                <h4 className="m-0 font-display text-xl font-semibold leading-snug text-fg">
                                    <HighlightText text={item.title} />
                                </h4>
                                <p className="m-0 mt-1.5 font-ui text-body leading-relaxed text-fg-muted">
                                    <HighlightText text={item.body} />
                                </p>
                            </div>
                        </li>
                    ))}
                </ul>
                {!mcp.note && (
                    <div>
                        <Button
                            variant="secondary"
                            size="sm"
                            iconRight={<Icon icon={ArrowUpRight} size={15} />}
                            onClick={onOpenAssistant}
                        >
                            {mcp.openAssistant}
                        </Button>
                    </div>
                )}
            </section>
        </div>
    )
}
