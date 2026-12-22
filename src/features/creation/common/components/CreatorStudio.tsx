/**
 * CreatorStudio — the shared shell of every card creator (character, world,
 * item, adventure). On top, the bar Chara Studio and the lorebook studio draw:
 * back, the card's name, its state and the actions. Under it, the form scrolls
 * on its own, and the copilot's column, while open, takes the right side.
 *
 * The essentials of the form (`CreatorEssentials`) sit beside the live preview;
 * the categories under them take the whole width. With the copilot open, the
 * preview moves into its column, one tab away.
 *
 * The studio does NOT own the <form>; the caller renders `<form id="…-form">`
 * as `children` and wires its submit buttons to it via `form="…-form"`.
 */

import { createContext, useContext, useId, useState, type ReactNode, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Sparkles } from 'lucide-react'
import { Icon, Tabs, cx, tabId, tabPanelId } from '@/ui/primitives'
import type { CreatorSideColumn } from './useAssistantColumn'
import { WorkspaceBar } from './WorkspaceBar'

type SideTab = 'assistant' | 'preview'

/** The preview the essentials show at their right; null while the copilot's column holds it. */
const EssentialsPreview = createContext<ReactNode>(null)

/** The essentials of a creator's form, with the live preview at their right on a wide screen. */
export function CreatorEssentials({ children }: { children: ReactNode }) {
    const { t } = useTranslation()
    const preview = useContext(EssentialsPreview)
    if (!preview) return <div className="flex min-w-0 flex-col gap-4">{children}</div>
    return (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6">
            <div className="flex min-w-0 flex-col gap-4">{children}</div>
            {/* On a narrow screen the preview is a bar above the fields that opens on demand. */}
            <aside aria-label={t('creatorAids.side.preview')} className="order-first min-w-0 lg:order-none">{preview}</aside>
        </div>
    )
}

/**
 * The column while the copilot is open: the copilot, with the live preview one tab away.
 * It opens on the copilot every time. One row tops it: the two tabs, then the copilot's
 * own buttons (new chat, conversations, close), which it draws into the row's end.
 */
function AssistantSideColumn({ onHost, onActionsHost, preview }: Omit<CreatorSideColumn, 'open'> & { preview: ReactNode }) {
    const { t } = useTranslation()
    const [tab, setTab] = useState<SideTab>('assistant')
    const id = useId()

    return (
        <aside aria-label={t('creatorAids.side.assistant')} className="flex min-h-0 min-w-0 flex-col border-l border-line">
            <div className="flex shrink-0 items-end gap-2 border-b border-line-faint pr-1.5 pl-3 pt-1">
                <Tabs<SideTab>
                    idBase={id}
                    aria-label={t('creatorAids.side.tabs')}
                    size="sm"
                    className="min-w-0 flex-1 shadow-none!"
                    options={[
                        { value: 'assistant', label: t('creatorAids.side.assistant'), icon: <Icon icon={Sparkles} size={14} /> },
                        { value: 'preview', label: t('creatorAids.side.preview') },
                    ]}
                    value={tab}
                    onChange={setTab}
                />
                {/* `data-tab` lets the copilot hide its chat buttons while the preview shows; close stays. */}
                <div ref={onActionsHost} data-tab={tab} className="group/side flex shrink-0 items-center self-center" />
            </div>
            {/* The copilot stays mounted under the preview tab: a reply keeps arriving. */}
            <div
                ref={onHost}
                id={tabPanelId(id, 'assistant')}
                role="tabpanel"
                aria-labelledby={tabId(id, 'assistant')}
                hidden={tab !== 'assistant'}
                className="min-h-0 flex-1"
            />
            {tab === 'preview' && (
                <div
                    id={tabPanelId(id, 'preview')}
                    role="tabpanel"
                    aria-labelledby={tabId(id, 'preview')}
                    className="min-h-0 flex-1 overflow-y-auto p-4"
                >
                    {preview}
                </div>
            )}
        </aside>
    )
}

export interface CreatorStudioProps {
    /** The card's name in the bar: «New character», or what the card is called. */
    title: string
    onBack: () => void
    isLoading?: boolean
    /** Where the copilot's launcher is drawn, first among the actions. */
    assistantRef?: Ref<HTMLDivElement>
    /** The card's state after its name: not saved yet, saved, or a draft. */
    status?: ReactNode
    /** The actions at the right of the bar, after the copilot. */
    headerActions?: ReactNode
    /** What the author must read before going on (a failed save), between the bar and the form. */
    notices?: ReactNode
    /** The live preview (typically a StudioPreviewDock). */
    preview: ReactNode
    /** The copilot's column (`useAssistantColumn`). While open it takes the preview's place. */
    side?: CreatorSideColumn
    /** The caller's <form>: `CreatorEssentials`, then the categories. */
    children: ReactNode
}

export function CreatorStudio({
    title,
    onBack,
    isLoading = false,
    assistantRef,
    status,
    headerActions,
    notices,
    preview,
    side,
    children,
}: CreatorStudioProps) {
    const { t } = useTranslation()
    const sideOpen = side?.open === true

    return (
        <section className={cx('flex min-w-0 flex-1 flex-col bg-ink-800 font-ui text-parchment-50 lg:min-h-0', isLoading && 'pointer-events-none opacity-70')}>
            {/* Back leads to the entry while creating and to where the creator was opened otherwise, so it says only «Back». */}
            <WorkspaceBar
                backText={t('creatorAids.bar.back')}
                backLabel={t('creatorAids.bar.back')}
                onBack={onBack}
                title={title}
                status={status}
                actions={<>
                    {assistantRef && <div ref={assistantRef} className="contents" />}
                    {headerActions}
                </>}
            />
            {notices && <div className="flex shrink-0 flex-col gap-2 px-2 pt-3 empty:hidden sm:px-6 lg:px-8">{notices}</div>}
            <div className={cx(
                'grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]',
                sideOpen && 'xl:grid-cols-[minmax(0,1fr)_400px]',
            )}>
                <div className="min-w-0 px-4 pb-10 pt-4 sm:px-6 lg:min-h-0 lg:overflow-y-auto lg:px-8">
                    <div className="mx-auto w-full max-w-6xl">
                        <EssentialsPreview.Provider value={side && sideOpen ? null : preview}>
                            {children}
                        </EssentialsPreview.Provider>
                    </div>
                </div>
                {side && sideOpen && <AssistantSideColumn onHost={side.onHost} onActionsHost={side.onActionsHost} preview={preview} />}
            </div>
        </section>
    )
}
