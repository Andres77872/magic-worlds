import type { UserNotification } from '@/shared/types'
import { isAppAssistantFeatureEnabled, isContentTypeFeatureEnabled, isOperationFeatureEnabled } from '@/shared/featureFlags'
import { isAppLinkFeatureEnabled } from '@/app/router/linkAvailability'
import { isMcpReviewNotice } from '@/infrastructure/api/appAssistantToolsContract'
import type { McpReviewNotice } from '@/shared/types/appAssistantTools.types'

export function canReviewMcpNotice(notice: McpReviewNotice): boolean {
    return isAppAssistantFeatureEnabled() && isContentTypeFeatureEnabled(notice.target_type)
}

/** Account history stays readable; disabled product destinations offer no action. */
export function notificationActionAvailable(item: UserNotification): boolean {
    if (item.type === 'mcp.review_requested') {
        return isMcpReviewNotice(item.metadata) && canReviewMcpNotice(item.metadata)
    }
    for (const key of ['job_kind', 'operation']) {
        const operation = item.metadata?.[key]
        if (typeof operation === 'string' && !isOperationFeatureEnabled(operation)) return false
    }
    for (const key of ['card_type', 'target_type']) {
        const type = item.metadata?.[key]
        if (typeof type === 'string' && !isContentTypeFeatureEnabled(type)) return false
    }
    return isAppLinkFeatureEnabled(item.action_url)
}
