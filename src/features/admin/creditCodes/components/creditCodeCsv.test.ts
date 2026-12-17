import { expect, it } from 'vitest'
import { buildCreditGrantsCsv } from './creditCodeCsv'

it('exports the observation and timestamp without message, operation or session identifiers', () => {
    const csv = buildCreditGrantsCsv('email', [{
        grant_id: 1, email: 'test@example.test', label: null, credits: 12, status: 'active',
        expires_at: null, claimed_by_user_id: null, claimed_at: null, created_by_user_id: 1,
        reason: 'test', created_at: null, updated_at: null, email_admission_status: 'accepted',
        email_accepted_at: '2026-12-16T13:10:00', email_delivery_status: 'processing',
        email_delivery_uncertain: true, email_delivery_sync: 'unavailable',
        email_delivery_checked_at: '2026-12-16T13:15:00', email_message_id: 'private-id', batch_id: 'private-batch',
    }])
    expect(csv).toContain('accepted,2026-12-16T13:10:00,processing,true,unavailable,2026-12-16T13:15:00')
    expect(csv).not.toContain('private-')
    expect(buildCreditGrantsCsv('code', [])).not.toContain('email_delivery')
})
