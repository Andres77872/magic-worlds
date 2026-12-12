# 01 · Arquitectura actual

Cómo funciona hoy la integración LLM, de extremo a extremo. Descripción, no valoración: los problemas están en [02_hallazgos.md](02_hallazgos.md).

## Capas

```
magic-worlds (React SPA)
  └─ HTTP + WebSocket ─▶ magic-worlds-api (FastAPI + MySQL)
        └─ POST /v1/chat/completions {agt, messages, stream} ─▶ api.magic_llm (FastAPI)
              ├─ importa ─▶ magic-agents   (runtime de grafos: nodos + aristas)
              └─ importa ─▶ magic-llm      (abstracción de proveedores + bucle de herramientas)
```

| Repositorio | Ruta | Tamaño aproximado |
|---|---|---|
| Frontend | `/home/andres/WebstormProjects/magic-worlds` | — |
| Backend | `/home/andres/PycharmProjects/magic-worlds-api` | ~23.200 líneas existen solo por la integración de agentes |
| Runtime HTTP | `/home/andres/PycharmProjects/api.magic_llm` | ~60.200 líneas de código, ~87.000 de pruebas |
| Motor de grafos | `/home/andres/PycharmProjects/magic-agents` | 37.062 líneas de código, 52.245 de pruebas |
| Proveedores | `/home/andres/PycharmProjects/magic-llm` | 113 archivos de prueba, 2.041 pruebas sin credenciales |

## Frontend

- **Lectura de modelos.** `src/shared/ai/modelContext.ts` es un store por cuenta leído con `useSyncExternalStore`. Hace una sola lectura, `GET /llm/context`, con `If-None-Match`. La mantiene fresca 30 s y revalida al recuperar foco o conexión.
- **Escrituras.** Una elección se muestra al instante, sale de una en una, y la respuesta del servidor (un documento de contexto completo) reemplaza el store. Lecturas y escrituras reintentan a 1, 2 y 4 s.
- **Modelos de un chat.** `src/shared/ai/chatModels.ts` se llena con `model_choices` que llega con los mensajes. Escribe con `PUT …/llm-selection` y `PUT …/image-selection`.
- **Construcción de la petición.** `LlmSessionProvider`. Los modelos de la app envían solo `{selection}`. Los de clave propia resuelven el perfil, esperan la clave y la adjuntan al enviar. Las claves viven en un `Map` de módulo (`providerKeyVault.ts`).
- **Turno de chat.** `ChatSocket` abre un WebSocket por sesión con el token en el subprotocolo. El cliente envía `chat`, `cancel` y `ping`. Ping cada 25 s; el socket se da por muerto a los 55 s de silencio. Reconexión con backoff de 1 a 30 s. Los deltas se agrupan por frame de animación.
- **Caída a mitad de stream.** El turno falla y `hydrateTurnsFromApi` sondea durante 30 s. Reintentar reenvía con el mismo `request_id`.
- **SSE.** Tarjetas, novela y asistentes usan `authenticatedStream` y `readEventStream`: 45 s de inactividad más un plazo total.

## Backend (`magic-worlds-api`)

- **Transporte.** Todo pasa por `src/services/llm_execution_transport.py`. Envía `{agt, messages, stream, request_credentials?}` con el bearer del usuario, `X-Delegation-API-Key` e `Idempotency-Key = execution_id`.
- **Render de clientes.** Antes de enviar, `_render_clients` convierte los nodos simbólicos `client_binding` en nodos cliente reales. La clave de plataforma viaja como `{{env.X}}`; la clave propia solo en `request_credentials`.
- **Admisión** (`llm_execution_admission.py`). Una transacción:
  - resuelve el perfil en el orden petición → sesión → actividad del usuario → por defecto del usuario → actividad del sistema → por defecto del sistema;
  - comprueba `max_in_flight` y los límites diarios;
  - debita un `credit_cost` fijo por operación;
  - congela el plan y el payload completo en `tb_llm_execution_plan`;
  - escribe un lease de 90 s que un heartbeat renueva cada 30 s.
- **Turno de chat** (`route_chat.py` → `conversation_execution.py`). `prepare_context` arma el system prompt: plantilla, resumen de tarjetas, tarjetas disparadas y lorebook activado. El historial son mensajes completos, los últimos `max_messages - 1`.
- **Grafo del turno** (`adventure_chat.v2.json`, 16 nodos). Tres llamadas al modelo: planificador con herramienta `mw_read_card`, respuesta principal en streaming y llamada de metadatos con `mw_emit_turn_metadata`.
- **Relevo del stream.** El SSE se parsea de forma estricta. Los deltas pasan por `RoleplayJsonStream` y salen como frames `{"type":"delta"}`.
- **Cierre.** El commit final guarda el contenido y el uso reportado por el proveedor. El uso solo se almacena; la facturación no lo usa.
- **Otras funciones.** Tarjetas, novela y asistentes usan el mismo ciclo sobre SSE HTTP. Extracción, escritores de imagen y canción, y pruebas de perfil no usan streaming.

### Grafos (`src/agent_graphs/`)

26 grafos más `builtin_agents.v1.json`, 368 KB. Ninguno se envía como JSON estático: Python los parchea todos.

| Familia | Nodos | Llamadas | Herramientas |
|---|---|---|---|
| `content_generation` (4) | 6 | 1, `json_output` | ninguna |
| `story_writer` v3, `story_inline` v1 | 5–6 | 1 en streaming | ninguna |
| `adventure_chat`, `character_chat`, `character_group_chat` v2 | 16 | 3 | 2 de solo esquema |
| `callbot_chat` v2 | 5 | 1 en streaming | ninguna |
| `app_assistant` v2 | 5 | 1 | inyectadas por turno |
| `card_assistant` (8) | 7–8 | 1 | 2–3 de solo esquema |
| `lorebook_assistant`, `novel_assistant` | 6–8 | 1 | 1–3 de solo esquema |
| `image_prompt_generation`, `theme_song` (2), `speech_moderation` | 5–6 | 1 con `json_schema` | ninguna |
| `lorebook_resource_extraction` | 6 | 1, `json_output` | ninguna |

Ningún grafo usa herramientas ejecutables, MCP, fetch, loop ni conditional.

## Runtime HTTP (`api.magic_llm`)

- **Entrada.** Un solo worker de uvicorn. Ruta con JSON estricto y tope de 32 MiB.
- **Autenticación.** `X-API-Key`, clave de delegación más bearer, o bearer de sesión, validados contra `api.auth`.
- **Grafo inline** (el cuerpo trae `agt`):
  - rechaza nombres `{{env.*}}` reservados y valida las claves por petición;
  - escribe una fila de admisión con el `Idempotency-Key`; una repetición hace replay;
  - quita campos de UI y llama a `build()` y `run_agent` de `magic-agents`.
- **Salida.** Un envoltorio convierte los eventos del runtime en SSE interno. `openai_agent_sse_adapter` emite chunks de OpenAI, un keepalive cada 10 s, un chunk final con uso y `[DONE]`.
- **Modelo directo** (sin `agt`). Solo streaming. Navegación e imágenes siempre activas.
- **Recuento de tokens.** Ninguna ruta montada rechaza antes de llamar al proveedor. Se recorta en `magic-agents` y otra vez en `magic-llm`; decide el 400 del proveedor, que se clasifica como `PROVIDER_CONTEXT_EXCEEDED`.

Además del ejecutor de grafos, el servicio contiene: catálogo de modelos y proveedores con consola de administración, proxy de autenticación, un producto de chat con hilos y ramas, almacén de documentos y RAG sobre Qdrant, herramientas de navegación e imagen, contabilidad de uso y créditos, versionado de agentes y una capa de admisión y auditoría.

## Motor de grafos (`magic-agents`)

- **Construcción.** `build(json, message, history_messages, deps)` convierte el JSON en nodos Python vivos dentro de `AgentFlowModel`. Valida el `data` de cada nodo con un modelo pydantic que rechaza campos desconocidos.
- **Flujo de datos.** Solo por aristas, como valores `(sourceHandle → targetHandle)`. Jinja existe solo en `parser`, `fetch` y `conditional`.
- **Ejecución.** Una tarea asyncio por nodo. Cada nodo dispara una vez, cuando todas sus aristas de entrada entregaron o fueron omitidas. Es un dataflow paralelo de un solo disparo sobre un DAG.
- **Streaming.** Cualquier frame que un nodo emite por su handle de contenido llega al llamador, etiquetado con `source_node`.
- **Herramientas.** No hay nodo de bucle de herramientas. `NodeLLM` recoge herramientas de sus entradas `handle-tool-*`. Si alguna es ejecutable, delega el bucle en `AsyncAgentLoop` de `magic-llm`. Las de solo esquema son una única llamada que emite el tool call para que lo ejecute el cliente.
- **Otros.** Subgrafos con `inner`; bucles con `loop` (ejecutor aparte); rutas con `conditional`; mensajería entre agentes con `coordination`; reintento y reparación con nodos `hook` que ejecutan Python.

### Tipos de nodo

`user_input`, `text`, `constant`, `parser`, `client`, `chat`, `llm`, `end`, `void`, `send_message`, `loop`, `conditional`, `inner`, `python_exec`, `fetch`, `mcp`, `node_tool`, `hook`, `codex`, `memory`, `skills`.

### Tamaño por módulo

| Módulo | Líneas |
|---|---|
| `node_system` | 9.146 |
| `execution` | 5.989 |
| `debug` | 4.908 |
| `hooks` | 4.715 |
| `coordination` | 3.526 |
| `util` | 2.477 |
| `models` | 2.038 |
| `mcp` | 2.010 |
| `agt_flow.py` | 1.087 |

## Proveedores (`magic-llm`)

- Siete motores, con adaptadores compatibles con OpenAI para Groq, OpenRouter, DeepSeek, Together y otros. MiniMax va por la ruta genérica.
- Las llamadas a herramientas funcionan en OpenAI-compatible, Anthropic y Gemini.
- Piezas propias: `AsyncAgentLoop`, `ToolExecutor` (timeouts, paralelismo, cancelación), control de intentos y transporte privado para claves propias.

## Consumidores

Que cada uno esté desplegado hoy no se comprobó; el código que llama sí. Detalle en [05](05_limpieza_api_magic_llm.md) (sección 4) y [06](06_limpieza_magic_agents_magic_llm.md) ("Consumidores y versiones").

### Por HTTP, contra `api.magic_llm`

| Proyecto | Qué llama |
|---|---|
| `magic-worlds-api` | `POST /v1/chat/completions` con grafo inline, `GET /models`, `GET /providers`. Único que envía grafos `agt`. |
| `magic-ui` | `/chat/thread`, `/chat/completions`, `/chat/playground`, `/chat/agents`, `/agents/*`, `/admin/*`, `/runs`, `/resources`, `/auth/*`. Es además el editor de grafos. |
| `portfolio4` | `POST /v1/completions` con `model=agt-…`, sin autenticación |
| `magic-slider` | `/v1/chat/completions`, `/v1/models`, coordinación |
| `DeepResearch` | `POST /rag/source/arxiv` |
| `magic_chat_app` | `/chat/thread`, `/chat/credits`, `/chat/agent/{id}`, `/models`, `/auth/*` |
| `magic-assistant` | `POST /model`, `/user/login`, `/files`, `/providers`. Inactivo desde junio de 2025. |

### Por import, contra `magic-llm`

| Proyecto | Qué usa |
|---|---|
| `api.magic_llm` | `magic-agents` y `magic-llm` completos, incluidos nombres privados |
| `ColWrite-api` | `AsyncAgentLoop`, `ToolExecutor`, `AgentBudget`; tiene su propio `src/agent_engines` (~3.900 líneas) |
| `callbot` | `MagicLLM`, `ModelChat`; bucle de herramientas propio. No declara la dependencia. |
| `magic-reports`, `DeepResearch` | Métodos **síncronos** de `magic-llm` |
| `api_if_game`, `cline-x-cerebras-arxiv-chatbot-back` | Llamadas directas async, sin grafos |

Ningún consumidor fija versión: todos instalan `git@master` o en modo editable.
