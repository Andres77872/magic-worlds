/**
 * The Docs "Chara Studio" view (`#/docs?view=chara-studio`): the complete guide
 * to a character's images. Ways into the studio, the templates and actions of
 * the visual sheet, step-by-step workflows with example directions, and the
 * rules for models, chat scenes and credits.
 *
 * Shares the page search (`useDocsQuery`), highlights matches in place and
 * keeps anchor deep links (`#/docs?view=chara-studio&section=studio-workflows`).
 * Ember carries the view; arcane marks what orders an image from a model and
 * the assistant workflow.
 */
import { useMemo } from 'react'
import { ArrowDown, ArrowUpRight, LayoutGrid, MapPin, MousePointerClick, Palette } from 'lucide-react'
import { Badge, Button, Callout, Card, Eyebrow, Icon, IconTile, PageHeader, Tag } from '@/ui/primitives'
import { CopyableBlock } from '../CopyableBlock'
import { HighlightText } from '../HighlightText'
import { matchesDocsQuery, useDocsQuery } from '../docsQuery'
import {
    CHARA_STUDIO_ANCHORS,
    charaStudioEntrySearchText,
    charaStudioHeaderSearchText,
    charaStudioNoteSearchText,
    charaStudioTemplateSearchText,
    charaStudioWorkflowSearchText,
    type CharaStudioAction,
    type CharaStudioEntry,
    type CharaStudioTemplate,
    type CharaStudioWorkflow,
    type DocsCharaStudioGuide,
} from '../charaStudioContent'

interface CharaStudioDocsViewProps {
    guide: DocsCharaStudioGuide
    /** Scroll to an in-view anchor (and record it in the URL). */
    onJump: (anchor: string) => void
    /** Open the studio, at a route inside it when given. Absent when the account cannot open it. */
    onOpenStudio?: (hash?: string) => void
}

function SectionHeading({ anchor, section }: {
    anchor: string
    section: { eyebrow: string; title: string; intro: string }
}) {
    return (
        <div className="flex flex-col gap-1.5">
            <Eyebrow tone="ember">{section.eyebrow}</Eyebrow>
            <h3 id={`${anchor}-title`} tabIndex={-1} className="m-0 font-display text-h3 font-semibold text-fg">
                <HighlightText text={section.title} />
            </h3>
            <p className="m-0 max-w-prose font-ui text-body text-fg-subtle">
                <HighlightText text={section.intro} />
            </p>
        </div>
    )
}

function EntryCard({ entry, hidden, onOpenStudio }: {
    entry: CharaStudioEntry
    hidden?: boolean
    onOpenStudio?: (hash?: string) => void
}) {
    const open = entry.open
    return (
        <li hidden={hidden} data-chara-entry={entry.id} className="min-w-0">
            <Card className="flex h-full flex-col gap-3 p-5">
                <div className="flex items-center gap-2.5">
                    <IconTile icon={entry.icon} tone="ember" size="sm" />
                    <h4 className="m-0 min-w-0 flex-1 font-display text-xl font-semibold leading-snug text-fg">
                        <HighlightText text={entry.title} />
                    </h4>
                </div>
                <p className="m-0 font-ui text-body leading-relaxed text-fg-muted">
                    <HighlightText text={entry.body} />
                </p>
                {open && onOpenStudio && (
                    <div className="mt-auto pt-1">
                        <Button
                            variant="secondary"
                            size="sm"
                            iconRight={<Icon icon={ArrowUpRight} size={15} />}
                            onClick={() => onOpenStudio(open.hash)}
                        >
                            {open.label}
                        </Button>
                    </div>
                )}
            </Card>
        </li>
    )
}

function TemplateCard({ template, hidden }: { template: CharaStudioTemplate; hidden?: boolean }) {
    return (
        <li
            hidden={hidden}
            data-chara-template={template.id}
            className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-line-faint bg-surface-raised p-4 sm:p-5"
        >
            <div className="flex flex-wrap items-start gap-3">
                <IconTile icon={template.icon} tone="ember" size="sm" />
                <div className="min-w-0 flex-1">
                    <h5 className="m-0 font-display text-xl font-semibold leading-snug text-fg">
                        <HighlightText text={template.title} />
                    </h5>
                    <p className="m-0 mt-0.5 font-mono text-caption text-fg-subtle">
                        <HighlightText text={template.detail} />
                    </p>
                </div>
            </div>
            <p className="m-0 font-ui text-body leading-relaxed text-fg-muted">
                <HighlightText text={template.body} />
            </p>
        </li>
    )
}

function ActionCard({ action, labels, hidden }: {
    action: CharaStudioAction
    labels: DocsCharaStudioGuide['labels']
    hidden?: boolean
}) {
    const generates = action.cost === 'generates'
    return (
        <li
            hidden={hidden}
            data-chara-action={action.id}
            className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-line-faint bg-surface-raised p-4 sm:p-5"
        >
            <div className="flex flex-wrap items-center gap-3">
                <IconTile icon={action.icon} tone={generates ? 'arcane' : 'ember'} size="sm" />
                <h5 className="m-0 min-w-0 flex-1 font-display text-xl font-semibold leading-snug text-fg">
                    <HighlightText text={action.title} />
                </h5>
                <Badge tone={generates ? 'arcane' : 'live'}>{generates ? labels.generates : labels.free}</Badge>
            </div>
            <p className="m-0 font-ui text-body leading-relaxed text-fg-muted">
                <HighlightText text={action.body} />
            </p>
        </li>
    )
}

function WorkflowCard({ workflow, labels, hidden }: {
    workflow: CharaStudioWorkflow
    labels: DocsCharaStudioGuide['labels']
    hidden?: boolean
}) {
    return (
        <li
            hidden={hidden}
            data-chara-workflow={workflow.id}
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
                    {labels.where}:
                </span>
                {workflow.where.map((place) => (
                    <Tag key={place}>
                        <HighlightText text={place} />
                    </Tag>
                ))}
            </div>

            {workflow.direction && (
                <div className="flex flex-col gap-1.5">
                    <Eyebrow tone={workflow.tone}>{labels.direction}</Eyebrow>
                    <CopyableBlock
                        text={workflow.direction}
                        copyLabel={labels.copyDirection}
                        copiedLabel={labels.copied}
                        copyFailedLabel={labels.copyFailed}
                        variant="prompt"
                    />
                </div>
            )}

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

export function CharaStudioDocsView({ guide, onJump, onOpenStudio }: CharaStudioDocsViewProps) {
    const needles = useDocsQuery()
    const searching = needles.length > 0

    const visible = useMemo(() => {
        const ids = <T extends { id: string }>(items: T[], text: (item: T) => string) =>
            new Set(items.filter((item) => !searching || matchesDocsQuery(text(item), needles)).map((item) => item.id))
        return {
            entries: ids(guide.entries, charaStudioEntrySearchText),
            templates: ids(guide.templates, charaStudioTemplateSearchText),
            actions: ids(guide.actions, charaStudioNoteSearchText),
            limits: ids(guide.limits, charaStudioNoteSearchText),
            workflows: ids(guide.workflows, charaStudioWorkflowSearchText),
            rules: ids(guide.rules, charaStudioNoteSearchText),
        }
    }, [guide, needles, searching])

    const showStart = visible.entries.size > 0
    const showTemplates = visible.templates.size > 0
    const showActions = visible.actions.size > 0
    const showLimits = visible.limits.size > 0
    const showSheet = showTemplates || showActions || showLimits
    const showWorkflows = visible.workflows.size > 0
    const showRules = visible.rules.size > 0

    const headerMatched = !searching || matchesDocsQuery(charaStudioHeaderSearchText(guide), needles)
    const nothing = searching && !headerMatched && !showStart && !showSheet && !showWorkflows && !showRules

    const jumps = [
        ...(showStart ? [{ anchor: CHARA_STUDIO_ANCHORS.start, label: guide.sections.start.jump }] : []),
        ...(showSheet ? [{ anchor: CHARA_STUDIO_ANCHORS.sheet, label: guide.sections.sheet.jump }] : []),
        ...(showWorkflows ? [{ anchor: CHARA_STUDIO_ANCHORS.workflows, label: guide.sections.workflows.jump }] : []),
        ...(showRules ? [{ anchor: CHARA_STUDIO_ANCHORS.rules, label: guide.sections.rules.jump }] : []),
    ]

    const openButton = onOpenStudio && (
        <Button variant="secondary" size="sm" iconRight={<Icon icon={ArrowUpRight} size={15} />} onClick={() => onOpenStudio()}>
            {guide.open}
        </Button>
    )

    return (
        <div id="docs-chara-studio" className="flex min-w-0 flex-col gap-10">
            <header className="flex flex-col gap-5">
                <PageHeader
                    as="h2"
                    size="md"
                    eyebrow={guide.eyebrow}
                    eyebrowTone="ember"
                    title={<HighlightText text={guide.title} />}
                    subtitle={<HighlightText text={guide.intro} />}
                    icon={<IconTile icon={Palette} tone="ember" size="sm" />}
                    actions={openButton || undefined}
                />
                <Callout icon={<Icon icon={MapPin} size={18} />} role="note">
                    <span className="font-semibold text-fg">
                        <HighlightText text={guide.entryTitle} />
                    </span>
                    <span className="mt-1 block text-parchment-50">
                        <HighlightText text={guide.entryBody} />
                    </span>
                    <span className="mt-1 block font-ui text-caption text-fg-subtle">
                        <HighlightText text={guide.entryNote} />
                    </span>
                </Callout>
                {jumps.length > 0 && (
                    <nav aria-label={guide.jump} className="flex flex-wrap items-center gap-x-1 gap-y-2">
                        <span className="mr-2 font-ui text-eyebrow font-semibold uppercase text-fg-subtle">{guide.jump}</span>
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
                    <h3 className="m-0 font-display text-xl font-semibold text-fg">{guide.emptyTitle}</h3>
                    <p className="m-0 mt-2 font-ui text-body text-fg-muted">{guide.emptyBody}</p>
                </div>
            )}

            <section
                id={CHARA_STUDIO_ANCHORS.start}
                aria-labelledby={`${CHARA_STUDIO_ANCHORS.start}-title`}
                hidden={!showStart}
                className="flex min-w-0 scroll-mt-8 flex-col gap-5"
            >
                <SectionHeading anchor={CHARA_STUDIO_ANCHORS.start} section={guide.sections.start} />
                <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 xl:grid-cols-4">
                    {guide.entries.map((entry) => (
                        <EntryCard key={entry.id} entry={entry} hidden={!visible.entries.has(entry.id)} onOpenStudio={onOpenStudio} />
                    ))}
                </ul>
            </section>

            <section
                id={CHARA_STUDIO_ANCHORS.sheet}
                aria-labelledby={`${CHARA_STUDIO_ANCHORS.sheet}-title`}
                hidden={!showSheet}
                className="flex min-w-0 scroll-mt-8 flex-col gap-6"
            >
                <SectionHeading anchor={CHARA_STUDIO_ANCHORS.sheet} section={guide.sections.sheet} />

                {showTemplates && (
                    <div className="flex flex-col gap-3">
                        <h4 className="m-0 flex items-center gap-2 font-ui text-label font-semibold uppercase tracking-[0.12em] text-fg-muted">
                            <Icon icon={LayoutGrid} size={15} className="text-ember-300" />
                            {guide.labels.templatesGroup}
                            <span className="font-mono text-caption font-normal normal-case tracking-normal text-fg-subtle">
                                {visible.templates.size}
                            </span>
                        </h4>
                        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 xl:grid-cols-3">
                            {guide.templates.map((template) => (
                                <TemplateCard key={template.id} template={template} hidden={!visible.templates.has(template.id)} />
                            ))}
                        </ul>
                    </div>
                )}

                {showActions && (
                    <div className="flex flex-col gap-3">
                        <h4 className="m-0 flex items-center gap-2 font-ui text-label font-semibold uppercase tracking-[0.12em] text-fg-muted">
                            <Icon icon={MousePointerClick} size={15} className="text-ember-300" />
                            {guide.labels.actionsGroup}
                            <span className="font-mono text-caption font-normal normal-case tracking-normal text-fg-subtle">
                                {visible.actions.size}
                            </span>
                        </h4>
                        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 xl:grid-cols-3">
                            {guide.actions.map((action) => (
                                <ActionCard key={action.id} action={action} labels={guide.labels} hidden={!visible.actions.has(action.id)} />
                            ))}
                        </ul>
                    </div>
                )}

                {showLimits && (
                    <div className="flex flex-col gap-3 rounded-xl border border-line-faint bg-surface-sunken/70 p-5">
                        <h4 className="m-0 font-ui text-eyebrow font-semibold uppercase text-fg-subtle">
                            {guide.labels.limitsGroup}
                        </h4>
                        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
                            {guide.limits.map((limit) => (
                                <li
                                    key={limit.id}
                                    hidden={!visible.limits.has(limit.id)}
                                    data-chara-limit={limit.id}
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
                id={CHARA_STUDIO_ANCHORS.workflows}
                aria-labelledby={`${CHARA_STUDIO_ANCHORS.workflows}-title`}
                hidden={!showWorkflows}
                className="flex min-w-0 scroll-mt-8 flex-col gap-5"
            >
                <SectionHeading anchor={CHARA_STUDIO_ANCHORS.workflows} section={guide.sections.workflows} />
                <ul className="m-0 grid list-none gap-5 p-0 xl:grid-cols-2">
                    {guide.workflows.map((workflow) => (
                        <WorkflowCard
                            key={workflow.id}
                            workflow={workflow}
                            labels={guide.labels}
                            hidden={!visible.workflows.has(workflow.id)}
                        />
                    ))}
                </ul>
            </section>

            <section
                id={CHARA_STUDIO_ANCHORS.rules}
                aria-labelledby={`${CHARA_STUDIO_ANCHORS.rules}-title`}
                hidden={!showRules}
                className="flex min-w-0 scroll-mt-8 flex-col gap-5"
            >
                <SectionHeading anchor={CHARA_STUDIO_ANCHORS.rules} section={guide.sections.rules} />
                <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
                    {guide.rules.map((rule) => (
                        <li
                            key={rule.id}
                            hidden={!visible.rules.has(rule.id)}
                            data-chara-rule={rule.id}
                            className="flex min-w-0 gap-3.5 rounded-xl border border-line-faint bg-surface-raised p-4 sm:p-5"
                        >
                            <IconTile icon={rule.icon} tone="ember" size="sm" />
                            <div className="min-w-0 flex-1">
                                <h4 className="m-0 font-display text-xl font-semibold leading-snug text-fg">
                                    <HighlightText text={rule.title} />
                                </h4>
                                <p className="m-0 mt-1.5 font-ui text-body leading-relaxed text-fg-muted">
                                    <HighlightText text={rule.body} />
                                </p>
                            </div>
                        </li>
                    ))}
                </ul>
                {openButton && <div>{openButton}</div>}
            </section>
        </div>
    )
}
