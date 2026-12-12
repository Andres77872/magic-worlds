# Refactor del runtime de agentes (11-dic-2026)

Auditoría y plan para convertir el runtime en una plataforma de agentes flexible y agnóstica: un runtime de grafos con un catálogo corto de nodos primitivos y nodos custom (subgrafos) para todo lo demás. Cualquier agente se arma conectando nodos y ningún proyecto lleva su propia integración.

Se busca consolidar y estandarizar, alinear con los estándares de agentes y traer al runtime lo que hoy se integra a mano en cada proyecto.

Cubre cinco repositorios: `magic-worlds` (frontend), `magic-worlds-api` (backend), `api.magic_llm` (runtime HTTP), `magic-agents` (motor de grafos) y `magic-llm` (proveedores).

**Estado:** auditoría y plan terminados; el plan está ejecutado y probado de punta a punta (ver "Estado de la ejecución"). Los documentos numerados describen el estado anterior al refactor y el plan, no el resultado.

**Alcance:** todos los proyectos son de uso personal y de un solo propietario. El plan no contempla periodos de convivencia, cobro, protección frente a abuso ni seguridad multiusuario. Ninguna capacidad se pierde; se borra solo código muerto, duplicado o roto. Abrir `magic-ui` como producto queda fuera hasta que el runtime funcione bien.

## Estado de la ejecución (11-dic-2026)

Cada repo tiene un commit con este trabajo en su rama `agent-runtime-refactor-111226`, sin push: `magic-llm` `f3f8d58`, `magic-agents` `89a6989`, `api.magic_llm` `b72a62f`, `magic-worlds-api` `5fcd38c`, `magic-ui` `4940a8f` y este repo. El detalle de cada bloque está en los comentarios de YouTrack (MA, ML, AM, MWA, MU, MW).

### Suites

| Repo | Sin base de datos ni proveedores | Con MySQL de prueba (contenedor local) |
|---|---|---|
| `magic-llm` | 2.552 pasan | no aplica |
| `magic-agents` | 3.399 pasan, 1 omitida | no aplica |
| `api.magic_llm` | 3.221 pasan, 232 omitidas | 3.364 pasan, 82 omitidas, 0 fallan |
| `magic-worlds-api` | 15.291 pasan, 744 omitidas | 16.005 pasan, 20 omitidas |
| `magic-worlds` | 6.579 pasan; `pnpm build` termina bien | no aplica |
| `magic-ui` | 5.185 pasan, 10 fallan (antes del trabajo: 4.736 pasan, 23 fallan); `tsc` sin errores; `pnpm build` termina bien | no aplica |

### Hecho

- Formato de grafo v2, registro de nodos, nodos custom por referencia, motor reactivo único, `interrupt` y biblioteca estándar en `magic-agents`.
- `/v1/chat/completions` conforme al estándar, con los extras bajo `magic_llm`; Responses API, cara MCP y A2A en `api.magic_llm`.
- Los 23 grafos de producción de Magic Worlds, Agent Studio y la prueba de perfil se envían tal cual con `inputs` y `clients`. El renderizado por petición está borrado.
- Navegación (`search`, `scrape`, `read`) e imagen (`generate_image`, `edit_image`) de `api.magic_llm` son nodos de la biblioteca de `magic-agents`. Para ello el runtime ganó `loop` con `until`, bytes en `fetch`, el nodo `store`, `end` con error tipado, `now()` y registro durable con reintentos y varios bucles.
- La firma de pensamiento de Gemini viaja de ida y vuelta en `tool_calls[].extra_content.google.thought_signature` (antes el turno con resultado de herramienta devolvía 502).
- Los modelos del catálogo (`@<id>/<nombre>`) se envían al proveedor con su nombre propio (antes el proveedor devolvía 404). Sus turnos siguen sin cobrarse, igual que en `master`: es una decisión abierta (AM-7).
- Los turnos de modelo de catálogo vuelven a informar el proveedor y el modelo en `usage_details.by_model` y a guardar `time_process_ms` (dos regresiones del refactor, vistas al comparar con los registros dorados).
- Un recibo de herramienta se guarda una sola vez aunque el turno se repita, lleguen dos escritores o el resultado llegue después (fallo anterior al refactor que solo se veía con MySQL real).
- Migración 21 aplicada en `magic_messages` y paso `2026_12_studio_graphs` aplicado en `magic_worlds`, las dos con el OK del dueño.

### Probado de punta a punta

Stack real: SPA → `magic-worlds-api` → `api.magic_llm` → proveedores, sobre la base de desarrollo. Cuenta de prueba en plan `debug`, modelo Claude Haiku 5.5 (el único Claude del catálogo).

| Función de Magic Worlds | Grafo | Resultado |
|---|---|---|
| Chat 1:1 con personaje | `character_chat` | Pasa |
| Chat de grupo (2 personajes) | `character_group_chat` | Pasa |
| Aventura (narrador, diálogo, acciones sugeridas, bitácora) | `adventure_chat` | Pasa tras corregir el nombre de la aventura (ver hallazgos) |
| Generación de carta con IA | `card_generation` | Pasa |
| Asistente de carta | `card_assistant_*` | Pasa |
| Asistente de la app, modo preguntar | `app_assistant` | Pasa (7 pasos de herramienta) |
| Asistente de la app, modo editar una carta | `app_assistant` | Pasa (guarda el cambio) |
| Asistente de lorebook, preguntar y proponer | `lorebook_assistant_*` | Pasa (propuesta revisada y aplicada) |
| Extracción de lore de un recurso | `lorebook_resource_extraction` | Pasa tras elegir modelo para la actividad |
| Escritor de escena de novela | `story_scene_writer` | Pasa (466 palabras, aceptadas) |
| Imagen de escena en el chat | `image_prompt_generation` + fal | Pasa |
| Asistente de novela | `novel_assistant` | Falla con Haiku 5.5 (ver hallazgos) |
| Canción tema | `theme_song_prompt_*` | No se pudo probar (ver hallazgos) |
| Llamada de voz y moderación de voz | `callbot_chat`, `speech_moderation` | Sin probar |

`api.magic_llm` directo: `chat/completions` con y sin stream, ronda completa de herramientas y `/v1/responses` con y sin stream responden bien con un modelo de OpenAI, uno de Gemini y uno de Claude del catálogo.

`magic-ui` contra `api.magic_llm` real (sesión de root, agente de prueba privado `e2e-refactor-test`):

| Función de magic-ui | Resultado |
|---|---|
| Chat con modelo directo, razonamiento, regenerar (versión 2 de 2), recargar la conversación | Pasa |
| Studio: paleta y puertos desde `GET /graphs/nodes` (24 tipos de nodo) | Pasa |
| Studio: abrir un borrador v1 (se convierte en pantalla con `POST /graphs/migrate`, con aviso) | Pasa |
| Studio: importar un grafo v2 pegado, validar (`POST /graphs/validate`), exportar | Pasa |
| Studio: guardar versión (v1, v2), comparar versiones, marcar estable | Pasa |
| Studio: ejecución de prueba que se pausa en `interrupt`, responder, reanudar (`POST /runs/{id}/resume`), traza | Pasa |
| Docs: abrir el ejemplo "Your first agent" en Studio y ejecutarlo (OpenAI, endpoint Responses) | Pasa |
| Chat con el agente estable: pausa en `interrupt`, respuesta, texto del LLM transmitido tras reanudar | Pasa |
| Executions: lista y detalle de la ejecución pausada y reanudada (`Completed`) | Pasa |
| Nodo `store` (ejemplo "Notes in a Store"): la segunda ejecución de la conversación ve la nota de la primera (`note/1`, `note/2`) | Pasa |
| `interrupt` de elección y de aprobación (ejemplo "Ask a person before replying") | Pasa tras corregir el ejemplo (ver hallazgos) |
| Paleta: nodos de la biblioteca estándar y agentes propios como nodos custom (`GET /graphs/library`) | Se listan; sin ejecutar uno |

Los 10 tests que fallan en `magic-ui`: 8 ya fallaban antes (`chat-display-image-tools`, 7; `usePlaygroundChat.admission`, 1) y 2 señalan los cinco ejemplos de Jina (ver hallazgos).

Catálogo de ejemplos de `magic-ui` (97 grafos v2) en el runtime real con `scripts/validate-catalog.py`, modelos y HTTP guionizados: **92 pasan, 5 fallan**. El informe está en `src/App/Docs/catalog/validation-report.json`.

### Hallazgos de las pruebas

- **Corregido.** Una aventura cuyo título quedaba cortado justo después de un espacio no se podía jugar: el chat rechaza un nombre con espacio al final. El creador ahora recorta el nombre (`AdventureCreator.tsx`, con prueba). El backend sigue aceptando al guardar nombres que el chat rechaza, y las aventuras ya guardadas así siguen rotas.
- **Asistente de novela con Claude Haiku 5.5.** El modelo anida `response` dentro de `reply` al llamar a `novel_reply` y el backend rechaza la respuesta. GPT y Gemini la envían bien. El esquema y el prompt son los mismos que antes del refactor. Como los dos perfiles de la app son Haiku, hoy el asistente de novela no funciona con ningún perfil ofrecido.
- **Perfil por defecto apunta a un modelo que ya no está en el catálogo** (Claude Sonnet 5.5; el catálogo tiene 10 modelos). Toda actividad sin modelo elegido falla con `PROVIDER_MODEL_UNAVAILABLE`, y la interfaz solo dice "Task failed". El escritor de letras de la canción tema usa siempre el modelo de la app, así que no se puede probar hasta que root elija otro.
- **Asistente de la app, modo preguntar.** Si se le pide crear una carta llama a `mw_prepare_edit`, que en ese modo no se ofrece, y el usuario ve un error genérico. El prompt menciona la herramienta en los dos modos; ya era así antes del refactor.
- **Búsqueda del asistente de la app.** El modelo busca con `*` y la búsqueda es literal, así que responde que la biblioteca está vacía. Código sin cambios respecto a `master`.
- **Cinco ejemplos de Docs no funcionan en la API** (`read-a-web-page`, `search-rerank-answer`, `company-research`, `content-repurposing`, `web-research-agent`). Usan `{{env.CRAWLER_TOKEN_ACCESS_JINA}}` y la API reserva `CRAWLER_*` desde el 7-dic (commit `512f756`, anterior al refactor): la plantilla se rechaza. Decisión del dueño: otra variable para la clave de Jina en los grafos o sacar esa de la lista reservada.
- **Corregido.** El ejemplo nuevo "Ask a person before replying" mostraba el borrador antes de aprobarlo y lo repetía después: un LLM entrega su respuesta al usuario aunque `stream` esté apagado. Ahora el redactor vive en un sub-flujo y el borrador solo se ve en la petición de aprobación.
- **Corregido.** `validate-catalog.py` leía el chat sin aplicar la ventana (`max_messages`), no resolvía nodos de la biblioteca y esperaba `reasoning_effort` (el runtime envía `reasoning_config`). El ejemplo `meeting-actions` recuperaba un JSON inválido con un Hook `onFinish`; ahora ese caso es el error tipado `LLM_JSON_OUTPUT_INVALID` y se recupera con un Hook `onError`.
- **Together no informa el uso en streaming** (`@4/zai-org/GLM-5.3-Flash`): todos los frames llegan con `usage: null` y la ejecución queda con 0 tokens. Sin streaming sí lo informa. `stream_options.include_usage` no lo cambia (ML-7).
- **Una ejecución quedó en `Running` sin cerrarse** (`run-d2e2069f…`, agente `agt-7a136962…`, de horas antes de estas pruebas). Nada la cierra (AM-7).
- **Un agente sin versión estable sale sin título en la galería de magic-ui.** El título se publica al marcar una versión estable; hasta entonces la tarjeta solo muestra el id.
- **Horas del historial de chat en magic-ui.** `GET /chat/history` envía la fecha en UTC sin zona y la interfaz la lee como hora local: una conversación creada a las 21:54 del 11-dic aparece como "Dec 12, 03:54 AM" al recargar. `history.py` y el componente no cambiaron en el refactor.

### Pendiente

- Escrituras en la base (migrar agentes guardados a v2, filas v1 de Studio, reparación de `%%`): esperan el OK del dueño.
- AM-6: siguen integradas las herramientas de recursos y las rutas `/rag/*arxiv`, por decisión.
- Desplegar `magic-agents` antes que `api.magic_llm` (la API importa `magic_agents.library`) y `magic-worlds-api` junto con o antes que `api.magic_llm` (los validadores antiguos rechazan `extra_content`).
- D-5 (edad máxima de reintento), que permite borrar `legacy_frozen_payloads.py`.
- Sin probar en vivo: nodos de biblioteca con Serper, Jina y fal, llamada de voz, reanudación de una ejecución pausada por `/v1/chat/completions` con clave de API (probada solo desde magic-ui).

## Conclusiones

1. **El runtime todavía no cumple su objetivo.** Los grafos son JSON, pero Python los parchea todos antes de enviarlos, y `magic-worlds-api` lleva unas 5.900 líneas de fontanería de agente que deberían ser del runtime. `ColWrite-api` y `callbot` ni siquiera lo usan.
2. **Falta normalización y faltan primitivas.** Cada tipo de nodo se define hoy en más de diez sitios entre el motor, la API y el editor, sin puertos tipados ni registro. Faltan entradas declaradas, visibilidad de salida, salida estructurada, herramientas mixtas en un mismo `llm` y ejecuciones reanudables. Cada bloque de código en un proyecto corresponde a una de ellas.
3. **El bucle de agente de cuatro nodos ya existe y se usa**, pero incompleto: no mezcla herramientas del runtime con herramientas del cliente y pierde el razonamiento. El presupuesto de pasos y tiempo ya es declarativo (`agent_config`).
   - **El catálogo de primitivas se queda corto a propósito:** los nodos actuales más `interrupt`. Búsqueda web, imagen, voz, guardrails, subagentes o compactación son nodos custom: subgrafos con interfaz declarada, usables como nodo o como herramienta. `inner` ya lo hace, pero solo incrustado, con una entrada y sin aparecer en el catálogo.
4. **Ningún endpoint `/v1/*` cumple hoy el contrato de OpenAI de punta a punta.** Hay 45 desviaciones, 12 de ellas críticas. Arreglarlo obliga a cambiar servidor y consumidor a la vez.
5. **Buena parte del "código muerto" no lo es.** Es trabajo pendiente con decisiones abiertas, o lo usa otro proyecto. Lo que sí se puede borrar está inventariado elemento por elemento.
6. **Hay defectos vivos que van antes que cualquier limpieza:** el chat con modelo directo está roto, un bug guarda `%` como `%%`, los reintentos duplican texto ya emitido fuera de la API y un `llm` que no puede extraer JSON deja el grafo esperando al timeout.
7. **El uso real es Magic Worlds.** La base registra 405 ejecuciones de grafos inline hasta el 11-dic, frente a 5 del agente guardado más reciente. De los 92 agentes guardados, 78 son fixtures de prueba y 4 están vacíos. La ruta de modelo directo no se usa.
8. **Los JSON se migran en una sola pasada.** Son 26 en el repositorio y 10 reales en la base. Trece de los catorce alias de campo no aparecen en ningún grafo.
9. **Mantener el runtime propio es defendible.** No existe un servidor genérico de "agente = JSON" en Python sin dependencia de un proveedor. Conviene alinearlo con los estándares, no reemplazarlo.

## Documentos

| # | Documento | Qué contiene |
|---|---|---|
| 01 | [Arquitectura actual](01_arquitectura_actual.md) | Cómo funciona hoy la integración, capa por capa, y quién consume qué |
| 02 | [Hallazgos](02_hallazgos.md) | La auditoría completa: 102 hallazgos con identificador, gravedad y evidencia |
| 03 | [Estándares de la industria](03_estandares_industria.md) | Formatos declarativos, Responses, MCP, patrones agénticos, caché, observabilidad; con fuentes |
| 04 | [Conformidad con OpenAI](04_conformidad_openai.md) | Matriz de desviaciones por endpoint, diseño de extensiones y casos de conformidad |
| 05 | [Limpieza de `api.magic_llm`](05_limpieza_api_magic_llm.md) | Qué es muerto, pendiente o duplicado, con orden seguro de borrado |
| 06 | [Limpieza de `magic-agents` y `magic-llm`](06_limpieza_magic_agents_magic_llm.md) | Lo mismo para el motor y los proveedores, con consumidores y versiones |
| 07 | [Limpieza de Magic Worlds](07_limpieza_magic_worlds.md) | Backend y frontend: código, rutas huérfanas, documentación y pendientes |
| 08 | [Primitivas objetivo](08_primitivas_objetivo.md) | El diseño: todo es un nodo, catálogo de primitivas, nodos custom, biblioteca estándar, bucle de cuatro nodos, catálogo de ejemplos y protocolos |
| 09 | [Plan](09_plan.md) | Decisiones cerradas y abiertas (13), correcciones a los manifiestos, ocho fases, dependencias y riesgos |
| 10 | [Pruebas y validaciones](10_pruebas_y_validaciones.md) | Línea base, pruebas nuevas por hallazgo, humo de extremo a extremo y criterios de salida |
| 11 | [Refactor de los JSON](11_refactor_de_los_json.md) | Inventario de todos los grafos, uso real, formato versión 2 y migración |
| 12 | [Magic Worlds como prueba de integración](12_magic_worlds_prueba_de_integracion.md) | Qué necesita cada uno de los 26 grafos, subgrafos repetidos, orden de migración y criterio de aceptación |

**Por dónde empezar:** las decisiones abiertas de [09](09_plan.md) y, después, la fase 0.

**Aviso sobre 05, 06 y 07:** se escribieron con el criterio de la primera pasada. Sus veredictos valen salvo en las filas de "Correcciones a los manifiestos" de [09](09_plan.md).

## Recuento de limpieza

Recuento de los manifiestos tal como se escribieron. La segunda pasada cambió 14 veredictos, casi todos de "borrar" a "mantener" ([09](09_plan.md), "Correcciones a los manifiestos").

| Repositorio | Borrar | Deprecar y borrar | Fusionar | Pendiente (no borrar) | Mantener |
|---|---|---|---|---|---|
| `api.magic_llm` | 41 | — | 5 | 2 | 7 |
| `magic-agents` | 14 | 6 | 5 | 5 | 7 |
| `magic-llm` | 6 | 1 | 4 | 2 | 7 |
| `magic-worlds-api` | 4 | — | 4 | 8 | 4 |
| `magic-worlds` | 2 | — | 5 | 5 | 3 |

## Identificadores

| Prefijo | Qué es | Dónde se define |
|---|---|---|
| `MA-`, `RT-`, `ML-`, `BE-`, `FE-`, `SEC-` | Hallazgos por capa: motor, runtime HTTP, proveedores, backend, frontend, seguridad | 02 |
| `A1`, `B3`, `C7`… (letra de sección y número) | Desviaciones del contrato de OpenAI | 04 |
| `G-`, `L-`, `F-`, `R-`, `M-`, `P-` | Elementos del manifiesto de `api.magic_llm`: Gen B, restos, funciones, rutas, duplicados, pendientes | 05 |
| `LA-`, `LL-` | Elementos del manifiesto de `magic-agents` y de `magic-llm` | 06 |
| `D-` | Decisiones del propietario | 09 |
| `T-`, `H-` | Pruebas nuevas y pruebas de humo | 10 |

## Cómo se hizo

- Lectura en solo lectura de los grafos y las ejecuciones guardados en la base.
- Lectura de código en los cinco repositorios, con subagentes por capa y una segunda revisión de los hallazgos principales.
- Historia de git por archivo para distinguir código muerto de trabajo pendiente.
- Búsqueda de consumidores en todos los proyectos de `/home/andres/PycharmProjects` y `/home/andres/WebstormProjects`.
- Ejecución de las suites que no necesitan credenciales en `magic-llm`, `magic-agents` y `api.magic_llm`.
- Contraste con la documentación oficial vigente en diciembre de 2026.

Cada afirmación lleva su evidencia (archivo y línea, o comando) y su estado: confirmada o sospecha.

## Límites de la auditoría

- La base MySQL se leyó en solo lectura para el documento 11. Los documentos 05 a 07 se escribieron antes y dan como sospecha cosas que 11 ya resuelve (tablas del contrato sin montar, grafos guardados, uso real). No se accedió a Redis ni a Qdrant.
- El uso por agente sale de `tb_run` y `tb_interaction`; no se revisaron logs de acceso por ruta.
- No se ejecutó nada contra un servidor vivo ni contra un proveedor real.
- Las suites de `magic-worlds-api` y `magic-worlds` se ejecutaron en la segunda pasada y pasan ([10](10_pruebas_y_validaciones.md)). Las 723 pruebas del backend que necesitan una base aislada no se ejecutaron, ni `pnpm build`.
- Segunda pasada (11-dic): todos los hallazgos `MA-`, `RT-`, `ML-`, `BE-` y `FE-` se releyeron contra el código; los cambios están al final de [02](02_hallazgos.md).
- Los documentos 04 a 07 los redactó cada uno un subagente. Sus puntos principales se revisaron una segunda vez; el resto de sus tablas, no.
- Cada documento termina con su propia lista de lo que no se revisó.
