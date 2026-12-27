import { ApiError, apiService } from '@/infrastructure/api'

export type MarkdownImportErrorCode =
    | 'invalid-url'
    | 'unsupported-url'
    | 'rate-limited'
    | 'conversion-failed'
    | 'source-not-found'
    | 'too-large'
    | 'empty-response'

export interface MarkdownImportResult {
    sourceUrl: string
    title?: string | null
    markdown: string
    rateLimitRemaining?: string | null
}

export interface MarkdownResourceIdentity {
    title: string
    fileName: string
}

export class MarkdownImportError extends Error {
    code: MarkdownImportErrorCode
    status?: number

    constructor(code: MarkdownImportErrorCode, message: string, options: { status?: number } = {}) {
        super(message)
        this.name = 'MarkdownImportError'
        this.code = code
        this.status = options.status
    }
}

type MarkdownImporter = typeof apiService.importMarkdownUrl

export function normalizeMarkdownImportUrl(input: string): string {
    const trimmed = input.trim()
    if (!trimmed) {
        throw new MarkdownImportError('invalid-url', 'Enter a URL to import.')
    }

    const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
        ? trimmed
        : `https://${trimmed.replace(/^\/\//, '')}`

    let url: URL
    try {
        url = new URL(candidate)
    } catch {
        throw new MarkdownImportError('invalid-url', 'Enter a valid URL.')
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new MarkdownImportError('unsupported-url', 'Only http and https URLs can be imported.')
    }

    url.hash = ''
    return url.toString()
}

function importErrorCode(error: ApiError): MarkdownImportErrorCode {
    if (error.status === 429) return 'rate-limited'
    switch (error.code) {
        case 'source_not_found': return 'source-not-found'
        case 'response_too_large': return 'too-large'
        case 'empty_response': return 'empty-response'
        case 'unsafe_url':
        case 'invalid_url': return 'invalid-url'
        default: return 'conversion-failed'
    }
}

export async function importMarkdownFromUrl(
    input: string,
    importer: MarkdownImporter = apiService.importMarkdownUrl.bind(apiService),
): Promise<MarkdownImportResult> {
    const sourceUrl = normalizeMarkdownImportUrl(input)
    let response: Awaited<ReturnType<MarkdownImporter>>
    try {
        response = await importer(sourceUrl)
    } catch (error) {
        if (error instanceof ApiError) {
            throw new MarkdownImportError(importErrorCode(error), 'URL import failed.', { status: error.status })
        }
        throw new MarkdownImportError('conversion-failed', 'The server could not convert that URL.')
    }

    const markdown = response.markdown
    if (!markdown.trim()) {
        throw new MarkdownImportError(
            'empty-response',
            'No readable text was returned.',
        )
    }

    return {
        sourceUrl: response.source_url,
        title: response.title,
        markdown,
        rateLimitRemaining: response.rate_limit_remaining,
    }
}

export function deriveMarkdownResourceIdentity(markdown: string, sourceUrl: string, sourceTitle?: string | null): MarkdownResourceIdentity {
    const metadataTitle = markdown.match(/^Title:[ \t]*(.+)$/im)?.[1]
    const firstHeading = markdown.match(/^#\s+(.+)$/m)?.[1]
    const host = hostTitle(sourceUrl)
    const suggested = sourceTitle?.trim().replace(/\.pdf$/i, '') || metadataTitle || firstHeading || host
    const title = cleanTitle(suggested) || 'Imported resource'
    return {
        title,
        fileName: `${slugifyFileStem(title || host || 'imported-resource')}.md`,
    }
}

function hostTitle(sourceUrl: string): string {
    try {
        return new URL(sourceUrl).hostname.replace(/^www\./i, '')
    } catch {
        return 'Imported resource'
    }
}

function cleanTitle(value: string): string {
    return value
        .replace(/[*_`#>[\]()]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120)
}

function slugifyFileStem(value: string): string {
    const stem = value
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80)
    return stem || 'imported-resource'
}
