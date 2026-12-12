# 04 · Conformidad con el estándar OpenAI

Auditoría de las rutas que `api.magic_llm` presenta como compatibles con OpenAI, hecha el 11-dic-2026.

El criterio es el del dueño del servicio. Cada endpoint compatible sigue el estándar oficial al pie de la letra en petición, respuesta, streaming y errores. Lo propio del servicio solo se admite como extensión explícita y separada, que un cliente OpenAI sin modificar pueda ignorar.

Cómo leer las referencias:

- Las fuentes oficiales se citan con un identificador entre corchetes, por ejemplo `[CC-CREATE]`. La URL de cada identificador está en la sección 2. Todas se leyeron en vivo el 11-dic-2026.
- El código se cita como `archivo:línea`, con tres prefijos:

| Prefijo | Ruta |
|---|---|
| `S:` | `/home/andres/PycharmProjects/api.magic_llm/src/` |
| `C:` | `/home/andres/PycharmProjects/magic-worlds-api/src/` |
| `ML:` | `/home/andres/PycharmProjects/magic-llm/magic_llm/` (paquete editable que usa el servicio) |

- **confirmado** significa leído en el código. **sospecha** significa deducido del código sin ejecutarlo. **sin verificar** significa que no se encontró una fuente primaria viva que lo respalde.

---

## 1. Resumen

**Veredicto general:** ningún endpoint `/v1/*` es hoy conforme de punta a punta. El camino agente de `POST /v1/chat/completions` (grafo `agt` inline o `model: "agt-<id>"`) es el más cercano, pero falla en errores, `finish_reason` y extensiones sin espacio de nombres. El camino directo (modelo del catálogo) está lejos del estándar.

Se registraron 45 desviaciones, 13 extensiones, 11 puntos conformes y 2 sin verificar. Responses y la API de imágenes no están implementadas.

| Severidad | Criterio | N.º |
|---|---|---|
| CRÍTICA | Rompe a un cliente OpenAI sin modificar en el uso normal | 12 |
| ALTA | Cambia el resultado sin avisar, o rompe en un uso común | 6 |
| MEDIA | Se aparta del contrato con impacto limitado | 12 |
| BAJA | Detalle de forma que los SDK toleran | 15 |

**Las cinco desviaciones que más rompen a un cliente estándar:**

1. **Tramas que no son chunks en el camino directo.** `/v1/chat/completions` emite `data: {"type":"tool_call"|"tool_result",…}`, sin `object` ni `choices` (B3). Con el SDK de Python, `chunk.choices` vale `None` y la iteración falla. El problema aparece siempre, porque las herramientas del servidor están activas por defecto (B2).
2. **`stream=false` devuelve 400 en el camino directo** (B1). La llamada más básica del SDK, sin streaming, no funciona.
3. **Function calling roto en el camino directo** (B4, B5):
   - un `tool_choice` distinto de `auto` devuelve 400;
   - las `tools` del cliente no llegan al modelo (sospecha);
   - se descartan del historial los mensajes `tool` y `developer` y los `tool_calls` del asistente.
4. **Errores que parecen éxitos** (B9, C7, C9). Se usa `finish_reason: "error"`, que no está en el enum oficial, a veces sin objeto `error`. Las respuestas sin streaming devuelven HTTP 200 con `finish_reason: "error"`. El SDK termina sin lanzar excepción y con texto truncado.
5. **`embeddings.create()` con parámetros por defecto falla (500, sospecha fuerte)** (G1). El SDK de Python envía `encoding_format: "base64"` cuando no se indica. El modelo de magic-llm espera una lista de floats.

En las mismas condiciones también rompen:

- el audio, que exige `voice`/`model` con la forma `"motor/nombre"` (H1, H4);
- el alias `/v1/completions`, que en realidad atiende chat completions (J1);
- la ausencia de `/v1/models/{id}` (F4);
- el chunk final con `choices: []`, que se envía siempre (B7);
- la pérdida de `temperature: 0` (A4).

**Sospechas de la tarea que no se confirmaron:**

- `id_chat`, `id_message` y `usage_credits` no salen por `/v1/chat/completions`. Se eliminan en el camino directo (`S:util/llm.py:1824-1833`) y el adaptador del agente construye chunks nuevos (`S:routes/completions.py:376-393`). Sí salen por `/v1/chat/thread` (L1).
- Los comentarios `: keepalive` son legales (C13).
- La trama `{"error":{…}}` a mitad de stream coincide con lo que documenta la spec (C8).

**Diseño propuesto, en corto:**

- **Petición:** un solo objeto `magic_llm` (grafo, entradas, credenciales, opciones) y un `model` obligatorio (`inline-agt` o `agt-<id>`). Nada más fuera del estándar.
- **Respuesta y stream:** solo campos estándar, más un único campo `magic_llm` en el objeto raíz del chunk final o de la respuesta. Nunca tramas ajenas en Chat Completions. Los errores siempre con `{"error":{…}}` completo.
- **Eventos de grafo y nodo:** solo en `/v1/responses`, como eventos `magic_llm:*` según las reglas de Open Responses, o en una ruta nativa `/runs/{id}/events`. Los selectores de preview, el hilo y el playground salen de `/v1`.

**Coste en el consumidor:** arreglar el servidor rompe a `magic-worlds-api`. Ese servicio depende de 19 comportamientos no estándar (sección 4). Los que más pesan:

- valida con listas cerradas de claves, que rechazarían campos estándar como `logprobs`, `refusal` o `system_fingerprint`;
- exige `execution`, `source` y `node_id` dentro de `tool_calls`;
- envía `agt` sin `model`.

Los dos lados tienen que cambiar a la vez.

---

## 2. Fuentes oficiales consultadas

**Cómo se leyeron.** Todas se leyeron en vivo el 11-dic-2026, con una herramienta que resume las páginas y limita las citas literales.

- La spec OpenAPI ocupa unos 4,4 MB y se leyó por tramos. Se cita como `[OAS@desplazamiento]`, y lo que no está en esos tramos queda sin verificar.
- `platform.openai.com/docs/*` responde con 301 a `developers.openai.com`, y se siguió la redirección.
- `openai-python` ya no publica `.stats.yml` (404), así que no hay `openapi_spec_url`. Solo existe `.castiron.stats.yml`, que contiene hashes. La spec usada es la de `openai-openapi/main`.

### 2.1 OpenAI: referencia, guías y spec

| ID | URL | Qué se tomó |
|---|---|---|
| CC-CREATE | https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create.md | Campos de la petición, objeto de respuesta, ejemplos |
| CC-SE | https://developers.openai.com/api/reference/resources/chat/subresources/completions/streaming-events.md | Objeto `chat.completion.chunk` |
| CC-REF | https://developers.openai.com/api/reference/resources/chat | Destino del 301 de `platform…/chat/create` |
| OAS | https://raw.githubusercontent.com/openai/openai-openapi/main/openapi.yaml | OpenAPI 3.1.0, `info.version` 2.3.0. Tramos @0, @60000, @1.6M–2.2M, @2.75M, @2.9M, @4.36M |
| OAS-REPO | https://github.com/openai/openai-openapi | Los YAML/JSON son artefactos generados |
| OVERVIEW | https://developers.openai.com/api/reference/overview.md | Autenticación, cabeceras, `X-Client-Request-Id`, compatibilidad hacia atrás |
| ERR | https://developers.openai.com/api/docs/guides/error-codes | Códigos HTTP y `error.type`/`error.code` |
| RL | https://developers.openai.com/api/docs/guides/rate-limits | Cabeceras `x-ratelimit-*` |
| MODELS | https://developers.openai.com/api/reference/resources/models/methods/list.md · …/retrieve.md · …/delete.md | Objeto `model` y lista |
| EMB | https://developers.openai.com/api/reference/resources/embeddings/methods/create.md | Petición y respuesta |
| SPEECH | https://developers.openai.com/api/reference/resources/audio/subresources/speech/methods/create.md | `voice`, `response_format`, `stream_format` |
| TRANS | https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create.md · …/transcriptions/streaming-events.md | Multipart, formatos, eventos |
| IMG | https://developers.openai.com/api/reference/resources/images.md · …/images/generation-streaming-events.md | Generations, edits y variations (retirado) |
| LEGACY | https://developers.openai.com/api/reference/resources/completions/methods/create.md | `prompt`, `text_completion` |
| LEGACY-G | https://developers.openai.com/api/docs/guides/completions | Endpoint legado; sus modelos se apagaron el 28-sep-2026 |
| R-CREATE | https://developers.openai.com/api/reference/resources/responses/methods/create (y `.md`) | Petición y objeto `response` |
| R-SSE | https://developers.openai.com/api/reference/resources/responses/streaming-events.md | Eventos semánticos |
| R-GET / R-CANCEL / R-DEL / R-ITEMS | https://developers.openai.com/api/reference/resources/responses/methods/retrieve.md · …/cancel.md · …/delete.md · …/subresources/input_items/methods/list.md | Recuperar, cancelar, borrar, ítems de entrada |
| CONV | https://developers.openai.com/api/reference/resources/conversations/methods/create.md (y items) | API de conversaciones |
| G-STREAM | https://developers.openai.com/api/docs/guides/streaming-responses | Streaming |
| G-BG | https://developers.openai.com/api/docs/guides/background.md | Modo en segundo plano, `starting_after` |
| G-CONV | https://developers.openai.com/api/docs/guides/conversation-state.md | `previous_response_id`, conversaciones |
| G-FC | https://developers.openai.com/api/docs/guides/function-calling.md | Ciclo de una llamada a función |
| G-SO | https://developers.openai.com/api/docs/guides/structured-outputs.md | `json_schema` / `text.format` |
| G-REASON | https://developers.openai.com/api/docs/guides/reasoning.md | Ítems y tokens de razonamiento |
| G-MIGRATE | https://developers.openai.com/api/docs/guides/migrate-to-responses.md | Diferencias entre Chat Completions y Responses |

### 2.2 SDK oficiales (código fuente en `main`/`master`)

| ID | URL | Qué se tomó |
|---|---|---|
| PY-STREAM | https://raw.githubusercontent.com/openai/openai-python/main/src/openai/_streaming.py | Decodificador SSE, comentarios, `[DONE]`, clave `error` |
| PY-MODELS | https://raw.githubusercontent.com/openai/openai-python/main/src/openai/_models.py | `extra="allow"` y `construct` |
| PY-COMPAT | https://raw.githubusercontent.com/openai/openai-python/main/src/openai/_compat.py | Campo requerido ausente se convierte en `None` |
| PY-BASE | https://raw.githubusercontent.com/openai/openai-python/main/src/openai/_base_client.py | `extra_body`/`extra_headers`, reintentos, idempotencia |
| PY-CLIENT | https://raw.githubusercontent.com/openai/openai-python/main/src/openai/_client.py | Status a excepción; `_idempotency_header` nunca se asigna |
| PY-CHATSTREAM | https://raw.githubusercontent.com/openai/openai-python/main/src/openai/lib/streaming/chat/_completions.py | Acumulador de `.stream()` |
| PY-EMB | https://raw.githubusercontent.com/openai/openai-python/main/src/openai/lib/_parsing/_embeddings.py | `encoding_format` por defecto `base64` |
| PY-README | https://raw.githubusercontent.com/openai/openai-python/main/README.md | Propiedades desconocidas por `model_extra` |
| NODE-STREAM | https://raw.githubusercontent.com/openai/openai-node/master/src/core/streaming.ts | Comentarios, `[DONE]`, `event: error`, clave `error` |
| NODE-CLIENT | https://raw.githubusercontent.com/openai/openai-node/master/src/client.ts | Reintentos, idempotencia desactivada |
| NODE-README | https://raw.githubusercontent.com/openai/openai-node/master/README.md | No valida ni filtra propiedades extra de la respuesta |

### 2.3 Estándares y otros servidores compatibles

| ID | URL | Qué se tomó |
|---|---|---|
| WHATWG | https://html.spec.whatwg.org/multipage/server-sent-events.html | Las líneas que empiezan por `:` se ignoran; campos `event`/`id`/`retry` |
| OR-SPEC | https://www.openresponses.org/specification | Reglas de extensión, streaming y errores |
| OR-COMP | https://www.openresponses.org/compliance | Probador web |
| OR-README | https://raw.githubusercontent.com/openresponses/openresponses/main/README.md | Comando de la suite |
| OR-CLI | https://raw.githubusercontent.com/openresponses/openresponses/main/bin/compliance-test.ts | Opciones de la CLI |
| OR-TESTS | https://raw.githubusercontent.com/openresponses/openresponses/main/src/lib/compliance-tests.ts | Casos de la suite |
| ORT-STREAM / ORT-ERR / ORT-OV | https://openrouter.ai/docs/api-reference/streaming · …/errors · …/overview | Extras de OpenRouter, comentarios, error a mitad de stream |
| VLLM / VLLM-REASON / VLLM-SRC | https://docs.vllm.ai/en/latest/serving/online_serving/openai_compatible_server/ · https://docs.vllm.ai/en/latest/features/reasoning_outputs/ · https://raw.githubusercontent.com/vllm-project/vllm/main/vllm/entrypoints/openai/chat_completion/serving.py | `extra_body`, campo `reasoning`, error seguido de `[DONE]` |
| LITELLM-PSP / LITELLM-HDR / LITELLM-SRC / LITELLM-KA | https://docs.litellm.ai/docs/completion/provider_specific_params · https://docs.litellm.ai/docs/proxy/response_headers · https://raw.githubusercontent.com/BerriAI/litellm/main/litellm/proxy/common_request_processing.py · https://raw.githubusercontent.com/BerriAI/litellm/main/litellm/proxy/common_utils/sse_keepalive.py | Parámetros específicos, cabeceras `x-litellm-*`, trama de error, `: ping` |

URLs que fallaron:

- `openai-python/.stats.yml` (404)
- `…/audio/subresources/speech/streaming-events.md` (404). Los eventos de `speech` se tomaron de OAS@2750000.
- `vllm/…/engine/protocol.py` en `main` (404)

### 2.4 Contrato oficial: lo esencial

**Chat Completions: petición** [CC-CREATE][OAS@1700000]

- `model` y `messages` son obligatorios.
- `temperature` va de 0 a 2 y vale 1 por defecto.
- `n` vale 1 por defecto.
- `max_tokens` está obsoleto en favor de `max_completion_tokens`.
- `response_format` admite `text`, `json_object` y `json_schema{name, schema, strict}`.
- `tool_choice` admite `none`, `auto`, `required` o una herramienta nombrada.
- `parallel_tool_calls` vale `true` por defecto.
- Otros parámetros documentados: `reasoning_effort`, `verbosity`, `modalities`, `audio`, `prediction`, `metadata`, `store`, `service_tier`, `seed`, `logprobs`, `safety_identifier`, `prompt_cache_key` y `web_search_options`.
- Roles: `developer`, `system`, `user`, `assistant`, `tool` y `function` (obsoleto).
- Partes de contenido: `text`, `image_url` (`detail` en auto, low, high u original), `input_audio` y `file`.
- La spec no declara `additionalProperties` para Chat Completions, y ninguna página oficial dice qué hace el servidor con un campo desconocido (sin verificar).

**Respuesta sin streaming** [OAS@1700000]

- Obligatorios: `id`, `object: "chat.completion"`, `created`, `model` y `choices`.
- Cada elemento de `choices` exige `index`, `message`, `finish_reason` y `logprobs`.
- Enum de `finish_reason`: `stop`, `length`, `tool_calls`, `content_filter` y `function_call`.
- `usage` exige `prompt_tokens`, `completion_tokens` y `total_tokens`.
- `prompt_tokens_details` incluye `cached_tokens` y `audio_tokens`, entre otros.
- `completion_tokens_details` incluye `reasoning_tokens`, `audio_tokens`, `accepted_prediction_tokens` y `rejected_prediction_tokens`, entre otros [OAS@1600000].

**Chunk de streaming** [CC-SE][OAS@1700000]

- Obligatorios: `id`, `object: "chat.completion.chunk"`, `created`, `model` y `choices`.
- Todos los chunks comparten `id` y `created`.
- Cada elemento de `choices` exige `delta` e `index`.
- `finish_reason` admite el enum anterior o `null`.
- `delta` no tiene campos obligatorios. Puede llevar `role`, `content`, `refusal`, `tool_calls[{index, id?, type?, function{name?, arguments?}}]` y `function_call`.
- `usage` solo aparece si se pidió `stream_options.include_usage`. En ese caso:
  - todos los chunks lo traen a `null`;
  - se añade un chunk final antes de `data: [DONE]` con `choices: []` y el uso total.
- El campo opcional `obfuscation` se puede desactivar con `include_obfuscation: false`.

**Terminación del stream** [OAS@60000]

- Un stream normal termina con la trama literal `data: [DONE]`, que no lleva `event:`.
- Si algo falla después de empezar, una trama de datos puede traer un objeto JSON con clave `error` en lugar de un chunk.
- Un stream interrumpido puede terminar sin el marcador `[DONE]`.

**Errores** [OAS@1900000][ERR]

- Forma: `{"error":{"message","type","param","code"}}`. Los cuatro campos son obligatorios; `param` y `code` pueden ser `null`.
- Status declarados para `/chat/completions`: 400, 401, 403, 404, 429, 500 y 503 [OAS@60000].
- Correspondencia de los SDK: 400 BadRequest, 401 Authentication, 403 PermissionDenied, 404 NotFound, 409 Conflict, 422 UnprocessableEntity, 429 RateLimit y ≥500 InternalServerError [PY-CLIENT].
- Los SDK reintentan 408, 409, 429 y ≥500, y respetan la cabecera `x-should-retry` [PY-BASE][NODE-CLIENT].

**Cabeceras** [OVERVIEW][RL]

- De petición: `Authorization: Bearer`, `OpenAI-Organization`, `OpenAI-Project` y `X-Client-Request-Id`.
- De respuesta: `x-request-id`, `openai-processing-ms`, `openai-version`, `x-ratelimit-*` y `Retry-After`.
- `Idempotency-Key` no forma parte de la API REST documentada.
- Los dos SDK tienen el mecanismo de idempotencia pero no lo activan [PY-BASE][PY-CLIENT][NODE-CLIENT].

**Tolerancia de los SDK**

- **Campos desconocidos en la respuesta:**
  - Python usa `extra="allow"`: el campo queda accesible como atributo o en `model_extra` [PY-MODELS][PY-README].
  - Node no valida ni filtra [NODE-README].
- **Validación:** Python no valida por defecto (`construct`). Un campo obligatorio ausente se convierte en `None` [PY-COMPAT].
- **Comentarios SSE:** los dos SDK los descartan [PY-STREAM][NODE-STREAM], igual que el estándar [WHATWG].
- **`[DONE]`:** Python lo detecta con `startswith`, Node exige igualdad exacta [PY-STREAM][NODE-STREAM].
- **Clave `error` en una trama de datos:** los dos SDK lanzan `APIError`. Node además lanza ante cualquier `event: error` [PY-STREAM][NODE-STREAM].
- **El acumulador `.stream()` de Python** [PY-CHATSTREAM]:
  - no valida el enum de `finish_reason`;
  - asume índices de `choices` y `tool_calls` contiguos desde 0;
  - tolera un chunk de uso con `choices: []`.
- **Extras en la petición:** Python los envía con `extra_body`, `extra_headers` y `extra_query` [PY-BASE]; Node, con las opciones `body`, `headers` y `query` [NODE-README].

**Embeddings, modelos, audio, legado** [EMB][MODELS][SPEECH][TRANS][LEGACY][LEGACY-G][PY-EMB]

- **Embeddings:**
  - `input` acepta `string`, `string[]`, `int[]` o `int[][]`.
  - `encoding_format` admite `float` o `base64`.
  - Cuando el usuario no indica `encoding_format`, el SDK de Python envía `base64` y decodifica la respuesta.
- **Modelos:** cada modelo es `{id, object:"model", created, owned_by}`, y existe `GET /v1/models/{model}`.
- **Audio:**
  - `speech.voice` es un nombre predefinido (`alloy`…) o `{id}`.
  - La respuesta es audio binario con el content-type de su formato. `stream_format: "sse"` produce eventos `speech.audio.delta` y `speech.audio.done` [OAS@2750000].
  - Las transcripciones usan multipart y modelos como `whisper-1`.
- **Legado:** `/v1/completions` recibe `prompt`, devuelve `object:"text_completion"` con `choices[].text`, y se considera legado.

**Responses** [R-CREATE][R-SSE][G-BG][G-FC][G-MIGRATE]

- Objeto `response` con:
  - `status`: completed, failed, in_progress, cancelled, queued o incomplete;
  - `output[]` con ítems tipados: `message`/`output_text`, `function_call{call_id,…}`, `reasoning`…
- `usage` usa `input_tokens`, `output_tokens` y sus `*_details`.
- Cada evento lleva una línea `event:` igual a su `type` y un `sequence_number` que empieza en 0.
- El stream no termina con `[DONE]` en los ejemplos oficiales.
- Modo en segundo plano: `background:true`, consulta con `GET /v1/responses/{id}`, reanudación con `stream=true&starting_after=N` y cancelación.
- Las herramientas de función son planas: `{type:"function", name, parameters, strict}`.

**Open Responses** [OR-SPEC]

- **Tipos de ítem nuevos:** permitidos, pero deben llevar el prefijo del implementador (ejemplo de la spec: `acme:search_result`). Los clientes deberían estar preparados para tipos que no conocen.
- **Eventos de streaming nuevos:** deben llevar ese prefijo y no pueden cambiar la semántica del stream núcleo. Un cliente que no los entiende debe poder ignorarlos.
- **Campos adicionales en esquemas existentes:** permitidos si son opcionales y no cambian el significado de los estándar. La spec no fija prefijo para campos.
- **Streaming:**
  - `Content-Type: text/event-stream`;
  - el `event` igual al `type`;
  - el servidor no debería usar `id`;
  - siempre hay un evento terminal (`response.completed`, `failed` o `incomplete`);
  - `[DONE]` es opcional y el cliente debe tolerar que falte.
- **Errores:** se emiten como eventos, seguidos de `response.failed`.
- **Prefijos:** no hay regla `x-` ni `implementor:`, solo el slug con dos puntos, como en los ejemplos.

**Otros servidores compatibles**

- **OpenRouter:**
  - Pone sus extras en la raíz (`provider`, `models`, `plugins`, `usage.cost`).
  - Envía comentarios `: OPENROUTER PROCESSING`.
  - Ante un error a mitad de stream, usa `error` en la raíz junto con `finish_reason: "error"`. Es una convención propia, que su documentación presenta como alejada de la de OpenAI en el chunk de uso [ORT-STREAM][ORT-ERR][ORT-OV].
- **vLLM:**
  - Recibe sus parámetros propios por `extra_body`.
  - Emite el razonamiento en `delta.reasoning`, que antes se llamaba `reasoning_content`.
  - Ante un error a mitad de stream envía una trama `error` y después `[DONE]` [VLLM][VLLM-REASON][VLLM-SRC].
- **LiteLLM:**
  - Pasa los parámetros que no son de OpenAI tal cual.
  - Añade cabeceras `x-litellm-*`.
  - Envía `{"error":…}` seguido de `[DONE]`, y `: ping` como keep-alive [LITELLM-PSP][LITELLM-HDR][LITELLM-SRC][LITELLM-KA].

---

## 3. Matriz de desviaciones por endpoint

Veredictos:

- **CONFORME:** coincide con el estándar.
- **DESVIACIÓN (severidad):** se aparta del estándar; la severidad sigue la tabla de la sección 1.
- **EXTENSIÓN:** añadido no estándar. Se indica si un cliente sin modificar la tolera.

### Rutas montadas

Fuente: `S:routes/__init__.py:22-29`, `S:routes/completions.py:1537-1538`.

| Ruta | Destino |
|---|---|
| `/chat/completions`, `/v1/chat/completions` | Handler `create_chat_session` |
| `/completions`, `/v1/completions` | El mismo handler de chat (alias) |
| `/v1/chat/thread`, `/v1/chat/playground` | Rutas propias montadas bajo `/v1` |

### 3.A `POST /v1/chat/completions`: petición (común a los dos caminos)

| ID | Aspecto | Oficial | Actual | Veredicto | Cambio requerido | Impacto en el consumidor |
|---|---|---|---|---|---|---|
| A1 | Alias sin `/v1` | El cliente fija `base_url` | `/chat/completions` atiende igual (`S:routes/__init__.py:22-24`), confirmado | CONFORME | Ninguno | Ninguno |
| A2 | `model` obligatorio | `required: [model, messages]` [OAS@1700000] | Valor por defecto `'@05/cognitivecomputations/dolphin-mixtral-8x7b'` (`S:models/completion.py:111`), confirmado | DESVIACIÓN (MEDIA) | Exigirlo. Si falta, 400 con `param:"model"` | Hoy no envía `model` junto a `agt` (`C:services/llm_execution_transport.py:227`); tendría que enviar `"inline-agt"` |
| A3 | Parámetros estándar aceptados e ignorados | Definidos en [CC-CREATE] | Declarados y nunca leídos: `n`, `logprobs`, `top_logprobs`, `logit_bias`, `seed`, `user`, `stream_options` (`S:models/completion.py:120-136`). Solo se reenvían `top_p`, `temperature`, las penalizaciones, `max_tokens`, `tools`, `tool_choice`, `stop` y `response_format` (`S:util/llm.py:1262-1275`). No declarados, y descartados en silencio por `extra='ignore'` (`S:models/completion.py:102`): `max_completion_tokens`, `reasoning_effort`, `verbosity`, `parallel_tool_calls`, `metadata`, `store`, `service_tier`, `modalities`, `audio`, `prediction`, `safety_identifier`, `prompt_cache_key`, `web_search_options`. Confirmado | DESVIACIÓN (ALTA): con `n=2` llega 1 choice, `max_completion_tokens` no limita nada e `include_usage` no se respeta | Implementar cada uno, o responder 400 `unsupported_parameter` con `param` = nombre del campo. Nunca ignorarlos en silencio | Ninguno: no los envía |
| A4 | Valores 0 descartados | `temperature` 0–2, `top_p` 0–1, penalizaciones −2..2 [CC-CREATE] | `args = {k: v … if value != 0}` (`S:util/llm.py:1272`) borra `temperature: 0`, `top_p: 0` y penalizaciones a 0, y el proveedor aplica su valor por defecto. Confirmado | DESVIACIÓN (ALTA): la salida deja de ser determinista sin avisar | Filtrar por `is None`, no por igualdad con 0 | Ninguno (camino agente) |
| A5 | Roles y partes de contenido | Roles con `function` (obsoleto); partes `input_audio` y `file`; `detail: original` [CC-CREATE] | Rol `function` rechazado (`S:models/completion.py:75`). `ContentItem` solo modela `text` e `image_url` (`S:models/completion.py:39-42`): las partes `file` e `input_audio` validan pero pierden su contenido. `detail: original` se rechaza (`S:models/completion.py:36,54-56`). Confirmado en el modelo; el efecto aguas abajo es sospecha | DESVIACIÓN (MEDIA) | Modelar todas las partes estándar y mapear `file` a los adjuntos actuales | El consumidor no usa partes `file` |
| A6 | Campos propios en la raíz | La raíz pertenece al estándar | `agt`, `request_credentials`, `revision_id`, `workspace_id`, `candidate`, `source_kind`, `magic`, `magic_user`, `extras`, `images`, `files`, `features` (`S:models/completion.py:112-142`), y `node_id` y `files` dentro de cada mensaje (`S:models/completion.py:80-81`). Confirmado | EXTENSIÓN. Tolerada, porque un cliente estándar no la envía, pero sin espacio de nombres: puede chocar con campos futuros de OpenAI | Un único objeto `magic_llm` (sección 5). Los selectores de preview salen de `/v1` | Envía `agt` y `request_credentials` (`C:services/llm_execution_transport.py:227-231`) |
| A7 | Campos totalmente desconocidos | No documentado (sin verificar) | Se ignoran (`S:models/completion.py:102`), confirmado | SIN VERIFICAR | Recomendado: 400 con `param` (detecta errores de escritura) | Ninguno |

### 3.B `POST /v1/chat/completions`: camino directo (`model` del catálogo)

| ID | Aspecto | Oficial | Actual | Veredicto | Cambio requerido | Impacto en el consumidor |
|---|---|---|---|---|---|---|
| B1 | Sin streaming | `stream` vale `false` por defecto y devuelve `chat.completion` [CC-CREATE] | 400 `streaming_required` (`S:routes/completions.py:1437-1445`), confirmado | DESVIACIÓN (CRÍTICA) | Implementar la respuesta sin streaming | Ninguno |
| B2 | Herramientas ejecutadas por el servidor | Solo existen las `tools` que envía el cliente; el servidor no ejecuta nada (Chat Completions solo tiene `web_search_options`) [CC-CREATE] | Búsqueda web, generación y edición de imágenes siempre ensambladas, también para anónimos (`S:routes/completions.py:1459-1469,1502-1512`). El bucle las ejecuta y vuelve a llamar al modelo (`S:util/llm.py:3146-3163`). Confirmado | DESVIACIÓN (CRÍTICA): coste y efectos no pedidos, y origen de B3 | Sin herramientas del servidor en `/v1`, salvo activación explícita en `magic_llm.builtin_tools` | Ninguno |
| B3 | Tramas que no son chunks | Cada trama es un chunk, un objeto `error` o `[DONE]` [OAS@60000] | El hook encola `{"type":"tool_call","content":{…}}` y `{"type":"tool_result",…}` (`S:hooks/sse_buffering_hook.py:88-105,148-161`), y se emiten en el stream (`S:util/llm.py:3280-3282,3297-3299`). Confirmado | DESVIACIÓN (CRÍTICA). En Python, `chunk.choices` vale `None` y `chunk.choices[0]` lanza `TypeError` [PY-MODELS][PY-COMPAT]. En Node, `undefined[0]` | Quitarlas del endpoint. La visibilidad de herramientas va por `/v1/responses` (`magic_llm:*`) o `/runs/{id}/events` | Ninguno (no usa el camino directo) |
| B4 | `tools` y `tool_choice` del cliente | `tool_choice` admite `none`, `auto`, `required` o una herramienta nombrada [CC-CREATE] | Cualquier valor distinto de `auto` devuelve 400 (`S:routes/completions.py:1471-1480`). Las `tools` del cliente solo se usan para detectar colisiones de nombre y no entran en `assembly.tools` (`S:builtin/tools/_assembly.py:250-261`). El bucle pasa `tools=self._tools` (`ML:agent/async_agent_loop.py:954-956`), aunque `get_client` las ponga en los kwargs (`S:util/llm.py:1268-1269`). El rechazo es confirmado; que el modelo nunca vea las tools es sospecha fuerte | DESVIACIÓN (CRÍTICA): el function calling no funciona | Pasar las `tools` del cliente al modelo, devolver sus llamadas sin ejecutarlas y aceptar todo `tool_choice` | Ninguno |
| B5 | Historial | `developer`, `tool` y `assistant.tool_calls` forman parte de `messages` [CC-CREATE] | `system` solo se usa si es el mensaje 0 (`S:util/llm.py:1363-1365`). El bucle solo trata `user`, `assistant` y `system`: se descartan `developer` y `tool`, se pierden los `tool_calls` del asistente y los `system` posteriores se descartan (`S:util/llm.py:1447-1497`). Si el último mensaje es del asistente, 422 con el mensaje "Las message must be user role" (`S:util/llm.py:1367-1368`). Confirmado | DESVIACIÓN (CRÍTICA): se pierden las instrucciones `developer` y no se puede completar el ciclo de una llamada a herramienta | Conservar los mensajes tal cual en el orden recibido | Ninguno |
| B6 | `usage` en cada chunk | `usage` solo con `include_usage`, y `null` salvo en el último [CC-CREATE] | El chunk es el volcado de `ChatCompletionModel`, cuyo `usage` tiene valor por defecto (`ML:model/ModelChatStream.py:74`), y el constructor lo copia (`S:util/llm.py:1847-1849`). Sospecha: depende de que el motor deje `usage=None` en los chunks intermedios | DESVIACIÓN (MEDIA): un cliente que lee el primer `usage` no nulo obtiene ceros | `usage` ausente sin `include_usage`; con él, `null` en todos los chunks salvo el final | Ninguno |
| B7 | Chunk final `choices: []` | Solo con `include_usage` [CC-CREATE] | Siempre se emite, con `usage` y `usage_details` (`S:util/llm.py:3941-3951`, constructor `1841-1844`). `stream_options` no se lee en ningún sitio. Confirmado | DESVIACIÓN (ALTA): el código típico `chunk.choices[0]` lanza `IndexError` | Respetar `include_usage` | Ninguno |
| B8 | Campos extra en el chunk | `delta` sin campo de razonamiento [OAS] | Pasan `delta.reasoning_content`, `delta.reasoning`, `delta.reasoning_details` y `delta.annotations`, y en la raíz `extras` y `system_fingerprint` (`ML:model/ModelChatStream.py:19-27,67-75`; `S:util/llm.py:3307,3348-3354`). Confirmado | EXTENSIÓN. La toleran los SDK [PY-MODELS][NODE-README] y vLLM usa `reasoning` [VLLM-REASON]. Está duplicada y sin espacio de nombres | Razonamiento en un solo sitio y solo con opt-in (sección 5); `extras` fuera | Ninguno |
| B9 | `finish_reason: "error"` sin objeto `error` | El enum no incluye `error`; los fallos van en una trama `error` [OAS@60000][OAS@1700000] | Cuando el proveedor da error HTTP o se agota el presupuesto, se envía un chunk con `finish_reason:"error"` y `delta:{}`, sin `error`, y después `[DONE]` (`S:util/llm.py:3537-3553,3617-3632`; también en `/thread`, `2077-2094`). Confirmado | DESVIACIÓN (CRÍTICA): el SDK termina sin excepción y con texto truncado. El acumulador no valida el enum [PY-CHATSTREAM] | `data: {"error":{message,type,param,code}}` y después `[DONE]`. Nunca `finish_reason:"error"` | Ninguno |
| B10 | Error y `finish_reason:"error"` en el mismo chunk | Igual que B9 | `stream_error_boundary` construye un chunk con `finish_reason:"error"` y una clave `error` (`S:util/llm.py:1861-1876,1893-1900`), confirmado | DESVIACIÓN (MEDIA). El SDK lanza `APIError` porque existe `error` [PY-STREAM], pero un cliente con tipos estrictos ve un valor fuera del enum | Trama `{"error":…}` sola | Ninguno |
| B11 | `created` | El mismo en todos los chunks [CC-SE] | `int(time.time())` en cada chunk (`S:util/llm.py:1838`), confirmado | DESVIACIÓN (BAJA) | Fijarlo una vez por respuesta | Ninguno |
| B12 | `response_format` | Lo decide el proveedor [CC-CREATE] | Se reenvía si viene (`S:util/llm.py:1274-1275`) y pasa por el `mapper` (`1280-1281`). Sospecha: depende del proveedor y de cómo combina magic-llm los kwargs | CONFORME (delegado) | Probarlo (T-CC09) | Ninguno |
| B13 | `model` de la respuesta | El modelo usado [CC-CREATE] | `model_alias` `@N/nombre` (`S:util/llm.py:3351`), igual al `id` de `/v1/models` (`S:db/model.py:64-83`), confirmado | CONFORME | Ninguno | Ninguno |
| B14 | `[DONE]` y `max_tokens` | [OAS@60000][CC-CREATE] | `[DONE]` final (`S:util/llm.py:3952`). `max_tokens` se reenvía, y si falta se usa el máximo del modelo (`S:util/llm.py:1253-1255`). Confirmado | CONFORME | Ninguno | Ninguno |

### 3.C `POST /v1/chat/completions`: camino agente

El camino agente cubre el grafo inline (`agt`) y el agente guardado (`model: "agt-<id>"`).

| ID | Aspecto | Oficial | Actual | Veredicto | Cambio requerido | Impacto en el consumidor |
|---|---|---|---|---|---|---|
| C1 | Sin streaming | [CC-CREATE] | Soportado (`S:routes/completions.py:956-976,1079-1110`), confirmado | CONFORME en lo básico (ver C9 y C16) | — | Lo usa `complete_execution` (`C:services/llm_execution_transport.py:305-337`) |
| C2 | `model` del grafo inline | Respuesta con el modelo usado; la petición lo exige | La respuesta siempre dice `"inline-agt"`, venga lo que venga en la petición (`S:routes/completions.py:883,1073`). `agt-<id>` se devuelve tal cual (`S:routes/completions.py:950,964`) y aparece en `/v1/models` (`S:routes/catalog.py:220-237`). Confirmado | `agt-<id>`: CONFORME. `inline-agt`: DESVIACIÓN (BAJA), porque no repite lo pedido | Exigir `model:"inline-agt"` cuando hay grafo, repetirlo en la respuesta y listarlo en `/v1/models` | Exige `model == "inline-agt"` (`C:services/llm_execution_tools.py:225,356`; `C:services/llm_execution_text.py:38,109`); sigue valiendo si se repite el valor pedido |
| C3 | Parámetros estándar con grafo | Cada parámetro tiene efecto [CC-CREATE] | Solo se leen `messages`, `files`, `extras`, `agt` y `stream` (`S:routes/completions.py:994-1077`). El validador lo declara así (`S:models/completion.py:189-193`). `temperature`, `response_format`, `tools`, `tool_choice`, `stop`, `n`, `max_tokens`… se ignoran. Confirmado | DESVIACIÓN (ALTA): se ignoran sin aviso | 400 `unsupported_parameter`, o un mapeo explícito y documentado al grafo (por ejemplo, `response_format` al nodo de salida) | No los envía; el grafo lleva sus propios ajustes |
| C4 | `source` en la raíz | — | `source` (con `run_id`, `request_id`, `content_hash`, `workspace_id`, `parent_*`; `S:db/interaction.py:21-23`) aparece en el primer chunk (`S:routes/completions.py:657-662`), en el chunk final (`773-774`), en la respuesta sin streaming (`971,1108`) y en los errores (`125`). Confirmado | EXTENSIÓN. La toleran los SDK [PY-MODELS][NODE-README], pero no tiene espacio de nombres y expone datos internos | `x-magic-llm-run-id` como cabecera, y `magic_llm.run` en el chunk final o la respuesta | Lo admite y no lo usa (`C:services/llm_completion_metadata.py:6,14`) |
| C5 | `usage_details` junto a `usage` | Los detalles van dentro de `usage.*_details` [OAS@1600000] | `usage_details` (`schema_version`, `by_model[]`, …) en el chunk final y en la respuesta (`S:routes/completions.py:777-778,891-892,974-975`; estructura en `S:util/usage_extractor.py:331-421`). Confirmado | EXTENSIÓN tolerada, pero repite en un sitio no estándar datos que sí tienen sitio estándar | Rellenar los `usage.*_details` estándar y poner el desglose por modelo en `magic_llm.usage_by_model` | Lo admite y no lo usa (`C:services/llm_completion_metadata.py:13`) |
| C6 | `usage` en el stream | Ver B6 y B7 | Va en el chunk que trae `finish_reason`, con un choice, se haya pedido `include_usage` o no (`S:routes/completions.py:767-779`), confirmado | DESVIACIÓN (MEDIA) | Chunk final con `choices: []` solo cuando se pide `include_usage` | Lee `usage` de cualquier chunk (`C:services/llm_execution_tools.py:361-365`); tendría que pedir `include_usage: true` |
| C7 | `finish_reason:"error"` en el stream | Ver B9 | Tras un evento de error se emite `finish_reason:"error"` (`S:routes/completions.py:675-680`), y el chunk final repite `finish_reason:"error"` (`767-772`). Una excepción da `finish_reason:"error"` sin objeto `error` (`755-762`). Si el error no es público, no sale trama `error` (`672-674`). Confirmado | DESVIACIÓN (CRÍTICA) cuando no hay trama `error`: el cliente ve un final aparentemente correcto. Además hay dos `finish_reason` | Trama `error` completa siempre, después `[DONE]` y ningún chunk más | Rechaza todo `finish_reason` distinto de `stop`/`tool_calls` (`C:services/llm_execution_tools.py:424-428`; `C:services/llm_execution_text.py:134-138`); no le afecta |
| C8 | Trama `{"error":…}` a mitad de stream | Admitida [OAS@60000]; forma de [OAS@1900000] | `{"error":{"code","message","type":"provider_error"}}`, solo para los códigos públicos (`S:routes/completions.py:670-674`; `S:util/request_credentials.py:38-42`). Confirmado | DESVIACIÓN (BAJA): forma admitida, pero le falta `param` y `type` no es de las familias habituales | Añadir `param:null` y usar `type` de las familias estándar (`rate_limit_error`, `invalid_request_error`, `server_error`…) manteniendo `code` | Lee solo `error.code` (`C:services/llm_execution_transport.py:260-264`); sin cambios |
| C9 | Errores sin streaming | Un error es un status HTTP con `ErrorResponse` [OAS@60000] | Un fallo de ejecución con código no público devuelve HTTP 200 con `finish_reason:"error"` (`S:routes/completions.py:837-842,858-861,1099-1110`). Con `agt-<id>` corta y devuelve 200 igual (`800-802,956-976`). Confirmado | DESVIACIÓN (CRÍTICA): parece un éxito con contenido parcial | 5xx/4xx con `ErrorResponse` | Hoy lo rechaza como `RESULT_INVALID` (`C:services/llm_execution_text.py:43`; `C:services/llm_execution_tools.py:229`); pasaría a ser un error HTTP con código |
| C10 | Campos extra en `tool_calls` | Fragmento de tool call: `index`, `id`, `type`, `function{name, arguments}` [OAS@1600000] | Se añaden `execution`, `source` y `node_id` (`S:routes/completions.py:79,440-446,482,515`) y `execution:'client'`, `source:'schema_only'` en cada fragmento (`738`). Confirmado | EXTENSIÓN dentro de un objeto estándar. Los SDK la toleran (`extra=allow`); el acumulador solo exige `type=="function"` [PY-CHATSTREAM] | Quitarlos. Si hace falta el nodo, `magic_llm.tool_calls[{id,node_id}]` en el chunk final | Los exige (`C:services/llm_execution_tools.py:43,127-131,288-297,391-393`) |
| C11 | Llamadas internas del grafo como `tool_calls` | `tool_calls` son llamadas que el cliente tiene que resolver [CC-CREATE][G-FC] | Las llamadas a schema tools de nodos LLM intermedios, que consume el propio grafo, se exponen al cliente (`S:routes/completions.py:704-747`). Confirmado | DESVIACIÓN (ALTA): un cliente estándar las ejecutaría y contestaría con mensajes `role: tool` | Exponer solo las llamadas del nodo de salida que esperan al cliente; el resto, como eventos de extensión | Las descarta a mano (`_GRAPH_CONSUMED_TOOLS`, `C:services/llm_execution_tools.py:44-50,152-173,237-285`); ese código se borraría |
| C12 | Razonamiento | `reasoning_effort` en la petición; `reasoning_tokens` en `usage` [CC-CREATE] | El adaptador solo emite `content` y `tool_calls` (`S:routes/completions.py:748-754`), confirmado | DESVIACIÓN (BAJA): pérdida de datos | Tokens de razonamiento en `usage.completion_tokens_details`; el texto, en `/v1/responses` | Ninguno |
| C13 | `: keepalive` | Las líneas que empiezan por `:` se ignoran [WHATWG]; los SDK también [PY-STREAM][NODE-STREAM]; OpenRouter y LiteLLM lo hacen [ORT-STREAM][LITELLM-KA] | Cada 10 s (`S:routes/completions.py:82,651-653`), confirmado | CONFORME | — | Los ignora (`C:services/execution_sse.py:59-60`) |
| C14 | `[DONE]` | [OAS@60000] | `S:routes/completions.py:765,782`, confirmado | CONFORME | — | Lo exige (`C:services/llm_execution_tools.py:347-351,429-430`) |
| C15 | Repetición con `Idempotency-Key` | No hay idempotencia en la API REST documentada; los SDK no la envían [PY-BASE][PY-CLIENT][NODE-CLIENT] | La misma clave con la misma huella se repite (`S:services/interaction_admission.py:30,38-42`). Con streaming, la repetición son dos chunks vacíos con `source`, `replayed` y `status`, y `usage` guardado que puede no ser `CompletionUsage` (`115-127`). Sin streaming y sin resultado guardado, devuelve el registro de admisión con 200/202 (`133-136`). Confirmado | DESVIACIÓN (MEDIA): la extensión es legítima, pero la repetición no es un `chat.completion` válido o pierde el contenido | Guardar y repetir la respuesta estándar completa. Si la clave se reutiliza con otro cuerpo, 409 con `x-should-retry: false`, o 422 | Envía `Idempotency-Key` (`C:services/llm_execution_transport.py:94`). Un stream repetido llega vacío y `generated_text` falla (`C:services/llm_execution_text.py:26-29`) |
| C16 | `choices[].logprobs` sin streaming | Obligatorio en el choice [OAS@1700000] | Ausente (`S:routes/completions.py:884-888,965-969`), confirmado | DESVIACIÓN (BAJA): el SDK lo tolera | Añadir `logprobs: null` | Rompe la igualdad exacta `{index,message,finish_reason}` (`C:services/llm_execution_tools.py:227`) |
| C17 | Mensajes `tool` y validación del ciclo | [CC-CREATE] | Se validan los ids y se pasan al grafo (`S:routes/completions.py:219-305,336-341`), confirmado | CONFORME | — | — |
| C18 | Límite de contenido de `tool` | Sin límite documentado | 65 536 caracteres; si se supera, 400 `tool_result_too_large` (`S:routes/completions.py:81,270-278`), confirmado | DESVIACIÓN (BAJA): límite propio, sin un recurso nombrado que lo justifique | Justificarlo en un comentario o eliminarlo | — |

### 3.D Errores y códigos HTTP (todas las rutas)

| ID | Aspecto | Oficial | Actual | Veredicto | Cambio requerido | Impacto en el consumidor |
|---|---|---|---|---|---|---|
| D1 | Forma de `ErrorResponse` | `{"error":{message,type,param,code}}` [OAS@1900000] | `_openai_error_response` (`S:routes/completions.py:91-127`) y el manejador global de `HTTPException` (`S:main.py:328-349`), confirmado | CONFORME (`source` es la extensión de C4) | — | — |
| D2 | Cuerpo inválido | 400 [OAS@60000] | 400 con `type:"validation_error"` y sin `param` (`S:main.py:436-445`), confirmado | DESVIACIÓN (BAJA) | `type:"invalid_request_error"` y `param` con la ruta del campo | — |
| D3 | JSON inválido o claves duplicadas | 400 | 422 (`S:routes/strict_json.py:21,35,70-71`), confirmado | DESVIACIÓN (BAJA): el SDK lanza `UnprocessableEntityError` en lugar de `BadRequestError` | 400 | — |
| D4 | Fallo de base de datos | `ErrorResponse` | 503 `{"detail":"Database temporarily unavailable"}` (`S:main.py:448-467`), confirmado | DESVIACIÓN (MEDIA) | `ErrorResponse` con `type:"service_unavailable_error"` | El consumidor lo trata como `UPSTREAM_FAILED` |
| D5 | Ruta inexistente / 405 | `ErrorResponse` | El manejador solo cubre `fastapi.HTTPException` (`S:main.py:14,328`). Los 404/405 de Starlette salen como `{"detail":"Not Found"}`. Sospecha | DESVIACIÓN (BAJA) | Manejador para `starlette.exceptions.HTTPException` | — |
| D6 | Excepción no controlada | `ErrorResponse` con 500 | No hay manejador genérico (`S:main.py:328-473`), así que sale un 500 en texto plano. Sospecha | DESVIACIÓN (BAJA) | Manejador genérico con `server_error` | — |
| D7 | Valores de `type` | Cadena libre; los ejemplos usan `invalid_request_error`, `rate_limit_error` y `service_unavailable_error` [OAS@4357719][ERR]. El tipo para modelo inexistente está sin verificar | `not_found`, `permission_error`, `provider_error` (`S:routes/completions.py:104-112,135`; `S:util/request_credentials.py:41`), confirmado | DESVIACIÓN (BAJA) | Familias estándar en `type`; la especificidad, en `code` | Lee `code`, no `type` |
| D8 | 409 en errores que no son transitorios | Los SDK reintentan 409 [PY-BASE][NODE-CLIENT] | `BYOK_CREDENTIAL_REQUIRED` → 409 (`S:util/request_credentials.py:26`), `admission_intent_conflict` → 409 (`S:db/interaction.py:160,204`), confirmado | DESVIACIÓN (BAJA): reintentos inútiles | 400/422, o 409 con `x-should-retry: false` | Lo correlaciona por código (`C:services/llm_execution_transport.py:247`); sin cambios |
| D9 | 413, 502 y 504 propios | La spec de chat declara 400/401/403/404/429/500/503 [OAS@60000]; no hay más información | `S:util/request_credentials.py:25-36` | SIN VERIFICAR | — | Los usa (`C:services/llm_execution_transport.py:245-258`) |
| U1 | `usage` sin `*_details` | `prompt_tokens_details`/`completion_tokens_details` [OAS@1600000] | `build_openai_usage` deja exactamente tres claves (`S:util/usage_extractor.py:211-249`): se pierden `cached_tokens` y `reasoning_tokens` en todos los caminos. Confirmado | DESVIACIÓN (MEDIA) | Rellenar los detalles estándar | Acepta solo los tres contadores al guardar (`C:services/llm_completion_metadata.py:38-50`); tendría que ignorar los detalles o guardarlos aparte |

### 3.E Cabeceras

| ID | Aspecto | Oficial | Actual | Veredicto | Cambio requerido | Impacto en el consumidor |
|---|---|---|---|---|---|---|
| E1 | Autenticación | `Authorization: Bearer` [OVERVIEW] | Bearer, y además `X-API-Key`, `X-Access-Token` y `token` (`S:routes/dependencies/completion_auth.py:99-122`), confirmado | Bearer CONFORME; las demás, EXTENSIÓN tolerada | Mantener Bearer como única vía en `/v1` | Usa Bearer |
| E2 | `X-Delegation-API-Key` | — | `S:routes/dependencies/completion_auth.py:105-107`, confirmado | EXTENSIÓN tolerada: se envía con `default_headers` | Mantener (es metadato de transporte) | `C:services/llm_execution_transport.py:91-92` |
| E3 | `Idempotency-Key` | No documentada; los SDK no la envían [PY-CLIENT][NODE-CLIENT] | `S:services/interaction_admission.py:30`, confirmado | EXTENSIÓN tolerada (ver C15) | Mantener; corregir la repetición | `C:services/llm_execution_transport.py:94` |
| E4 | Id de petición | Petición: `X-Client-Request-Id`; respuesta: `x-request-id` [OVERVIEW] | Lee `x-request-id` de la petición (`S:services/interaction_admission.py:31`) y no devuelve `x-request-id` ni `openai-processing-ms`. Confirmado | DESVIACIÓN (BAJA) | Aceptar `X-Client-Request-Id` y devolver `x-request-id` | — |
| E5 | `X-Agent-Parent-Interaction` | — | `S:services/interaction_admission.py:33`, confirmado | EXTENSIÓN tolerada | Renombrar a `X-Magic-LLM-Parent-Interaction` | — |
| E6 | `X-BYOK-Transport-Version` (respuesta) | — | `S:routes/completions.py:1389`; `S:util/request_credentials.py:10`, confirmado | EXTENSIÓN tolerada | Renombrar a `X-Magic-LLM-BYOK-Transport-Version` | Lo exige (`C:services/llm_execution_transport.py:284`) |

### 3.F `GET /v1/models`

| ID | Aspecto | Oficial | Actual | Veredicto | Cambio requerido | Impacto en el consumidor |
|---|---|---|---|---|---|---|
| F1 | Lista: campos obligatorios | `{object:"list", data:[{id, object:"model", created, owned_by}]}` [MODELS] | `S:routes/catalog.py:203-239,278-307`, confirmado | CONFORME | — | — |
| F2 | Campos extra en cada modelo | — | `max_context`, `max_completion`, `price_*`, `provider_url`, `status`, `capabilities`, `model_type`, `agent_title`…; consulta `?status=` (`S:routes/catalog.py:208-236,270-273`). Confirmado | EXTENSIÓN tolerada, sin espacio de nombres | En `/v1/models`, extras bajo `magic_llm`; el catálogo nativo completo, en `/models` | Lee los extras desde `/models` (`C:services/llm_execution_transport.py:33,411`; `C:services/magic_llm_catalog.py:201-231`) |
| F3 | `created` | Timestamp Unix | Siempre 0 (`S:routes/catalog.py:207,225`), confirmado | DESVIACIÓN (BAJA) | Fecha real de alta | — |
| F4 | `GET /v1/models/{model}` | Existe [MODELS] | Solo existe `/models/{model_id:path}` (`S:routes/catalog.py:310`) y responde con otra forma (incluye `image` fijo, `347`). Confirmado | DESVIACIÓN (ALTA): `client.models.retrieve()` devuelve 404 con `base_url=…/v1` | Añadir la ruta con el objeto estándar | — |

### 3.G `POST /v1/embeddings`

| ID | Aspecto | Oficial | Actual | Veredicto | Cambio requerido | Impacto en el consumidor |
|---|---|---|---|---|---|---|
| G1 | `encoding_format` por defecto del SDK | Python envía `base64` si el usuario no lo fija, y decodifica [PY-EMB]; en `base64`, `embedding` es una cadena [EMB] | Se reenvía `encoding_format` al proveedor (`S:routes/embeddings.py:59-62`). magic-llm valida `embedding: List[float]` (`ML:model/ModelEmbeddingResponse.py:14-18`; `ML:engine/openai_adapters/base_provider.py:246-262`), así que falla la validación y no hay manejador (D6). Sospecha fuerte, sin ejecutar | DESVIACIÓN (CRÍTICA): `client.embeddings.create(model, input)` falla | Admitir `base64`, ya sea pasando la cadena tal cual o codificando localmente | No usa embeddings |
| G2 | Formas de `input` | `string`, `string[]`, `int[]`, `int[][]` [EMB] | `Union[str, List[Union[str, List[int]]]]` (`S:models/embeddings.py:7`): `int[]` se rechaza. Confirmado | DESVIACIÓN (BAJA) | Aceptar las cuatro formas | — |
| G3 | Id de modelo | Un id de `/v1/models` | `model` se pasa sin traducir al motor OpenAI con la clave de la plataforma (`S:routes/embeddings.py:53-57`). Un id `@N/…` del catálogo no lo entendería. Sospecha | DESVIACIÓN (MEDIA) | Resolver el modelo por catálogo, como en chat | — |
| G4 | Respuesta | `{object:"list", data[{object,embedding,index}], model, usage{prompt_tokens,total_tokens}}` [EMB] | Volcado de `ModelEmbeddingResponse` con `usage` filtrado por `exclude_unset` (`S:routes/embeddings.py:18-33`). Confirmado; las claves de `usage` son sospecha | CONFORME | Probarlo (T-E01) | — |

### 3.H `/v1/audio/*`

| ID | Aspecto | Oficial | Actual | Veredicto | Cambio requerido | Impacto en el consumidor |
|---|---|---|---|---|---|---|
| H1 | `speech.voice` | Nombre predefinido (`alloy`…) o `{id}` [SPEECH] | Se exige `"motor/voz"` (`S:routes/audio.py:88-90`): `alloy` se toma como motor y falla, en `get_provider_access` o con 404 (`103,213-214`). Confirmado | DESVIACIÓN (CRÍTICA) | Aceptar voces estándar y mapearlas a un motor por defecto; `motor/voz` queda como extensión | No usa este endpoint |
| H2 | Content-Type del audio | El que corresponde a `response_format` [SPEECH][OAS@0] | Siempre `audio/mpeg`, y nombre `.mp3` o `.wav` fijo por motor (`S:routes/audio.py:136-142,159-165,182-188,206-212`), confirmado | DESVIACIÓN (MEDIA) | Content-Type según el formato | — |
| H3 | `stream_format` e `instructions` | `sse` produce eventos `speech.audio.delta` y `speech.audio.done` [OAS@2750000] | Se ignoran (`S:routes/audio.py:150-156`), confirmado | DESVIACIÓN (MEDIA) | Implementarlos o responder 400 | — |
| H4 | `transcriptions.model` | `whisper-1`… [TRANS] | Se exige `"motor/modelo"` (`S:routes/audio.py:235-238,258,281-282`), confirmado | DESVIACIÓN (CRÍTICA) | Aceptar ids estándar | — |
| H5 | Parámetros de transcripción | `timestamp_granularities`, `include`, `stream`, `chunking_strategy`, formatos [TRANS] | Solo `file`, `model`, `language`, `prompt`, `response_format` y `temperature` (`S:routes/audio.py:219-225`). Respuesta tal como la da magic-llm (`264`). Confirmado; la forma de la respuesta es sospecha | DESVIACIÓN (MEDIA) | Completar los campos | — |
| H6 | `/v1/audio/models` y `/v1/audio/voices` | No existen en OpenAI | `S:routes/audio.py:20,72-79`, con forma `{"models":[…]}`. Confirmado | EXTENSIÓN de ruta dentro de `/v1` | Sacarlas de `/v1` | — |

### 3.I Imágenes, 3.J legado, 3.K Responses, 3.L rutas propias bajo `/v1`

| ID | Aspecto | Oficial | Actual | Veredicto | Cambio requerido | Impacto en el consumidor |
|---|---|---|---|---|---|---|
| I1 | `/v1/images/generations` y `/edits` | [IMG] | No existen. Solo hay `GET /images/{ref}`, fuera de `/v1` (`S:routes/images.py:59`). La generación de imágenes solo existe como herramienta interna (B2). Confirmado | NO IMPLEMENTADO (no es desviación mientras no se anuncie) | No anunciarlo como compatible | — |
| J1 | `/v1/completions` | `prompt` → `text_completion`; endpoint legado [LEGACY][LEGACY-G] | Alias del handler de chat (`S:routes/completions.py:1537-1538`). Sin `messages` responde 400 `validation_error` (`S:main.py:436-445`); con `messages` devuelve `chat.completion`. Confirmado | DESVIACIÓN (CRÍTICA) para cualquier cliente de legado | Quitar el alias (404 con `ErrorResponse`) o implementar el contrato legado | — |
| K1 | `/v1/responses` | [R-CREATE] | No existe (grep), confirmado | NO IMPLEMENTADO | Ver sección 6 | — |
| L1 | `/v1/chat/thread` y `/v1/chat/playground` | No son rutas de OpenAI | Se montan con el prefijo `/v1/chat` (`S:routes/__init__.py:25-27`; `S:routes/completions.py:1541,1886`). `/thread` emite `id_chat`, `id_message`, `usage_credits` y `remaining_credits` (`S:util/llm.py:2018-2030,3333-3346,3929-3939`). Confirmado | EXTENSIÓN de ruta dentro del espacio `/v1` | Montarlas solo en `/chat/*` | El consumidor no las usa por `/v1` |

---

## 4. Dependencias no estándar del consumidor (`magic-worlds-api`)

Al corregir el servidor, cada una de estas dependencias obliga a cambiar el consumidor en el mismo despliegue.

| ID | Dependencia | Dónde | Qué cambia al corregir el servidor |
|---|---|---|---|
| ND1 | Envía `{agt, messages, stream}`, sin `model` | `C:services/llm_execution_transport.py:216,227` | Enviar `model:"inline-agt"` y `magic_llm.graph` |
| ND2 | `request_credentials {version, api_key}` en la raíz | `C:services/llm_execution_transport.py:228-231` | Pasa a `magic_llm.credentials` |
| ND3 | Cabeceras `X-Delegation-API-Key` e `Idempotency-Key` | `C:services/llm_execution_transport.py:91-94` | Se mantienen. La repetición pasará a devolver el contenido original (hoy un stream repetido llega vacío y falla en `C:services/llm_execution_text.py:26-29`) |
| ND4 | Exige `x-byok-transport-version` igual a `'1'` o `'2'` | `C:services/llm_execution_transport.py:284` | Cabecera renombrada (E6) |
| ND5 | Lee `error.code` con códigos propios, en cuerpos HTTP y en tramas SSE | `C:services/llm_execution_transport.py:245-264,266-283`; `C:services/llm_execution_tools.py:353`; `C:services/llm_execution_text.py:107` | Compatible si los códigos siguen en `code`. Cambiará `type`, que no lee |
| ND6 | Solo acepta `finish_reason` `stop` o `tool_calls`; cualquier otro valor da `STREAM_INCOMPLETE` | `C:services/llm_execution_tools.py:229,424-428`; `C:services/llm_execution_text.py:43,134-138` | `error` deja de llegar; el error llega como trama `error`, que ya trata (ND5) |
| ND7 | Exige `model == "inline-agt"` en cada chunk y en la respuesta | `C:services/llm_execution_tools.py:225,356`; `C:services/llm_execution_text.py:38,109` | Sigue valiendo si el servidor repite el `model` pedido |
| ND8 | Lista cerrada de claves raíz `{id,object,created,model,choices,usage,usage_details,source}` | `C:services/llm_completion_metadata.py:6`; aplicada en `C:services/llm_execution_tools.py:224,355` y `C:services/llm_execution_text.py:35` | Rompería con campos estándar opcionales (`system_fingerprint`, `service_tier`, `obfuscation`) y con `magic_llm`. Pasar a "requeridos conocidos + tolerar el resto", o añadir `magic_llm` y los opcionales estándar, y quitar `source` y `usage_details` |
| ND9 | Conjuntos exactos de claves en choice, message y delta | Choice ⊆ `{index,delta,finish_reason}` (`C:services/llm_execution_tools.py:366-369`). Choice exactamente `{index,message,finish_reason}` (`227`). Message exactamente `{role,content,tool_calls}` (`177`). Message ⊆ `{role,content,tool_calls,function_call}` (`C:services/llm_execution_text.py:47`). Delta ⊆ `{role,content,tool_calls}` (`C:services/llm_execution_tools.py:372`) | Rompe en cuanto el servidor añade `logprobs` (C16, obligatorio en la spec), `refusal` o `annotations`. Relajar |
| ND10 | Exige `execution=='client'`, `source=='schema_only'` y acepta `node_id` en `tool_calls` | `C:services/llm_execution_tools.py:43,127-139,165-171,283,288-297,391-393` | Esos campos desaparecen (C10); aceptar `tool_calls` estándar puros |
| ND11 | Descarta llamadas internas del grafo (`_GRAPH_CONSUMED_TOOLS`) | `C:services/llm_execution_tools.py:44-50,152-173,237-285,395-398` | El servidor deja de exponerlas (C11); este código se borra |
| ND12 | `[DONE]` obligatorio después de un `finish_reason` | `C:services/llm_execution_tools.py:347-351,429-430`; `C:services/llm_execution_text.py:98-101,139-140` | Estándar; se mantiene |
| ND13 | Trata el chunk `choices == []` con `usage` | `C:services/llm_execution_tools.py:364-365`; `C:services/llm_execution_text.py:114-115` | Estándar, pero hoy el camino agente no lo emite. Tendrá que enviar `stream_options.include_usage: true` para recibir el uso |
| ND14 | Solo guarda tres contadores; valida `usage_details` como dict y no lo usa | `C:services/llm_completion_metadata.py:13,18-50` | Los detalles estándar se ignoran o se guardan aparte; el desglose por modelo, desde `magic_llm.usage_by_model` |
| ND15 | Valida `source` y no lo usa | `C:services/llm_completion_metadata.py:14` | El run id, desde `x-magic-llm-run-id` o `magic_llm.run` |
| ND16 | Su parser SSE solo acepta `data` y `event`; `id:`, `retry:` u otros campos son error | `C:services/execution_sse.py:65-73` | El estándar define `id` y `retry` y manda ignorar los demás campos [WHATWG]. Relajarlo antes de consumir `/v1/responses` o reanudar streams |
| ND17 | Catálogo por `GET /models?status=…` (sin `/v1`) y `/providers`; lee `max_context`, `max_completion`, `status`, `model_type`, `capabilities`, `vendor_name` y `owned_by=='agent'` | `C:services/llm_execution_transport.py:33-34,411-412`; `C:services/magic_llm_catalog.py:201-231` | Mantener `/models` como catálogo nativo fuera de `/v1`, o leer `magic_llm.*` |
| ND18 | Content-Type exactamente `text/event-stream` | `C:services/llm_execution_transport.py:362-363` | Estándar; se mantiene |
| ND19 | Nodos `client` del grafo renderizados (`engine`, `model`, `api_info` con `{{env.NAME}}` o `credential_binding`) | `C:services/llm_execution_transport.py:146-207` | Es el contenido de `magic_llm.graph`; la forma no cambia |

---

## 5. Diseño de extensiones propuesto

### 5.1 Principios

1. **Superficie estándar exacta.** En `/v1/chat/completions`, `/v1/models`, `/v1/embeddings`, `/v1/audio/*` y, cuando exista, `/v1/responses`:
   - toda clave estándar tiene el tipo y el significado oficiales;
   - un parámetro estándar que no se soporta da 400 `unsupported_parameter` con `param`, y no se ignora (A3, C3);
   - una clave desconocida da 400 (recomendado; el comportamiento oficial está sin verificar).
2. **Un solo objeto de extensión en la petición:** `magic_llm`. El nombre no choca con el booleano heredado `magic` (`S:models/completion.py:137`), que se elimina. Desde los SDK se envía con `extra_body={"magic_llm": {...}}` [PY-BASE].
3. **Un solo campo de extensión en la respuesta:** `magic_llm`, en el objeto raíz. Nunca dentro de `choices`, `message`, `delta` ni `tool_calls`. Los SDK lo toleran [PY-MODELS][NODE-README], y Open Responses permite campos opcionales que no cambian el significado de los estándar [OR-SPEC].
4. **En Chat Completions, solo chunks, `{"error":…}`, `[DONE]` y comentarios.**
   - Nada de `event:` propios: Python no mira la línea `event:` fuera de los hilos y parsearía los datos como un chunk [PY-STREAM], y Node lanza con `event: error` [NODE-STREAM].
   - Los eventos de grafo, nodo y herramienta del servidor van a `/v1/responses`, como `magic_llm:*` [OR-SPEC], o a `/runs/{id}/events` (nativo).
5. **Errores:** siempre `ErrorResponse` completo.
   - Antes del stream, con su status HTTP.
   - Durante el stream, como `data: {"error":{…}}` seguido de `[DONE]`, igual que vLLM y LiteLLM [VLLM-SRC][LITELLM-SRC].
   - Nunca `finish_reason:"error"`.
   - `type` usa las familias estándar y `code` conserva los códigos propios (`PROVIDER_RATE_LIMITED`…).
6. **Uso:** `usage` estándar completo, con `*_details`. El desglose por proveedor y modelo va en `magic_llm.usage_by_model`.
7. **Ids de modelo:** `model` obligatorio. Se reservan `inline-agt` (grafo inline) y `agt-<id>` (agente guardado), los dos visibles en `/v1/models`. La respuesta repite el `model` pedido.
8. **Lo que no es OpenAI sale de `/v1`.** Ver 5.5.

### 5.2 Petición

```json
{
  "model": "inline-agt",
  "messages": [{"role": "user", "content": "¿Qué tiempo hace en Lima?"}],
  "stream": true,
  "stream_options": {"include_usage": true},
  "magic_llm": {
    "graph": {"nodes": [], "edges": []},
    "inputs": {},
    "credentials": {"version": 1, "api_key": "…"},
    "builtin_tools": ["browsing"],
    "reasoning": "none"
  }
}
```

| Extra actual | Destino | Motivo |
|---|---|---|
| `agt` | `magic_llm.graph`, con `model:"inline-agt"` | Un solo espacio de nombres |
| `model:"agt-<id>"` | Se queda en `model` | Es un id de modelo legítimo, listado en `/v1/models` |
| `extras` | `magic_llm.inputs` | — |
| `request_credentials` | `magic_llm.credentials` | Ver nota sobre credenciales |
| `features` | `magic_llm.builtin_tools` (activación explícita, solo en el camino directo) | B2 |
| `files` (raíz y mensajes), `images` | Partes estándar `file` / `image_url` en `messages`. `magic_llm.attachments` solo para lo que no tenga forma estándar | A5 |
| `revision_id`, `workspace_id`, `candidate`, `source_kind` | Fuera de `/v1`: `/chat/playground` (ya existe, `S:routes/completions.py:1886`) o `POST /runs` | Son previews del dueño, no inferencia |
| `magic_user` | Eliminar | La identidad sale solo de la autenticación (ver sección 8) |
| `magic` (booleano) | Eliminar | No se usa |
| `node_id` en mensajes | `magic_llm.message_meta[{index,node_id}]`, si de verdad hace falta | Fuera del objeto estándar |

**Por qué las credenciales van en el cuerpo y no en una cabecera:**

- el servidor ya las limpia antes de validar (`S:routes/strict_json.py:61-67`);
- las excluye de la huella y la admisión (`S:models/completion.py:113`);
- las cabeceras se registran y se propagan con más frecuencia en proxies y APM.

La alternativa sería una cabecera `X-Magic-LLM-Provider-Key`.

### 5.3 Respuesta y stream

**Sin streaming:** `chat.completion` estándar, más:

```json
"magic_llm": {
  "run": {"run_id": "r-9", "source_kind": "draft_preview", "agent_id": null, "revision_id": null, "content_hash": "…"},
  "usage_by_model": [{"provider": "openai", "model": "@3/gpt-x", "calls": 2, "prompt_tokens": 812, "completion_tokens": 41, "total_tokens": 853}]
}
```

**Con streaming:**

- `magic_llm` solo en el último chunk antes de `[DONE]`: el de uso con `choices: []` si se pidió `include_usage`, y si no, el de `finish_reason`.
- El run id también va en una cabecera, porque la admisión ocurre antes de abrir el stream.
- Los `tool_calls` solo llevan llamadas que el cliente tiene que ejecutar, sin campos extra.

### 5.4 Cabeceras

| Cabecera | Dirección | Uso |
|---|---|---|
| `Authorization: Bearer` | Petición | Única vía de autenticación en `/v1` |
| `X-Delegation-API-Key` | Petición | Sesión delegada (se mantiene) |
| `Idempotency-Key` | Petición | Repetición exacta de la respuesta estándar guardada |
| `X-Client-Request-Id` | Petición | Correlación (sustituye la lectura de `X-Request-Id`) [OVERVIEW] |
| `X-Magic-LLM-Parent-Interaction` | Petición | Sustituye a `X-Agent-Parent-Interaction` |
| `x-request-id` | Respuesta | Estándar [OVERVIEW] |
| `x-magic-llm-run-id` | Respuesta | Run id disponible antes del primer byte |
| `x-magic-llm-byok-transport-version` | Respuesta | Sustituye a `X-BYOK-Transport-Version` |
| `x-should-retry: false` | Respuesta | En los 409 que no son transitorios (D8) [PY-BASE] |

### 5.5 Qué sale de `/v1`

| Qué | Destino |
|---|---|
| `/v1/chat/thread`, `/v1/chat/playground` | Solo `/chat/*` |
| `/v1/audio/voices`, `/v1/audio/models` | `/audio/*` |
| Selectores de preview | `/chat/playground` |
| Parar y reanudar ejecuciones | `/chat/playground`, que ya los tiene (`S:routes/completions.py:1893-1927`) |
| Consulta de ejecuciones | `/runs` y `/runs/{id}`, que ya existen (`S:routes/runs.py:12,40`) |
| Eventos de una ejecución | Nueva `/runs/{id}/events`, SSE nativo con `sequence_number` |
| Herramientas del servidor y eventos de herramienta del camino directo | Activación explícita, y visibles solo por `/v1/responses` o `/runs/{id}/events` |

### 5.6 Ejemplo antes/después: una ejecución de agente

El escenario es un grafo inline con un nodo LLM y una herramienta del servidor, que termina con un texto y falla en una segunda ejecución.

#### Antes (hoy, `POST /v1/chat/completions`)

Petición:

```
POST /v1/chat/completions
Idempotency-Key: k1
{"agt":{…},"messages":[{"role":"user","content":"¿Qué tiempo hace en Lima?"}],"stream":true,
 "request_credentials":{"version":1,"api_key":"…"}}
```

Respuesta (`200`, `content-type: text/event-stream`, `x-byok-transport-version: 1`):

```
data: {"id":"chatcmpl-a1","object":"chat.completion.chunk","created":1765400000,"model":"inline-agt","choices":[{"index":0,"delta":{},"finish_reason":null}],"source":{"run_id":"r-9","request_id":"request-…","agent_id":null,"revision_id":null,"content_hash":"…","source_kind":"draft_preview"}}

: keepalive

data: {"id":"chatcmpl-a1","object":"chat.completion.chunk","created":1765400012,"model":"inline-agt","choices":[{"index":0,"delta":{"content":"Soleado, 24 °C."},"finish_reason":null}]}

data: {"id":"chatcmpl-a1","object":"chat.completion.chunk","created":1765400013,"model":"inline-agt","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"source":{…},"usage":{"prompt_tokens":812,"completion_tokens":41,"total_tokens":853},"usage_details":{"schema_version":"v1","mode":"final","aggregation":"all_known_attempts","request":{…},"by_model":[…]}}

data: [DONE]
```

La misma ejecución, con un fallo del proveedor:

```
data: {"error":{"code":"PROVIDER_RATE_LIMITED","message":"…","type":"provider_error"}}

data: {…,"choices":[{"index":0,"delta":{},"finish_reason":"error"}]}

data: [DONE]
```

Si el error no es público, solo sale el chunk con `finish_reason:"error"`.

#### Después, `POST /v1/chat/completions`

Petición:

```
POST /v1/chat/completions
Idempotency-Key: k1
X-Client-Request-Id: req-77
{"model":"inline-agt","messages":[…],"stream":true,"stream_options":{"include_usage":true},
 "magic_llm":{"graph":{…},"credentials":{"version":1,"api_key":"…"}}}
```

Respuesta (`200`) con estas cabeceras:

```
content-type: text/event-stream
x-request-id: req-77
x-magic-llm-run-id: r-9
x-magic-llm-byok-transport-version: 1
```

Cuerpo:

```
data: {"id":"chatcmpl-r-9","object":"chat.completion.chunk","created":1765400000,"model":"inline-agt","choices":[{"index":0,"delta":{"role":"assistant","content":""},"logprobs":null,"finish_reason":null}],"usage":null}

: keepalive

data: {"id":"chatcmpl-r-9","object":"chat.completion.chunk","created":1765400000,"model":"inline-agt","choices":[{"index":0,"delta":{"content":"Soleado, 24 °C."},"logprobs":null,"finish_reason":null}],"usage":null}

data: {"id":"chatcmpl-r-9","object":"chat.completion.chunk","created":1765400000,"model":"inline-agt","choices":[{"index":0,"delta":{},"logprobs":null,"finish_reason":"stop"}],"usage":null}

data: {"id":"chatcmpl-r-9","object":"chat.completion.chunk","created":1765400000,"model":"inline-agt","choices":[],"usage":{"prompt_tokens":812,"completion_tokens":41,"total_tokens":853,"prompt_tokens_details":{"cached_tokens":0,"audio_tokens":0},"completion_tokens_details":{"reasoning_tokens":12,"audio_tokens":0,"accepted_prediction_tokens":0,"rejected_prediction_tokens":0}},"magic_llm":{"run":{"run_id":"r-9","source_kind":"draft_preview","content_hash":"…"},"usage_by_model":[{"provider":"openai","model":"@3/gpt-x","calls":2,"prompt_tokens":812,"completion_tokens":41,"total_tokens":853}]}}

data: [DONE]
```

La herramienta del servidor no aparece en este stream. La misma ejecución, con un fallo del proveedor:

```
data: {"error":{"message":"The provider rate-limited this request.","type":"rate_limit_error","param":null,"code":"PROVIDER_RATE_LIMITED"}}

data: [DONE]
```

#### Después, `POST /v1/responses`

La misma ejecución, con los eventos de extensión activados. Petición:

```
POST /v1/responses
{"model":"inline-agt","input":"¿Qué tiempo hace en Lima?","stream":true,
 "magic_llm":{"graph":{…},"events":["nodes","tools"]}}
```

Respuesta:

```
event: response.created
data: {"type":"response.created","sequence_number":0,"response":{"id":"resp_r-9","object":"response","status":"in_progress","model":"inline-agt","output":[],…}}

event: response.in_progress
data: {"type":"response.in_progress","sequence_number":1,"response":{…}}

event: magic_llm:node.started
data: {"type":"magic_llm:node.started","sequence_number":2,"node_id":"llm-1","node_type":"llm"}

event: magic_llm:tool_call.started
data: {"type":"magic_llm:tool_call.started","sequence_number":3,"node_id":"tool-1","call_id":"call_1","name":"search"}

event: magic_llm:tool_call.completed
data: {"type":"magic_llm:tool_call.completed","sequence_number":4,"call_id":"call_1","status":"success","duration_ms":840}

event: response.output_item.added
data: {"type":"response.output_item.added","sequence_number":5,"output_index":0,"item":{"id":"msg_1","type":"message","role":"assistant","status":"in_progress","content":[]}}

event: response.content_part.added
data: {"type":"response.content_part.added","sequence_number":6,"item_id":"msg_1","output_index":0,"content_index":0,"part":{"type":"output_text","text":"","annotations":[],"logprobs":[]}}

event: response.output_text.delta
data: {"type":"response.output_text.delta","sequence_number":7,"item_id":"msg_1","output_index":0,"content_index":0,"delta":"Soleado, 24 °C.","logprobs":[]}

event: response.output_text.done
data: {"type":"response.output_text.done","sequence_number":8,"item_id":"msg_1","output_index":0,"content_index":0,"text":"Soleado, 24 °C.","logprobs":[]}

event: response.content_part.done
data: {"type":"response.content_part.done","sequence_number":9,…}

event: response.output_item.done
data: {"type":"response.output_item.done","sequence_number":10,"output_index":0,"item":{…"status":"completed"…}}

event: magic_llm:node.completed
data: {"type":"magic_llm:node.completed","sequence_number":11,"node_id":"llm-1"}

event: response.completed
data: {"type":"response.completed","sequence_number":12,"response":{"id":"resp_r-9","status":"completed","output":[{…}],"usage":{"input_tokens":812,"input_tokens_details":{"cached_tokens":0,"cache_write_tokens":0},"output_tokens":41,"output_tokens_details":{"reasoning_tokens":12},"total_tokens":853},"magic_llm":{"run":{"run_id":"r-9"},"usage_by_model":[…]}}}
```

Sin `[DONE]`: es opcional [OR-SPEC] y los ejemplos oficiales no lo usan [R-CREATE]. Con un fallo, en lugar de `response.completed` se emiten `event: error` (con `{type:"error", code, message, param, sequence_number}`) y después `event: response.failed` [R-SSE][OR-SPEC].

---

## 6. `/v1/responses`: qué haría falta

### 6.1 Rutas

| Ruta | Necesaria para | Fuente |
|---|---|---|
| `POST /v1/responses` | Crear (con o sin streaming) | [R-CREATE] |
| `GET /v1/responses/{id}` (`stream`, `starting_after`, `include`) | Consultar y reanudar en segundo plano | [R-GET][G-BG] |
| `POST /v1/responses/{id}/cancel` | Cancelar en segundo plano | [R-CANCEL] |
| `DELETE /v1/responses/{id}` | `{id, object:"response.deleted", deleted:true}` | [R-DEL] |
| `GET /v1/responses/{id}/input_items` | Listado paginado | [R-ITEMS] |
| `POST /v1/responses/compact` | Opcional; solo lo piden las pruebas `compact-*` de la suite | [OR-TESTS] |

### 6.2 Petición: mapeo al runtime actual

| Campo oficial | Mapeo propuesto |
|---|---|
| `model` | `agt-<id>`, `inline-agt` (con `magic_llm.graph`) o un id del catálogo (camino directo) |
| `input` (cadena o ítems) | `message` → historial del grafo. `function_call_output{call_id, output}` → mensaje `role:tool` (como hace hoy `_split_public_agent_messages`, `S:routes/completions.py:323-341`). `item_reference` → ítem guardado |
| `instructions` | Mensaje `developer` antepuesto al historial. No se hereda por `previous_response_id` [G-CONV] |
| `previous_response_id` / `conversation` | Historial desde la interacción guardada (`run_id` → conversación). Son excluyentes [R-CREATE] |
| `store` (vale `true` por defecto) | Ya hay persistencia (`S:services/interaction_admission.py`); con `false`, no guardar el resultado |
| `background` | El run admitido devuelve `status: queued`. Requiere un registro de eventos con `sequence_number` para `starting_after` |
| `text.format` (`json_schema`) | Formato del nodo de salida. Si el grafo no lo admite, 400 |
| `tools` (planas, `type:"function"`) / `tool_choice` | Solo en el camino directo. Para un grafo, 400 si no declara herramientas de cliente |
| `reasoning.effort` / `max_output_tokens` / `temperature` | Mapeo explícito al nodo de salida, o 400 `unsupported_parameter` |
| `magic_llm` | `graph`, `inputs`, `credentials`, `events` (`nodes`, `tools`) |

### 6.3 Objeto `response`

- `id` = `resp_<run_id>`. `object` = `"response"`.
- `status` a partir del run:
  - `pending` → `queued`;
  - `running` → `in_progress`;
  - `completed` → `completed`;
  - `failed`/`blocked`/`not_executed` → `failed`;
  - `cancelled` → `cancelled`.
- Si se agota el presupuesto de tokens, `incomplete` con `incomplete_details.reason`.
- `output[]`:
  - `message` con `output_text`, para la salida pública;
  - `function_call{id, call_id, name, arguments, status}`, para las llamadas de cliente;
  - `reasoning{summary[], content?}`, si el nodo lo expone.
- Las ejecuciones de herramientas del servidor solo aparecen como ítems `magic_llm:tool_execution`, y solo si se piden: los ítems con prefijo están permitidos y el cliente debe tolerarlos [OR-SPEC].
- `usage`: `input_tokens`, `input_tokens_details{cached_tokens, cache_write_tokens}`, `output_tokens`, `output_tokens_details{reasoning_tokens}` y `total_tokens` [R-CREATE].
- `error{code, message}` cuando el estado es `failed`.
- `magic_llm{run, usage_by_model}`.

### 6.4 Eventos internos y su evento estándar

| Evento interno actual | Evento Responses |
|---|---|
| Admisión (`type: interaction`, `S:services/interaction_admission.py:151`) | `response.created` (seq 0) y `response.in_progress` |
| `execution_started` | Ninguno; ya cubierto por `in_progress`. Con `events:["nodes"]`, `magic_llm:run.started` |
| Delta de contenido del nodo público | La primera vez, `response.output_item.added` (message) y `response.content_part.added`. Después, `response.output_text.delta` |
| Fin del nodo público | `response.output_text.done`, `response.content_part.done` y `response.output_item.done` |
| Delta de razonamiento | `response.output_item.added` (reasoning), `response.reasoning_text.delta` o `response.reasoning_summary_text.delta` y sus `.done` [R-SSE] |
| `tool_call` de una schema tool del cliente (nodo de salida) | `response.output_item.added` (`function_call`, `arguments:""`), `response.function_call_arguments.delta`, `.done` y `response.output_item.done` [G-FC] |
| `tool_call` / `tool_result` del servidor | `magic_llm:tool_call.started` y `magic_llm:tool_call.completed`, solo si se piden; se pueden ignorar [OR-SPEC] |
| `agent_step`, `loop_progress`, ciclo de vida de nodos | `magic_llm:node.started`, `magic_llm:node.completed` y `magic_llm:loop.progress` |
| Llamadas a schema tools de nodos intermedios (C11) | `magic_llm:node.tool_call`; nunca `function_call` |
| `is_final` con `usage` | `response.completed` con `usage` estándar y `magic_llm.usage_by_model` |
| `type: error` | `error` y después `response.failed` |
| Cancelación | El estado del objeto pasa a `cancelled`. El evento terminal de un stream cancelado está sin verificar en [R-SSE] |
| Keep-alive | Comentario SSE `:` [WHATWG]. La guía de segundo plano menciona eventos `"keepalive"`, pero su esquema está sin verificar [G-BG] |

Reglas del stream:

- `sequence_number` crece de forma monotónica desde 0.
- `event:` es igual a `type`.
- No se usa la línea `id:` [OR-SPEC].
- Siempre hay un evento terminal.

### 6.5 Coste para el consumidor

`magic-worlds-api` podría migrar a `/v1/responses` y abandonar la reconstrucción de deltas de Chat Completions. Necesitaría:

- relajar su parser SSE (ND16);
- aceptar los tipos `magic_llm:*` ignorando los que no conoce;
- leer `function_call` en lugar de `tool_calls`.

---

## 7. Casos de prueba de conformidad

Se ejecutan con el SDK oficial `openai` (Python) contra el servicio en marcha. Requisitos:

- `openai` y `pytest` en `requirements-dev.txt`; hoy ninguna prueba del repositorio usa el SDK (grep);
- un proveedor falso compatible con OpenAI, registrado como modelo del catálogo de desarrollo, que guarde cada petición recibida y pueda fallar a demanda;
- un grafo inline mínimo con un nodo LLM, una schema tool de cliente y una herramienta del servidor;
- un agente guardado `agt-<id>`.

### 7.1 Variables de las pruebas

| Variable | Valor |
|---|---|
| `BASE` | `http://localhost:8010/v1` |
| `KEY` | Token de prueba del proyecto |
| `M` | Modelo del proveedor falso |
| `G` | Grafo de prueba |
| `A` | `agt-<id>` |

Cliente: `OpenAI(base_url=BASE, api_key=KEY, max_retries=0)`. El trazado bruto de SSE se obtiene con `client.chat.completions.with_streaming_response.create(...)` y `iter_lines()`, como describe [PY-README].

### 7.2 Chat Completions

| ID | Nombre | Petición | Comprobaciones |
|---|---|---|---|
| T-CC01 | sin streaming, básico | `create(model=M, messages=[user])` | Instancia de `ChatCompletion`. `object=="chat.completion"`. `choices[0].message.role=="assistant"`. `finish_reason` dentro del enum. `usage` con tres enteros ≥0, sin recalcular el total. `set(resp.model_extra) <= {"magic_llm"}` |
| T-CC02 | streaming sin `include_usage` | `create(..., stream=True)` | Todos los chunks con `object=="chat.completion.chunk"`, `len(choices)>=1`, `usage is None` e igual `id` y `created`. Exactamente un `finish_reason` no nulo, dentro del enum. En el trazado bruto, la última línea `data:` es `[DONE]`, no hay líneas `event:` y toda línea `data:` que no sea `[DONE]` trae `"object":"chat.completion.chunk"` o `"error"` |
| T-CC03 | streaming con `include_usage` | `stream_options={"include_usage":True}` | El último chunk antes de `[DONE]` trae `choices==[]` y `usage` no nulo; el resto, `usage is None` |
| T-CC04 | `temperature=0`, `top_p` y penalizaciones | `create(model=M, temperature=0, presence_penalty=0)` | El proveedor falso recibe `temperature: 0` (A4) |
| T-CC05 | parámetros estándar no soportados | `n=2`, `seed`, `logprobs`, `max_completion_tokens`, `reasoning_effort`, `parallel_tool_calls`, `metadata` | Cada uno llega al proveedor falso, o lanza `BadRequestError` con `body["param"]` igual a su nombre. Nunca se ignora en silencio |
| T-CC06 | ciclo de una llamada a herramienta | `tools=[get_weather]`, `tool_choice={"type":"function","function":{"name":"get_weather"}}`, y después la segunda vuelta con `assistant.tool_calls` y `role:"tool"` | Primera vuelta: `finish_reason=="tool_calls"`, `tool_calls[0].function.name=="get_weather"` y argumentos JSON válidos. El proveedor falso recibió `tools`, y en la segunda vuelta recibió los mensajes `tool`. El servidor no ejecutó nada |
| T-CC07 | acumulador `.stream()` | `with client.chat.completions.stream(model=M, tools=…) as s:` y `s.get_final_completion()` | Sin excepción. `tool_calls` con índices contiguos desde 0, cada uno con `id` y `type=="function"` [PY-CHATSTREAM] |
| T-CC08 | `tool_choice` `none` y `required` | Las dos variantes | Ninguna da 400. Con `required` llega al menos una llamada |
| T-CC09 | `json_schema` | `client.chat.completions.parse(model=M, response_format=Modelo)` | `message.parsed` es instancia de `Modelo`, o hay `message.refusal`. El proveedor recibió `response_format.type=="json_schema"` |
| T-CC10 | historial `developer` y `system` | `messages=[developer, user, assistant, system, user]` | El proveedor falso recibe los cinco mensajes en orden (B5) |
| T-CC11 | error antes del stream | `model="no-existe"` | `NotFoundError`. El cuerpo trae `error.{message,type,param,code}` con `param=="model"` |
| T-CC12 | error a mitad de stream | El proveedor falso falla tras dos deltas | Iterar lanza `openai.APIError`. En el trazado hay una línea `data: {"error":{…}}` con las cuatro claves. Ningún chunk tiene `finish_reason` fuera del enum |
| T-CC13 | error sin streaming | El proveedor falso falla | Excepción `APIStatusError` 4xx/5xx; nunca 200 con `finish_reason` anómalo (C9) |
| T-CC14 | autenticación | Sin clave | `AuthenticationError` 401 con `ErrorResponse` |
| T-CC15 | validación | Sin `messages`; sin `model` | `BadRequestError` 400 con `param` |
| T-CC16 | superficie estricta | T-CC01 a T-CC03 con el grafo `G` | En raíz, `model_extra ⊆ {"magic_llm"}`. En `choices[i]`, `message`, `delta` y `tool_calls[j]`, `model_extra == {}`. `magic_llm` solo en el último chunk |
| T-CC17 | ida y vuelta de extras | `model="inline-agt"`, `extra_body={"magic_llm":{"graph":G}}`, con y sin streaming | `resp.model=="inline-agt"`. `resp.model_extra["magic_llm"]["run"]["run_id"]` coincide con la cabecera `x-magic-llm-run-id` (vía `with_raw_response`). `usage_by_model` no vacío |
| T-CC18 | sin tramas ajenas | Grafo `G` con herramienta del servidor, en streaming | Ninguna línea `data:` contiene `"type":`. Todas se parsean como chunk, `error` o `[DONE]` |
| T-CC19 | keep-alive | Grafo con un nodo lento (más de 10 s) | Aparecen líneas `:` y el SDK no falla |
| T-CC20 | idempotencia | Dos `create` iguales con `extra_headers={"Idempotency-Key":k}`, con y sin streaming | El segundo es idéntico al primero en `id`, contenido y `usage`. Con otro cuerpo y la misma clave, 409 con `x-should-retry: false`, o 422 |
| T-CC21 | `agt-<id>` | `create(model=A, …)` | Respuesta con `model==A`. `client.models.retrieve(A)` funciona |
| T-CC22 | parámetros ignorados con grafo | `model="inline-agt"`, `temperature=0.2` | 400 `unsupported_parameter`, o efecto documentado (C3) |

### 7.3 Modelos, embeddings, audio, legado

| ID | Nombre | Petición | Comprobaciones |
|---|---|---|---|
| T-M01 | lista | `client.models.list()` | Cada modelo trae `id`, `object=="model"`, `created` entero >0 y `owned_by`. Todo `id` sirve en T-CC01 |
| T-M02 | consulta | `client.models.retrieve(M)` | Objeto `Model` igual al de la lista |
| T-E01 | embeddings por defecto | `client.embeddings.create(model=E, input="hola")` (el SDK envía `base64`) | `data[0].embedding` es una lista de floats no vacía (G1) |
| T-E02 | float y lotes | `encoding_format="float"`, `input=["a","b"]`, `dimensions=256` | `data[i].index==i`. `len(embedding)==256`. `usage.prompt_tokens` es un entero |
| T-E03 | tokens | `input=[1,2,3]` | Sin 400 (G2) |
| T-A01 | speech | `client.audio.speech.create(model="tts-1", voice="alloy", input="hola", response_format="wav")` | 200, `content-type: audio/wav`, bytes no vacíos |
| T-A02 | transcripción | `client.audio.transcriptions.create(model="whisper-1", file=…)` | `.text` no vacío |
| T-L01 | legado | `client.completions.create(model=M, prompt="hola")` | `object=="text_completion"` con `choices[0].text`, o `NotFoundError` con `ErrorResponse`. Nunca `chat.completion` |

### 7.4 Node y Open Responses

**SDK de Node.** Repetir T-CC02, T-CC06 y T-CC12 con `openai` para Node (`for await (const chunk of stream)`). Cubre dos diferencias con Python [NODE-STREAM]:

- `[DONE]` por igualdad exacta;
- lanza ante `event: error`.

**`/v1/responses`, cuando exista:**

| ID | Comprobaciones |
|---|---|
| T-R01 | `client.responses.create(model=A, input="hola")`: `status=="completed"` y `output_text` no vacío |
| T-R02 | Streaming: `sequence_number` estrictamente creciente desde 0; `event:` igual a `type`; último evento `response.completed` |
| T-R03 | Ciclo `function_call` → `function_call_output` |
| T-R04 | `text.format` `json_schema` |
| T-R05 | Con `magic_llm.events`, los eventos `magic_llm:*` no rompen el iterador del SDK |
| T-R06 | `background=True`, consulta, `starting_after` y `cancel` |

**Suite de Open Responses** [OR-README][OR-CLI][OR-TESTS]. Pasos:

1. Clonar `https://github.com/openresponses/openresponses` en una carpeta aparte, con `bun` instalado.
2. Ejecutar `bun run test:compliance --base-url http://localhost:8010/v1 --api-key $KEY --model agt-<id> --filter basic-response,streaming-response,system-prompt,tool-calling,image-input,multi-turn`.
3. Añadir `--json` para un informe en máquina y `--verbose` para ver cada petición.

Notas:

- La suite solo prueba `/responses`, no Chat Completions.
- Las pruebas `compact-*` exigen `/responses/compact`.
- Las pruebas `websocket-*` solo corren por CLI y exigen el modo WebSocket.
- La autenticación es `Authorization: Bearer` por defecto (`--auth-header`, `--no-bearer`).
- Cada petición tiene un plazo de 30 s.
- El probador web está en [OR-COMP].

---

## 8. Lo que no se revisó

**Nada se ejecutó.** Todo lo marcado "confirmado" se leyó en el código; lo marcado "sospecha" no se probó contra el servicio en marcha. Las más relevantes:

- G1 (embeddings en `base64`);
- B4 (`tools` del cliente invisibles para el modelo);
- B6 (`usage` en cada chunk);
- D5 y D6 (cuerpos de los 404/405 y de los 500).

**Fuentes leídas parcialmente:**

- La spec OpenAPI se leyó por tramos.
- No hay página oficial sobre:
  - el trato a campos desconocidos en la petición;
  - el `type` de error de un modelo inexistente;
  - la cabecera `Idempotency-Key`;
  - el evento terminal de un stream de Responses cancelado;
  - el esquema de los `"keepalive"` del modo en segundo plano.

  Todo esto queda sin verificar.
- Hay discrepancias entre la referencia y la spec sobre qué está obsoleto (`seed`, `user`, `truncation`). No afectan a esta auditoría.

**Endpoints y piezas fuera del alcance:**

- `/chat/thread` y `/chat/playground` como contrato propio.
- `regenerate`, `branch`, `history`, `files`, `resources`, `rag`, `admin` y `usage`.
- La forma de los eventos internos de magic-agents nodo por nodo.
- `transform_stream_chunk` de cada motor de magic-llm.
- La reserialización de `sse_buffer_wrapper` (`S:hooks/content_token_buffer.py`).
- Langfuse.

**Hallazgo lateral de seguridad (sospecha, fuera de alcance).** En el camino directo, una sesión `session` que envía `magic_user` adopta esa identidad, que luego se usa para el acceso a modelos y la persistencia (`S:routes/completions.py:1409-1429`, `S:util/llm.py:1371-1381`). Solo se bloquea para `api_key` y `delegated_session` (`S:routes/completions.py:1410-1421`). Conviene revisarlo aparte.

**Pendiente de revisar en otras capas:**

- La regla del proyecto sobre límites de contenido, en límites como el de C18 (`MAX_TOOL_RESULT_CONTENT_CHARS`).
- El SDK de Node: no se comprobó cómo codifica en la ruta un id con `/` (`@N/modelo`) en `models.retrieve` (sin verificar).
