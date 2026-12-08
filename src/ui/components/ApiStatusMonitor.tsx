/**
 * Floating service-status monitor — the popover opened from the sidebar's
 * status button. It lists what people can do (sign in, save, chat, images,
 * voice) and whether each is working. The dependencies behind those are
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

// Matches the Drawer transition so the popover enters/exits with the app's idiom.
const PANEL_TRANSITION_MS = 200

const API_STATUS_VIEW: Record<ApiStatus, { labelKey: string; className: string; dotClassName: string }> = {
    checking: {
        labelKey: 'sidebar.api.checking',
        className: 'text-parchment-300 bg-parchment-50/[.04]',
        dotClassName: 'bg-parchment-300 animate-pulse',
    },
    online: {
        labelKey: 'sidebar.api.online',
        className: 'text-verdant-500 bg-verdant-500/10',
        dotClassName: 'bg-verdant-500',
    },
    degraded: {
        labelKey: 'sidebar.api.degraded',
        className: 'text-amber-500 bg-amber-500/10',
        dotClassName: 'bg-amber-500',
    },
    offline: {
        labelKey: 'sidebar.api.offline',
        className: 'text-blood-500 bg-blood-500/10',
        dotClassName: 'bg-blood-500',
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
    showDependencies = false,
    defaultOpen = false,
}: ApiStatusMonitorProps) {
    const { t } = useTranslation()
    const { intlLocale } = useLanguage()
    const view = API_STATUS_VIEW[status]
    const viewLabel = t(view.labelKey)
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
        <div ref={containerRef} className="relative w-full">
            <Tooltip label={viewLabel} disabled={!collapsed} wrapperClassName="w-full">
                <button
                    type="button"
                    aria-label={viewLabel}
                    aria-expanded={open}
                    aria-controls="api-health-dependencies"
                    title={viewLabel}
                    className={cx(
                        'relative inline-flex h-10 w-10 shrink-0 items-center justify-center gap-3 rounded-md px-0 font-ui text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500 lg:w-full lg:justify-start lg:px-3',
                        collapsed && 'lg:w-10 lg:justify-center lg:px-0',
                        view.className,
                    )}
                    onClick={() => setOpen((current) => !current)}
                >
                    <span role="status" aria-label={viewLabel} className="sr-only">
                        {viewLabel}
                    </span>
                    <Icon icon={Server} size={18} />
                    <span className={cx('hidden min-w-0 truncate', !collapsed && 'lg:inline')}>{viewLabel}</span>
                    <span
                        aria-hidden="true"
                        className={cx('absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-ink-900', view.dotClassName)}
                    />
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
