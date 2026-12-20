/**
 * Floating service-status monitor — the popover opened from the sidebar's
 * status control. It lists what people can do (sign in, save, chat, images,
 * voice) and whether each is working.
 *
 * The control reports by exception. While the service is fine it is a quiet
 * icon with a status dot; a fault turns it into a coloured row that says so in
 * words, so the sidebar carries colour only when there is something to act on.
 *
 * The dependencies behind those are
 * operator detail and are listed only with `showDependencies` (root). Anchored
 * to the rail (not portaled, so it keeps the outside-click + Escape dismissal,
 * not the modal focus-trap), and animates in with the app's overlay idiom
 * (Drawer-style rise/scale).
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
    Activity,
    AudioLines,
    Boxes,
    ChevronRight,
    Image as ImageIcon,
    KeyRound,
    MessagesSquare,
    Music,
    Phone,
    Save,
    Server,
    TriangleAlert,
    type LucideIcon,
} from 'lucide-react'
import type { ApiStatus } from '../../app/hooks'
import { useLanguage } from '../../app/hooks'
import type { ApiDependencyService } from '@/infrastructure/api'
import { formatApiTime } from '@/utils/time'
import { Badge, type BadgeTone, Icon, Tooltip, cx } from '../primitives'
import {
    capabilityHealth,
    capabilityStatus,
    type CapabilityHealth,
    type CapabilityStatus,
    type ServiceCapability,
} from './serviceCapabilities'
import { RAIL_CONTROL, railLabel, railLayout, railTone } from './sidebarRail'

// Matches the Drawer transition so the popover enters/exits with the app's idiom.
const PANEL_TRANSITION_MS = 200

// `faultClassName` is set only for a state that needs attention: it is the one
// coloured fill the status control ever takes.
const API_STATUS_VIEW: Record<ApiStatus, { labelKey: string; dotClassName: string; faultClassName?: string }> = {
    checking: {
        labelKey: 'sidebar.api.checking',
        dotClassName: 'bg-parchment-300 animate-pulse',
    },
    online: {
        labelKey: 'sidebar.api.online',
        dotClassName: 'bg-verdant-500',
    },
    degraded: {
        labelKey: 'sidebar.api.degraded',
        dotClassName: 'bg-amber-500',
        faultClassName: 'bg-amber-500/10 font-semibold text-amber-500 hover:bg-amber-500/15',
    },
    offline: {
        labelKey: 'sidebar.api.offline',
        dotClassName: 'bg-blood-500',
        faultClassName: 'bg-blood-500/10 font-semibold text-blood-500 hover:bg-blood-500/15',
    },
}

const STATUS_BADGE_TONE: Record<ApiStatus, BadgeTone> = {
    online: 'live',
    degraded: 'warning',
    offline: 'danger',
    checking: 'neutral',
}

const CAPABILITY_ICON: Record<ServiceCapability, LucideIcon> = {
    account: KeyRound,
    saving: Save,
    text: MessagesSquare,
    images: ImageIcon,
    music: Music,
    narration: AudioLines,
    calls: Phone,
    other: Boxes,
}

const SERVICE_STATUS_TONE: Record<CapabilityStatus, BadgeTone> = { ok: 'live', degraded: 'warning', offline: 'danger' }

function serviceStatusLabel(status: string, t: TFunction) {
    const known = capabilityStatus(status)
    return known === 'ok'
        ? t('sidebar.service.online')
        : known === 'degraded'
          ? t('sidebar.service.degraded')
          : t('sidebar.service.offline')
}

function serviceStatusTone(status: string): BadgeTone {
    return SERVICE_STATUS_TONE[capabilityStatus(status)]
}

function formatCheckedAt(checkedAt: string | undefined, t: TFunction, locale: string) {
    if (!checkedAt) return null
    const time = formatApiTime(checkedAt, { hour: '2-digit', minute: '2-digit', second: '2-digit' }, locale)
    return time ? t('sidebar.api.lastChecked', { time }) : null
}

function countOfflineServices(services: ApiDependencyService[]): number {
    return services.reduce((total, service) => {
        const children = service.components ?? []
        return total + (service.status === 'offline' ? 1 : 0) + countOfflineServices(children)
    }, 0)
}

function countDegradedServices(services: ApiDependencyService[]): number {
    return services.reduce((total, service) => {
        const children = service.components ?? []
        return total + (service.status === 'degraded' ? 1 : 0) + countDegradedServices(children)
    }, 0)
}

/** One thing people can do, its status in words, and what a problem means for them. */
function CapabilityRow({ capability, t }: { capability: CapabilityHealth; t: TFunction }) {
    const affected = capability.status !== 'ok'
    return (
        <li
            data-capability={capability.id}
            data-status={capability.status}
            className="flex items-start gap-2.5 border-b border-parchment-50/[.08] py-2 last:border-b-0"
        >
            <Icon
                icon={CAPABILITY_ICON[capability.id]}
                size={16}
                className={cx('mt-0.5 shrink-0', affected ? 'text-parchment-100' : 'text-parchment-400')}
            />
            <div className="min-w-0 flex-1">
                <p className="font-ui text-xs font-semibold text-parchment-100">
                    {t(`sidebar.api.capabilities.${capability.id}.label`)}
                </p>
                {affected && (
                    <p className="mt-0.5 text-meta leading-snug text-parchment-300">
                        {t(`sidebar.api.capabilities.${capability.id}.${capability.status}`)}
                    </p>
                )}
            </div>
            <Badge tone={SERVICE_STATUS_TONE[capability.status]} className="shrink-0 px-2 py-0.5 text-micro">
                {serviceStatusLabel(capability.status, t)}
            </Badge>
        </li>
    )
}

function HealthDependencyRow({
    service,
    checking,
    depth = 0,
    t,
}: {
    service: ApiDependencyService
    checking: boolean
    depth?: number
    t: TFunction
}) {
    const children = service.components ?? []
    const ok = service.status === 'ok'
    const degraded = service.status === 'degraded'
    const latency = typeof service.latency_ms === 'number' ? `${service.latency_ms}ms` : null
    return (
        <div className={cx(depth > 0 && 'pl-3')}>
            <div className="flex items-start justify-between gap-3 border-b border-parchment-50/[.08] py-2">
                <div className="flex min-w-0 items-start gap-2">
                    <span
                        aria-hidden="true"
                        className={cx(
                            'mt-1 h-2 w-2 shrink-0 rounded-full',
                            ok ? 'bg-verdant-500' : degraded ? 'bg-amber-500' : 'bg-blood-500',
                            checking && 'animate-pulse',
                        )}
                    />
                    <div className="min-w-0">
                        <p className="truncate font-ui text-xs font-semibold text-parchment-100">{service.label}</p>
                        {service.message && (
                            <p className="mt-0.5 line-clamp-2 text-meta leading-snug text-parchment-300">
                                {service.message}
                            </p>
                        )}
                    </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    {latency && <span className="font-mono text-micro text-parchment-400">{latency}</span>}
                    <Badge tone={serviceStatusTone(service.status)} className="px-2 py-0.5 text-micro">
                        {serviceStatusLabel(service.status, t)}
                    </Badge>
                </div>
            </div>
            {children.length > 0 && (
                <div className="mt-1.5 space-y-1.5">
                    {children.map((child) => (
                        <HealthDependencyRow key={child.id} service={child} checking={checking} depth={depth + 1} t={t} />
                    ))}
                </div>
            )}
        </div>
    )
}

interface ApiStatusMonitorProps {
    status: ApiStatus
    services?: ApiDependencyService[]
    checkedAt?: string
    collapsed?: boolean
    /** Inside the mobile drawer: always a labelled row (it has no account row to sit beside). */
    panel?: boolean
    /** Also list the dependencies behind the capabilities. Operator detail: root only. */
    showDependencies?: boolean
    /** Start with the popover open (stories / tests). */
    defaultOpen?: boolean
}

export function ApiStatusMonitor({
    status,
    services = [],
    checkedAt,
    collapsed = false,
    panel = false,
    showDependencies = false,
    defaultOpen = false,
}: ApiStatusMonitorProps) {
    const { t } = useTranslation()
    const { intlLocale } = useLanguage()
    const view = API_STATUS_VIEW[status]
    const viewLabel = t(view.labelKey)
    const fault = view.faultClassName !== undefined
    // A fault, or the drawer, gets a row with the status in words. Otherwise the
    // control is an icon: its name is in the tooltip and the accessible label.
    const row = fault || panel
    const labelOnScreen = row && (panel || !collapsed)
    const [open, setOpen] = useState(defaultOpen)
    // Drawer-style mount/enter: keep mounted through the exit transition, then drop.
    const [mounted, setMounted] = useState(defaultOpen)
    const [entered, setEntered] = useState(false)
    const containerRef = useRef<HTMLDivElement>(null)
    const checkedLabel = formatCheckedAt(checkedAt, t, intlLocale)
    const capabilities = capabilityHealth(services)
    const affectedCount = capabilities.filter((capability) => capability.status !== 'ok').length
    const summary =
        capabilities.length > 0
            ? affectedCount > 0
                ? t('sidebar.api.affectedSummary', { count: affectedCount })
                : t('sidebar.api.allWorking')
            : status === 'checking'
              ? t('sidebar.api.summaryChecking')
              : status === 'offline'
                ? t('sidebar.api.summaryOffline')
                : t('sidebar.api.detailsUnavailable')
    const offlineCount = countOfflineServices(services)
    const degradedCount = countDegradedServices(services)
    const dependencyProblem = offlineCount > 0 || degradedCount > 0
    const dependencySummary =
        offlineCount > 0
            ? t('sidebar.api.offlineSummary', { count: offlineCount })
            : degradedCount > 0
              ? t('sidebar.api.degradedSummary', { count: degradedCount })
              : t('sidebar.api.allOnline')

    // Dismiss on outside pointer-down or Escape (anchored popover, not a modal).
    useEffect(() => {
        if (!open) return
        const handlePointerDown = (event: PointerEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
        }
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false)
        }
        window.addEventListener('pointerdown', handlePointerDown)
        window.addEventListener('keydown', handleKeyDown)
        return () => {
            window.removeEventListener('pointerdown', handlePointerDown)
            window.removeEventListener('keydown', handleKeyDown)
        }
    }, [open])

    // Rise/scale entrance + exit, mirroring Drawer's mounted/entered rAF idiom.
    useEffect(() => {
        if (open) {
            setMounted(true)
            const id = requestAnimationFrame(() => setEntered(true))
            return () => cancelAnimationFrame(id)
        }
        setEntered(false)
        const timer = window.setTimeout(() => setMounted(false), PANEL_TRANSITION_MS)
        return () => window.clearTimeout(timer)
    }, [open])

    return (
        <div ref={containerRef} className={cx('relative', row ? 'w-full' : 'shrink-0')}>
            <Tooltip
                label={viewLabel}
                disabled={open || labelOnScreen}
                wrapperClassName={cx('flex items-center justify-center', row && 'w-full')}
            >
                <button
                    type="button"
                    aria-label={viewLabel}
                    aria-expanded={open}
                    aria-controls="api-health-dependencies"
                    className={cx(
                        RAIL_CONTROL,
                        row ? railLayout(panel, collapsed) : 'h-9 w-9 justify-center px-0',
                        view.faultClassName ??
                            (row
                                ? railTone(open ? 'open' : 'idle')
                                : open
                                  ? 'bg-parchment-50/[.05] text-parchment-50'
                                  : 'text-parchment-300 hover:bg-parchment-50/[.05] hover:text-parchment-50'),
                    )}
                    onClick={() => setOpen((current) => !current)}
                >
                    <span role="status" aria-label={viewLabel} className="sr-only">
                        {viewLabel}
                    </span>
                    <Icon icon={fault ? TriangleAlert : Server} size={18} className="shrink-0" />
                    {row && <span className={railLabel(panel, collapsed)}>{viewLabel}</span>}
                    {/* A fault already speaks through its icon, words and fill. */}
                    {!fault && (
                        <span
                            aria-hidden="true"
                            className={cx(
                                'h-2 w-2 shrink-0 rounded-full',
                                row ? 'ml-auto' : 'absolute right-1.5 top-1.5 ring-2 ring-ink-900',
                                view.dotClassName,
                            )}
                        />
                    )}
                </button>
            </Tooltip>
            {mounted && (
                <div
                    id="api-health-dependencies"
                    role="dialog"
                    aria-label={t('sidebar.api.statusTitle')}
                    className={cx(
                        'absolute bottom-full left-0 z-50 mb-2 flex max-h-[min(32rem,calc(100dvh-7rem))] w-[min(20rem,calc(100vw-2rem))] origin-bottom-left lg:bottom-0 lg:left-full lg:mb-0 lg:ml-3 flex-col overflow-hidden rounded-xl border border-parchment-50/10 bg-ink-800 text-left shadow-lg transition-[opacity,transform] duration-200 ease-out',
                        entered ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-1 scale-[.98] opacity-0',
                    )}
                >
                    <div className="flex items-start justify-between gap-3 border-b border-parchment-50/10 p-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                            <Icon icon={Activity} size={20} className="shrink-0 text-ember-400" />
                            <div className="min-w-0">
                                <p className="truncate font-ui text-sm font-semibold text-parchment-50">
                                    {t('sidebar.api.statusTitle')}
                                </p>
                                {checkedLabel && <p className="mt-0.5 font-mono text-meta text-parchment-400">{checkedLabel}</p>}
                            </div>
                        </div>
                        <Badge tone={STATUS_BADGE_TONE[status]} className="shrink-0">
                            {status === 'checking'
                                ? t('sidebar.api.checkingShort')
                                : serviceStatusLabel(status === 'online' ? 'ok' : status, t)}
                        </Badge>
                    </div>
                    <div className="flex-1 overflow-y-auto p-3">
                        <p className="m-0 font-ui text-xs text-parchment-300">{summary}</p>
                        {capabilities.length > 0 && (
                            <ul className="m-0 mt-1 list-none p-0">
                                {capabilities.map((capability) => (
                                    <CapabilityRow key={capability.id} capability={capability} t={t} />
                                ))}
                            </ul>
                        )}
                        {showDependencies && services.length > 0 && (
                            <details
                                // Re-key on the forced state so a new problem opens it without
                                // fighting the reader's own toggles afterwards.
                                key={dependencyProblem ? 'problem' : 'idle'}
                                open={dependencyProblem || undefined}
                                className="group mt-2 border-t border-parchment-50/10 pt-1"
                            >
                                <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1.5 rounded-xs font-ui text-xs font-semibold text-parchment-300 transition-colors hover:text-parchment-50 [&::-webkit-details-marker]:hidden">
                                    <Icon icon={ChevronRight} size={14} className="transition-transform group-open:rotate-90" />
                                    {t('sidebar.api.dependenciesTitle')}
                                </summary>
                                <p className="mb-2 mt-1 font-ui text-xs text-parchment-300">{dependencySummary}</p>
                                <div className="space-y-1.5">
                                    {services.map((service) => (
                                        <HealthDependencyRow
                                            key={service.id}
                                            service={service}
                                            checking={status === 'checking'}
                                            t={t}
                                        />
                                    ))}
                                </div>
                            </details>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
