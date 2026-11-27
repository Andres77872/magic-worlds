/**
 * Approximate token counts, for choosing before a request is sent what fits a
 * profile's input budget and for telling an author roughly how large something
 * is. This is the server's `token_estimate` measure: about four UTF-8 bytes a
 * token, which errs slightly high for ordinary prose in any language.
 *
 * Nothing here is exact. The model service makes the deciding count with a real
 * tokenizer just before the provider call, and the provider's reported usage
 * (known after generation) is the only real number. An estimate is therefore
 * never recomputed to verify a server record and never compared for equality.
 */
export const TOKEN_ESTIMATOR = 'utf8-bytes-per-4-v2'
/** Every estimator a stored record may name; 'utf8-message-bytes-v1' counted each UTF-8 byte as a token. */
export const TOKEN_ESTIMATORS: readonly string[] = [TOKEN_ESTIMATOR, 'utf8-message-bytes-v1']
const BYTES_PER_TOKEN = 4

/** About how many tokens this text is. Empty text is zero; anything else is at least one. */
export function estimateTokens(text: string): number {
    return Math.ceil(new TextEncoder().encode(text).length / BYTES_PER_TOKEN)
}
