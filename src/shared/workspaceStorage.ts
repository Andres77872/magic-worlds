/**
 * Durable browser-storage keys for Workspace R1 (document 08 "Browser storage
 * carried over" and the selected-URL algorithm).
 *
 * Content hints (assistant focus, saved library filters, ...) are keyed by the
 * stable triple API origin + userHash + workspaceId. The transient auth
 * `accountKey` sequence is never a durable identity. Account/global
 * preferences (language, gallery view mode, sidebar, playlist, cookie consent,
 * auth token) and keys already scoped by a stable record ID stay as they are.
 */

export interface AccountStorageScope {
    /** The BFF origin (see `apiStorageOrigin`); one browser may talk to several. */
    apiOrigin: string
    /** The stable per-user hash (`useAuth().userHash`), never the accountKey. */
    userHash: string
}

export interface WorkspaceStorageScope extends AccountStorageScope {
    workspaceId: string
}

const SEPARATOR = '::'

function part(value: string): string {
    return encodeURIComponent(value)
}

/** Normalizes a configured API base URL to the origin used in storage keys. */
export function apiStorageOrigin(apiBaseUrl: string): string {
    try {
        return new URL(apiBaseUrl).origin
    } catch {
        return apiBaseUrl.replace(/\/+$/, '')
    }
}

/** A per-account key (e.g. the last-used workspace): `<base>::<origin>::<userHash>`. */
export function accountStorageKey(base: string, scope: AccountStorageScope): string {
    return [base, part(scope.apiOrigin), part(scope.userHash)].join(SEPARATOR)
}

/** A per-workspace content key: `<base>::<origin>::<userHash>::<workspaceId>`. */
export function workspaceStorageKey(base: string, scope: WorkspaceStorageScope): string {
    return [base, part(scope.apiOrigin), part(scope.userHash), part(scope.workspaceId)].join(SEPARATOR)
}

/** The last workspace this account selected in this browser (flag `true` only). */
export const LAST_WORKSPACE_STORAGE_BASE = 'magic-worlds:last-workspace'

/** Base of the app-assistant focus shelf. */
export const ASSISTANT_FOCUS_STORAGE_BASE = 'magic-worlds-assistant-focus'
