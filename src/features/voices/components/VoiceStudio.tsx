/**
 * Voice Studio, signed in: explore the voices first, then save one with the
 * settings it should keep. Creating a voice and managing the catalog are
 * root's navigation actions.
 *
 * Everything shown comes from the shared voice data (`useVoiceContext`): the
 * capabilities, the saved voices with their catalog entries, the preview lines
 * and the allowance, in one `GET /voices/context` the voice picker and the
 * settings page share. The page renders at once; what has not arrived yet shows
 * a placeholder, and a failed read says so with a retry.
 *
 * - **Voices tab**: the one voice list (`VoiceList`, its catalog side,
 *   remembered as `studio`). It stays mounted while the editor is open, so
 *   closing the editor finds the same pages, filters and scroll position.
 *   "Configure" opens the editor on that voice.
 * - **Saved voices tab**: the account's saved voices, then the recommended
 *   ones (read-only, copied to change), each with its preview and owner
 *   prompts. Every write (an edit, a copy, a switch, a delete) marks the shared
 *   data stale (`voiceStore.invalidate()`), so every list shows it.
 * - **One preview controller** for the page (`PreviewControllerProvider`):
 *   the cards, the editor and its performance panel share one clip, one
 *   allowance and one credit confirmation.
 */
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AudioLines, Plus, RefreshCw, Settings2 } from 'lucide-react'
import { useAuth } from '@/app/hooks'
import { apiService } from '@/infrastructure/api'
import type { CatalogVoice, PreviewTextId, SavedVoice, VoiceContext, VoicePreset } from '@/shared'
import { useVoiceContext, voiceStore } from '@/shared/voice/voiceStore'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { Badge, Button, Callout, Icon, IconButton, IconTile, PageHeader, TabPanel, Tabs, Toast } from '@/ui/primitives'
import { editorModeFor, presetLanguage, savedVoicePreview, type PresetEditorMode } from '../presetRows'
import { PreviewControllerProvider } from '../PreviewControllerProvider'
import { previewPlan } from '../previewPlan'
import { previewLanguage, previewTextSet } from '../previewTexts'
import { normalizeSettingsForWrite } from '../voiceSettings'
import { usePreview, usePreviewPage } from '../usePreview'
import type { VoicePreviewInput } from '../useVoicePreview'
import { useSamplePlayer } from '../useSamplePlayer'
import { voiceWriteErrorMessage } from '../voiceWriteError'
import { VoiceUseSummary } from './VoiceUseSummary'
import { PresetCard } from './PresetCard'
import { PresetEditor, type PresetEditorToast } from './PresetEditor'
import { PreviewAllowanceHint, PreviewProblemNotice } from './PreviewAllowanceHint'
import { PreviewPlayer } from './PreviewPlayer'
import { VoiceList } from './VoiceList'
import type { VoiceReplacement } from './VoiceOwnerPrompts'
import { VoiceUsageStrip } from './VoiceUsageStrip'

/** Saved-voice cards audition the narration line; the editor offers all three texts (D18). */
const CARD_PREVIEW_TEXT: PreviewTextId = 'narration'

interface EditorState {
    open: boolean
    mode: PresetEditorMode
    source: VoicePreset | null
    /** Open on the voice list (an owner prompt). */
    pickVoice?: boolean
    initialVoice?: CatalogVoice
}

const CLOSED: EditorState = { open: false, mode: 'create', source: null }

export type VoiceStudioTab = 'catalog' | 'saved'

interface VoiceStudioProps {
    initialTab?: VoiceStudioTab
    /** The open tab changed (the page keeps it in the URL). */
    onTabChange?: (tab: VoiceStudioTab) => void
    /** Root only: open the console on voice creation. */
    onCreateVoice?: () => void
    /** Root only: open the console's catalog. */
    onManageVoices?: () => void
    /** Root only: open one catalog voice in the console. */
    onManageVoice?: (voice: CatalogVoice) => void
}

export function VoiceStudio(props: VoiceStudioProps) {
    const { t } = useTranslation()
    const { isAuthenticated, openLoginModal, userHash } = useAuth()

    if (!isAuthenticated) {
        return (
            <div className="mx-auto flex w-full max-w-[960px] px-5 py-10 sm:px-8">
                <EmptyState
                    icon={<Icon icon={AudioLines} size={44} />}
                    message={t('voices.studio.signInMessage')}
                    secondaryText={t('voices.studio.signInHelper')}
                    button={{ label: t('voices.studio.login'), onClick: openLoginModal }}
                />
            </div>
        )
    }

    return (
        <PreviewControllerProvider userHash={userHash}>
            <Studio {...props} userHash={userHash} />
        </PreviewControllerProvider>
    )
}

function SavedListSkeleton() {
    return (
        <ul aria-hidden="true" className="flex flex-col divide-y divide-line-faint" data-testid="saved-voices-skeleton">
            {[0, 1, 2].map((index) => (
                <li key={index} className="flex items-start gap-3 py-4">
                    <span className="h-10 w-10 shrink-0 rounded-md bg-ink-600" />
                    <span className="flex flex-1 flex-col gap-2 pt-1">
                        <span className="h-4 w-1/3 rounded-sm bg-ink-600" />
                        <span className="h-3 w-1/2 rounded-sm bg-ink-600" />
                    </span>
                    <span className="h-8 w-20 shrink-0 rounded-md bg-ink-600" />
                </li>
            ))}
        </ul>
    )
}

function Studio({ initialTab = 'catalog', onTabChange, onCreateVoice, onManageVoices, onManageVoice, userHash }: VoiceStudioProps & { userHash: string | null }) {
    const { t, i18n } = useTranslation()
    const { context, failed, reading, saved, reload } = useVoiceContext()
    const page = usePreviewPage()
    /** The catalog list's samples: stopped when the editor opens over it. */
    const catalogPlayer = useSamplePlayer()
    const [toast, setToast] = useState<PresetEditorToast | null>(null)
    const [editor, setEditor] = useState<EditorState>(CLOSED)
    const [tab, setTabState] = useState<VoiceStudioTab>(initialTab)
    const setTab = useCallback((next: VoiceStudioTab) => {
        setTabState(next)
        onTabChange?.(next)
    }, [onTabChange])
    const [pendingDelete, setPendingDelete] = useState<VoicePreset | null>(null)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    /** Deleted here: hidden until the shared data reads again without them. */
    const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set())
    const [switchingId, setSwitchingId] = useState<string | null>(null)

    const loading = context === null && !failed
    const rows = saved.filter((row) => !removed.has(row.preset_id))
    const mine = rows.filter((row) => !row.is_global)
    const globals = rows.filter((row) => row.is_global)
    const appLanguage = previewLanguage(i18n.resolvedLanguage ?? i18n.language)

    const openEditor = (next: EditorState) => {
        catalogPlayer.stop()
        setEditor(next)
    }
    const openEditorFor = (row: VoicePreset, pickVoice = false) =>
        openEditor({ open: true, mode: editorModeFor(row), source: row, pickVoice })

    // 05 §7.8 "Switch to {replacement}": the same saved voice, the replacement voice, its own settings and emotion.
    const switchVoice = async (row: VoicePreset, replacement: VoiceReplacement) => {
        if (switchingId) return
        setSwitchingId(row.preset_id)
        try {
            await apiService.updateVoicePreset(row.preset_id, {
                ...(row.provider === 'fish_audio' ? { schema_version: 3, provider: 'fish_audio', model_id: row.model_id ?? 'drama-3', performance: row.performance ?? null } : {}),
                name: row.name,
                description: row.description ?? null,
                voice_key: replacement.voice_key,
                settings: normalizeSettingsForWrite(row.settings),
                emotion: row.emotion ?? null,
            })
            setToast({ tone: 'success', title: t('voices.studio.v2.saved'), message: row.name })
            page.forget(row.preset_id)
            voiceStore.invalidate()
        } catch (failure) {
            setToast({ tone: 'error', title: t('voices.studio.v2.saveFailed'), message: voiceWriteErrorMessage(failure, t) ?? undefined })
        } finally {
            setSwitchingId(null)
        }
    }

    const closeEditor = () => setEditor((current) => ({ ...current, open: false }))

    const confirmDelete = async () => {
        const target = pendingDelete
        setPendingDelete(null)
        if (!target) return
        setDeletingId(target.preset_id)
        try {
            await apiService.deleteVoicePreset(target.preset_id)
            setRemoved((current) => new Set(current).add(target.preset_id))
            voiceStore.invalidate()
            setToast({ tone: 'success', title: t('voices.studio.toastDeleted'), message: target.name })
        } catch (failure) {
            const message = failure instanceof Error && failure.message ? failure.message : t('voices.studio.deleteError')
            setToast({ tone: 'error', title: t('voices.studio.toastDeleteFailed'), message })
        } finally {
            setDeletingId(null)
        }
    }

    const renderRow = (row: SavedVoice) => {
        const mode = editorModeFor(row)
        return (
            <SavedVoiceCard
                key={row.preset_id}
                row={row}
                context={context}
                appLanguage={appLanguage}
                switching={switchingId === row.preset_id}
                deleting={deletingId === row.preset_id}
                onSwitchVoice={!row.is_global ? (replacement) => void switchVoice(row, replacement) : undefined}
                onChooseVoice={mode === 'edit' ? () => openEditorFor(row, true) : undefined}
                // 05 §6.4 "Pick another voice": the editor, on its list (a recommended one is copied).
                onPickVoice={() => openEditorFor(row, true)}
                onEdit={mode === 'edit' ? () => openEditorFor(row) : undefined}
                onDuplicate={mode === 'duplicate' ? () => openEditorFor(row) : undefined}
                onDelete={row.is_global ? undefined : () => setPendingDelete(row)}
            />
        )
    }

    const newSavedVoice = () => openEditor({ open: true, mode: 'create', source: null })
    const exploreVoices = () => setTab('catalog')
    const hasAllowance = page.previewsLeft !== null || Boolean(page.usage?.narration || page.usage?.call)
    const rootActions = onManageVoices || onCreateVoice

    return (
        <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-5 py-8 sm:px-8 sm:py-10" data-testid="voice-studio-v2">
            <PageHeader
                eyebrow={t('voices.studio.eyebrow')}
                eyebrowTone="ember"
                icon={<IconTile icon={AudioLines} tone="ember" />}
                title={t('voices.studio.title')}
                subtitle={t('voices.studio.subtitle')}
                size="lg"
                // Root tools only; tab-specific actions live in their tab, so the header never shifts.
                actions={rootActions && (
                    <div className="flex flex-wrap gap-2">
                        {onManageVoices && <Button variant="secondary" size="sm" iconLeft={<Icon icon={Settings2} size={15} />} onClick={onManageVoices}>
                            {t('voices.studio.v2.manageVoices')}
                        </Button>}
                        {onCreateVoice && <Button variant="primary" size="sm" iconLeft={<Icon icon={Plus} size={15} />} onClick={onCreateVoice}>
                            {t('voices.studio.v2.createVoice')}
                        </Button>}
                    </div>
                )}
                divider
            />

            <Tabs options={[
                { value: 'catalog', label: t('voices.studio.v2.catalogTab') },
                {
                    value: 'saved',
                    label: t('voices.studio.v2.savedTab'),
                    // A glance at how many there are; the list itself names each one.
                    trailing: rows.length > 0 ? <Badge tone="neutral" aria-hidden="true">{rows.length}</Badge> : undefined,
                },
            ]} value={tab} onChange={setTab} idBase="voice-studio-sections" aria-label={t('voices.studio.v2.tabsLabel')} />

            <TabPanel value="catalog" active={tab} idBase="voice-studio-sections">
                {/* Kept mounted and active under the editor: its pages, filters and scroll survive the editor. */}
                <VoiceList
                    active={tab === 'catalog'}
                    sides="voices"
                    surface="narration"
                    memoryKey="studio"
                    allLanguagesInitially
                    player={catalogPlayer}
                    pickLabel={t('voices.studio.v2.configureVoice')}
                    onManageVoice={onManageVoice}
                    onPick={(pick) => {
                        if (pick.kind === 'voice') openEditor({ open: true, mode: 'create', source: null, initialVoice: pick.item })
                    }}
                />
            </TabPanel>

            <TabPanel value="saved" active={tab} idBase="voice-studio-sections">
                <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17.5rem] lg:items-start">
                    <div className="flex min-w-0 flex-col gap-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <p className="max-w-2xl font-ui text-body text-parchment-300">{t('voices.studio.v2.savedHelp')}</p>
                            <div className="flex items-center gap-2">
                                <IconButton label={t('voices.studio.v2.refreshSaved')} size="sm" disabled={reading} onClick={reload}>
                                    <Icon icon={RefreshCw} size={15} className={reading ? 'animate-spin' : undefined} />
                                </IconButton>
                                <Button variant="secondary" size="sm" iconLeft={<Icon icon={Plus} size={15} />} onClick={newSavedVoice}>{t('voices.studio.newPreset')}</Button>
                            </div>
                        </div>

                        {failed && (
                            <Callout
                                tone="danger"
                                role="alert"
                                action={<Button variant="secondary" size="sm" disabled={reading} onClick={reload}>{t('voices.catalog.retry')}</Button>}
                            >
                                {t('voices.studio.loadError')}
                            </Callout>
                        )}

                        {loading ? (
                            <div role="status" aria-label={t('common.loading')}>
                                <SavedListSkeleton />
                            </div>
                        ) : rows.length === 0 && !failed ? (
                            <EmptyState
                                icon={<Icon icon={AudioLines} size={40} />}
                                message={t('voices.studio.emptyMessage')}
                                secondaryText={t('voices.studio.emptyHelper')}
                                button={{ label: t('voices.studio.v2.exploreVoices'), onClick: exploreVoices }}
                            />
                        ) : rows.length > 0 ? (
                            <div className="flex flex-col gap-6">
                                <PreviewAllowanceHint previewsLeft={page.previewsLeft} loading={page.loading} />
                                <section aria-labelledby="voice-studio-mine" className="flex flex-col gap-1">
                                    <h2 id="voice-studio-mine" className="font-display text-h3 text-parchment-50">{t('voices.studio.v2.myPresets')}</h2>
                                    {mine.length === 0 ? (
                                        <div className="flex flex-wrap items-center gap-3 py-3">
                                            <p className="font-ui text-sm text-parchment-300">{t('voices.studio.emptyHelper')}</p>
                                            <Button variant="ghost" size="sm" onClick={exploreVoices}>{t('voices.studio.v2.exploreVoices')}</Button>
                                        </div>
                                    ) : (
                                        <div className="flex flex-col divide-y divide-line-faint">{mine.map(renderRow)}</div>
                                    )}
                                </section>
                                {globals.length > 0 && (
                                    <section aria-labelledby="voice-studio-global" className="flex flex-col gap-1">
                                        <h2 id="voice-studio-global" className="font-display text-h3 text-parchment-50">{t('voices.studio.v2.globalPresets')}</h2>
                                        <p className="font-ui text-caption text-fg-muted">{t('voices.studio.v2.readOnlyGlobal')}</p>
                                        <div className="flex flex-col divide-y divide-line-faint">{globals.map(renderRow)}</div>
                                    </section>
                                )}
                            </div>
                        ) : null}
                    </div>

                    <aside className="flex flex-col gap-4 lg:sticky lg:top-6" aria-label={t('voices.studio.v2.accountSettings')}>
                        {hasAllowance && (
                            <section className="flex flex-col gap-2 rounded-lg border border-line-faint bg-surface-raised p-4" aria-labelledby="voice-studio-allowance">
                                <h2 id="voice-studio-allowance" className="font-ui text-label font-semibold text-parchment-100">{t('voices.studio.v2.allowanceTitle')}</h2>
                                <VoiceUsageStrip usage={page.usage} previewsLeft={page.previewsLeft} stacked />
                            </section>
                        )}
                    </aside>
                </div>
            </TabPanel>

            <PresetEditor
                open={editor.open}
                mode={editor.mode}
                source={editor.source}
                initialVoice={editor.initialVoice}
                capabilities={context?.capabilities ?? null}
                capabilitiesLoading={loading}
                onRetryCapabilities={reload}
                pickVoiceOnOpen={editor.pickVoice}
                userHash={userHash}
                onClose={closeEditor}
                // The editor marked the shared data stale; the saved list reads again on its own.
                onSaved={() => {
                    setTab('saved')
                    // An edit rewrote its saved voice in place: the card's clip was of the old settings.
                    if (editor.mode === 'edit' && editor.source) page.forget(editor.source.preset_id)
                }}
                notify={setToast}
            />

            <ConfirmDialog
                visible={pendingDelete !== null}
                title={t('voices.studio.deleteTitle')}
                message={pendingDelete ? t('voices.studio.deleteMessage', { name: pendingDelete.name }) : ''}
                confirmLabel={t('voices.studio.delete')}
                variant="danger"
                onConfirm={() => void confirmDelete()}
                onCancel={() => setPendingDelete(null)}
            />

            {toast && <Toast open tone={toast.tone} title={toast.title} message={toast.message} onClose={() => setToast(null)} autoCloseMs={3500} />}
        </div>
    )
}

interface SavedVoiceCardProps {
    row: SavedVoice
    context: VoiceContext | null
    appLanguage: string
    switching: boolean
    deleting: boolean
    onSwitchVoice?: (replacement: VoiceReplacement) => void
    onChooseVoice?: () => void
    onPickVoice: () => void
    onEdit?: () => void
    onDuplicate?: () => void
    onDelete?: () => void
}

/** One saved voice and its preview, through the page's controller (key: its `preset_id`). */
function SavedVoiceCard({ row, context, appLanguage, switching, deleting, onSwitchVoice, onChooseVoice, onPickVoice, onEdit, onDuplicate, onDelete }: SavedVoiceCardProps) {
    const { t } = useTranslation()
    const preview = usePreview(row.preset_id)
    const preferred = context?.preferredLanguage ?? null
    // The rule every screen uses: the saved voice's language, then the voice's primary one, then the account's.
    const plan = previewPlan({ voice: row.voice, recipe: savedVoicePreview(row), wanted: [row.language_code], preferred, fallback: appLanguage })
    const texts = previewTextSet(context?.previewTexts, plan.language)
    const fish = row.provider === 'fish_audio'
    const costsCredit = !plan.free && preview.nextCostsCredit
    const input: Omit<VoicePreviewInput, 'key'> = {
        provider: row.provider,
        ...(row.is_global === true ? { displayedMaximum: costsCredit ? 1 : 0 } : {}),
        ...(fish ? { modelId: row.model_id ?? 'drama-3' } : {}),
        ...(fish && row.performance ? { performance: row.performance } : {}),
        voiceKey: row.voice_key,
        settings: row.settings ?? null,
        emotion: row.emotion ?? null,
        textId: CARD_PREVIEW_TEXT,
        language: texts.language,
    }
    const clip = preview.clip

    const play = () => {
        if (preview.loading) {
            preview.stop()
            return
        }
        preview.play(input, plan, { title: row.voice?.display_name ?? row.voice_name ?? row.name })
    }

    return (
        <PresetCard
            row={row}
            catalogItem={row.voice}
            language={presetLanguage(row, preferred)}
            previewLanguage={plan.sample ? plan.sample.language : texts.language}
            switching={switching}
            onSwitchVoice={onSwitchVoice}
            onChooseVoice={onChooseVoice}
            previewing={preview.loading}
            // A render past the free ones costs 1 credit; the voice's own sample never does (AC-P5).
            previewCostsCredit={costsCredit}
            // Before it plays: once played, the sample's player says it.
            previewFree={!clip && plan.free}
            deleting={deleting}
            onPreview={play}
            onEdit={onEdit}
            onDuplicate={onDuplicate}
            onDelete={onDelete}
        >
            {row.is_global === true && <VoiceUseSummary voice={row} preview={plan.free ? 'freeSample' : 'render'} />}
            {clip && (
                <PreviewPlayer
                    className="mt-3"
                    src={clip.src}
                    volume={clip.volume}
                    title={t('voices.studio.previewTitle', { name: row.name })}
                    transcript={clip.kind === 'sample' ? null : clip.text ?? previewTextSet(context?.previewTexts, clip.language).texts[clip.textId ?? CARD_PREVIEW_TEXT]}
                    lang={clip.language}
                />
            )}
            {preview.sampleError && <p role="alert" className="mt-2 font-ui text-body text-blood-300">{preview.sampleError}</p>}
            <PreviewProblemNotice
                className="mt-2"
                messageClassName="text-body text-blood-300"
                problem={preview.problem}
                onPickVoice={onPickVoice}
            />
        </PresetCard>
    )
}
