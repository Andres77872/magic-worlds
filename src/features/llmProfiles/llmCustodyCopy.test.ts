import { expect, it } from 'vitest'
import { aiModelsEn, aiModelsEs } from '@/app/i18n/locales/aiModels'
import { aiSettingsEn, aiSettingsEs } from '@/app/i18n/locales/aiSettings'

it('limits EN/ES own-key assurances to the verified local-memory boundary', () => {
    for (const [models, settings] of [[aiModelsEn, aiSettingsEn], [aiModelsEs, aiSettingsEs]] as const) {
        // Wherever the app says how a key is kept: under the key field, and in AI settings.
        const assurances = [models.key.note, models.key.noteLocal, settings.keys.hint, settings.custom.keyHint]
        for (const text of assurances) {
            // The copy describes only what the key vault's tests check in the browser.
            // It must not promise anything about servers.
            expect(text).not.toMatch(/our servers|nuestros servidores|tab only|solo.*pestaña/i)
            expect(text).toMatch(/memory|memoria/i)
            expect(text).toMatch(/browser storage|almacenamiento del navegador/i)
            expect(text).toMatch(/reload|recargar/i)
        }
        for (const text of [models.key.note, settings.keys.hint, settings.custom.keyHint]) expect(text).toContain('HTTPS')
    }
})
