# Estado de Chara Studio y cambios desde octubre

> Este documento conserva una etapa anterior de diseño o implementación. Para abrir el estudio y comprobar el alcance actual consulta [Chara Studio en la aplicación](13_chara_studio.md).

**Auditoría del 16 de diciembre de 2026, Ciudad de México · [MW-24](https://arz.youtrack.cloud/issue/MW-24).** Se comparó el diseño del 15 de octubre con el frontend `803afb2a`, la API `7e33cb8` y los cambios locales relevantes. La [hoja de ruta de la app](../../src/features/docs/components/roadmapContent.ts) mantiene el estudio como **planificado**.

La [propuesta MW-25](README.md) permite acceder al estudio con cualquier modelo y reserva las referencias visuales de personaje para GPT Image 2.5 y 2.6. El comportamiento que sigue describe la base disponible antes de implementar esa propuesta.

## Funciones existentes

| Acción | Comportamiento actual | Evidencia |
|---|---|---|
| Generar un retrato | El servidor prepara la instrucción con datos de la ficha y dirección artística. El modelo recibe texto. Se puede generar antes de guardar la ficha. | [Creador](../../src/features/creation/character/components/CharacterCreator.tsx), [ruta de retratos](../../../../PycharmProjects/magic-worlds-api/src/routes/images.py) |
| Subir o elegir una imagen | La ficha tiene una portada. El historial lista trabajos completados del espacio. La galería admite filtros por la ficha de origen. | [Historial](../../src/features/creation/common/components/MediaHistoryDrawer.tsx), [galería](../../src/features/gallery/media/hooks/useMediaGallery.ts), [personaje](../../../../PycharmProjects/magic-worlds-api/src/models/character.py) |
| Ilustrar un mensaje | Un turno completado con una escena válida puede iniciar una imagen. El jugador también puede solicitarla, ver detalles y recorrer varios resultados del mensaje. | [Turnos](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_chat.py), [galería del mensaje](../../src/features/interaction/components/ChatTurnImages.tsx) |
| Cambiar el texto de una escena | El diálogo envía una descripción revisada y el perfil elegido. Regenerar añade otra imagen y conserva la anterior. | [Detalle](../../src/features/interaction/components/ChatImageDetailsDialog.tsx), [solicitud](../../src/features/interaction/hooks/useChatImages.ts), [API por mensaje](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_chat_images.py) |
| Editar un dibujo o usar su aspecto en el chat | **Pendiente.** Faltan la selección independiente de referencias, la entrada visual al generador y la comparación de ediciones. | [Solicitudes](../../../../PycharmProjects/magic-worlds-api/src/models/image_generation.py), [catálogo](../../../../PycharmProjects/magic-worlds-api/src/services/image_generation/catalog.py) |

## Cambios verificados en Git

| Fecha | Cambio | Revisión |
|---|---|---|
| 18 oct | Galerías y regeneración por mensaje en chat y aventuras. El selector de portadas de novela ya permite elegir una imagen propia por ID. | Frontend `692e56bb`, API `70c9c27` |
| 19–26 oct | La guía retiró la ruta de edición y la API eliminó el valor histórico `IMAGE_EDIT`. Un tipo de respuesta antiguo de TypeScript todavía admite `image_edit`. | API `ca80cdc`, `765528e` |
| 27 nov | Selector compartido de imágenes y modelo de chat guardado en el servidor. | Frontend `08187b0b`, API `0ee251f` |
| 7 dic | Los trabajos y archivos pasaron al almacenamiento común. La API retiró `POST /images/text-to-image` y `TextToImageRequest`. Se mantienen la generación desde la ficha y desde el mensaje. | API `24150db` |
| 14 dic | El catálogo añadió GPT Image 2.6 Flare y Sunburst junto a 2.5. Las cuatro variantes comparten la familia `gpt-image`. | API `060f7a1`, [MWA-14](https://arz.youtrack.cloud/issue/MWA-14) |
| 16 dic | Plus 10 incorporó tarifas distintas para retratos y escenas, validación de créditos y recibos. El frontend revisado incluye cambios locales de cotización. | API `7e33cb8`, [controles de ficha](../../src/features/creation/common/components/MediaStudioSection.tsx), [precios](../../src/features/credits/imagePrice.ts) |

## Consecuencias para el diseño

La [guía de imágenes de la API](../../../../PycharmProjects/magic-worlds-api/docs/api_usage/image_generation.md) ya retiró la antigua ruta de edición de su tabla. Aún muestra un ejemplo con `TextToImageRequest`, retirado en diciembre. La propuesta usa las rutas vigentes de retratos e ilustraciones del mensaje.

**La portada puede cambiar en dos lugares.** El [creador](../../src/features/creation/character/components/CharacterCreator.tsx) guarda la elección inmediatamente en una ficha existente. El [motor](../../../../PycharmProjects/magic-worlds-api/src/services/image_generation/engine.py) también vincula el resultado de un retrato etiquetado mediante el [repositorio](../../../../PycharmProjects/magic-worlds-api/src/database/mysql/image_models.py). Dejar de esperar en la interfaz puede dejar el trabajo activo. La nueva variante debe evitar ambas escrituras hasta elegir **Usar como portada**.

**Regenerar puede recuperar el texto inicial.** El [diálogo](../../src/features/interaction/components/ChatImageDetailsDialog.tsx) omite el texto que coincide con el resultado seleccionado. La [API](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_chat_images.py) da prioridad al `imagePrompt` del mensaje. En una prueba local con un abrigo verde en el mensaje y otro azul marino en la última generación, el servidor eligió verde. Solo eligió azul cuando faltaba la descripción del mensaje. La propuesta [conserva la variante elegida](04_assets_in_chat.md#regenerar-sin-perder-el-aspecto).

**Almacenamiento y chat tienen distintas capacidades.** Las filas MEDIA-01 e IMG-01 del [plan general](../ROADMAP.md) describen una restricción anterior. El [almacenamiento](../../../../PycharmProjects/magic-worlds-api/src/database/mysql/image_models.py) admite resultados de fal y OpenRouter. La [protección de archivos](../../../../PycharmProjects/magic-worlds-api/src/database/mysql/media_jobs.py) también revisa las respuestas guardadas del asistente. [W-04a y W-04b](../workspace_r1/04_gaps_and_priorities.md#w-04-source-verification-and-independent-closure) documentan ambas correcciones.

El [motor de escenas](../../../../PycharmProjects/magic-worlds-api/src/services/image_generation/engine.py) rechaza otros proveedores con `chat_image_provider_unsupported` antes de cobrar. El [selector](../../src/features/imageProfiles/imageProfileModel.ts) ofrece perfiles fal válidos. [MW-16](https://arz.youtrack.cloud/issue/MW-16) recoge una diferencia posible cuando el valor de plataforma heredado pertenece a OpenRouter. No había perfiles de sistema activos de OpenRouter en el corte de desarrollo.

**Un perfil fal explícito admite clave personal.** La [selección de la sala](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_session_models.py) llega con el historial. El cliente envía el perfil y, cuando corresponde, una clave de la pestaña. Sin perfil explícito, el motor busca un valor de plataforma y omite los perfiles personales. El navegador guarda el [interruptor de imágenes](../../src/features/interaction/hooks/useChatImageSettings.ts).

## Actividad de desarrollo desde octubre

La consulta de solo lectura contó trabajos completados en el proyecto configurado desde el 16 de octubre de 2026 a medianoche, hora de Ciudad de México, hasta la auditoría. Todos los trabajos de estos grupos usaron fal.

| Trabajo | GPT Image 2.5 | GPT Image 2.6 | Otros modelos | Completados | Con registro de imagen vigente |
|---|---:|---:|---:|---:|---:|
| Escenas de chat y aventuras | 19 | 3 | 3 | 25 | 24 |
| Retratos etiquetados con una ficha de personaje | 2 | 1 | 0 | 3 | 3 |

De las 25 escenas, 16 fueron automáticas y 9 regeneraciones manuales. Un resultado automático figuraba eliminado. Un mensaje conservaba varios resultados. Ninguna escena de esta muestra registró `prompt_edited = true`. Las pruebas automatizadas cubren esa opción.

Los conteos pueden incluir pruebas y excluyen retratos sin etiqueta, como los de una ficha aún sin guardar. El registro de un archivo no garantiza que sea legible o visualmente correcto. La consulta no accedió al contenido de mensajes, instrucciones ni imágenes.

## Límites de la verificación

Los 11 perfiles de imagen de sistema activos en desarrollo eran de fal. Estaban disponibles en el catálogo Flare y Sunburst de ambas versiones. **GPT Image 2.5 Sunburst** era el predeterminado del proyecto. Se confirmó la existencia de `job`, `job_file`, `model_default` y `tb_workspace_media`. El programa de créditos figuraba como `active`.

Los [permisos](../../src/shared/featureFlagCatalog.ts) cubren grupos y aventuras. No existe un interruptor dedicado al estudio. Quedan fuera del corte la configuración de cuentas individuales, las credenciales, el despliegue en producción y la calidad visual en solicitudes reales. Consultar [evidencias](07_sources.md#verificación-de-diciembre) y [alcance propuesto](08_roadmap_and_gaps.md).
