/** Trigger-quality checks shared by the creators' Activation sections. */

/** Words too common to be useful activation keys, in the languages the app speaks. The API keeps the same list (`card_review.py`). */
const TRIGGER_STOPWORDS = new Set([
    'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'is', 'it',
    'he', 'she', 'they', 'you', 'i', 'we',
    'magic', 'city', 'sword', 'king', 'queen', 'man', 'woman', 'world', 'place',
    'character', 'item', 'story', 'adventure',
    'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'de', 'del', 'en', 'con', 'por', 'para', 'a', 'al',
    'es', 'que', 'se', 'su', 'sus', 'lo', 'él', 'ella', 'ellos', 'ellas', 'tú', 'usted', 'ustedes', 'yo', 'nosotros',
    'nosotras', 'este', 'esta', 'esto', 'como', 'pero',
    'magia', 'ciudad', 'espada', 'rey', 'reina', 'hombre', 'mujer', 'mundo', 'lugar',
    'personaje', 'objeto', 'historia', 'aventura',
])

/** Whether a trigger is so short or so common that it would fire in almost every scene. */
export function isBroadTrigger(trigger: string): boolean {
    const t = trigger.trim().toLowerCase()
    return t.length > 0 && (t.length <= 3 || TRIGGER_STOPWORDS.has(t))
}

/** The first too-broad trigger, or null when all look specific enough. */
export function findBroadTrigger(triggers: string[]): string | null {
    return triggers.find(isBroadTrigger) ?? null
}
