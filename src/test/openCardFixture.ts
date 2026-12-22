import type { Mock } from 'vitest'
import type { AiCardRequestOptions } from '@/shared'
import { assistantTurnFixture } from './assistantFixtures'

/**
 * A whole card written for an open form (`writeOpenCard`), held until the test
 * lets it arrive: piece by piece with `preview`, whole with `finish`.
 */
export function openCardRequest(writeOpenCard: Mock, card: Record<string, unknown>) {
    let options: AiCardRequestOptions = {}
    let settle!: { resolve: (card: unknown) => void; reject: (error: unknown) => void }
    writeOpenCard.mockImplementation((_type: string, _idea: string, _form: unknown, next: AiCardRequestOptions) => {
        options = next
        return new Promise((resolve, reject) => { settle = { resolve, reject } })
    })
    return {
        preview: (path: (string | number)[], text: string) => options.onEvent?.({ type: 'preview', path, text, request_id: options.requestId ?? 'open-card' }),
        finish: () => settle.resolve({ ...card, request_id: options.requestId, llm_execution: assistantTurnFixture('card', 'open-card').llm_execution }),
        fail: (error: unknown) => settle.reject(error),
        options: () => options,
    }
}
