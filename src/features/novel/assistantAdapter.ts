import { ApiError } from '@/infrastructure/api'
import { ASSISTANT_REVIEW_STALE, type AssistantAdapter } from '@/features/creation/common/components/assistant/assistantModel'
import { refinementSourceReference } from '@/infrastructure/api/variantRefinementContract'
import { presetReference } from '@/infrastructure/api/storyAssistantPresetContract'

/** The shared chat hook owns history/streaming; a novel target stays a read source. */
export const novelAssistantAdapter:AssistantAdapter<'novel'>={
    kind:'novel',lifecycle:'panel',reviewed:true,
    scope:binding=>({kind:'novel',story_id:binding.storyId}),
    // The conversation Title column accepts 255 code points and forbids
    // outer whitespace. Only the automatic label uses this prefix.
    title:(_binding,firstMessage)=>Array.from(firstMessage.trim()).slice(0,255).join('').trimEnd(),
    turnBody(binding,message,bound){
        const preview=binding.preview,context=preview?.context
        if(!preview||!context||preview.storyId!==binding.storyId||context.storyId!==binding.storyId||context.request.message!==message
            ||!bound?.target||bound.target.id!==binding.storyId||bound.target.sourceVersion!==context.sourceVersion
            ||bound.conversation?.kind!=='novel'||bound.conversation.story_id!==binding.storyId
            ||bound.conversation.conversation_id!==preview.conversationId||bound.conversation.conversation_version!==preview.conversationVersion
            ||bound.cas.revision!==context.sourceVersion||bound.cas.content_hash!==context.sourceVersion){
            // Nothing is sent: the novel or the conversation moved on after this prompt was reviewed.
            throw new ApiError(409,'Review a current source and profile preview before sending this novel turn.',{code:ASSISTANT_REVIEW_STALE,retryable:false})
        }
        return {kind:'novel',message,source:structuredClone(context.request),expected_packet_hash:context.packetHash,
            ...(preview.refinement?{refinement:refinementSourceReference(preview.refinement)}:{}),
            ...(preview.preset?{preset:presetReference(preview.preset)}:{}),
            expected_conversation_version:preview.conversationVersion,expected_prompt_hash:preview.promptHash}
    },
}
