/** Two versions of a text, word by word, so the author reads what changes instead of comparing paragraphs. */

export interface DiffPart {
    text: string
    /** Absent: both versions have it. */
    change?: 'removed' | 'added'
}

/** Above this many word pairs the table costs more than the reader gains: the versions are shown one after the other. */
const MAX_CELLS = 4_000_000

const words = (text: string) => text.match(/\s+|[^\s]+/gu) ?? []

/**
 * A phrase written anew shares only its spaces with the old one. It reads as one replacement, the old phrase
 * and then the new, not as a removal and an addition for every word.
 */
function phrases(parts: readonly DiffPart[]): DiffPart[] {
    const runs: Array<{ same: string } | { removed: string; added: string }> = []
    for (const { text, change } of parts) {
        const last = runs[runs.length - 1]
        if (!change) runs.push({ same: text })
        else if (last && 'removed' in last) last[change] += text
        else runs.push({ removed: '', added: '', [change]: text })
    }
    const joined: typeof runs = []
    for (const run of runs) {
        const gap = joined[joined.length - 1]
        const earlier = joined[joined.length - 2]
        if ('removed' in run && gap && 'same' in gap && !gap.same.trim() && earlier && 'removed' in earlier
            && (earlier.removed || run.removed) && (earlier.added || run.added)) {
            joined.splice(-2, 2, { removed: earlier.removed + gap.same + run.removed, added: earlier.added + gap.same + run.added })
        } else joined.push(run)
    }
    return joined.flatMap((run): DiffPart[] => 'same' in run ? [{ text: run.same }] : [
        ...(run.removed ? [{ text: run.removed, change: 'removed' as const }] : []),
        ...(run.added ? [{ text: run.added, change: 'added' as const }] : []),
    ])
}

export function wordDiff(before: string, after: string): DiffPart[] {
    const a = words(before)
    const b = words(after)
    if (a.length * b.length > MAX_CELLS) {
        return [
            ...(before ? [{ text: before, change: 'removed' as const }] : []),
            ...(after ? [{ text: after, change: 'added' as const }] : []),
        ]
    }
    // Longest common run of words, from the end, so the walk below reads forward.
    const width = b.length + 1
    const table = new Uint32Array((a.length + 1) * width)
    for (let i = a.length - 1; i >= 0; i -= 1) {
        for (let j = b.length - 1; j >= 0; j -= 1) {
            table[i * width + j] = a[i] === b[j]
                ? table[(i + 1) * width + j + 1] + 1
                : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
        }
    }
    const parts: DiffPart[] = []
    const push = (text: string, change?: DiffPart['change']) => {
        const last = parts[parts.length - 1]
        if (last && last.change === change) last.text += text
        else parts.push(change ? { text, change } : { text })
    }
    let i = 0
    let j = 0
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
            push(a[i])
            i += 1
            j += 1
        } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
            push(a[i], 'removed')
            i += 1
        } else {
            push(b[j], 'added')
            j += 1
        }
    }
    for (; i < a.length; i += 1) push(a[i], 'removed')
    for (; j < b.length; j += 1) push(b[j], 'added')
    return phrases(parts)
}
