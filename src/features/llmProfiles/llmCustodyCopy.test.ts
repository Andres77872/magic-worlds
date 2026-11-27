import { expect, it } from 'vitest'
import { aiModelsEn, aiModelsEs } from '@/app/i18n/locales/aiModels'
import { aiSettingsEn, aiSettingsEs } from '@/app/i18n/locales/aiSettings'

it('limits EN/ES own-key assurances to the verified local-memory boundary', () => {
    for (const [models, settings] of [[aiModelsEn, aiSettingsEn], [aiModelsEs, aiSettingsEs]] as const) {
        // Wherever the app says how a key is kept: under the key field, and in AI settings.
        const assurances = [models.key.note, models.key.noteLocal, settings.keys.hint, settings.custom.keyHint]
        for (const text of assurances) {
            // F04 is still open: UI copy cannot infer downstream non-persistence
            // from the key vault's independently tested browser behavior.
            expect(text).not.toMatch(/our servers|nuestros servidores|tab only|solo.*pestaña/i)
            expect(text).toMatch(/memory|memoria/i)
            expect(text).toMatch(/browser storage|almacenamiento del navegador/i)
            expect(text).toMatch(/reload|recargar/i)
        }
        for (const text of [models.key.note, settings.keys.hint, settings.custom.keyHint]) expect(text).toContain('HTTPS')
    }
})
