import { createContext, useContext } from 'react'
import type { WritingSession } from './types'

// TipTap renders its node views through portals under EditorContent.
export const WritingContext = createContext<WritingSession | null>(null)
export function useWriting() {
    const value = useContext(WritingContext)
    if (!value) throw new Error('A manuscript must be open.')
    return value
}
