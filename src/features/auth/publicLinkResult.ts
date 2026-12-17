import { createContext } from 'react'

/** Preserve only the neutral result across an account-scoped provider remount.
 * The scope is released on navigation. No proof, password or account is retained.
 */
export function publicLinkResult(page: string) {
    let result: Promise<boolean> | undefined
    return {
        page,
        read: () => result,
        observe(request: Promise<unknown>) {
            result = request.then(() => true, () => false)
        },
    }
}

export const PublicLinkContext = createContext<ReturnType<typeof publicLinkResult> | null>(null)
