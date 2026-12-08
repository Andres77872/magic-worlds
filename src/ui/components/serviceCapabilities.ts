/**
 * What the status monitor tells people: the health of each thing they can do,
 * worked out from the dependency tree `GET /health/dependencies` reports.
 * Dependency names (a database, a proxy, a provider lane) are operator detail;
 * a capability answers "can I sign in", "can I chat", "can I call".
 */
import type { ApiDependencyService } from '@/infrastructure/api'

/** In the order the monitor lists them. `other` is any dependency not named below. */
export const SERVICE_CAPABILITIES = ['account', 'saving', 'text', 'images', 'music', 'narration', 'calls', 'other'] as const

export type ServiceCapability = (typeof SERVICE_CAPABILITIES)[number]

export type CapabilityStatus = 'ok' | 'degraded' | 'offline'

export interface CapabilityHealth {
    id: ServiceCapability
    status: CapabilityStatus
}

/**
 * The capabilities each dependency carries, by the id the API reports for it
 * (`_dependency_checks` and the speech surfaces in magic-worlds-api `main.py`).
 * A part with an id missing here carries what the dependency it belongs to
 * carries (the sign-in service's own database is a sign-in problem); with no
 * such parent it counts under `other`, so a dependency added on the server
 * still shows up as a problem and never as silence.
 */
const DEPENDENCY_CAPABILITIES: Record<string, readonly ServiceCapability[]> = {
    api_auth: ['account'],
    user_providers: ['account'],
    mysql: ['saving'],
    llm_proxy: ['text'],
    llm_providers: ['text'],
    content_generation: ['text'],
    image_engine: ['images'],
    theme_song_engine: ['music'],
    tts_engine: ['narration'],
    narration: ['narration'],
    preview: ['narration'],
    catalog: ['narration'],
    fish_audio_narration: ['narration'],
    fish_audio_preview: ['narration'],
    voice_call: ['calls'],
    call: ['calls'],
    fish_audio_call: ['calls'],
    // Spoken lines pass the same check on both surfaces.
    moderation: ['narration', 'calls'],
    // Reported without its surfaces when speech health cannot be read at all.
    speech_providers: ['narration', 'calls'],
    // Speech surfaces only the consoles use: nobody's narration or call depends on them.
    ops: ['other'],
    fish_audio_admin_lab: ['other'],
}

const SEVERITY: Record<CapabilityStatus, number> = { ok: 0, degraded: 1, offline: 2 }

/** Any status the API does not name is treated as an outage, as the monitor always has. */
export function capabilityStatus(status: string): CapabilityStatus {
    return status === 'ok' ? 'ok' : status === 'degraded' ? 'degraded' : 'offline'
}

interface MeasuredDependency {
    status: CapabilityStatus
    capabilities: readonly ServiceCapability[]
}

/** A dependency with parts is the sum of them; only the parts are measured. */
function measuredDependencies(
    services: readonly ApiDependencyService[],
    inherited?: readonly ServiceCapability[],
): MeasuredDependency[] {
    return services.flatMap((service) => {
        const capabilities = DEPENDENCY_CAPABILITIES[service.id] ?? inherited
        if (service.components?.length) return measuredDependencies(service.components, capabilities)
        return [{ status: capabilityStatus(service.status), capabilities: capabilities ?? ['other'] }]
    })
}

/**
 * Each capability the reported dependencies cover, with the worst status among
 * them. `other` is listed only while one of its dependencies has a problem.
 */
export function capabilityHealth(services: readonly ApiDependencyService[]): CapabilityHealth[] {
    const worst = new Map<ServiceCapability, CapabilityStatus>()
    for (const { status, capabilities } of measuredDependencies(services)) {
        for (const capability of capabilities) {
            const known = worst.get(capability)
            if (known === undefined || SEVERITY[status] > SEVERITY[known]) worst.set(capability, status)
        }
    }
    return SERVICE_CAPABILITIES.flatMap((id) => {
        const status = worst.get(id)
        if (status === undefined || (id === 'other' && status === 'ok')) return []
        return [{ id, status }]
    })
}
