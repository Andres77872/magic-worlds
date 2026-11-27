/**
 * A real model context store over a pretend server, for component tests: the
 * server keeps one document, answers reads with it, and applies each pick the
 * way the real one does. Every call is a spy.
 */
import { vi, type Mock } from 'vitest'
import { parseAiContext } from '@/infrastructure/api/aiContext'
import { pretendModelApi, pretendModelStore } from '@/shared/ai/pretendModelServer'
import type { AiContext } from '@/shared/types/aiContext.types'
import memberWire from './fixtures/aiContext.member.json'
import rootWire from './fixtures/aiContext.root.json'

export const memberContext = (): AiContext => parseAiContext(JSON.parse(JSON.stringify(memberWire)))
export const rootContext = (): AiContext => parseAiContext(JSON.parse(JSON.stringify(rootWire)))

export function contextServer(initial: AiContext = memberContext()) {
    const server = pretendModelApi(initial)
    type Calls = typeof server.api
    const spy = <K extends keyof Calls>(name: K): Mock<Calls[K]> => vi.fn(server.api[name])
    const api = { getAiContext: spy('getAiContext'), pickAiModel: spy('pickAiModel'), pickAiModelFor: spy('pickAiModelFor'), pickAiRecommended: spy('pickAiRecommended'),
        pickAiDefault: spy('pickAiDefault'),
        getLlmPreferences: spy('getLlmPreferences'), saveLlmPreferences: spy('saveLlmPreferences') }
    return { api, store: pretendModelStore(api), document: server.document, named: server.named }
}
