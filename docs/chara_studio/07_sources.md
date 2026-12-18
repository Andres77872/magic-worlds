# Fuentes y evidencias de Chara Studio

La [auditoría MW-24](https://arz.youtrack.cloud/issue/MW-24) describe el funcionamiento existente. La [propuesta MW-25](https://arz.youtrack.cloud/issue/MW-25) explica la experiencia solicitada para GPT Image 2.5 y 2.6. Ambas se documentaron el 16 de diciembre de 2026, hora de Ciudad de México.

## Edición localizada y asistencia por chat

Revisión del 18 de diciembre de 2026 para las [vistas de MW-28](09_maquetas_ui.md). Se contrastaron las guías de producto con los trabajos de investigación indicados abajo. La decisión de interfaz combina **un número estable para cada figura**, una letra para cada detalle anotado y un mensaje que indica el cambio.

### Qué tomar de las herramientas actuales

| Patrón observado | Aplicación en Chara Studio |
|---|---|
| [Recraft](https://www.recraft.ai/blog/character-reference-sheet) parte de una imagen base y distingue vistas, expresiones y poses. [Scenario](https://help.scenario.com/articles/2974691727-scenario-apps-for-gaming) describe láminas y transferencia de pose. | Proponer por separado portada, cuerpo completo, gestos y posturas. La postura puede cambiar sin redefinir quién es Mara. |
| [Photoshop AI Assistant](https://helpx.adobe.com/photoshop/desktop/use-ai-assistant/work-with-ai-assistant.html) combina conversación, sugerencias, revisión y aplicación. | Borrador visible junto al chat. Tras una descripción libre, ofrecer una siguiente acción útil y dejar que el jugador escriba otra. |
| [ChatGPT Images](https://help.openai.com/en/articles/11084440-images-in-chatgpt) permite comentar sobre la imagen y acumular notas antes de enviar. [Lovart](https://www.lovart.ai/docs/edit-your-design/advanced-ai-editing) combina marcas locales e instrucciones. | Permitir «pose 3» sin dibujar. Para un detalle, tocar, escribir una nota y revisar el conjunto antes de generar. |
| [Figma](https://help.figma.com/hc/en-us/articles/360041068574-Add-comments-to-files) vincula comentarios a posiciones o regiones y permite [moverlos o editarlos](https://help.figma.com/hc/en-us/articles/360041547853-Move-or-edit-comments). | Cada nota pertenece a una viñeta y una versión. El mismo identificador aparece junto al dibujo y en el listado. Ofrecer limpieza visual y edición desde el listado. |
| [Krita AI Diffusion](https://docs.interstice.cloud/selections/) distingue el contexto que ve el modelo de la región donde se aplica el resultado. | La figura de cuerpo completo sirve de contexto. El editor solo sustituye la superficie elegida de la lámina. |
| [HAX sobre ambigüedad](https://www.microsoft.com/en-us/haxtoolkit/guideline/scope-services-when-in-doubt/) y [corrección](https://www.microsoft.com/en-us/haxtoolkit/guideline/support-efficient-correction/) recomienda aclarar y facilitar la recuperación. | Preguntar si la posición escrita contradice la seleccionada. Ofrecer ajustar, descartar y deshacer. |
| [W3C sobre arrastre](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) y [estados](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) | Dar alternativas con botones, teclado y toque. Anunciar qué posición se eligió y cuándo está lista la propuesta. |

### Investigación relevante para las láminas

- [Set-of-Mark](https://arxiv.org/abs/2310.11441) estudió cómo identificar regiones con marcas diferenciadas en tareas de comprensión visual. Respalda explorar referencias inequívocas como «3» y «A». El estudio no evalúa la fidelidad de GPT Image al editar una pose.
- [Inter-Edit, CVPR 2026](https://openaccess.thecvf.com/content/CVPR2026/papers/Liu_Inter-Edit_First_Benchmark_for_Interactive_Instruction-Based_Image_Editing_CVPR_2026_paper.pdf) evalúa instrucciones junto con indicaciones espaciales imprecisas. [VibeEdit](https://arxiv.org/abs/2610.12229) investiga marcas y notas breves en el lienzo. De ambos se toma la idea de señalar un detalle sin pedir al jugador que dibuje un contorno perfecto.
- [MIRAGE](https://arxiv.org/abs/2604.05180) estudia los errores al editar varias instancias similares. Una lámina de ocho caras es un caso que conviene comprobar expresamente. [GIE-Bench](https://arxiv.org/abs/2505.11493) separa el cumplimiento de la instrucción de la preservación de lo demás. Conviene medir ambos por separado.

**Conclusión para esta app.** Si la indicación es «cambia la pose 3», el editor ya conoce la posición. Puede aislarla antes de pedir la edición y conservar las otras dos al recomponer el resultado. La [compatibilidad de las anotaciones en fal](03_gpt_generation_and_editing.md#marcadores-y-ediciones-locales) decide qué guía se puede enviar. La comparación visual sigue siendo necesaria para detectar cambios dentro de la propia pose.

Estas fuentes orientan el diseño. La revisión excluyó el entrenamiento de modelos, la reproducción de experimentos y las mediciones de calidad de los proveedores en este proyecto.

## Comprobaciones para la propuesta

- El [selector compartido](../../src/features/imageProfiles/ImageModelPicker.tsx) recibe la selección de la pantalla o el valor predeterminado. [PickerView](../../src/ui/components/ai/PickerView.tsx) coloca la ayuda extendida en el menú. [ChatComposer](../../src/features/interaction/components/ChatComposer.tsx) dispone de un espacio visible incluso con los controles plegados. Esto fundamenta el [aviso discreto](03_gpt_generation_and_editing.md#aviso-discreto).
- Se consultó el [catálogo local](../../../../PycharmProjects/magic-worlds-api/src/services/image_generation/catalog.py) para Flare y Sunburst de ambas versiones. Los cuatro modelos figuran en fal y en OpenRouter. Ninguno de los cuatro identificadores de edición de fal estaba registrado.
- La función de [precios del piloto](../../../../PycharmProjects/magic-worlds-api/src/services/billing/policy.py) devolvió para cada variante, a calidad baja, 3 créditos por retrato 3:4 y 1 por escena 16:9 en 2.5. En 2.6 devolvió 5 y 3. Las cuatro rutas de edición devolvieron `CREDIT_TARIFF_UNAVAILABLE` para ambos formatos. La consulta fue local y no consumió créditos. La revisión `0a5f0cf` de la API renombró el archivo a `policy.py`.
- La [lectura de propiedades](../../../../PycharmProjects/magic-worlds-api/src/database/mysql/card_body.py), el [contrato de medios](../../../../PycharmProjects/magic-worlds-api/src/routes/cards/_common.py), las [copias del chat](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_character_chat.py) y la [validación del turno](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_chat.py) son estrictos. La propuesta identifica los cambios necesarios para conservar referencias y reconocer personajes en plano.

## Documentación de los proveedores

| Fuente revisada en diciembre | Qué acredita |
|---|---|
| [OpenAI · Generación de imágenes](https://developers.openai.com/api/docs/guides/image-generation) | Edición, referencias y límites de consistencia en GPT Image. |
| [fal · 2.5 Flare](https://fal.ai/models/openai/gpt-image-2.5/flare/edit/api) y [2.5 Sunburst](https://fal.ai/models/openai/gpt-image-2.5/sunburst/edit/api) | Operaciones de edición, imágenes de entrada y máscara opcional. |
| [fal · 2.6 Flare](https://fal.ai/models/openai/gpt-image-2.6/flare/edit/api) y [2.6 Sunburst](https://fal.ai/models/openai/gpt-image-2.6/sunburst/edit/api) | Ambas variantes documentan `image_urls` y el máximo de entradas por solicitud. |
| [OpenRouter · API de imágenes](https://openrouter.ai/docs/guides/overview/multimodal/image-generation) | `input_references` y disponibilidad por modelo y ruta. |

Las páginas del proveedor describen las operaciones posibles. La disponibilidad real en el producto depende del perfil, del adaptador y de la tarifa de la operación. La propuesta mantiene los modelos que se ofrecen en cada pantalla.

## Verificación de diciembre

Estos resultados proceden de **MW-24**, antes de la implementación propuesta. La [auditoría completa](01_current_project.md) incluye sus límites.

| Evidencia | Resultado |
|---|---|
| Estado público en la app | La [hoja de ruta](../../src/features/docs/components/roadmapContent.ts) y [sus textos](../../src/app/i18n/locales/es.ts) separan los retratos actuales de la edición planificada y las máscaras en consideración. |
| Comparación en Git | Frontend `803afb2a` con cambios locales de créditos y API `7e33cb8` con ajustes locales de arranque. [Cambios fechados](01_current_project.md#cambios-verificados-en-git). |
| Desarrollo | Consulta de solo lectura de perfiles de sistema activos del proyecto y su valor predeterminado en `model_default`. Los 11 eran de fal, con 2.5 Sunburst como predeterminado. |
| Actividad | Los [conteos](01_current_project.md#actividad-de-desarrollo-desde-octubre) parten del 16 de octubre a las 06:00 UTC. Se agruparon trabajos de imagen completados por origen y modelo. Se revisaron los indicadores de regeneración y de edición de texto y los vínculos vigentes de `job_file`. |
| Solicitudes | `CardPortraitRequest`, `ChatImageGenerationRequest` y `WsChatImageRequest` rechazaron por separado `source_asset_id`, `reference_asset_ids`, `image_url`, `image_urls`, `input_references` y `mask_url` como campos adicionales. La API solo declara `text_to_image`. |
| Regeneración | Una comprobación con texto de ejemplo e historial simulado confirmó que el servidor prefiere la descripción del mensaje cuando se omite el texto. Las [pruebas del diálogo](../../src/features/interaction/components/ChatImageDetailsDialog.test.tsx) confirman la omisión del texto sin cambios. |
| Frontend | Pasaron 335 pruebas de Vitest en 21 archivos. Cubrieron creador, galería, selección, detalle, modelos, socket, créditos y hoja de ruta. El entorno avisó de un método de pausa multimedia sin implementar. |
| API | Pasaron 531 pruebas de pytest en 20 archivos. Cubrieron rutas, proveedores simulados, trabajos, claves, propiedad, mensajes, sesiones e importaciones. Hubo cuatro advertencias de Pydantic sobre metadatos de campos. |

La auditoría no incluyó generación de pago, pruebas de calidad con imágenes reales, producción ni sesiones con jugadores. Las comprobaciones de la experiencia propuesta figuran en [08](08_roadmap_and_gaps.md#cómo-comprobar-que-funciona).

## Código de referencia

| Área | Fuentes |
|---|---|
| Ficha y portada | [Modelo de personaje](../../../../PycharmProjects/magic-worlds-api/src/models/character.py), [CharacterCreator](../../src/features/creation/character/components/CharacterCreator.tsx), [MediaStudioSection](../../src/features/creation/common/components/MediaStudioSection.tsx), [Pruebas de portada](../../../../PycharmProjects/magic-worlds-api/tests/test_image_card_linkage.py) |
| Historial y archivos propios | [MediaHistoryDrawer](../../src/features/creation/common/components/MediaHistoryDrawer.tsx), [Galería del espacio](../../src/features/gallery/media/hooks/useMediaGallery.ts), [OwnedImagePickerDrawer](../../src/features/gallery/media/components/OwnedImagePickerDrawer.tsx) |
| Perfiles y claves | [ImageModelPicker](../../src/features/imageProfiles/ImageModelPicker.tsx), [Estado compartido de imágenes](../../src/shared/ai/imageModels.ts), [Resolución del perfil](../../../../PycharmProjects/magic-worlds-api/src/database/mysql/image_profile_models.py), [Auditoría MW-16](https://arz.youtrack.cloud/issue/MW-16) |
| Proveedor y almacenamiento | [Catálogo](../../../../PycharmProjects/magic-worlds-api/src/services/image_generation/catalog.py), [Motor](../../../../PycharmProjects/magic-worlds-api/src/services/image_generation/engine.py), [Pruebas de propiedad](../../../../PycharmProjects/magic-worlds-api/tests/models/test_media_asset_ownership.py), [Actualización MWA-14](https://arz.youtrack.cloud/issue/MWA-14) |
| Entradas aceptadas | [Tipos del frontend](../../src/shared/types/media.types.ts), [Solicitudes de retratos y escenas](../../../../PycharmProjects/magic-worlds-api/src/models/image_generation.py), [Rutas de retratos](../../../../PycharmProjects/magic-worlds-api/src/routes/images.py), [Solicitud del turno](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_chat.py), [Solicitudes manuales](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_chat_images.py) |
| Comportamiento del chat | [Modelos del chat](../../src/shared/ai/chatModels.ts), [Ajustes de imagen](../../src/features/interaction/hooks/useChatImageSettings.ts), [Galería del mensaje](../../src/features/interaction/components/ChatTurnImages.tsx), [Pruebas de generación manual](../../../../PycharmProjects/magic-worlds-api/tests/routes/test_chat_message_images.py), [Pruebas del motor](../../../../PycharmProjects/magic-worlds-api/tests/services/test_image_generation_engine.py) |
| Acceso y conservación | [Pruebas del contexto de fichas](../../../../PycharmProjects/magic-worlds-api/tests/test_card_context.py), [Pruebas de importación](../../../../PycharmProjects/magic-worlds-api/tests/services/test_card_resource_clone.py), [Comprobaciones de borrado](../../../../PycharmProjects/magic-worlds-api/src/database/mysql/media_jobs.py), [Permisos activos](../../src/shared/featureFlagCatalog.ts) |

## Estudios y productos comparables

La tabla siguiente y las dos secciones finales recogen la investigación del 13 al 15 de octubre de 2026. Los productos revisados de nuevo en diciembre aparecen también en la sección de edición localizada. Se revisaron documentos públicos y resúmenes de investigación. No se reprodujeron los experimentos ni se evaluaron las herramientas con jugadores del proyecto.

| Producto | Aplicación a esta propuesta |
|---|---|
| [Leonardo Inline Editor](https://intercom.help/leonardo-ai/en/articles/11483692-using-omni-models-and-the-inline-editor) | Barra de edición en la imagen seleccionada y referencias opcionales. |
| [Midjourney Editor](https://docs.midjourney.com/hc/en-us/articles/32764383466893-Editor) | Edición rápida con una vista ampliada para cambios precisos. |
| [Midjourney Creating on Web](https://docs.midjourney.com/hc/en-us/articles/33390732264589-Creating-on-Web) | Miniaturas visibles y distintos usos de cada entrada. |
| [Recraft character reference sheet](https://www.recraft.ai/blog/character-reference-sheet) | Imagen base, vistas, expresiones, poses y rasgos asimétricos. |
| [NovelAI Precise Reference](https://docs.novelai.net/en/image/precisereference/) | Preparación de referencias y riesgo de mezclar rasgos. |
| [NovelAI Director Tools](https://docs.novelai.net/en/image/directortools/) | Sugerencias de edición por intención y reutilización de resultados. |
| [Scenario Canvas & Retouch](https://help.scenario.com/articles/2815682247-canvas-retouching-workflows) | Retoque desde una imagen existente y orientación por región. |
| [InvokeAI Gallery](https://invoke.ai/features/gallery/) | Organización de archivos y diferencia entre desvincular y eliminar. |
| [Krita AI Diffusion author repository](https://github.com/Acly/krita-ai-diffusion) | Herramientas de IA integradas en el editor y acceso al historial. |
| [SillyTavern image generation](https://docs.sillytavern.app/extensions/stable-diffusion/) | Escenas de rol y galerías de imágenes por personaje. |
| [SillyTavern character expressions](https://docs.sillytavern.app/extensions/expression-images/) | Expresiones vinculadas a un personaje y su uso en las conversaciones. |
| [fal assets and characters](https://fal.ai/docs/documentation/agent/assets-and-characters) | Personajes reutilizables con imágenes en la selección de un chat. |

## Usabilidad

| Fuente | Aplicación |
|---|---|
| [Nielsen Norman Group: usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) | Estado visible, control del usuario y recuperación. |
| [W3C: dragging movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) | Alternativas a arrastrar para elegir y comparar. |
| [W3C: status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) | Anunciar cambios de estado sin mover el foco. |

## Investigación sobre consistencia

| Trabajo | Aspecto relevante |
|---|---|
| [IP-Adapter author repository](https://github.com/tencent-ailab/IP-Adapter) | Combinar imagen y texto para describir al sujeto. |
| [StoryMaker](https://arxiv.org/abs/2409.12576) | Consistencia del cuerpo, el pelo y la ropa además del rostro. |
| [MS-Diffusion](https://arxiv.org/abs/2406.07209) | Separación de varios sujetos y ubicación de cada uno. |
| [InstantCharacter](https://arxiv.org/abs/2504.12395) | Diversidad de apariencia, pose y estilo. |
| [AnimeAdapter](https://arxiv.org/abs/2605.20237) | Separación de pose y apariencia. El artículo de 2026 mencionaba una publicación futura de los recursos. |
| [Omni-StoryBench](https://arxiv.org/abs/2609.37317) | Continuidad narrativa de la ilustración con el evento de la escena. |

Estos trabajos orientan la revisión de resultados. No establecen una clasificación de GPT Image 2.5 y 2.6 para los personajes de este proyecto.
