# 02 · Hallazgos de la auditoría

Todos los hallazgos de la auditoría del 10 y 11 de diciembre de 2026, por capa. Cada uno tiene un identificador que usan el plan ([09_plan.md](09_plan.md)) y las pruebas ([10_pruebas_y_validaciones.md](10_pruebas_y_validaciones.md)).

## Cómo leer este documento

- **Gravedad:** alta, media o baja, según el efecto para ti al usar los proyectos o para el objetivo del refactor.
- **Estado de la evidencia:**
  - **verificado**: revisado dos veces, por el subagente y por la sesión principal, en el archivo y línea indicados.
  - **leído**: lo confirmó un subagente leyendo el código; no se revisó una segunda vez.
  - **sospecha**: inferido, sin confirmar.
- **verificado, segunda pasada**: vuelto a leer en el código el 11-dic, tras cambiar la dirección del refactor. Se revisaron así todos los `MA-`, `RT-`, `ML-`, `BE-` y `FE-`.
- Los números de línea son del 10 y 11 de diciembre de 2026 y se moverán con los cambios.

## Diagnóstico general

El runtime todavía no cumple su objetivo. Los grafos son JSON, pero la lógica de agente sigue viviendo en cada proyecto.

El remedio no es reducir el runtime sino normalizarlo y ampliarlo: ningún hallazgo de este documento se resuelve quitando un tipo de nodo ([08](08_primitivas_objetivo.md)).

- `magic-worlds-api` es el único consumidor que envía grafos inline y aun así lleva unas 5.900 líneas de fontanería genérica o de rodeos a límites del runtime (estimación por rangos de línea).
- `ColWrite-api` y `callbot` no usan el runtime: importan `magic-llm` y llevan su propio núcleo de agente.
- Ninguno de los 26 grafos de producción usa herramientas ejecutables, MCP, fetch, loop ni conditional. El inventario grafo por grafo está en [12](12_magic_worlds_prueba_de_integracion.md).
- `api.magic_llm` tiene más consumidores HTTP de los que se suponía: `magic-ui`, `portfolio4`, `magic-slider`, `DeepResearch` y `magic_chat_app` llaman a rutas que el backend no usa ([05](05_limpieza_api_magic_llm.md), sección 4). Retirar rutas es un cambio de contrato.
- El uso real, medido en la base, es Magic Worlds: 405 ejecuciones de grafos inline hasta el 11-dic, frente a 5 del agente guardado más reciente. La ruta de modelo directo no se usa desde principios de noviembre ([11](11_refactor_de_los_json.md)).
- Buena parte de lo que la primera pasada llamó "código muerto" es trabajo pendiente o se usa en otro proyecto. Los manifiestos [05](05_limpieza_api_magic_llm.md), [06](06_limpieza_magic_agents_magic_llm.md) y [07](07_limpieza_magic_worlds.md) mandan sobre este documento en todo lo que sea borrar.
- El runtime es grande (unas 97.000 líneas entre `magic-agents` y `api.magic_llm`). El problema no es el tamaño sino que las capacidades no están normalizadas: cada tipo de nodo se define en al menos siete sitios de `magic-agents`, cuatro de `api.magic_llm` y los tipos de `magic-ui`, y varias funciones (navegación, imagen, RAG) viven como rutas de la API en vez de como nodos.

## A · Motor de grafos (`magic-agents`)

| ID | Gravedad | Hallazgo | Evidencia | Estado |
|---|---|---|---|---|
| MA-01 | Alta | **Dos planificadores.** Cualquier nodo `loop` desvía todo el grafo a un ejecutor secuencial distinto. Solo se maneja el primer loop, y loop no se combina con coordinación. La validación y el montaje de hooks están duplicados entre ambos. | `execution/reactive_executor.py:491-508`, `1953-2011`; `test_loop_execution.py:551` | verificado |
| MA-02 | Alta | **Un nodo que falla sin lanzar excepción se queda en silencio.** Si emite un error de depuración y termina (caso del `llm` cuando no puede extraer el JSON), no entrega nada por sus salidas y los nodos siguientes esperan al timeout del grafo (60 s por defecto). Si el nodo lanza una excepción, los siguientes se omiten al instante. Un `sourceHandle` mal escrito produce avisos y luego `TimeoutError`. | `NodeLLM.py:1541-1565`; `event_dispatcher.py:425-453`; `reactive_executor.py:937-987` | verificado, segunda pasada |
| MA-03 | Alta | **La validación no bloquea.** `contract_config.mode: strict` nunca bloquea: solo cambia la gravedad y adjunta un informe que nadie lee. El ejecutor aborta con tres tipos de error. Sí se rechazan al construir los campos desconocidos en `data` (`extra='forbid'`) y los errores de topología de coordinación y skills. `magic-worlds-api` exige `strict` y asume que bloquea. No hay versión de esquema ni JSON Schema exportado. | `reactive_executor.py:448`; `agt_flow.py:717-739`, `978-1017`; `AgentFlowModel.py:32`; `BaseNodeModel.py:60` | verificado, segunda pasada |
| MA-04 | Media | **Comportamiento oculto al construir.** Todo nodo `llm` sin `chat`, incluidos los auxiliares y los de subgrafos, recibe el historial de la conversación, recortado a 30 mensajes por defecto. | `agt_flow.py:803-810`; `NodeLLM.py:56`, `914-942` | verificado |
| MA-05 | Media | **`loop` descarta elementos sin fallar.** El tope es `max_iterations`, 100 por defecto y configurable. Los elementos que sobran se descartan con un frame de depuración y un aviso; la ejecución no falla. | `reactive_executor.py:23`, `2205`, `2262-2275`; `LoopNodeModel.py:19` | verificado, segunda pasada |
| MA-06 | Alta | **No se puede declarar la visibilidad de la salida.** Todo nodo con streaming llega al llamador e `inner` reemite toda la salida del hijo. El consumidor deduce qué nodos son "públicos" con una heurística de topología. | `api.magic_llm/src/util/agt_flow.py:360-545` | leído |
| MA-07 | Alta | **`NodeLLM` hace demasiado.** Ocho ramas (stream × {bucle nativo, fallback síncrono, solo esquema, simple}), cada una duplicando llamadas a hooks. | `NodeLLM.py` (1.647 líneas) | leído |
| MA-08 | Alta | **La salida JSON se extrae con regex.** `json_output` busca el primer bloque ```json o `{...}`. No usa `response_format`, ni esquema, ni reparación. | `NodeLLM.py:1515-1532` | verificado |
| MA-09 | Media | **Reintento, fallback y reparación exigen Python dentro del JSON.** Las acciones de hook solo se alcanzan desde código en `function_template`. | `hooks/invocation_control.py:763-791` | leído |
| MA-10 | Alta | **No se pueden mezclar herramientas ejecutables y de solo esquema en un nodo LLM.** Impide poner una herramienta terminal junto a lecturas con callback. | `NodeLLM.py:441-445` | verificado |
| MA-11 | Media | **Observabilidad dispersa.** Frames de depuración en el stream, `ObserverRegistry` (4.900 líneas en `debug/`), `FlowHooks`, `NodeDebugInfo`, `CallbackEmitter`, `debug_callback`, recorder, decorador de telemetría y `DEBUG_ENABLED`. | `debug/`; `Node.py:285-291` | leído |
| MA-12 | Media | **Templating fragmentado.** Cuatro entornos Jinja con filtros distintos. `conditional` no tiene `fromjson` ni `regex` (sí el `tojson` de Jinja). | `template_parser.py:8`; `fetch_request.py:324`; `NodeConditional.py:152`; `condition_evaluator_jinja2.py:40`, `76` | verificado, segunda pasada |
| MA-13 | Media | **Estado de grafo inexistente.** `flow_state` solo se lee; `run_agent` nunca lo pasa, así que `parent_state_mapping` siempre ve `{}`. | `NodeInner.py:224`; `authored_tools.py:48` | leído |
| MA-14 | Media | **Alias de campos por todas partes.** `text/content/template`, `engine/provider`, `api_info/config/credentials`, `magic_flow/flow/graph/subgraph`, `url/endpoint`. | modelos de `node_system` | leído |
| MA-15 | Media | **Contrato a medio hacer con el consumidor.** El código "Gen B" de `api.magic_llm` envía `client_binding` y `client_factory`, que `magic-agents` aún no implementa; `build()` rechaza ese grafo con `extra_forbidden`. Hay pruebas `xfail` estrictas esperando esa implementación (LA-28). El consumidor además importa nombres privados. | `api.magic_llm/src/services/llm_execution.py:245-251` | leído |
| MA-16 | Baja | **`inner` tiene entrada y salida pobres.** Entra un mensaje; sale el texto concatenado del hijo o las entradas de END convertidas a cadena. | `NodeInner.py:363-421` | leído |
| MA-17 | Baja | **Código de interfaz dentro del runtime.** `build()` asigna posiciones de UI con networkx. | `node_system/__init__.py:359` | leído |
| MA-18 | Baja | **El docstring del ejecutor de loop promete paralelismo** dentro de una iteración; el código es secuencial. | `reactive_executor.py:1186-1189` | leído |
| MA-19 | Media | **Chunks de contenido vacíos en el stream público.** El decorador de telemetría emite dos por nodo con tiempos en `extras.meta`. Un grafo de 4 nodos dio 10. | `util/telemetry.py:36-100`; `Node.py:197-200`; LA-25 en [06](06_limpieza_magic_agents_magic_llm.md) | leído, reproducido por el subagente |
| MA-20 | Media | **Sin versiones fijadas.** `magic-agents` declara `magic_llm @ git+…@master` y todos los consumidores instalan `git@master`. Cualquier commit llega a todos en su siguiente instalación. | `setup.cfg`; [06](06_limpieza_magic_agents_magic_llm.md), "Consumidores y versiones" | leído |

## B · Runtime HTTP (`api.magic_llm`)

| ID | Gravedad | Hallazgo | Evidencia | Estado |
|---|---|---|---|---|
| RT-01 | Media | **Cuatro ejecutores de grafo con ruta viva; dos son casi idénticos** (`run_agent_public_completion` y `run_agent_authenticated_inline`). El bloque de dependencias de memoria se repite cinco veces, con el modelo de embeddings `text-embedding-3-small` fijo en el código. | `src/util/agt_flow.py:1811`, `2302`, `2434`, `2578`; embeddings en `2112`, `2258`, `2366`, `2505`, `2824`; ver M1 y M3 en [05](05_limpieza_api_magic_llm.md) | verificado |
| RT-02 | Alta | **`/v1` descarta el razonamiento** en streaming y sin streaming. `/thread` y `/playground` sí lo transmiten y se guarda. | `src/routes/completions.py:748-754`, `808-811`, `851-854`; `agt_flow.py:1312-1341` | verificado, segunda pasada |
| RT-03 | Alta | **`/v1` aplana todo en `delta.content`.** Los eventos de nodo, paso y herramienta de servidor se suprimen. `/thread` y `/playground` sí entregan `tool_call`, `tool_result`, `agent_step` y `loop_progress`: los eventos existen, falta exponerlos con un formato estándar. | `completions.py:80`, `668-669`, `701-702`; `agt_flow.py:1262-1386` | verificado, segunda pasada |
| RT-04 | Media | **Cada evento se serializa y vuelve a parsear tres o cuatro veces.** | `agt_flow.py:1341` → `interaction_admission.py:152-178` → `completions.py:357` → `sse_buffer_wrapper` | leído |
| RT-05 | Media | **`temperature: 0` se ignora.** Se elimina todo argumento igual a 0. | `src/util/llm.py:1272` | verificado |
| RT-06 | Media | **La ruta de modelo directo fuerza herramientas.** Siempre activa navegación, generación y edición de imagen, rechaza peticiones sin streaming y fuerza `tool_choice=auto`. | `completions.py:1408-1534` | leído |
| RT-07 | Media | **Dos copias de cada manejador de ruta.** | `completions.py:785-817` frente a `820-861`; `896-976` frente a `994-1110` | leído |
| RT-08 | Media | **Lógica repetida entre capas.** Recorte de historial en cuatro sitios y estimación de tokens en tres repositorios. La contabilidad de uso viva son tres responsabilidades distintas; las copias son código muerto. | ver sección D | leído |
| RT-20 | Alta | **El chat con modelo directo está roto.** `direct_execution_persistence.py` importa el nombre privado `_request_options` de `magic-llm`, cuya firma cambió el 21-nov-2026. Lanza `TypeError`. Explica 22 de los 24 fallos y los 2 errores de la suite. | `src/util/direct_execution_persistence.py:25`, `288`; P0 en [05](05_limpieza_api_magic_llm.md) | verificado (la llamada) |
| RT-21 | Alta | **Un bug activo guarda `%` como `%%`** en mensajes y recursos. El script de reparación está en borrador. | `src/db/messages.py:97`; `src/db/user_resources.py:251`; P1 en [05](05_limpieza_api_magic_llm.md) | leído, reproducido por el subagente |
| RT-22 | Alta | **Una migración pendiente rompería el versionado de agentes** si se aplicara: elimina una columna que el código lee. | `scripts/migrations/20261010_retire_agent_model_reference.sql`; `src/repositories/agent_versioning.py:28` | leído |
| RT-23 | Media | **Dos contratos conviven en el árbol.** Un segundo contrato de ejecución ("Gen B": plan `llm_execution`, `client_binding`) entró en un commit y nunca se montó. Es una decisión abierta (D4), no código olvidado. La carpeta `docs/` lo describe como vigente. | G1–G17 en [05](05_limpieza_api_magic_llm.md) | leído |
| RT-24 | Baja | **Caché de solo escritura.** Cada completion directa guarda la respuesta completa una hora en Redis y nadie la lee. | `src/util/llm.py:2041-2046`; F4 en [05](05_limpieza_api_magic_llm.md) | leído |
| RT-25 | Baja | **Sin keepalive durante herramientas en modelo directo.** El callback de heartbeat es un no-op, aunque su docstring afirma lo contrario. | `src/routes/completions.py:1146-1168` | sospecha |
| RT-09 | Media | **El servicio alcanza internos de `magic-agents`.** Importa `_tool`, `CoreRecorder` y `_request_options`; construye un `NodeChat` solo para preparar archivos. | `direct_execution_persistence.py:20-25`; `llm.py:1316` | leído |
| RT-10 | Media | **Un replay idempotente de un stream no devuelve el contenido.** Solo estado y uso; el resultado del stream no se guarda. | `interaction_admission.py:117-127` | leído |
| RT-11 | Media | **Un error no es terminal.** Tras un evento `error` el adaptador emite `finish_reason: "error"` y sigue leyendo; ramas paralelas pueden emitir más texto y un segundo chunk terminal. | `completions.py:670-681`, `767-779` | leído |
| RT-12 | Media | **Una ejecución sin streaming sigue tras la desconexión del cliente.** | `completions.py:1080` | sospecha |
| RT-13 | Media | **Llamadas bloqueantes en el event loop.** Consulta pymysql síncrona en cada petición autenticada. | `auth/sync.py:62`; `db/registration.py:43` | leído |
| RT-14 | Baja | **Registro.** Log raíz siempre en DEBUG; se registra el texto completo de cada completion directa; los campos `extra={...}` se pierden por falta de formateador; `x-request-id` no llega a los logs. | `main.py:7-9`; `llm.py:1297` | leído |
| RT-15 | Media | **Superficie excesiva.** Unas 145 operaciones. Producto de chat con hilos y ramas, consola de administración de 61 rutas, RAG, autenticación montada dos veces. | `routes/admin.py` (1.915 líneas) | leído |
| RT-16 | Media | **Agentes almacenados sin versión fijable.** `model: "agt-<id>"` siempre ejecuta la revisión estable; fijar una revisión se rechaza. | `models/completion.py:24-31` | leído |
| RT-17 | Baja | **Imágenes de todo el historial se readjuntan al turno actual.** | `completions.py:308-320` | sospecha |
| RT-18 | Media | **Códigos de error distintos según la ruta.** La ruta de grafo expone códigos de proveedor; la directa solo `VISION_NOT_SUPPORTED`. | `llm.py:1858` | leído |
| RT-19 | Baja | **Sin topes de tamaño de grafo.** Sin límite de nodos, aristas ni profundidad; el semáforo de concurrencia no se usa. Las iteraciones sí están acotadas: `agent_config` del `llm` (150 iteraciones, tiempo total, 30 s por herramienta, 8 en paralelo), `max_iterations` del `loop` y profundidad 32 en coordinación. | `AgentFlowModel.py:146-152`; `event_dispatcher.py:112`; `LlmNodeModel.py:23-26` | verificado, segunda pasada |

Las 45 desviaciones del contrato de OpenAI (12 críticas) están en [04_conformidad_openai.md](04_conformidad_openai.md). Ningún endpoint `/v1/*` es conforme de punta a punta hoy. El código muerto, en [05_limpieza_api_magic_llm.md](05_limpieza_api_magic_llm.md).

## C · Proveedores (`magic-llm`)

| ID | Gravedad | Hallazgo | Evidencia | Estado |
|---|---|---|---|---|
| ML-01 | Alta | **El mensaje actual puede descartarse sin aviso.** `get_messages` recorre de nuevo a viejo y salta lo que no cabe; es el comportamiento por defecto. Ya existe un modo que rechaza en vez de recortar (`require_complete_context`), y lo usan `AsyncAgentLoop` y `magic-agents`: falta hacerlo el único. | `ModelChat.py:331-344`, `373-377`, `404-417` | verificado, segunda pasada |
| ML-02 | Alta | **Un reintento a mitad de stream repite texto ya emitido.** El bucle antiguo reinicia la respuesta completa: la salida fue `'Hola Hola mundo'` tras un intento fallido. Afecta a quien usa `magic-llm` directamente. `NodeLLM` dentro de `api.magic_llm` ya va por el camino controlado, porque la API fija un ámbito durable en cada ejecución. | `base_chat.py:297-411`; `magic-agents/execution/llm_storage.py:212-219`; `api.magic_llm/src/util/agt_flow.py:1037-1078` | verificado, segunda pasada |
| ML-03 | Media | **Parseo de streams.** Toda línea que no empieza por `data: ` salvo `: ping` se convierte en texto del asistente (los keep-alive de OpenRouter aparecen en la respuesta). Un frame cuyo texto contiene `[DONE]` se descarta. | `base_provider.py:292-333` | leído |
| ML-04 | Media | **Anthropic.** Sin rama para `type: "error"` en el stream (un corte termina como éxito). Ignora los deltas de razonamiento. Cabeceras beta de 2023 y 2024. `max_tokens` por defecto 4096. Puntos de caché fijos en los tres últimos turnos de usuario. | `engine_anthropic.py:154-180`, `230-236`, `385` | verificado (cabeceras y 4096) |
| ML-05 | Media | **Gemini.** Ignora `finishReason`; una respuesta bloqueada lanza `KeyError`. No expone el razonamiento como texto. | `engine_google.py:675-721` | leído |
| ML-06 | Media | **Salida estructurada no portable.** Anthropic no mapea `response_format`; Gemini solo acepta sus nombres nativos. | `engine_google.py:134-148` | leído |
| ML-07 | Media | **Herramientas en pocos motores.** Amazon, Cohere, Cloudflare y Azure lanzan `TOOL_WIRING_NOT_IMPLEMENTED`. | motores respectivos | leído |
| ML-08 | Baja | **Sin uso en streams con clave propia.** `stream_usage=False`. | `engine_openai.py:100` | leído |
| ML-09 | Baja | **Una sesión aiohttp nueva por llamada,** y el transporte privado desactiva la caché DNS. | `engine_openai.py:209`, `259`; `private_http.py:67` | leído |
| ML-10 | — | **Retirado: era incorrecto.** Los límites del bucle lanzan `AgentBudgetExceeded` y llaman a un hook. `separator-N` es un chunk `"\n\n"` entre iteraciones de herramientas, no una señal de límite. | `agent/_loop_shared.py:202-217`; `async_agent_loop.py:622-632` | verificado, segunda pasada |
| ML-11 | Baja | **El modelo `Message` sin streaming no tiene campo de razonamiento.** | modelos de `magic_llm` | leído |

## D · Lógica repetida entre capas

| Concepto | Dónde vive hoy | Estado |
|---|---|---|
| Recorte de historial | `magic-llm` `ModelChat.get_messages`; `magic-agents` `node_system/utils.py:262-354`; `NodeChat.py:77-109` ("Layer 2 safety net"); `api.magic_llm` `/thread` y playground (`completions.py:1988`); `magic-worlds-api` `conversation_execution.py:57-94` | leído |
| Estimación de tokens | `magic-llm` `util/tokenizer.py:17`; `magic-agents` `node_system/utils.py:15-68` (tiktoken propio); `api.magic_llm` `util/token_estimator.py` (una sola copia en ese repo); `magic-worlds-api` `token_estimate.py`; frontend `src/shared/tokenEstimate.ts` | leído |
| Contabilidad de uso | Vivas, con responsabilidades distintas: `memory_usage_tracking.py` (acumulador), `usage_extractor.py` (normalizador), `regeneration_accounting` y `db/usage` (cobro y consultas). Copias muertas: `usage_accumulator.py`, `llm_usage`. Además `magic-llm` `_usage_factory`. | leído |
| Reintentos | `magic-llm` bucle antiguo y bucle controlado; el frontend reintenta lecturas y escrituras | leído |
| Parseo de SSE y ensamblado de tool calls | `magic-llm`, `api.magic_llm` y `magic-worlds-api` (`execution_sse.py`, `llm_execution_tools.py`) | leído |

## E · Backend (`magic-worlds-api`)

### Lógica de agente que no debería estar en el consumidor

Clasificación: **B** es fontanería genérica que debería ser del runtime; **C** es un rodeo a un límite del runtime. Las líneas son estimaciones por rango.

| ID | Clase | Qué hace | Módulos | Líneas | Primitiva que lo reemplaza |
|---|---|---|---|---|---|
| BE-01 | B | Transporte HTTP, framing SSE, tabla de códigos, JSON estricto | `llm_execution_transport.py`, `execution_sse.py`, `llm_execution_text.py`, `llm_execution_json.py`, `llm_completion_metadata.py`, `llm_output_guards.py` | ~690 | Cliente estándar de OpenAI más extensiones |
| BE-02 | B | Ensamblar tool calls intercalados; reparar una `}` suelta; contratos de salida | `llm_execution_tools.py:73`, `:308`; `assistants/core.py:145` | ~750 | Contrato de salida declarado en el grafo y validado por el runtime |
| BE-03 | B | Parsear JSON parcial para mostrar texto mientras llega | `text_stream.py:62`; `roleplay_stream.py:136` | ~340 | Deltas de campos JSON validados |
| BE-04 | B | Quitar `<think>` del stream | `roleplay_stream.py:24` | ~80 | Razonamiento separado del contenido |
| BE-05 | B | Adaptar `tool_choice` y muestreo por modelo | `llm_model_compatibility.py:56` | 63 | Pertenece a `magic-llm` |
| BE-06 | B | Estimar tokens y recortar historial | `token_estimate.py`; `conversation_execution.py:57` | ~70 | Política de contexto del runtime |
| BE-07 | B | Bucle de agente: hasta 10 POST, 8 lecturas, resultados empaquetados como mensaje de *usuario* | `app_workflow.py:205` | ~115 | Nodo agente con herramientas remotas |
| BE-08 | B | Estudio de agentes y versionado | `agent_studio/*`, `workflow_models`, `admin_agents` | 1.206 | El runtime ya tiene versionado de agentes |
| BE-09 | C | Resolver roles y perfiles en nodos cliente | `symbolic_workflows.py` (192), `_render_clients` (62), catálogo y caché (392) | ~650 | Referencia a modelo que resuelve el runtime |
| BE-10 | C | Variables de petición y templating | `system_prompts.py:540-655`; `chat_workflows.py:15`; `image_generation/prompt_agent.py:210`; `theme_song_generation/prompt_agent.py:225`; `story_inline_graph.py:26`; `app_tools.py:104` | ~510 | Entradas tipadas enlazables a prompt, esquema y lista de herramientas |
| BE-11 | C | Ocultar salida de nodos internos | `llm_execution_tools.py:48`; `roleplay_stream.py:310` | ~95 | Visibilidad de salida por nodo |
| BE-12 | C | Ejecución durable: lease, heartbeat, recuperación, replay | `llm_workflow_execution.py` (196); parte de `llm_execution_admission.py` (~280) | ~480 | Ejecuciones con reanudación en el runtime |
| BE-13 | C | Registro de agentes integrados. Cada petición envía un grafo completo; el mayor ocupa unos 50 KB | `builtin_agent_catalog`, `builtin_agent_graphs` | 604 | Agentes guardados, por id |
| BE-14 | C | Ruta lateral de moderación con caché de planes; no pasa por la admisión; apagada por defecto | `speech/moderation_transport.py` | 564 | `client` por referencia; nodo custom `guardrail_llm` |

**BE-07 · Diagnóstico del 11 de diciembre.** Estos puntos explican el ciclo local observado durante la auditoría. El [plan vigente](README.md#alcance) recoge el estado posterior y la sustitución pendiente.

1. Las herramientas necesitan la base de datos, la autorización y la transacción del backend.
2. El runtime no mezcla herramientas ejecutables y de solo esquema (MA-10).
3. La admisión del propio backend rechaza mensajes `role: "tool"` (`llm_execution_admission.py:161-163`), por eso los resultados van en un mensaje de usuario. El runtime sí acepta `role: "tool"` en las rutas de agente, con y sin streaming (`api.magic_llm/src/models/completion.py:75-77`; `completions.py:219-340`).

El runtime no rechaza `mcp` ni `fetch` en grafos inline: el filtro que lo hacía (`services/llm_execution.py:161`) es código sin montar.

**Lo que se queda en el proyecto aunque el runtime sea completo:** facturación y cuotas; autorización y ámbito por workspace; implementación de herramientas sobre MySQL; comandos de documento con control de concurrencia; esquemas y validación de dominio; contenido de los prompts y ensamblado de contexto; preferencias de perfil por actividad; efectos de medios y voz.

### Fiabilidad y coste

| ID | Gravedad | Hallazgo | Evidencia | Estado |
|---|---|---|---|---|
| BE-20 | Alta | **Las llamadas sin streaming caducan en el backend antes de que el runtime termine.** Timeout de lectura por defecto 60 s; los perfiles permiten hasta 600 s. El runtime solo envía keepalives en streams. El backend reporta fallo y reembolsa mientras el proveedor cobra. | `magic_llm_config.py:24`; `llm_execution_transport.py:328-329` | verificado (el valor de 60 s) |
| BE-21 | Alta | **Una respuesta ya transmitida se descarta si algo falla después.** Un turno fallido se guarda con `content=''`. Un fallo de la llamada de metadatos anula el turno entero. | `conversation_execution.py:189-195`; `route_chat.py:2318-2319`, `2419-2420` | verificado (el guardado vacío) |
| BE-22 | — (fuera) | **Cancelar tras leer es gratis.** Todo fallo o cancelación tras el envío reembolsa el cargo completo. | `llm_execution_admission.py:850-857` | verificado |
| BE-23 | — (fuera) | **Coste fijo por operación,** sin relación con los tokens. La llamada de metadatos reenvía todo el chat. | `llm_execution_admission.py:645` | leído |
| BE-24 | Media | **El orden del prompt anula la caché del proveedor.** Tarjetas disparadas y lorebook, que cambian por turno, se añaden al system prompt antes del historial. | `route_chat.py:489-525` | verificado |
| BE-25 | Media | **Cliente HTTP nuevo y lectura de catálogo en cada turno de chat.** La ruta de voz ya usa cliente caliente y caché. | `route_chat.py:2542`; `conversation_execution.py:199-200`; `llm_execution_transport.py:288-289` | verificado (cliente por llamada) |
| BE-26 | Media | **El WebSocket sigue usando el token del handshake tras caducar.** | `route_chat.py:2657-2661` | sospecha |
| BE-27 | Media | **Las reservas expiradas no se reembolsan** y pueden dejar la sesión en `CHAT_CONVERSATION_BUSY`. No hay barrido. | `llm_execution_admission.py:585-586`; `conversation_turn_store.py:143-144` | leído |
| BE-28 | Media | **Casi sin observabilidad.** El transporte no registra nada y descarta el tipo de excepción de httpx. No se propaga un request id; `source.run_id` se valida y se tira. No se guarda el código de fallo. | `llm_execution_transport.py:82-95`, `328-329`; `llm_completion_metadata.py:14` | leído |
| BE-29 | Baja | **El tope de 16 MiB cuenta bytes del sobre SSE,** no del contenido; una respuesta larga permitida por el presupuesto puede rechazarse. | `llm_execution_transport.py:35`, `367` | sospecha |
| BE-30 | Baja | **Una renovación de lease fallida aborta una generación viva.** | `llm_workflow_execution.py:118-129` | leído |
| BE-31 | Baja | **Salida estructurada de un solo intento,** sin esquema ni reparación, en tarjetas y extracción. | `card_output.py:168-185`; `lorebook_resources.py:637-648` | leído |
| BE-32 | Baja | **Huecos en la taxonomía de errores.** Códigos del runtime colapsan en `LLM_EXECUTION_UPSTREAM_REJECTED` o `FAILED`. Sin reintentos ni ante `ConnectError`. | `text_stream.py:195`; `app_workflow.py:202` | leído |
| BE-33 | Baja | **Almacenamiento cuadrático.** Cada turno congela historial, system prompt y tarjetas en `frozen_payload`, que no caduca. | `llm_execution_admission.py:619-629`; `retention.py:16-20` | leído |
| BE-34 | Baja | **La lista de Codex de la llamada de voz se corta sin aviso** a 6.000 caracteres. | `route_chat.py:435-436` | leído |

## F · Frontend (`magic-worlds`)

| ID | Gravedad | Hallazgo | Evidencia | Estado |
|---|---|---|---|---|
| FE-01 | Alta | **Los streams se cortan a un tiempo total fijo** de 180 s por defecto, sin comentario que nombre el recurso. Una generación larga de novela se aborta con deltas llegando. | `src/infrastructure/api/index.ts:1801`; `useAssistant.ts:48`; `aiCard.types.ts:6` | verificado |
| FE-02 | Media | **El texto transmitido se borra al detener, perder conexión, caducar o fallar.** `unsavedReply` pone `content: ''`. Es deliberado según el comentario del código. | `InteractionCenterPanel.tsx:149-160` | verificado |
| FE-03 | Media | **El watchdog de 300 s no cancela una petición que espera una clave.** El frame sale igualmente cuando llega la clave; la respuesta se genera y se cobra, pero queda oculta. | `useAdventureChatSocket.ts:166-168` | leído |
| FE-04 | Media | **Un fallo de parseo de la vista previa deja al servidor generando.** No se envía `cancel()`. | `InteractionCenterPanel.tsx:654-660` | leído |
| FE-05 | Media | **El parser estricto del contexto de modelos se confunde con "sin conexión".** Rechaza cualquier clave desconocida; el error no es `ApiError`, así que se reintenta y se marca offline. Un `PUT` que ya tuvo éxito se reenvía tres veces y la UI revierte. | `src/infrastructure/api/aiContext.ts:38-42`; `src/shared/ai/modelContext.ts:222`, `250`, `274-276` | verificado |
| FE-06 | Media | **El asistente de novela conserva presupuestos fijos.** Por defecto 200.000 de ventana y 16.384 de salida; los del perfil solo se adoptan si la salida del borrador es menor. | `assistantDraftJournal.ts:80-82`; `NovelAssistantDrawer.tsx:119-128` | verificado (los valores) |
| FE-07 | Baja | **Otros límites de contenido.** `AI_CARD_DESCRIPTION_MAX_CHARS = 4000` sin comentario de recurso; títulos cortados a 255 caracteres sin aviso. | `aiCard.types.ts:5`; `lorebookAssistantAdapter.ts:21` | leído |
| FE-08 | Baja | **Un turno puede nombrar un modelo obsoleto.** Envía el modelo local del chat, incluido uno aún guardándose. | `chatModels.ts:119`; `InteractionCenterPanel.tsx:208-211` | leído |
| FE-09 | Baja | **Enviar durante el backoff no reconecta ya.** El frame en cola caduca a los 30 s mientras el backoff puede llegar a 30 s. | `chatSocket.ts:292-297`, `372` | leído |
| FE-10 | Baja | **Textos de error en inglés fijos en el transporte,** y códigos sin copia en `LLM_RECOVERY_CODES`: `SYSTEM_PROFILE_NOT_CONFIGURED`, `SYSTEM_DEFAULT_REQUIRED`, `FEATURE_SELECTION_DISABLED`, `PROFILE_CREDENTIAL_MODE_INVALID`, `PLATFORM_CREDENTIAL_FORBIDDEN`, `BYOK_EXPECTED_REVISION_REQUIRED`. | `chatSocket.ts:226`, `296`, `316`; `aiContext.ts:211-215`; `llmIntent.ts:15-20` | leído |
| FE-11 | Baja | **Una clave propia de imagen se descarta sin aviso sin HTTPS.** | `chatSocket.ts:310` | leído |
| FE-12 | Baja | **Sin validación de frames ni números de secuencia.** No se pueden detectar huecos ni duplicados. | `chatSocket.ts:174-178` | sospecha |
| FE-13 | Baja | **Sin sincronización del contexto de modelos entre pestañas.** | `modelContext.ts:233` | leído |

**Correcto en el frontend:** las claves viven solo en memoria y no se registran; las estimaciones de tokens nunca se recalculan ni se comparan por igualdad.

## G · Fuera del alcance por uso personal

Todos los proyectos son de un solo propietario y de uso propio. Estos hallazgos se registraron en la primera pasada y no entran en el plan:

- **Seguridad multiusuario del runtime:** nodos de ejecución de código sin control por usuario, `fetch` sin bloqueo de direcciones privadas, identidad tomada del cuerpo, autenticación opcional en completions.
- **Cobro y cuotas de Magic Worlds:** BE-22 (cancelar reembolsa todo) y BE-23 (coste fijo por operación).
- **Regulación de chatbots de compañía.**

Lo único de esa lista con efecto práctico para un solo usuario: un agente guardado (`t1`) tiene una clave de proveedor en texto plano dentro del grafo ([11](11_refactor_de_los_json.md)).

## H · Cobertura de pruebas que falta

| Área | Caso sin prueba |
|---|---|
| `api.magic_llm` | `magic_user` distinto del usuario del token; texto duplicado en reintento; líneas que no son `data:` en streams |
| `magic-llm` | Descarte del turno actual en `get_messages`; eventos de error de Anthropic; `finishReason` de Gemini |
| `magic-agents` | Ciclo largo con timeout grande; topes de concurrencia; nodo que falla sin entregar |
| `magic-worlds-api` | Timeout de lectura frente al del perfil; tope de 16 MiB con salida larga; turno de WebSocket con token caducado; facturación al cancelar; reserva expirada sin reintento |
| Frontend | Watchdog con clave pendiente; fallo de parseo de vista previa; campos añadidos en el contexto de modelos; corte a 180 s con deltas llegando; envío durante backoff |

## I · Limpieza: resumen de los manifiestos

El detalle, con evidencia por elemento, está en los tres manifiestos. Recuento de veredictos:

| Repositorio | Borrar | Deprecar y borrar | Fusionar | Pendiente (no borrar) | Mantener | Documento |
|---|---|---|---|---|---|---|
| `api.magic_llm` | 41 | — | 5 | 2 | 7 | [05](05_limpieza_api_magic_llm.md) |
| `magic-agents` | 14 | 6 | 5 | 5 | 7 | [06](06_limpieza_magic_agents_magic_llm.md) |
| `magic-llm` | 6 | 1 | 4 | 2 | 7 | [06](06_limpieza_magic_agents_magic_llm.md) |
| `magic-worlds-api` | 4 | — | 4 | 8 | 4 | [07](07_limpieza_magic_worlds.md) |
| `magic-worlds` | 2 | — | 5 | 5 | 3 | [07](07_limpieza_magic_worlds.md) |

En `magic-worlds-api`, 504 de 506 módulos son alcanzables y los 26 grafos se cargan. Su fontanería de agente (sección E) está viva: es deuda de arquitectura que desaparece cuando el runtime ofrezca la primitiva, no limpieza.

## Segunda pasada: qué cambió

Todos los hallazgos se releyeron contra el código (los tres repositorios del runtime en su commit del 7-dic; `magic-worlds-api` en el del 9-dic). Ninguno tiene cambios en archivos con seguimiento desde entonces.

- **Retirado:** ML-10.
- **Corregidos en su fila:** MA-02, MA-03, MA-05, MA-12, RT-02, RT-03, RT-19, ML-01, ML-02, BE-13, BE-14.
- **Matices que no cambian la fila:**
  - MA-01: un grafo hijo de `inner` puede tener su propio `loop`.
  - RT-01: hay un quinto ejecutor (`prepare_saved_agent_execution`).
  - RT-04: son 3 serializaciones y 2 lecturas.
  - RT-24: solo se escribe con `persist=True`.
  - RT-25: confirmado, deja de ser sospecha.
  - ML-03: el ejemplo de OpenRouter no aplica al camino normal.
  - ML-05: el stream de Gemini ignora `finishReason` y mezcla el razonamiento con el contenido.
  - BE-01: 753 líneas, no unas 690.
  - BE-06: el historial se recorta en seis sitios.
  - BE-10: faltaban cinco puntos de parcheo; están en [12](12_magic_worlds_prueba_de_integracion.md).
  - BE-27: reenviar el mismo `request_id` recupera y reembolsa.
  - BE-28: el id de ejecución sí viaja como `Idempotency-Key`.
  - FE-07: el corte a 255 ya lleva comentario de columna.
- **El resto, confirmado** en el archivo y línea citados.

## Lo que no se revisó

- `magic-agents`: internos de coordinación, `hook_relay`, `debug/`, recorder, `mcp/`, cuerpos de `NodeMemory`, `NodeFetch` y `python_code_runner`.
- `api.magic_llm`: SQL de `db/*`, cuerpos de administración, catálogo y recursos, herramientas de navegación e imagen, regeneración y ramas.
- `magic-llm`: la mayor parte de los motores de Gemini, Amazon y Cohere.
- `magic-worlds-api`: `voice_orchestration/engine.py` (4.338 líneas), internos de los asistentes de tarjeta, lorebook y novela.
- Frontend: `useNovelAssistant`, `ModelPickerView`, stores de imagen y música, `voiceSocket`.
- `api.auth` y el paquete `magic_auth_client`.
- No se ejecutó nada contra un servidor vivo. La base se leyó después, en solo lectura, para el documento [11](11_refactor_de_los_json.md).
