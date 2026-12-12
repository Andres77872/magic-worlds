# 12 · Magic Worlds como prueba de integración del runtime

Magic Worlds es el proyecto más grande que usa agentes. Este documento fija qué necesita cada uno de sus grafos del runtime y en qué orden se migran, de modo que cada fase del [plan](09_plan.md) se cierre con funciones reales del producto y no solo con pruebas del runtime.

Inventario hecho el 11 de diciembre de 2026 sobre `magic-worlds-api` en `5f29444` (9-dic). Las rutas son relativas a `magic-worlds-api/src`. Los identificadores `BE-`, `MA-` remiten a [02_hallazgos.md](02_hallazgos.md).

## Criterio de aceptación

Un grafo está migrado cuando cumple las cuatro condiciones:

1. **Es JSON estático.** Ningún código Python lo modifica entre el archivo y el envío.
2. **Todo lo que cambia por petición entra por una entrada declarada** del grafo.
3. **El backend no interpreta la salida del modelo:** no parsea JSON parcial, no quita `<think>`, no ensambla tool calls, no oculta nodos.
4. **La función del producto se comporta igual:** sus pruebas pasan y la prueba de humo correspondiente también.

## Estado de partida

- 26 grafos en `agent_graphs/`. Todos llevan `contract_config: strict`, `iterate: false` y clientes simbólicos `{"client_binding": rol}`.
- Ninguno usa `inner`, `loop`, `conditional`, `fetch`, `mcp`, `memory` ni `codex`.
- Suites, ejecutadas en esta pasada: `magic-worlds-api` 15.017 pasan y 723 se omiten (necesitan una base MySQL aislada); `magic-worlds` 6.497 pasan y 33 se omiten.

## Lo que Python le hace hoy a todos los grafos

| | Qué hace | Dónde | Qué lo sustituye |
|---|---|---|---|
| C1 | Por cada `llm`: `max_tokens`, temperatura, `top_p` y esfuerzo de razonamiento del perfil; quita claves de alias; cambia `tool_choice` de obligatorio a automático en algunos modelos | `services/symbolic_workflows.py:36-192`; `llm_model_compatibility.py:56-63` | El `client` enlazado trae los ajustes del perfil. La adaptación de `tool_choice` por proveedor pasa a `magic-llm` |
| C1 | Por cada `chat`: presupuestos de mensajes y tokens; clona el `chat` compartido por dos roles | `symbolic_workflows.py:160-190` | Un `chat` por `llm`, con presupuestos tomados del cliente enlazado |
| C1 | `timeout` del grafo = suma de los timeouts de los roles | `symbolic_workflows.py:60`, `191` | Plazo de la ejecución calculado por el runtime |
| C2 | Admisión: recorta historial hasta caber en el máximo de bytes guardados; rechaza `memory`, `codex` y mensajes `role: "tool"` | `database/mysql/llm_execution_admission.py:120-191`, `578` | `chat` como única capa de recorte; `role: "tool"` aceptado. El tope de bytes protege el almacenamiento del backend y se queda en el backend |
| C3 | Sustituye cada `client_binding` por motor, modelo, clave y URL; apaga el razonamiento en OpenRouter; adapta `tool_choice` otra vez | `services/llm_execution_transport.py:146-207` | `client` por referencia, resuelta con los enlaces que envía la petición (decisión D-7). Las rarezas de proveedor pasan a `magic-llm` |

## Inventario por grafo

| Grafos | Función del producto | Nodos | Qué le hace Python además de C1 a C3 | Qué necesita del runtime |
|---|---|---|---|---|
| `content_generation/{character,world,item,adventure_template}.v2` (4) | Generación de tarjetas con IA | 6 | Fuerza `stream` según la ruta (`card_execution.py:30-37`). Salida: vista previa de JSON parcial (`text_stream.py:62`) y validación estricta (`card_output.py:167-185`) | `stream` como opción de la petición. Salida JSON con deltas por campo. Puerto `schema` con validación y reintento |
| `story_writer/story_writer.v3` y `runtime/story_inline.v1` (2) | Generación de escenas de Story Studio | 6 y 5 | Python renderiza 19 marcadores `{{runtime.*}}`, evalúa el `parser` y cambia el grafo por `story_inline` (`story_generation.py:89-128`, `248-361`; `story_inline_graph.py:26-87`). Producción nunca envía `story_writer` | Entradas declaradas y el `parser` del propio grafo. `story_inline` desaparece |
| `runtime/{adventure_chat,character_chat,character_group_chat}.v2` (3) | Chat | 16 | Renderiza el prompt con un motor propio (`system_prompts.py:441-770`); añade al system prompt el contexto del turno (`route_chat.py:488-651`); sustituye nodos de texto y marcadores (`chat_workflows.py:22-41`); construye el historial (`conversation_execution.py:57-94`). Salida: descarta tool calls internos, quita `NO_CARD_READ`, parsea el JSON narrativo y filtra `<think>` (`llm_execution_tools.py:152-165`; `roleplay_stream.py`) | Entradas declaradas (incluida una de tipo objeto para las tarjetas). Visibilidad de salida. Salida JSON con deltas por campo. Salida `reasoning`. `mw_read_card` como herramienta real junto a herramientas del cliente (MA-10). Contexto del turno después del historial (BE-24) |
| `runtime/callbot_chat.v2` (1) | Llamadas de voz | 5 | Renderiza el prompt; añade el codex cortado a 6.000 caracteres (`route_chat.py:424-441`, `728`) y el lorebook; filtra `<think>` con una segunda copia del regex (`speech/text_pipeline.py:226-227`) | Entradas declaradas. Salida `reasoning` |
| `runtime/card_assistant_*_{patch,no_patch}.v2` (8) | Asistente del editor de tarjetas | 7 u 8 | Elige variante según tipo de tarjeta y si está guardada (`assistants/card.py:563-580`); renderiza `target_json` (`core.py:366-391`); fuerza `stream`; recorta historial. Salida: exige exactamente un tool call (`core.py:145`) | Entrada declarada `target_json`. Lista de herramientas como entrada (la de parche solo si la tarjeta está guardada). Quedan 4 grafos, o 1 con el esquema de tarjeta como entrada |
| `runtime/lorebook_assistant.v2` (1) | Asistente de lorebook | 8; se envían 6 o 7 | Construye una herramienta desde el esquema de otra, borra 1 o 2 nodos de herramienta y **sustituye el prompt del JSON por una constante de Python** (`assistants/lorebook_review.py:19-67`) | Sobre todo reescribir el JSON: hoy su prompt y una de sus herramientas nunca se envían. Después, lista de herramientas como entrada |
| `runtime/novel_assistant.v2` (1) | Asistente de Story Studio | 6 | Renderiza el paquete de contexto; antepone pares de historial con su propio bucle de presupuesto (`assistants/novel.py:95-144`); añade una instrucción al system prompt (`138-140`) | Entradas declaradas. Mensajes como entrada, con la política de contexto del runtime |
| `runtime/app_assistant.v2` (1) | Asistente de la app | 5; se inyectan N `node_tool` por turno | Inyecta herramientas según la política y el estado (`assistants/app_tools.py:37-120`), tomando las de documento de los grafos de tarjeta y lorebook. Por paso (máximo 10, 8 lecturas): quita herramientas, renumera handles, mete los resultados en un mensaje de usuario y reenvía (`assistants/app_workflow.py:27-42`, `201-300`) | Lista de herramientas como entrada y continuación con `role: "tool"`. El backend sigue decidiendo qué herramientas hay en cada paso (decisión D-9) |
| `runtime/image_prompt_generation.v2` (1) | Prompt de retrato de tarjeta | 6 | Sustituye 4 marcadores; parchea el esquema: `maxLength` y `enum` (`prompt_agent.py:228-277`) | Entradas declaradas. Puerto `schema` alimentado por una entrada |
| `runtime/theme_song_prompt_{ace_step,minimax_music_3}.v2` (2) | Letra y estilo de canciones | 6 | Elige grafo por modelo; sustituye 4 marcadores (`prompt_agent.py:225-269`) | Entradas declaradas. Un grafo con el esquema como entrada |
| `runtime/lorebook_resource_extraction.v2` (1) | Extracción de recursos a lorebook | 6 | Renderiza el mensaje de usuario desde una plantilla en `metadata` (`lorebook_resources.py:559-604`). JSON estricto sin esquema (BE-31) | Entradas declaradas. Puerto `schema` |
| `runtime/speech_moderation.v1` (1) | Clasificador de moderación de voz, apagado por defecto | 5 | Sin admisión; caché de planes propia (`speech/moderation_transport.py:329-420`) | `client` por referencia. Candidato a nodo custom `guardrail_llm` |

**Contenido muerto dentro de los grafos:**

- El fragmento `read_card_context` del trío de chat se valida pero nunca se renderiza.
- En `lorebook_assistant.v2`, el prompt y la herramienta `mw_replace_lorebook` se sobrescriben antes de enviar.
- `builtin_agent_graphs.py:186`: el conjunto `symbolic` contiene las 21 claves, así que las ramas no simbólicas no se alcanzan.

## Subgrafos repetidos: candidatos a nodo custom

| Grupo | Qué se repite | Dónde | Nodo custom |
|---|---|---|---|
| G1 | `user_input → chat → llm ← client → end` | Los 26 | `agent_loop` de la biblioteca estándar |
| G2 | `user_input → parser → chat → llm → end`, con la misma topología; cambian plantilla, system prompt y esquema | 9 grafos: 4 de tarjetas, prompt de imagen, extracción, 2 de canciones, escenas | `structured_writer` con plantilla, system prompt, esquema y `stream` como entradas |
| G3 | 15 de 16 nodos idénticos byte a byte | Trío de chat | Un grafo de chat con la plantilla como entrada |
| G3a | Lectura previa de tarjetas: 7 nodos | Trío de chat | Nodo custom `card_reader`, o herramienta real del `llm` principal |
| G3b | Emisor de metadatos del turno: 4 nodos | Trío de chat | Nodo custom, o puerto `schema` |
| G4 | `llm` con `tool_choice` obligatorio y N `node_tool` | 8 asistentes de tarjeta, lorebook, novela, app | 8 grafos de tarjeta pasan a 4 o a 1 |
| G6 | Plantilla 98 % igual; el esquema difiere en un campo | 2 de canciones | Un grafo |
| G7 | Definiciones de herramienta reutilizadas entre grafos | Tarjeta y lorebook → asistente de la app | Biblioteca de herramientas como nodos `node_tool` guardados |

De 26 grafos se pasa a unos 12, más 3 o 4 nodos custom propios del proyecto.

## Orden de migración

Cada bloque cierra una fase del plan. Se empieza por los grafos que menos piden del runtime.

| Orden | Grafos | Fase que cierran | Capacidad del runtime que estrenan |
|---|---|---|---|
| 1 | Prompt de imagen | 2 | Entradas declaradas, `client` por referencia, puerto `schema`, JSON v2 |
| 2 | Canciones (2 → 1), extracción de lorebook | 2 | Lo mismo; validación de esquema con reintento (BE-31) |
| 3 | Moderación de voz, llamadas de voz | 3 | Propagación de fallos; salida `reasoning`; eventos tipados |
| 4 | Tarjetas (4), escenas (`story_inline` desaparece) | 4 | Salida JSON con deltas por campo; `stream` como opción de la petición |
| 5 | Asistentes de tarjeta (8 → 4 o 1), lorebook, novela | 4 | Lista de herramientas como entrada; herramientas del cliente con vista previa de argumentos |
| 6 | Asistente de la app | 4 | Continuación con `role: "tool"`; presupuesto de pasos |
| 7 | Trío de chat | 4 | Herramientas mixtas; visibilidad de salida; contexto después del historial |
| 8 | `structured_writer`, `card_reader` y la biblioteca de herramientas como nodos custom | 6 | `inner` por referencia |
| 9 | Borrar la fontanería del backend | 7 | — |

## Código del backend que desaparece al terminar

| Módulo | Líneas | Lo sustituye |
|---|---|---|
| `services/symbolic_workflows.py`, `_render_clients` y el catálogo de enlaces | 192 + 62 + 392 | `client` por referencia |
| `services/text_stream.py` (parsers de JSON parcial) | 217 | Deltas por campo del runtime |
| `services/roleplay_stream.py` y la copia del regex en `speech/text_pipeline.py` | 380 | Salida JSON, salida `reasoning` y visibilidad |
| `services/llm_execution_tools.py` (ensamblado de tool calls) | 442 | Eventos de herramienta del runtime |
| `services/assistants/app_workflow.py` y `app_tools.py` | 352 + 120 | Se reducen: quedan la política de herramientas y su ejecución |
| `story_inline_graph.py`, renderizado de marcadores y parches de esquema | — | Entradas declaradas y puerto `schema` |
| `builtin_agent_catalog.py`, `builtin_agent_graphs.py` | 604 | Agentes guardados en el runtime, por id |

## Lo que se queda en el backend

- Admisión, créditos, reservas y reembolsos; el tope de bytes guardados.
- Autorización y ámbito por workspace.
- Implementación de las herramientas sobre MySQL.
- Activación de lorebook: presupuestos y reglas propias del producto (decisión D-10).
- Validación de dominio de tarjetas, escenas y documentos.
- Contenido de los prompts y armado del contexto con datos del producto.
- Qué modelo usa cada actividad y cada usuario; las claves propias del usuario.
- Los registros de traza y metadatos que hoy viajan dentro del grafo: pasan a ser registros del backend.

## Lo que no encaja todavía

| Caso | Por qué | Propuesta |
|---|---|---|
| Asistente de la app: las herramientas disponibles cambian en cada paso según el estado del backend | El bucle del runtime no puede consultar ese estado | El backend conserva el bucle de pasos, pero sin cirugía de grafo: cada paso es una petición con la lista de herramientas como entrada y los resultados como `role: "tool"` (D-9) |
| Lorebook mediante el nodo `codex` | No está comprobado que `codex` reproduzca los presupuestos y la regla del primer libro | Dejar la activación en el backend y pasar el resultado como entrada (D-10) |
| Metadatos de traza dentro del grafo | No son parte del agente | Registro en el backend, asociado al id de ejecución |
