/**
 * Voice preview copy (`voices.preview.*`, D18, 05 §6.3–6.4 and §9.3): the
 * fixed-text chooser, the transcript, the "{n} previews left today" helper and
 * the preview errors. es drafts follow 05 §9.3 and await LOC review.
 */
export const voicePreviewEn = {
    error: 'Could not generate a preview.',
    textLabel: 'Preview text',
    textIds: {
        narration: 'Narration',
        dialogue: 'Dialogue',
        thought: 'Thought',
    },
    transcript: 'Transcript',
    previewsLeft_one: '{{count}} preview left today',
    previewsLeft_other: '{{count}} previews left today',
    limitReached: 'Daily preview limit reached. Previews reset tomorrow.',
    generating: 'Generating preview…',
    stop: 'Stop',
    rateLimited: 'Too many previews at once. Try again in a moment.',
    noCredits: 'You can’t generate another preview right now. Try again later.',
    unavailable: 'Preview is temporarily unavailable.',
    voiceUnavailable: 'This voice is not available right now.',
    freeSample: 'Free: voice sample',
    confirmCreditTitle: 'Generate a new preview?',
    confirmCredit: 'New previews count toward your daily limit. Continue?',
    confirmCreditAction: 'Continue',
}

export const voicePreviewEs = {
    error: 'No se pudo generar una vista previa.',
    textLabel: 'Texto de prueba',
    textIds: {
        narration: 'Narración',
        dialogue: 'Diálogo',
        thought: 'Pensamiento',
    },
    transcript: 'Transcripción',
    previewsLeft_one: 'Te queda {{count}} vista previa hoy',
    previewsLeft_other: 'Te quedan {{count}} vistas previas hoy',
    limitReached: 'Alcanzaste el límite diario de vistas previas. Se restablecen mañana.',
    generating: 'Generando vista previa…',
    stop: 'Detener',
    rateLimited: 'Demasiadas vistas previas a la vez. Inténtalo de nuevo en un momento.',
    noCredits: 'No puedes generar otra vista previa ahora. Inténtalo más tarde.',
    unavailable: 'La vista previa no está disponible por ahora.',
    voiceUnavailable: 'Esta voz no está disponible ahora mismo.',
    freeSample: 'Gratis: muestra de voz',
    confirmCreditTitle: '¿Generar otra vista previa?',
    confirmCredit: 'Cada vista previa nueva cuenta para tu límite diario. ¿Continuar?',
    confirmCreditAction: 'Continuar',
}
