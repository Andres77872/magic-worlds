/**
 * What the AI settings stories stand on: a model context kept in the story
 * (nothing is read from or sent to a server) and every feature permission
 * granted, so each activity shows. For stories only.
 */
import { parseAiContext } from '@/infrastructure/api/aiContext'
import { pretendModelApi, pretendModelStore } from '@/shared/ai/pretendModelServer'
import { authSession } from '@/infrastructure/api/authSession'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import type { AiContext } from '@/shared/types/aiContext.types'
import memberWire from '@/test/fixtures/aiContext.member.json'
import rootWire from '@/test/fixtures/aiContext.root.json'

/** A player with two models of their own and a few picks. */
export const memberStoryContext = (): AiContext => parseAiContext(JSON.parse(JSON.stringify(memberWire)))
/** Root, whose context also carries what the app assigns. */
export const rootStoryContext = (): AiContext => parseAiContext(JSON.parse(JSON.stringify(rootWire)))

/** A store whose picks and policy changes are kept in memory. */
export function storyModelStore(context: AiContext) {
    return pretendModelStore(pretendModelApi(context).api)
}

/**
 * A story's `beforeEach`: a signed-in fixture account with every feature granted, for as long as the story is
 * shown. A permission only counts for the signed-in account, so the story signs in a pretend one and signs it
 * out again; nothing is read from or sent to a server.
 */
export function grantStoryFeatures(): () => void {
    setAllTestFeatureFlags(true)
    return () => { authSession.continueSignedOut() }
}
