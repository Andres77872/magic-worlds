import { useState } from 'react'
import { wordmarks } from '@/assets/marketing'

/** Preserve a readable product name even with static images blocked. */
export function LandingWordmark({ className }: { className: string }) {
    const [unavailable, setUnavailable] = useState(false)
    return unavailable
        ? <span className="font-display text-h3 font-semibold text-fg">Reverie</span>
        : <img src={wordmarks.light} alt="Reverie" width={533} height={210}
            className={className} onError={() => setUnavailable(true)} />
}
