# Moderación nativa de Magic Worlds

**Decisiones finales · 18 de diciembre de 2026** · [Informe en PDF](informe_moderacion.pdf) · [MW-30](https://arz.youtrack.cloud/issue/MW-30) · [Entrega y aceptación](10_rollout_risks_and_decisions.md)

**La moderación se ejecutará en `magic-worlds-api`, antes de enviar contenido a `api.magic_llm` y a cada proveedor de generación o transcripción.** Si se detecta contenido que infringe la política, se deniega únicamente la operación afectada. Se guarda una marca privada, se libera el cargo y el usuario puede continuar en la misma sesión sin recibir un aviso de moderación ni una sanción.

**Implementación pendiente.** El [clasificador de voz existente](/home/andres/PycharmProjects/magic-worlds-api/src/services/speech/moderation.py) revisa texto antes de la síntesis y depende de Magic. Sus métricas agregadas no permiten reconstruir detecciones individuales. La [verificación local](10_rollout_risks_and_decisions.md#evidencia-local-y-preparación) reprodujo un crédito simulado de transcripción aun cuando se rechazó toda la síntesis.

[Servicios](#servicios-y-motores) · [Adaptadores](#protocolo-y-adaptadores) · [Perfiles](#perfiles-y-precedencia) · [Turno y cobro](#turno-entrega-y-cobro) · [Motores](#motores) · [Detecciones](#detecciones)

## Servicios y motores

El servidor elige la fila según la operación de origen y el motor según el material que revisa. Las **nueve filas empiezan activadas**. Esta es la asignación inicial editable en [Administración](#administración). La raya indica que la modalidad no participa en ese servicio.

| Servicio | Qué se revisa | Texto | Imagen | Audio |
|---|---|---|---|---|
| `chat` | Personajes, grupos y aventuras. Mensaje, historial efectivo, fichas, lore, respuesta y metadatos. | `openai` | — | — |
| `assistants` | Asistentes de aplicación, ficha, novela y lorebook. Documentos, propuestas y herramientas. | `openai` | — | — |
| `authoring` | Generación de fichas, escritura de novelas y extracción de lorebook. | `openai` | — | — |
| `image_generation` | Retratos, escenas, edición, regeneración y avatares. Escritor, prompt final, negativo, referencias y resultados. | `openai` | `openai` | — |
| `image_upload` | Archivo recibido antes de registrarlo, compartirlo o utilizarlo. | — | `openai` | — |
| `voice_call` | Micrófono, contexto de transcripción, texto transcrito, respuesta, instrucciones de síntesis y sonido generado. | `openai` | — | `clef` |
| `narration` | Lote completo de texto, escenas, pronunciaciones y clips. | `openai` | — | `clef` |
| `voice_studio` | Muestras, catálogo, laboratorio, diseño, remezcla, referencias y candidatos de voz. | `openai` | — | `clef` |
| `music` | Descripción, escritor, etiquetas, letra, composición definitiva y audio de la canción, incluso instrumental. | `openai` | — | `clef` |

Las [actividades de Magic](/home/andres/PycharmProjects/magic-worlds-api/src/services/llm_features.py) y sus pruebas se asignan por origen. `chat_character`, `chat_group` y `chat_adventure` corresponden a `chat`. Los cuatro asistentes corresponden a `assistants`. `card_generation`, `novel` y `lorebook_extraction` corresponden a `authoring`. Los escritores `image_prompt` y `theme_song_writer` usan `image_generation` y `music`. `callbot` usa `voice_call`. Un trabajo hijo resuelve su propia fila. Sin asignación válida, la API detiene la operación.

## Protocolo y adaptadores

La API usa un registro local de adaptadores y credenciales de plataforma independientes de las del generador. El moderador funciona sin perfiles propios, grafos, claves del usuario ni llamadas a Magic. Los consumidores llaman a `check(context, unit)`. El adaptador recibe solo el material autorizado y el contexto mínimo. Nunca recibe la conversación completa por defecto, cabeceras del usuario, identificadores de cuenta o claves de generación.

| Contrato interno v1 | Responsabilidad |
|---|---|
| `describe() → EngineCapabilities` | Declarar identificador estable, modelo, revisión del adaptador, formatos, límites y cobertura por modalidad, contexto y categoría. |
| `evaluate(ModerationRequest) → ModerationEvidence` | Recibir la unidad, servicio, etapa, modalidad, contenido, contexto mínimo, categorías requeridas, política y plazo. Devolver identidad de unidad y motor, modelo, versión, cobertura, señales normalizadas, indicador global si existe, duración y estado `evaluated` o `unavailable` con causa técnica. |
| `check(context, unit) → ModerationDecision` | La política local valida la evidencia y decide el resultado. Incluye fuente, motivo, categorías, revisiones y tiempos. El responsable de la operación aplica la decisión y liquida el cargo. |
| `aclose()` | Cerrar conexiones del adaptador al terminar la aplicación. |

- **`openai`** usa [OpenAI Moderations](https://developers.openai.com/api/reference/resources/moderations/methods/create) mediante `POST /v1/moderations` con `omni-moderation-latest` para texto e imagen. Validar correspondencia de resultados, tipos, categorías, puntuaciones y modalidades aplicables. Denegar ante `flagged=true` válido o una categoría positiva que la política exija rechazar. Un cero en una [categoría sin soporte visual](https://developers.openai.com/api/docs/guides/moderation#review-supported-categories), como `sexual/minors` para una imagen sola, no acredita cobertura. Este adaptador no acepta audio.
- **`clef`** usa [Cloudflare Clef Omni](https://openrouter.ai/cloudflare/clef-omni) mediante [OpenRouter Decisions](https://openrouter.ai/docs/api/api-reference/alphadecisions/submit-a-decisions-request), `POST /api/alpha/decisions` con `model=cloudflare/clef-omni`, `state` y `questions`. Admite [texto, imagen y audio](https://openrouter.ai/docs/guides/community/multimodal-decisions). Validar cada respuesta `noul` requerida en `answers` como probabilidad finita entre 0 y 1. Aplicar preguntas y umbrales versionados por modelo, categoría, idioma, finalidad y modalidad.

**Límites de entrada verificados el 18 de diciembre de 2026.** La [guía de OpenAI](https://developers.openai.com/api/docs/guides/moderation) indica hasta 20 MB por imagen. La [guía de OpenRouter](https://openrouter.ai/docs/guides/community/multimodal-decisions) documenta para Clef Omni hasta cuatro clips, 8 MiB y 300 s por clip, con 16 MiB combinados de audio y vídeo decodificados. El proyecto solo contempla texto, imágenes y audio. Comprobar los límites antes del envío. Si se divide el material, demostrar cobertura íntegra de las partes, su contexto y el final.

**Un motor por unidad.** Si un medio requiere interpretación conjunta con su contexto, el motor configurado debe admitir ambos. Si falta esa capacidad, la revisión queda indisponible. No enviar la misma unidad a dos motores para desempatar ni sustituir el elegido cuando falle. Las puntuaciones de distintos motores no son intercambiables. Para añadir uno, implementar el contrato, registrar capacidades y validar equivalencias y cobertura. La interfaz recibe el catálogo del servidor.

## Perfiles y precedencia

`moderation_enabled` es un booleano estricto del perfil de generación LLM o de imagen. Su valor predeterminado es `true` en altas, datos históricos sin campo y etapas sin perfil aplicable. Rechazar valores nulos o de otro tipo. `root` edita los del sistema y cada titular los personales, incluidos los de clave propia. Un cambio de proveedor o una actualización que omite el campo conserva el valor guardado. El cliente no puede modificarlo por petición, prompt o `provider_options`.

- **LLM.** Guardar en `ProfileConfig`, borrador y `tb_llm_profile_revision`. Respetar la revisión seleccionada en pruebas, publicación, reversión y recuperación. En llamadas se usa el perfil de la intervención. La narración hereda la revisión de origen solo si es verificable.
- **Imagen.** Guardar en `ImageProfileFields` y `tb_image_profile`. Fijar en `input_summary` el perfil, `row_version` y valor efectivo al encolar. Webhook, sondeo y reintentos usan esos datos.
- **Operaciones mixtas.** Cada etapa usa su propio perfil. El ajuste del chat no modifica el de imagen. El ajuste del escritor musical se limita a su etapa de texto. La canción se revisa por separado. Cargas y muestras sin perfil mantienen el valor predeterminado.

| Servicio | Perfil de la etapa | Control exigido por el destino | Decisión |
|---|---|---|---|
| Activo | Activo o sin perfil | Cualquiera | Evaluar con el motor configurado. |
| Activo | Apagado | No | `skipped_profile_disabled`. |
| Activo | Apagado | Sí | Ejecutar el control obligatorio. Si falta cobertura, `unavailable`. |
| Apagado | Cualquiera | No | `skipped_service_disabled`. Conservar las asignaciones y ajustes de perfil. |
| Apagado | Cualquiera | Sí | Cero llamadas al moderador. Un requisito incumplido produce `unavailable` e impide el envío. |
| Configuración desconocida o inválida | Cualquiera | Cualquiera | `unavailable`. |

Una omisión explícita exime únicamente de la revisión opcional. Se contabiliza aparte y la entrega correcta se cobra normalmente. Siempre se aplican permisos, titularidad, consentimiento, protección de menores, controles de abuso y requisitos de cada destino. Ante indicios de material que no se pueda remitir a un clasificador general, detener la transferencia antes de ambos adaptadores y seguir el procedimiento de seguridad autorizado.

## Turno, entrega y cobro

1. **Antes de reservar**, autenticar, comprobar permisos e identificar el intento para evitar duplicados. Fijar la revisión del servicio, los motores y la política por turno o trabajo. Revisar todo lo ya disponible. En una llamada la configuración se fija por intervención.
2. **Antes de cada envío**, contrastar el contenido final con lo evaluado. Si cambian los datos, contexto, destino o revisión aplicable, comprobarlos de nuevo. Cubrir [despacho normal y streaming](/home/andres/PycharmProjects/magic-worlds-api/src/services/llm_execution_transport.py), trabajos en segundo plano, vías directas, reintentos, resultados recuperados y herramientas. Revisar argumentos antes de ejecutar y resultados antes de guardarlos o devolverlos al agente. La garantía cubre las transferencias que pasan por la API. Los pasos internos de Magic que no regresan a ella quedan fuera de esa cobertura.
3. **Antes de entregar**, retener texto, metadatos, vistas previas, archivos y efectos pendientes en privado. Revisar texto completo y bytes reales de cada imagen y audio. Cubrir caché, descargas y reutilización. Un prompt o una transcripción no aprueban el archivo. Revisar la composición definitiva antes del proveedor de imagen o música y el resultado tras la conversión. Evitar truncamientos y URL arbitrarias.
4. **En voz**, comprobar audio del micrófono y contexto antes de Groq, transcripción combinada antes de mostrarla o enviarla a Magic, y texto compilado antes de Fish o ElevenLabs. Retener la respuesta escrita hasta aprobarla. En vivo, revisar ventanas acústicas ordenadas, solapadas y con cobertura del final antes de reproducirlas. Una detección detiene lo pendiente. El audio aprobado ya reproducido no se puede retirar. Si se exige silencio total para cualquier turno denegado, retener el turno completo. La narración por lote se entrega íntegra o se descarta.
5. **Ante un rechazo**, cancelar lo pendiente, descartar resultados tardíos y evitar que material denegado entre en historial, memoria, caché o reintentos. Liberar la conversación o el micrófono. Devolver un final neutro sin código, razón ni marca de moderación en HTTP, WebSocket, SSE, tareas, recibos y notificaciones. Por ejemplo, «No se completó este turno. Puedes enviar otro mensaje».

| Resultado | Envío o entrega | Marca privada | Cargo al usuario |
|---|---|---|---|
| `allow` | Solo con cobertura completa de las unidades exigidas | No | Normal al entregar |
| `deny` por detección válida, regla local de contenido o negativa explícita de seguridad del destino | Detener la operación | Una | Cero |
| `unavailable` por plazo agotado, error, respuesta inválida o cobertura insuficiente | Detener la operación | No | Cero |

Una detección válida prevalece sobre un fallo simultáneo. Si se detecta antes de admitir, guardar la marca sin crear una reserva. Después de admitir, registrar la marca y liberar la reserva en la misma transacción. La marca no alimenta `VoiceAbuse`. Si falla el cierre, impedir la entrega y conciliar una sola vez. Repetir la misma identidad e intención devuelve el final previo sin otra inferencia, cargo ni marca. Un intento nuevo puede continuar.

**Una denegación no consume créditos, cuota, caracteres ni muestras gratuitas.** El escritor y el resultado de una imagen o canción forman una sola operación. Un trabajo hijo independiente conserva el vínculo al turno permitido y solo se revierte su propio cargo. En llamada, mantener provisional el coste de transcripción hasta cerrar la intervención y liquidar una vez contra los milisegundos aceptados. Conservar evidencia de gastos externos ya incurridos, incluidas claves propias. El rechazo de una salida no deshace una petición anterior.

## Administración

**Administración → Moderación** queda reservada a `root`. `#/admin/moderation` abre Motores y `#/admin/moderation?tab=detections` abre Detecciones. La API verifica el rol y el alcance de la sesión en cada petición. La configuración rige el proyecto. Las consultas del historial respetan proyecto y grupo autorizados. La página es independiente del permiso de voces y de los selectores generativos.

| Pestaña | Contrato de la API | Función |
|---|---|---|
| Motores | `GET /admin/moderation` | Catálogo, cobertura, compatibilidad, disponibilidad, mediciones y asignaciones vigentes. |
| Motores | `PUT /admin/moderation/services/{service}` | Guardar `enabled`, `engines` y `catalog_revision` para una fila completa con `If-Match` sobre su versión. |
| Detecciones | `POST /admin/moderation/events/search` | Consulta de solo lectura con filtros, página, estadísticas y fecha de corte. |
| Detecciones | `POST /admin/moderation/events/detail` | Detalle privado por `event_id`, sin recuperar conversaciones o archivos. |

### Motores

Mostrar un interruptor por servicio y un selector por modalidad. Admitir solo motores compatibles y autorizados. Se puede usar OpenAI para la letra de una canción y Clef para el audio, o Clef para ambos. Explicar incompatibilidades y comparar calidad, latencia y disponibilidad con muestras equivalentes. Confirmar el impacto de apagar una fila, conservar sus motores y revalidarlos al reactivarla. Sin inferencias desde el panel ni selección automática.

Guardar cada cambio en `moderation_service_revision` con proyecto, servicio, `row_version`, catálogo, asignaciones, actor y fecha UTC. Devolver `ETag`. Una edición obsoleta recibe `412` y un catálogo cambiado `409`. Un guardado idéntico no crea revisión. Los cambios solo afectan a operaciones nuevas. Conservar la revisión original en recuperaciones y revalidar permisos en cada salida. Una referencia revocada o ilegible impide el envío.

### Detecciones

**Una fila de `moderation_event` por operación denegada** constituye la marca interna `moderation_flagged`. Guardarla incluso antes de crear el mensaje mediante una referencia opaca del intento. Relacionar turno, padre, trabajo, ejecución o segmento cuando existan. Una intervención con varias ventanas positivas cuenta una vez. Una imagen denegada tras un chat permitido cuenta como evento de imagen y deja intacto el turno original.

| Vista | Información y reglas |
|---|---|
| Listado y detalle | Fecha UTC, turno o evento, servicio, modalidad, etapa (`input`, `handoff`, `output`), origen, motor y modelo efectivos, versiones de servicio, adaptador y política, motivo y categorías. Abrir el detalle en un panel lateral sin perder página ni filtros. Conservar los valores históricos aunque cambie el motor. |
| Atribución | `decision_source` distingue `adapter`, `local_rule` y `destination`. Traducir `reason_code` desde `category_positive`, `aggregate_positive`, `threshold_reached`, `rule_match` o `destination_refusal`. Sin categoría conocida mostrar «Sin categoría informada». Si fal rechaza el envío por seguridad tras un control favorable, atribuir la negativa a fal y dejar el motor causal vacío. |
| Latencia | `decision_ms` mide la evaluación decisiva desde preparación y cola hasta el dictamen. `engine_ms` mide la llamada al adaptador dentro de ese intervalo. Excluir generación y cobro. Una negativa del destino deja ambas medidas nulas. |
| Filtros | Últimas 24 h por defecto, 1 h, 7 días, 30 días o intervalo personalizado. Referencia exacta, tipo, servicio, modalidad, fuente, destino, motor, modelo, motivo, categoría, etapa, origen y rango de latencia. Combinar valores de un campo con **O** y campos distintos con **Y**. |
| Estadísticas | Total de detecciones, turnos y otros eventos, evolución horaria o diaria y distribución por servicio, motor o fuente, motivo, categoría, etapa y modalidad. Mediana y p95 por motor con número de medidas y ausencias. Excluir nulos y conservar ceros medidos. |

Calcular sobre **todas las coincidencias**, con el mismo período UTC `[desde, hasta)` y filtros que la lista. Contar cada evento una vez en el total y una vez por categoría aplicable. Las proporciones por categoría pueden sumar más del 100 %. Para la tasa de activación, dividir operaciones únicas denegadas por operaciones únicas evaluadas en el mismo ámbito y período. Si los filtros impiden calcular ese denominador, indicar «Sin base comparable». Las denegaciones solas no miden precisión ni tasa de infracciones.

Ordenar por `(recorded_at, event_id)` descendente, con cursor opaco ligado al ámbito, corte y filtros. Cargar 50 filas por defecto, máximo 100 para acotar la respuesta. Aplicar borrado de cuenta y caducidad también a filtros, estadísticas y detalle. El plazo propuesto de **30 días desde el registro** requiere validar las ventanas de reintento y borrado. Separar cualquier referencia mínima de idempotencia que deba sobrevivir.

Excluir contenido, identidad del usuario, enlaces privados, claves y respuestas del proveedor del panel y de los registros técnicos. Usar `private, no-store`, limpiar al cambiar la sesión y mantener filtros e identificadores fuera de la URL. La vista no permite sancionar, reenviar ni modificar marcas.
