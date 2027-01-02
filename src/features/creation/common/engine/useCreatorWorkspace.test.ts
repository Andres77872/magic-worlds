import { describe, expect, it } from 'vitest'
import { ApiError, WorkspaceApiError } from '@/infrastructure/api'
import { voiceSaveErrorKey, workspaceSaveErrorKey } from './useCreatorWorkspace'


const VOICE_KEYS: [string, string][] = [
    ['voice_not_eligible', 'voices.picker.eligibilityError'],
    ['voice_group_locked', 'voices.errors.groupLocked'],
    ['voice_invalid', 'voices.errors.invalid'],
]

describe('voiceSaveErrorKey', () => {
    it.each(VOICE_KEYS)('maps the 422 %s to %s', (code, key) => {
        expect(voiceSaveErrorKey(new ApiError(422, 'refused', { code }))).toBe(key)
    })

    it('reads the code from a bare {detail: {code, message, path}} too', () => {
        const error = new ApiError(422, 'refused', { details: { code: 'voice_group_locked', message: 'Locked.', path: 'voice' } })
        expect(voiceSaveErrorKey(error)).toBe('voices.errors.groupLocked')
    })

    it('ignores other errors, other statuses and unknown codes', () => {
        expect(voiceSaveErrorKey(new Error('boom'))).toBeNull()
        expect(voiceSaveErrorKey(new ApiError(500, 'down'))).toBeNull()
        expect(voiceSaveErrorKey(new ApiError(422, 'refused', { code: 'content_blocked' }))).toBeNull()
        expect(voiceSaveErrorKey(new ApiError(409, 'conflict', { code: 'voice_group_locked' }))).toBeNull()
        expect(voiceSaveErrorKey(new WorkspaceApiError(409, 'archived', { code: 'WORKSPACE_ARCHIVED' }))).toBeNull()
    })

    it('keeps the workspace save mapping', () => {
        expect(workspaceSaveErrorKey(new WorkspaceApiError(409, 'archived', { code: 'WORKSPACE_ARCHIVED' }))).toBe(
            'workspaceContent.saveErrors.archived',
        )
        expect(workspaceSaveErrorKey(new ApiError(422, 'refused', { code: 'voice_group_locked' }))).toBeNull()
    })
})
