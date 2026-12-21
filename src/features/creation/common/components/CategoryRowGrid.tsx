/**
 * The category rows of a creator, two to a line from small screens up. An open
 * row takes the whole line, so its fields keep a readable width.
 */
import type { ReactNode } from 'react'

export function CategoryRowGrid({ children }: { children: ReactNode }) {
    return (
        <div className="grid grid-cols-1 items-start gap-1.5 sm:grid-cols-2 sm:gap-x-3.5 sm:[&>[data-open=true]]:col-span-2">
            {children}
        </div>
    )
}
