import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import {
    MarkdownImportError,
    deriveMarkdownResourceIdentity,
    importMarkdownFromUrl,
    normalizeMarkdownImportUrl,
} from './markdownImport'

describe('server-side Markdown import helpers', () => {
    it('normalizes http URLs and strips fragments', () => {
        expect(normalizeMarkdownImportUrl('example.com/path?chapter=1#notes')).toBe('https://example.com/path?chapter=1')
        expect(normalizeMarkdownImportUrl('http://example.com/#top')).toBe('http://example.com/')
    })

    it('rejects unsupported protocols', () => {
        expect(() => normalizeMarkdownImportUrl('ftp://example.com/source.txt')).toThrow(MarkdownImportError)
        try {
            normalizeMarkdownImportUrl('ftp://example.com/source.txt')
        } catch (err) {
            expect(err).toMatchObject({ code: 'unsupported-url' })
        }
    })

    it('preserves Markdown whitespace through the BFF and exposes rate-limit metadata', async () => {
        const importer = vi.fn(async () => ({
            source_url: 'https://example.com/',
            markdown: '\n# Source\n',
            rate_limit_remaining: '499',
        }))

        const result = await importMarkdownFromUrl('example.com', importer)

        expect(importer).toHaveBeenCalledWith('https://example.com/')
        expect(result).toMatchObject({
            sourceUrl: 'https://example.com/',
            markdown: '\n# Source\n',
            rateLimitRemaining: '499',
        })
    })

    it('maps BFF rate limits and conversion failures to typed errors', async () => {
        await expect(importMarkdownFromUrl('example.com', vi.fn(async () => {
            throw new ApiError(429, 'Rate limited')
        })))
            .rejects.toMatchObject({ code: 'rate-limited', status: 429 })

        await expect(importMarkdownFromUrl('example.com', vi.fn(async () => {
            throw new ApiError(502, 'Conversion failed')
        }))).rejects.toMatchObject({
            code: 'conversion-failed',
            status: 502,
        })
    })

    it.each([
        ['source_not_found', 'source-not-found'],
        ['response_too_large', 'too-large'],
        ['unsafe_url', 'invalid-url'],
        ['empty_response', 'empty-response'],
    ])('maps %s without exposing provider details', async (code, expected) => {
        const result = importMarkdownFromUrl('example.com', async () => {
            throw new ApiError(502, 'private upstream error', { code })
        })
        await expect(result).rejects.toMatchObject({ code: expected, message: 'URL import failed.' })
    })

    it('derives resource title and markdown filename from the source title or Markdown', () => {
        expect(deriveMarkdownResourceIdentity('Text only', 'https://example.org/file.pdf', 'Canal de Nácar.pdf'))
            .toEqual({ title: 'Canal de Nácar', fileName: 'canal-de-nacar.md' })
        expect(deriveMarkdownResourceIdentity(
            'Title: Example Domain\n\nMarkdown Content:\n# Ignored heading',
            'https://example.com',
        )).toEqual({
            title: 'Example Domain',
            fileName: 'example-domain.md',
        })

        expect(deriveMarkdownResourceIdentity('# Mirror Court', 'https://docs.example.com/source')).toEqual({
            title: 'Mirror Court',
            fileName: 'mirror-court.md',
        })
    })
})
