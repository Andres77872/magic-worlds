/**
 * Catalog picker copy (`voices.catalog.*`, plus the catalog-era keys spread
 * into `voices.picker`; R1-FE-01, 05 §7, 09 §5.2). No accent or works-in-calls
 * copy (§5 of the R1 build: the taxonomy and S-15 are open). `filters.*` are
 * the 05 §9.3 `voices.catalog.filters.{language,gender,age,any,showLocked}`
 * group labels; `gender.*` / `age.*` label the catalog's fixed enums (05 §7.3,
 * BFF `VoiceGender` / `VoiceAgeBucket`). es drafts await LOC review.
 */
export const voiceCatalogEn = {
    providerTag: 'Voice provider: {{provider}}',
    listen: 'Listen',
    listenSample: 'Listen to {{name}}',
    listenSampleIn: 'Listen to {{name}}, {{language}}',
    stopNamedSample: 'Stop the sample of {{name}}',
    stopSample: 'Stop',
    forCalls: 'Narration and calls',
    forNarration: 'Narration',
    moreFilters: 'More filters',
    hideFilters: 'Fewer filters',
    /** Screen-reader count after "More filters" of the folded filters that narrow the list. */
    activeFilters_one: '({{count}} active)',
    activeFilters_other: '({{count}} active)',
    clearFilters: 'Clear filters',
    /** Next to a locked voice: the plans page, in a new tab so a draft survives. */
    seePlans: 'See plans',
    opensInNewTab: '(opens in a new tab)',
    tab: 'Voice catalog',
    search: 'Search voices',
    /** 05 §7.3 catalog enum `male|female|neutral`. */
    gender: {
        male: 'Male',
        female: 'Female',
        neutral: 'Neutral',
    },
    /** 05 §7.3 catalog enum `young|middle_aged|old`. */
    age: {
        young: 'Young',
        middle_aged: 'Middle-aged',
        old: 'Old',
    },
    tags: 'Tags',
    tagsLimit: 'A search takes up to {{count}} tags. Remove one to add another.',
    recommended: 'Recommended for this character',
    loadMore: 'Load more',
    empty: 'No voices match these filters.',
    unavailable: 'The voice catalog is unavailable right now.',
    retry: 'Try again',
    /** 05 §9.3 `voices.catalog.count_one/_other`, announced after each load (05 §10). */
    count_one: '{{count}} voice shown',
    count_other: '{{count}} voices shown',
    playSample: 'Play sample of {{name}}',
    /** Visible text of the character editor's voice-field sample button (AC-C7); its name is `playSample` / `playSampleIn`. */
    sampleButton: 'Play sample',
    /** 05 §10: a play button names the voice and the sample's language; it toggles `aria-pressed` instead of its name. */
    playSampleIn: 'Play sample of {{name}}, {{language}}',
    /** The picker's current-voice row (05 §7.2), told apart from the same voice's catalog row. */
    playCurrentSample: 'Play sample of the current voice, {{name}}, {{language}}',
    use: 'Use',
    languages: 'Languages',
    filters: {
        provider: 'Provider',
        language: 'Language',
        gender: 'Gender',
        age: 'Age',
        any: 'Any',
        showLocked: 'Show locked voices',
    },
}

export const voiceCatalogEs = {
    providerTag: 'Proveedor de voz: {{provider}}',
    listen: 'Escuchar',
    listenSample: 'Escuchar a {{name}}',
    listenSampleIn: 'Escuchar a {{name}}, {{language}}',
    stopNamedSample: 'Detener la muestra de {{name}}',
    stopSample: 'Detener',
    forCalls: 'Narración y llamadas',
    forNarration: 'Narración',
    moreFilters: 'Más filtros',
    hideFilters: 'Menos filtros',
    activeFilters_one: '({{count}} activo)',
    activeFilters_other: '({{count}} activos)',
    clearFilters: 'Quitar filtros',
    seePlans: 'Ver planes',
    opensInNewTab: '(se abre en una pestaña nueva)',
    tab: 'Catálogo de voces',
    search: 'Buscar voces',
    gender: {
        male: 'Masculina',
        female: 'Femenina',
        neutral: 'Neutra',
    },
    age: {
        young: 'Joven',
        middle_aged: 'Mediana edad',
        old: 'Mayor',
    },
    tags: 'Etiquetas',
    tagsLimit: 'Una búsqueda admite hasta {{count}} etiquetas. Quita una para añadir otra.',
    recommended: 'Recomendadas para este personaje',
    loadMore: 'Cargar más',
    empty: 'Ninguna voz coincide con estos filtros.',
    unavailable: 'El catálogo de voces no está disponible ahora mismo.',
    retry: 'Reintentar',
    count_one: 'Se muestra {{count}} voz',
    count_other: 'Se muestran {{count}} voces',
    playSample: 'Reproducir muestra de {{name}}',
    sampleButton: 'Reproducir muestra',
    playSampleIn: 'Reproducir muestra de {{name}}, {{language}}',
    playCurrentSample: 'Reproducir muestra de la voz actual, {{name}}, {{language}}',
    use: 'Usar',
    languages: 'Idiomas',
    filters: {
        provider: 'Proveedor',
        language: 'Idioma',
        gender: 'Género',
        age: 'Edad',
        any: 'Cualquiera',
        showLocked: 'Mostrar voces bloqueadas',
    },
}

/**
 * The voice picker (`voices.picker.*`): the one list of voices, with its two sides. A voice is a **voice**; a voice
 * with settings someone saved for it is a **saved voice**; one the app offers to everyone is a **recommended**
 * saved voice. `reason.*` are the words for the server's answer to "can this voice be used here".
 */
export const voicePickerEn = {
    eyebrow: 'Voice',
    title: 'Choose a voice',
    /** The picker's title when the host says whose voice it is. */
    titleFor: 'Voice for {{name}}',
    clearVoice: 'Clear voice',
    currentlyUsing: 'Currently using',
    sideLabel: 'Which voices to show',
    savedSide: 'Saved',
    allSide: 'All voices',
    savedVoice: 'Saved voice',
    recommended: 'Recommended',
    use: 'Use',
    selected: 'Selected',
    useNamed: 'Use {{name}}',
    selectedNamed: 'Selected: {{name}}',
    noSaved: 'No saved voices yet',
    noSavedHelper: 'Pick any voice, or save one with your own settings in Voice Studio.',
    browseAll: 'Browse all voices',
    noSavedMatch: 'No saved voice matches. Try all voices.',
    savedUnavailable: 'Your saved voices could not be loaded.',
    sampleSlot: 'Press play on a voice to hear its sample. Samples are free.',
    sampleLoading: 'Loading the sample…',
    manage: 'Manage voices',
    viewPlans: 'View plans',
    reason: {
        notForCalls: 'Not for calls',
        noLongerAvailable: 'No longer available',
        needsPlan: 'Needs {{plan}}',
        needsUpgrade: 'Needs a higher plan',
        temporarilyUnavailable: 'Temporarily unavailable',
        wrongLanguage: 'Does not speak this chat’s language',
    },
    /** A save refused for the voice itself (`voice_not_eligible`), shown on the voice field and as the save error. */
    eligibilityError: 'This voice can’t be picked right now. Choose another.',
}

export const voicePickerEs = {
    eyebrow: 'Voz',
    title: 'Elige una voz',
    titleFor: 'Voz de {{name}}',
    clearVoice: 'Quitar voz',
    currentlyUsing: 'Voz actual',
    sideLabel: 'Qué voces mostrar',
    savedSide: 'Guardadas',
    allSide: 'Todas las voces',
    savedVoice: 'Voz guardada',
    recommended: 'Recomendada',
    use: 'Usar',
    selected: 'Seleccionada',
    useNamed: 'Usar {{name}}',
    selectedNamed: 'Seleccionada: {{name}}',
    noSaved: 'Aún no hay voces guardadas',
    noSavedHelper: 'Elige cualquier voz, o guarda una con tus propios ajustes en el Estudio de voz.',
    browseAll: 'Ver todas las voces',
    noSavedMatch: 'Ninguna voz guardada coincide. Prueba en todas las voces.',
    savedUnavailable: 'No se pudieron cargar tus voces guardadas.',
    sampleSlot: 'Pulsa reproducir en una voz para oír su muestra. Las muestras son gratis.',
    sampleLoading: 'Cargando la muestra…',
    manage: 'Administrar voces',
    viewPlans: 'Ver planes',
    reason: {
        notForCalls: 'No sirve para llamadas',
        noLongerAvailable: 'Ya no está disponible',
        needsPlan: 'Requiere {{plan}}',
        needsUpgrade: 'Requiere un plan superior',
        temporarilyUnavailable: 'No disponible por ahora',
        wrongLanguage: 'No habla el idioma de este chat',
    },
    eligibilityError: 'Esta voz no se puede elegir ahora mismo. Elige otra.',
}
