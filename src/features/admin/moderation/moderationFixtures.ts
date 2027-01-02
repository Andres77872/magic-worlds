import type { Overview, OpsCell, OpsResponses } from '@/shared/types/moderationOps.types'
/** Synthetic console data, shared only by stories and tests. */
import {
    FACETS, SERVICE_MODALITIES, type Detection, type DetectionPage, type ModerationConfig, type ReviewModality,
    type ReviewRow, type ReviewService,
} from '@/shared/types/adminModeration.types'

const categories = ['gore', 'hate', 'private_data', 'real_people', 'self_harm', 'sexual', 'sexual_minors', 'sexual_violence']

export function exampleConfig(group = 'default', available = true): ModerationConfig {
    const services = Object.keys(SERVICE_MODALITIES) as ReviewService[]
    return {
        catalog_revision: 'a'.repeat(64), as_of: '2026-12-26T20:30:00.000000Z', group_code: group,
        groups: [
            { group_code: 'default', display_name: 'General', members: 103 },
            { group_code: 'pilot', display_name: 'Equipo de pruebas', members: 6 },
        ],
        engines: [
            { engine: 'openai', model: 'omni-moderation-latest', adapter_revision: 'openai.1',
                available, coverage: { text: ['hate', 'sexual', 'violence'], image: ['sexual', 'violence'] } },
            { engine: 'clef', model: 'cloudflare/clef-omni-20261009', adapter_revision: 'clef.2',
                available, coverage: { text: categories, image: categories, audio: categories } },
        ],
        services: services.map(service => {
            const row: ReviewRow = {
                service, enabled: available && (group === 'pilot' || service === 'chat' || service === 'voice_call'),
                row_version: '2', engines: {}, thresholds: {}, options: {}, allow_profile_override: false,
                availability: available ? 'available' : 'unavailable',
            }
            const types: readonly ReviewModality[] = SERVICE_MODALITIES[service]
            for (const type of types) {
                const audio = type === 'audio'
                row.engines[type] = audio ? 'clef' : 'openai'
                if (audio && available) row.thresholds[type] = Object.fromEntries(categories.map(key => [key, 0.7]))
                row.options[type] = [
                    { engine: 'openai', available: !audio && available, compatible: !audio,
                        reason: audio ? 'incompatible' : available ? null : 'credentials_missing' },
                    { engine: 'clef', available: available && audio, compatible: true,
                        reason: !available ? 'credentials_missing' : !audio ? 'thresholds_missing' : null },
                ]
            }
            return row
        }),
        threshold_categories: categories,
        measurements: available ? [{ engine: 'openai', modality: 'text', model: 'omni-moderation-latest',
            service: 'chat', samples: 170, unavailable: 1, p50_ms: 85, p95_ms: 260 }] : [],
    }
}

export function examplePage(empty = false): DetectionPage {
    const items: Detection[] = empty ? [] : [
        { service: 'voice_call', origin: 'call', modality: 'audio', stage: 'output', destination: 'call', decision_source: 'adapter',
            engine: 'clef', model: 'cloudflare/clef-omni-20261009', adapter_revision: 'clef.2', categories: ['gore', 'hate'],
            decision_ms: 155, engine_ms: 125, reason_code: 'threshold_reached' },
        { service: 'image_generation', origin: 'portrait', modality: 'image', stage: 'output', destination: 'fal', decision_source: 'destination',
            engine: null, model: null, adapter_revision: null, categories: [], decision_ms: null, engine_ms: null,
            reason_code: 'destination_refusal' },
        { service: 'chat', origin: 'chat_character', modality: 'text', stage: 'input', destination: 'magic', decision_source: 'adapter',
            engine: 'openai', model: 'omni-moderation-latest', adapter_revision: 'openai.1', categories: ['violence'],
            decision_ms: 80, engine_ms: 78, reason_code: 'category_positive' },
        { service: 'narration', origin: 'narration', modality: 'text', stage: 'handoff', destination: 'speech', decision_source: 'local_rule',
            engine: null, model: null, adapter_revision: null, categories: ['hate'], decision_ms: 0, engine_ms: null, reason_code: 'rule_match' },
    ].map((item, i) => ({
        event_id: `1200000${i}-0000-4000-8000-000000000000`, recorded_at: `2026-12-26T${19 - i * 2}:12:00.000000Z`,
        group_code: 'pilot', reference: `cf87b91${i}-1234-4321-b677-123456789000`, parent_reference: null,
        kind: ['chat', 'voice_call'].includes(item.service) ? 'turn' : 'event',
        policy_revision: 'a'.repeat(64), service_revision: '3', ...item,
    } as Detection))
    const options = {} as DetectionPage['options']
    const distributions = {} as DetectionPage['stats']['distributions']
    for (const facet of FACETS) {
        const values = items.flatMap(item => facet === 'category' ? item.categories : [item[facet]]).filter((v): v is string => v !== null)
        options[facet] = [...new Set(values)]
        distributions[facet] = options[facet].map(value => ({ value, count: values.filter(v => v === value).length }))
    }
    distributions.timeline = items.map(row => ({ value: row.recorded_at.slice(0, 13) + ':00:00Z', count: 1 }))
    return {
        items, options, next_cursor: null, first_cursor: 'first-example', from: '2026-12-25T20:00:00.000000Z',
        to: '2026-12-26T20:00:00.000000Z', as_of: '2026-12-26T20:00:00.000000Z', coverage_from: null,
        stats: { total: items.length, turns: items.length / 2, events: items.length / 2, distributions,
            interval: 'hour', evaluated: null, activation_rate: null,
            latency: empty ? [] : [{ engine: 'openai', measure: 'engine_ms', measured: 1, missing: 0, p50_ms: 78, p95_ms: 78 }] },
    }
}

/** Protected console contract. Deliberately no classified requests or user data. */
export function exampleOverview(): Overview {
    const config = exampleConfig()
    const groups = config.groups.map(({group_code, display_name}) => ({group_code, display_name, restricted_voices: 0}))
    return {
        schema: 1, as_of: config.as_of, from: '2026-12-25T20:30:00Z', to: config.as_of, coverage_from: null,
        totals: { enabled: 0, total: 4, skipped: 4, checks: 0, failed: 0, denied: 0 },
        source_status: 'ok', inactive_totals: { operations: 0, checks: 0, detections: 0 },
        capabilities: {can_publish:false,can_edit_drafts:false,can_manage_alerts:false,can_review_cases:false,can_run_lab:false},
        services: config.services.map(s => s.service), groups,
        linkage: config.services.map(r => ({ service:r.service,eligible:0,linked:0,durable:0,durable_linked:0,rate:null,status:'partial' })),
        cells: groups.flatMap(g => config.services.map((row): OpsCell => {
            const total = g.group_code === 'default' && row.service === 'chat' ? 4 : 0
            return {
                group_code:g.group_code, service:row.service, enabled:false, rule_origin:'group_default',
                row_version:'0', allow_profile_override:false,last_seen_at: total ? config.as_of : null,
                modalities:SERVICE_MODALITIES[row.service].map(modality => ({
                    modality,engine:row.engines[modality]!,configured:modality!=='audio',health:'unknown',
                    missing:modality==='audio'?'thresholds_missing':null,last_success_at:null,
                })),
                operations:{total,skipped:total,pending:0,allow:0,deny:0,unavailable:0,off:total,exception:0,unknown:0,
                    required:0,disabled:total,optional_skip:0,unknown_policy:0,with_verdict:0,observed_rate:total?0:null},
                checks:{allow:0,deny:0,unavailable:0,running:0,denial_rate:null},
                detections:{local_rule:0,adapter:0,destination:0},
                delivery:{delivered:0,failed:0,stopped:0,cancelled:0,unknown:total},
            }
        })),
    }
}

export function exampleOps<K extends keyof OpsResponses>(path: K): OpsResponses[K] {
    const data = exampleOverview()
    const base = { schema:1 as const,as_of:data.as_of }
    const pages: Partial<OpsResponses> = {
        overview:data,health:{...base,from:data.from,to:data.to,source_status:'ok',monitor_last_seen_at:null,rows:[]},
        'drafts/read':{...base,draft:null},
        'alerts/search':{...base,external_delivery:false,monitor_last_seen_at:data.as_of,next_cursor:null,
            items:[{alert_id:'da4bb0d0-2813-48cc-8e51-128af24d8e82',rule:'monitor_stale',severity:'critical',state:'open',
                dimensions:{},observed:300,threshold:180,sample:1,opened_at:data.from,last_seen_at:data.as_of,
                silenced_until:null,delivery_state:'console',version:1}]},
        'revisions/search':{...base,next_cursor:null,items:[{version:0,recorded_at:null,actor_label:null,
            source:'initial',source_version:null,catalog_revision:null,settings:{engines:{text:'openai'},enabled:false,
                allow_profile_override:false,thresholds:{}}}]},
    }
    const page = pages[path]
    if (!page) throw new Error('Read-only example')
    return page
}
