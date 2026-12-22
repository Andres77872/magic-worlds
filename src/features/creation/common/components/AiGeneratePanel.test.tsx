import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AI_CARD_DESCRIPTION_MAX_CHARS } from '@/shared'
import { AiGeneratePanel } from './AiGeneratePanel'

describe('AiGeneratePanel', () => {
    it('says what a blank, too-short or over-limit idea needs when asked to write the card', () => {
        const onGenerate = vi.fn()
        render(<AiGeneratePanel noun="character" onGenerate={onGenerate} />)
        const textarea = screen.getByRole('textbox')
        const button = screen.getByRole('button', { name: /write the card/i })

        // Nothing is said before the author asks.
        expect(button).toBeEnabled()
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
        fireEvent.click(button)
        expect(screen.getByRole('alert')).toHaveTextContent(/write at least 5 characters/i)

        fireEvent.change(textarea, { target: { value: 'abcd' } })
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
        fireEvent.click(button)
        expect(screen.getByRole('alert')).toHaveTextContent(/at least 5 characters/i)

        // An idea over the limit is said at once.
        fireEvent.change(textarea, { target: { value: 'x'.repeat(AI_CARD_DESCRIPTION_MAX_CHARS + 1) } })
        expect(screen.getByRole('alert')).toHaveTextContent(/keep it under 4000 characters/i)

        fireEvent.click(button)
        expect(onGenerate).not.toHaveBeenCalled()
    })

    it('submits the trimmed description with request lifecycle options', async () => {
        const onGenerate = vi.fn().mockResolvedValue(undefined)
        render(<AiGeneratePanel noun="world" onGenerate={onGenerate} />)

        fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Create a glass desert  ' } })
        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))

        await waitFor(() => expect(onGenerate).toHaveBeenCalledTimes(1))
        const [description, options] = onGenerate.mock.calls[0]
        expect(description).toBe('Create a glass desert')
        expect(options.signal).toBeInstanceOf(AbortSignal)
        expect(options.requestId).toMatch(/^mw-ai-card-req-/)
        expect(options.idempotencyKey).toMatch(/^mw-ai-card-idem-/)
        expect(options.timeoutMs).toBe(90_000)
    })

    it('keeps the paragraphs of the idea and drops other control characters, which the backend rejects', async () => {
        const onGenerate = vi.fn().mockResolvedValue(undefined)
        render(<AiGeneratePanel noun="character" onGenerate={onGenerate} />)

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A grumpy\u0007dwarf blacksmith\r\n\twho secretly\n\nwrites poetry ' } })
        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))

        await waitFor(() => expect(onGenerate).toHaveBeenCalledTimes(1))
        expect(onGenerate.mock.calls[0][0]).toBe('A grumpy dwarf blacksmith\n\twho secretly\n\nwrites poetry')
    })

    it('renders category-specific structured error copy with support id', async () => {
        const onGenerate = vi.fn().mockRejectedValue({
            category: 'quota_exceeded',
            message: 'Daily AI generation limit reached.',
            requestId: 'req-quota',
            retryAfterSeconds: 3600,
        })
        render(<AiGeneratePanel noun="character" onGenerate={onGenerate} />)

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Generate a moon scout' } })
        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))

        expect(await screen.findByText(/today's ai generation limit/i)).toBeInTheDocument()
        expect(screen.getByText(/support id: req-quota/i)).toBeInTheDocument()
    })

    it('cancel aborts local waiting and does not claim backend cancellation', async () => {
        let capturedSignal: AbortSignal | undefined
        const onGenerate = vi.fn((_description, options) => {
            capturedSignal = options.signal
            return new Promise<void>((_resolve, reject) => {
                options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
            })
        })
        render(<AiGeneratePanel noun="adventure" onGenerate={onGenerate} />)

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Generate a volcano heist' } })
        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))
        fireEvent.click(await screen.findByRole('button', { name: /cancel/i }))

        await waitFor(() => expect(capturedSignal?.aborted).toBe(true))
        expect(await screen.findByText(/backend may still finish and save the adventure/i)).toBeInTheDocument()
    })

    it('reuses the idempotency key for an unchanged retry after timeout', async () => {
        const onGenerate = vi
            .fn()
            .mockRejectedValueOnce({ category: 'timeout', code: 'ai_card_client_timeout' })
            .mockResolvedValueOnce(undefined)

        render(<AiGeneratePanel noun="character" onGenerate={onGenerate} />)
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Generate a moon scout' } })
        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))
        await screen.findByText(/local waiting timed out/i)

        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))
        await waitFor(() => expect(onGenerate).toHaveBeenCalledTimes(2))

        expect(onGenerate.mock.calls[1][1].idempotencyKey).toBe(onGenerate.mock.calls[0][1].idempotencyKey)
    })
})

it('creates fresh request IDs on the next click only for a confirmed terminal attempt', async () => {
    const { ApiError } = await import('@/infrastructure/api')
    const failed = new ApiError(502, 'Execution failed.', { category: 'upstream_unavailable' })
    failed.llmRetry = { retry_of_execution_id: '44444444-4444-4444-8444-444444444444',
        selection: { mode: 'profile', profile_id: '22222222-2222-4222-8222-222222222222' },
        expected_revision_id: '33333333-3333-4333-8333-333333333333' }
    const onGenerate = vi.fn().mockRejectedValueOnce(failed).mockResolvedValueOnce(undefined)
    render(<AiGeneratePanel noun="character" onGenerate={onGenerate} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Generate a moon scout' } })
    fireEvent.click(screen.getByRole('button', { name: /write the card/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /write the card/i })).toBeEnabled())
    expect(onGenerate).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /write the card/i }))
    await waitFor(() => expect(onGenerate).toHaveBeenCalledTimes(2))
    expect(onGenerate.mock.calls[1][1].requestId).not.toBe(onGenerate.mock.calls[0][1].requestId)
    expect(onGenerate.mock.calls[1][1].idempotencyKey).not.toBe(onGenerate.mock.calls[0][1].idempotencyKey)
    expect(onGenerate.mock.calls[1][1].llm).toEqual(failed.llmRetry)
})
