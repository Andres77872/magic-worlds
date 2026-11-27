import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { it } from 'vitest'

const directory = process.env.MW_NOVEL_RESPONSE_DIR
export const novelIntegration = it.runIf(Boolean(directory))

export function readNovelResponse(filename: string) {
    if (!directory) throw new Error('The Story Studio integration run requires MW_NOVEL_RESPONSE_DIR')
    return JSON.parse(readFileSync(join(directory, filename), 'utf8'))
}
