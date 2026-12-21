import { ApiError } from '@/infrastructure/api'

/** What a card needs before it can be created. The server refuses a new card without either. */
export type CardMinimumField = 'name' | 'description'

/** The server's code for each field (422 `{code, message, path}`). */
const FIELD_OF: Record<string, CardMinimumField> = {
    CARD_NAME_REQUIRED: 'name',
    CARD_DESCRIPTION_REQUIRED: 'description',
}

/** The field the server refused a new card for; null for any other failure. */
export function cardMinimumField(error: unknown): CardMinimumField | null {
    if (!(error instanceof ApiError) || error.status !== 422) return null
    const detail = error.details?.code
    const code = error.code ?? (typeof detail === 'string' ? detail : undefined)
    return (code && FIELD_OF[code]) || null
}

/** Copy key that tells the author which of the two the new card lacks. */
export function cardMinimumErrorKey(field: CardMinimumField): string {
    return `creatorAids.minimum.${field}`
}
