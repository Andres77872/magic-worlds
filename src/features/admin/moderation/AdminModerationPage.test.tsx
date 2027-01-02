import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { ApiError, apiService } from '@/infrastructure/api'
import { AdminModerationPage } from './AdminModerationPage'
import { exampleConfig as sample, examplePage, exampleOps, exampleOverview } from './moderationFixtures'

function exampleConfig(group?: string, available?: boolean) {
    return { ...sample(group, available), capabilities: { can_publish: true, can_edit_drafts: true,
        can_manage_alerts: true, can_run_lab: true, can_review_cases: false } }
}

const auth = { user: { user_type: 'root', user_hash: 'actor' }, accountKey: 'actor', authEpoch: 1, isAuthenticated: true }
const nav = { currentHash: '', setPage: vi.fn(), replaceHash: vi.fn() }
vi.mock('@/app/hooks', async importOriginal => ({
    ...await importOriginal<typeof import('@/app/hooks')>(),
    useAuth: () => auth,
    useNavigation: () => nav,
}))
const locale = i18n.cloneInstance({ lng: 'es' })
const view = () => <I18nextProvider i18n={locale}><AdminModerationPage /></I18nextProvider>
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const toggle = (name: string) => screen.getByRole('switch', { name })
const base = '#/admin/moderation'
const events = base + '?tab=detections'

beforeEach(() => {
    nav.currentHash = base
    auth.user.user_type = 'root'
    auth.authEpoch = 1
    vi.spyOn(apiService, 'moderationConfig').mockImplementation(async group => exampleConfig(group))
    vi.spyOn(apiService, 'moderationEvents').mockResolvedValue(examplePage())
    vi.spyOn(apiService, 'moderationDetail').mockResolvedValue(examplePage().items[0])
    vi.spyOn(apiService, 'updateModeration').mockRejectedValue(new Error('Unexpected write'))
})
afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
})

describe('moderation console access and navigation', () => {
    it('makes no private request without root and retires late results on session changes', async () => {
        auth.user.user_type = 'consumer'
        const page = render(view())
        expect(screen.getByText(/requiere una sesión/)).toBeVisible()
        expect(apiService.moderationConfig).not.toHaveBeenCalled()
        expect(apiService.moderationEvents).not.toHaveBeenCalled()
        auth.user.user_type = 'root'
        vi.mocked(apiService.moderationConfig).mockReturnValueOnce(new Promise(() => {}))
        page.rerender(view())
        const signal = vi.mocked(apiService.moderationConfig).mock.calls[0][1]!
        auth.authEpoch++
        page.rerender(view())
        expect(signal.aborted).toBe(true)
        expect(await screen.findByText(/103 miembros/)).toBeVisible()
        auth.user.user_type = 'consumer'
        page.rerender(view())
        expect(screen.queryByText(/103 miembros/)).toBeNull()
    })

    it('opens a deep link without requesting settings and clears everything on lost access', async () => {
        nav.currentHash = events + '&reference=private'
        render(view())
        expect(nav.replaceHash).toHaveBeenCalledWith(events)
        expect(await screen.findByText('cf87b910')).toBeVisible()
        expect(apiService.moderationConfig).not.toHaveBeenCalled()
        vi.mocked(apiService.moderationDetail).mockRejectedValueOnce(new ApiError(403, 'sensitive'))
        fireEvent.click(button(/cf87b910/))
        expect(await screen.findByText(/requiere una sesión/)).toBeVisible()
        expect(screen.queryByText('cf87b910')).toBeNull()
        expect(screen.queryByText('sensitive')).toBeNull()
    })

    it('navigates by tabs, keeping only the tab in the address', async () => {
        const page = render(view())
        await screen.findByText(/103 miembros/)
        expect(apiService.moderationEvents).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('tab', { name: 'Detecciones' }))
        expect(nav.setPage).toHaveBeenCalledWith('admin-moderation', { hash: events })
        nav.currentHash = events
        page.rerender(view())
        expect(await screen.findByText('cf87b910')).toBeVisible()
        nav.currentHash = base
        page.rerender(view())
        expect(screen.queryByText('cf87b910')).toBeNull()
        expect(screen.getByRole('tab', { name: 'Motores' })).toHaveAttribute('aria-selected', 'true')
    })
})

describe('live group settings', () => {
    it('lists nine services, saves one versioned row and confirms disabling with thresholds preserved', async () => {
        const data = exampleConfig()
        const voice = data.services.find(row => row.service === 'voice_call')!
        vi.mocked(apiService.updateModeration).mockResolvedValueOnce({ ...voice, enabled: false, row_version: '3' })
        render(view())
        expect(await screen.findAllByRole('switch')).toHaveLength(9)
        expect(screen.getAllByRole('button', { name: / · (Texto|Audio|Imagen) · / })).toHaveLength(14)
        fireEvent.click(toggle('Llamadas de voz'))
        fireEvent.click(button('Guardar'))
        expect(screen.getByRole('dialog')).toHaveTextContent('General')
        expect(apiService.updateModeration).not.toHaveBeenCalled()
        fireEvent.click(button('Desactivar filtros'))
        expect(await screen.findByText('Cambios guardados')).toBeVisible()
        expect(apiService.updateModeration).toHaveBeenCalledWith('voice_call', '2', {
            group_code: 'default', catalog_revision: data.catalog_revision,
            enabled: false, allow_profile_override: false, engines: voice.engines, thresholds: voice.thresholds,
        }, data.threshold_categories, expect.any(AbortSignal))
        expect(screen.getByText('1 de 9 activos')).toBeVisible()
        expect(toggle('Chat')).toBeChecked()
    })

    it('asks before leaving a group with edits, then discards them without publishing', async () => {
        render(view())
        await screen.findByText(/103 miembros/)
        fireEvent.click(toggle('Asistentes'))
        fireEvent.click(screen.getByRole('combobox', { name: 'Grupo de usuarios' }))
        fireEvent.click(await screen.findByRole('option', { name: /Equipo de pruebas/ }))
        expect(apiService.moderationConfig).toHaveBeenCalledTimes(1)
        const dialog = screen.getByRole('dialog')
        fireEvent.click(within(dialog).getByRole('button', { name: 'Descartar' }))
        expect(await screen.findByText('6 miembros')).toBeVisible()
        expect(screen.getByText('9 de 9 activos')).toBeVisible()
        expect(screen.queryByText('Cambios sin guardar')).toBeNull()
        expect(apiService.updateModeration).not.toHaveBeenCalled()
    })

    it('prevents incompatible audio, shows missing setup and never enables coverage without credentials', async () => {
        vi.mocked(apiService.moderationConfig).mockResolvedValueOnce(exampleConfig('default', false))
        render(view())
        await screen.findByText(/Faltan credenciales de plataforma/)
        fireEvent.click(toggle('Música'))
        expect(button('Guardar')).toBeDisabled()
        fireEvent.click(button('Música · Audio · Clef Omni'))
        const unsupported = await screen.findByRole('option', { name: /OpenAI/ })
        expect(unsupported).toHaveAttribute('aria-disabled', 'true')
        expect(apiService.updateModeration).not.toHaveBeenCalled()
    })

    it('requires all thresholds, accepts comma decimals and sends an explicit profile exception', async () => {
        const data = exampleConfig()
        vi.mocked(apiService.updateModeration).mockResolvedValueOnce({ ...data.services[0], row_version: '3' })
        render(view())
        fireEvent.click(await screen.findByRole('button', { name: 'Chat · Texto · OpenAI' }))
        fireEvent.click(await screen.findByRole('option', { name: /Clef Omni/ }))
        expect(button('Guardar')).toBeDisabled()
        fireEvent.click(button('Configurar Chat'))
        const dialog = within(screen.getByRole('dialog'))
        fireEvent.click(dialog.getByRole('switch', { name: 'Permitir excepciones por perfil' }))
        const fields = dialog.getAllByRole('textbox')
        expect(fields).toHaveLength(data.threshold_categories.length)
        fields.forEach(field => fireEvent.change(field, { target: { value: '0,75' } }))
        fireEvent.change(fields[0], { target: { value: '1.01' } })
        expect(dialog.getByRole('button', { name: 'Guardar' })).toBeDisabled()
        fireEvent.change(fields[0], { target: { value: '0,75' } })
        fireEvent.click(dialog.getByRole('button', { name: 'Guardar' }))
        await screen.findByText('Cambios guardados')
        expect(vi.mocked(apiService.updateModeration).mock.calls[0][2]).toMatchObject({
            enabled: true, allow_profile_override: true, engines: { text: 'clef' },
            thresholds: { text: Object.fromEntries(data.threshold_categories.map(id => [id, 0.75])) },
        })
    })

    it('blocks blind retries and preserves other edits when reconciling a newer revision', async () => {
        vi.mocked(apiService.updateModeration).mockRejectedValueOnce(new ApiError(412, 'sensitive'))
        render(view())
        await screen.findByText(/103 miembros/)
        fireEvent.click(toggle('Asistentes'))
        fireEvent.click(button('Guardar'))
        await screen.findByText(/La configuración cambió/)
        expect(toggle('Asistentes')).toBeDisabled()
        expect(screen.queryByText('sensitive')).toBeNull()
        const fresh = exampleConfig()
        const changed = fresh.services.find(row => row.service === 'assistants')!
        changed.row_version = '3'
        changed.allow_profile_override = true
        vi.mocked(apiService.moderationConfig).mockResolvedValueOnce(fresh)
        fireEvent.click(within(screen.getByRole('region', { name: 'Asistentes' })).getByRole('button', { name: 'Actualizar' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Revisar mis cambios' }))
        await waitFor(() => expect(toggle('Asistentes')).toBeEnabled())
        expect(toggle('Asistentes')).toBeChecked()
        expect(apiService.updateModeration).toHaveBeenCalledTimes(1)
        vi.mocked(apiService.updateModeration).mockResolvedValueOnce({ ...changed, enabled: true, row_version: '4' })
        fireEvent.click(button('Guardar'))
        await screen.findByText('Cambios guardados')
        expect(apiService.updateModeration).toHaveBeenLastCalledWith('assistants', '3',
            expect.objectContaining({ allow_profile_override: true, enabled: true }), fresh.threshold_categories, expect.any(AbortSignal))
    })

    it('reconciles an uncertain write that already committed without a second mutation', async () => {
        render(view())
        await screen.findByText(/103 miembros/)
        fireEvent.click(toggle('Asistentes'))
        fireEvent.click(button('Guardar'))
        await screen.findByText(/No se pudo confirmar/)
        const fresh = exampleConfig()
        Object.assign(fresh.services.find(row => row.service === 'assistants')!, { row_version: '3', enabled: true })
        vi.mocked(apiService.moderationConfig).mockResolvedValueOnce(fresh)
        fireEvent.click(within(screen.getByRole('region', { name: 'Asistentes' })).getByRole('button', { name: 'Actualizar' }))
        expect(await screen.findByText('El servidor ya tiene estos cambios.')).toBeVisible()
        expect(screen.queryByText('Cambios sin guardar')).toBeNull()
        expect(toggle('Asistentes')).toBeEnabled()
        expect(toggle('Asistentes')).toBeChecked()
        expect(apiService.updateModeration).toHaveBeenCalledTimes(1)
    })
})

describe('detection history', () => {
    beforeEach(() => { nav.currentHash = events })

    it('keeps zero time distinct from missing data, then removes expired details and refreshes the page', async () => {
        const first = examplePage()
        vi.mocked(apiService.moderationDetail).mockResolvedValueOnce(first.items[3])
            .mockRejectedValueOnce(new ApiError(404, 'gone'))
        vi.mocked(apiService.moderationEvents).mockResolvedValueOnce(first).mockResolvedValueOnce(examplePage(true))
        render(view())
        await screen.findByText('Sin base comparable')
        expect(button(/cf87b911/)).toHaveTextContent('—')
        expect(button(/cf87b913/)).toHaveTextContent('0 ms')
        fireEvent.click(button(/cf87b913/))
        const detail = within(await screen.findByRole('dialog'))
        expect(await detail.findByText(first.items[3].reference)).toBeVisible()
        expect(detail.getByText('0 ms')).toBeVisible()
        expect(detail.getByText(/Solo se conserva evidencia/)).toBeVisible()
        fireEvent.click(detail.getByRole('button', { name: 'Actualizar' }))
        expect(await screen.findByText(/El registro ya no está disponible/)).toBeVisible()
        expect(await screen.findByText('Sin detecciones en este período')).toBeVisible()
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.queryByText('cf87b913')).toBeNull()
    })

    it('uses the snapshot cursor for back and forward and starts a fresh cut after a period change', async () => {
        const first = examplePage()
        first.stats = { ...first.stats, total: 51, turns: 49 }
        first.next_cursor = 'second'
        const tail = { ...first, items: first.items.slice(-1), next_cursor: null }
        const calls = vi.mocked(apiService.moderationEvents)
        calls.mockResolvedValueOnce(first).mockResolvedValueOnce(tail).mockResolvedValueOnce(first)
        render(view())
        fireEvent.click(await screen.findByRole('button', { name: 'Siguiente' }))
        await screen.findByText(/Página 2 de 2/)
        expect(calls.mock.calls[1][0]).toEqual({ period: '24h', cursor: 'second' })
        fireEvent.click(button('Anterior'))
        await screen.findByText(/Página 1 de 2/)
        expect(calls.mock.calls[2][0]).toEqual({ period: '24h', cursor: first.first_cursor })
        fireEvent.click(screen.getByText('7 días'))
        await screen.findByText(/Página 1 de 1/)
        expect(calls.mock.calls[3][0]).toEqual({ period: '7d' })
    })

    it('applies filters together, including a zero lower bound, only after a valid reference', async () => {
        const reference = examplePage().items[0].reference
        render(view())
        await screen.findByText('cf87b910')
        fireEvent.click(button('Filtros'))
        const dialog = within(screen.getByRole('dialog'))
        const apply = dialog.getByRole('button', { name: 'Aplicar' })
        fireEvent.change(dialog.getByLabelText('Referencia de operación'), { target: { value: 'wrong' } })
        expect(apply).toBeDisabled()
        fireEvent.change(dialog.getByLabelText('Referencia de operación'), { target: { value: reference } })
        fireEvent.change(dialog.getByLabelText('Mínimo (ms)'), { target: { value: '30' } })
        fireEvent.change(dialog.getByLabelText('Máximo (ms)'), { target: { value: '4' } })
        expect(apply).toBeDisabled()
        fireEvent.change(dialog.getByLabelText('Mínimo (ms)'), { target: { value: '0' } })
        fireEvent.click(dialog.getByText('Llamadas de voz'))
        fireEvent.click(apply)
        await screen.findByText('cf87b910')
        expect(vi.mocked(apiService.moderationEvents).mock.calls[1][0]).toEqual({
            period: '24h', filters: { service: ['voice_call'], measure: 'decision_ms', min_ms: 0, max_ms: 4, reference },
        })
        expect(nav.setPage).not.toHaveBeenCalled()
        expect(nav.replaceHash).not.toHaveBeenCalled()
    })

    it('respects a retry delay without polling or showing the backend diagnostic', async () => {
        vi.mocked(apiService.moderationEvents).mockRejectedValueOnce(new ApiError(429, 'provider detail', { retryAfterSeconds: 31 }))
        render(view())
        expect(await screen.findByText(/Espera 31 s/)).toBeVisible()
        expect(screen.queryByText('provider detail')).toBeNull()
        expect(button('Actualizar')).toBeDisabled()
        expect(apiService.moderationEvents).toHaveBeenCalledTimes(1)
    })
})

describe('operations with protected policies', () => {
    it('keeps zero-traffic services visible, pauses refresh and opens details without publishing', async () => {
        nav.currentHash = base + '?tab=overview'
        const ops = vi.spyOn(apiService, 'moderationOps').mockImplementation(async path => exampleOps(path))
        render(view())
        expect(await screen.findByText(/Solo lectura/)).toBeVisible()
        expect(screen.getAllByRole('button', { name: /Chat/ })).toHaveLength(exampleOverview().groups.length)
        fireEvent.click(button('Pausar'))
        expect(button('Reanudar')).toBeVisible()
        fireEvent.click(screen.getAllByRole('button', {name:/Chat/})[0])
        expect(await screen.findByRole('dialog')).toBeVisible()
        expect(ops).toHaveBeenCalledWith('health', expect.objectContaining({ service:'chat', group_code:'default' }), expect.any(AbortSignal))
        expect(apiService.updateModeration).not.toHaveBeenCalled()
    })

    it('shows the operator inbox without root write actions in a protected installation', async () => {
        nav.currentHash = base + '?tab=alerts'
        vi.spyOn(apiService, 'moderationOps').mockImplementation(async path => exampleOps(path))
        render(view())
        expect(await screen.findByText(/necesita vigilancia externa/)).toBeVisible()
        fireEvent.click(await screen.findByRole('button', { name:/Monitor sin actividad/ }))
        expect(await screen.findByText(/Solo lectura/)).toBeInTheDocument()
        expect(screen.queryByText('Marcar en seguimiento')).toBeNull()
    })
})
