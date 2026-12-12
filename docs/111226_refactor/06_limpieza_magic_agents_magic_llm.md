# 06 · Limpieza de `magic-agents` y `magic-llm`

> **Nota de la segunda pasada (11-dic):** varios veredictos de este documento se corrigieron. Antes de borrar nada, consulta "Correcciones a los manifiestos" en [09_plan.md](09_plan.md).

Auditoría del 11 de diciembre de 2026. Objetivo: separar lo muerto de lo pendiente antes de borrar nada, y dejar un conjunto pequeño de primitivas. Complementa [02_hallazgos.md](02_hallazgos.md) (IDs `MA-xx`, `ML-xx`) y [08_primitivas_objetivo.md](08_primitivas_objetivo.md).

## Cómo leer este documento

- Las rutas son relativas a la raíz de cada repositorio (`/home/andres/PycharmProjects/<repo>`). Los números de línea son del 11-12-2026.
- **confirmado**: leído en el código o reproducido con el comando indicado. **sospecha**: inferido, o sin ver todo el uso (por ejemplo, grafos guardados en base de datos).
- Veredictos: **DELETE**, **KEEP-PENDING**, **MERGE**, **DEPRECATE-THEN-DELETE**, **KEEP**.
- IDs nuevos: `LA-nn` para `magic-agents`, `LL-nn` para `magic-llm`.
- Búsqueda de consumidores: `grep -rn` sobre `/home/andres/PycharmProjects/*` y `/home/andres/WebstormProjects/magic-ui`, sin `.venv`, `.git` ni `node_modules`.
- Durante la auditoría no se modificó ningún repositorio. Las sondas se ejecutaron desde un directorio temporal fuera de los repositorios.

## Resumen

| Veredicto | magic-agents | magic-llm | Total |
|---|---|---|---|
| DELETE | 14 | 6 | 20 |
| DEPRECATE-THEN-DELETE | 6 | 1 | 7 |
| MERGE | 5 | 4 | 9 |
| KEEP-PENDING | 5 | 2 | 7 |
| KEEP | 7 | 7 | 14 |
| **Total** | **37** | **20** | **57** |

- Lo que se puede borrar sin tocar a ningún consumidor son unas 2.400 líneas en `magic-llm` y unas 600 en `magic-agents` (estimación por rangos de línea). Lo más grande: bucle de agente síncrono (742), capa YAML de subagentes (1.026, sujeta a decisión) y adaptadores de herramientas obsoletos (543).
- Hay **dos defectos vivos** en código que la pasada anterior trataba como limpieza: el reintento antiguo de `magic-llm` **duplica texto** ya emitido (LL-08, reproducido) y el decorador de telemetría de `magic-agents` emite **dos chunks de contenido vacíos por nodo** en el stream público (LA-25, reproducido).
- Doce candidatos de la pasada anterior **no son código muerto**: se usan en otro proyecto o son trabajo pendiente. Ver [Desacuerdos con la pasada anterior](#desacuerdos-con-la-pasada-anterior).
- Ningún consumidor fija versión. Todos instalan `git@master` o usan instalación editable. Un borrado en `master` llega a cada consumidor en su siguiente instalación, sin ventana de deprecación.

## Estado de los repositorios

| Repo | HEAD | Versión | Commits | Sin commit | Ramas | Stashes | Worktrees |
|---|---|---|---|---|---|---|---|
| `magic-agents` | `e508855` (2026-12-07) | 0.0.65 (`magic_agents/__init__.py:1`) | 163 | Sin seguimiento: `.env.test`, `.gitignore`, `AGENTS.md` | `NodeInner` (2025-06-26) y `NodeLoop` (2025-06-10): 0 commits por delante de `master`, en local y en `origin` | 0 | `../magic-agents-head`, detached en `2fe4007` (v0.0.60, 2026-10-06), limpio |
| `magic-llm` | `1e89c54` (2026-12-07) | 0.1.55 (`magic_llm/__init__.py:20`) | 317 | Sin seguimiento: `.dev/` | `agentic-tools` (2025-08), `clean` (2026-04-25), `docs` (2025-06-11), `refactor` (2025-04-28), `test` (2026-09-19): las cinco con 0 commits por delante | 0 | `../magic-llm-head`, detached en `ba2d95e` (v0.1.46), limpio |

Comandos: `git status --porcelain`, `git stash list`, `git branch -a`, `git rev-list --count master..<rama>`, `git worktree list`. Todo **confirmado**.

Trabajo sin commit que no se debe perder:

- **`magic-agents/.gitignore` nunca se ha commiteado.** Ignora `drk.json`, `test_run_browsing.py`, `examples/` y `Makefile`, y vuelve a incluir `.env.test` (`.gitignore:40`). `docs/wiki/DEVELOPMENT.md:20-22` da por hecho que existe. **confirmado**
- **`magic-agents/AGENTS.md` nunca se ha commiteado,** y tiene un error (ver [Documentación obsoleta](#documentación-obsoleta)). **confirmado**
- **`magic-agents/.env.test`** solo tiene valores de relleno. **confirmado**
- **`magic-llm/.dev/.rdd/22-11-26/agentic-loops-integration/`** (`checkpoint.md`, `review.md`, `evidence.md`): investigación que recomienda conservar el bucle async nativo y lista huecos abiertos (ver [Trabajo pendiente](#trabajo-pendiente-encontrado)). Es trabajo en curso. **confirmado**
- Las ramas antiguas ya están fusionadas. Borrarlas no pierde commits. **confirmado**
- `magic-llm/.kilo/plans` está vacío. **confirmado**

## Consumidores y versiones

| Consumidor | Importa | Instalación | Qué usa | Evidencia |
|---|---|---|---|---|
| `api.magic_llm` | ambos (77 archivos `magic_agents`, 72 `magic_llm`) | Local: `.venv` editable hacia los checkouts hermanos (`requirements-local.txt:19-20`, `-e`). Los dist-info dicen 0.0.49 / 0.1.38: metadatos viejos de la instalación editable (**sospecha**). Docker: `git@master`. | `run_agent`, `build`, `create_node`, `validate_graph`, `RuntimeConfig`, `FlowHooks`, `HookContext`, `DebugSSEHook`, `GraphPersistenceHook`, `execution.storage`/`recorder`/`recovery`, el privado `llm_storage._tool`, `NodeLLM`, `NodeChat`, `NodeFetch`, `NodeSendMessage`, modelos de nodo, `ContractConfig`, `DebugConfig`, `arrange_with_sizes`/`resolve_preset`/`ALLOWED_PRESETS`; de `magic_llm`: adaptadores de discovery, motores Amazon y Azure para audio, `callback` | `src/util/discovery_client.py:26-36`, `:277`; `src/routes/audio.py:104-107`, `:189-191`; `src/util/llm.py:1303`; `src/util/agt_flow.py:881-888`, `:1110-1117`, `:1223`, `:1401-1440`. **confirmado** |
| `ColWrite-api` | `magic_llm` (50 archivos) | `requirements.txt:47` `git@master`; `.venv` editable (0.1.52) hacia el checkout hermano | `AsyncAgentLoop`, `ToolExecutor`, `AgentBudget`, `AgentState`, `CanonicalToolCall`, `ToolResult`, `DEPTH`, `TaskExecutor` (pruebas), `config.ENABLE_BUILTIN_TODO_TOOLS` (prueba), el privado `_loop_shared._build_initial_chat`, `ProviderOpenRouter`, `EngineTransport`, `BaseChat`, `attempt_control`, `async_generate`/`async_stream_generate` con `provider_attempt_control` | `src/llm/router.py:528`; `src/agent_engines/base.py:191`. **confirmado** |
| `callbot` | `magic_llm`, **sin declararlo** en `requirements.txt` | ninguna declarada | `MagicLLM`, `ModelChat`, `async_stream_generate` | `src/tumomento/momento_agent.py`. **confirmado** |
| `api_if_game` | `magic_llm` | no es repo git, no tiene requirements | `MagicLLM`, `ModelChat`, `async_stream_generate` | `src/util/util.py`, `src/routes/actions/router_run.py`. **confirmado** |
| `cline-x-cerebras-arxiv-chatbot-back` | `magic_llm` | requirements `git@master`; último commit 2025-08-03 | `async_generate`, `async_stream_generate`, `async_audio_speech`, `AudioSpeechRequest` | **confirmado** |
| `DeepResearch` | `magic_llm` | `pyproject.toml:50` `git@master`; último commit 2026-02-01 | **síncrono** `client.llm.embedding(text=batch)`; `from_openai`; `UsageModel`, `ChatMetaModel` | `deep_research/infrastructure/embeddings.py:421`. Un docstring cita `magic_llm.util.agentic.run_agentic`, borrado en `ada70f2` (2026-05-17). **confirmado** |
| `magic-reports` | `magic_llm` | `requirements.txt:28` `git@master`; último commit 2025-04-09 | **síncrono** `client.llm.generate` y `client.llm.stream_generate` | `start.py:284`, `:512`. **confirmado** |
| `magic-worlds-api` | ninguno; produce los grafos | — | 26 grafos en `src/agent_graphs/` (27 JSON). Nodos: `user_input` 26, `chat` 29 (`custom_messages`), `client` 32 (solo `client_binding`), `llm` 32 (`stream`, `iterate`, `json_output`, `extra_data`), `end` 26, `node_tool` 30, `parser` 15, `text` 6. `contract_config` en todos. | Exige `{mode: "strict"}`: `src/services/builtin_agent_graphs.py:197-201`. El compilador exige `iterate: False`: `src/services/agent_studio/compiler.py:58`, `:116`. Alias de subgrafo `magic_flow/flow/graph/subgraph`: `src/services/symbolic_workflows.py:71`, `src/services/llm_execution_transport.py:38`. Rinde `client_binding` → `{engine, model, api_info, …}`: `llm_execution_transport.py:145-175`. **confirmado** |
| `magic-ui` (editor de grafos) | ninguno; escribe grafos | — | Alias `api_info/config/credentials`, `engine/provider`, `model/model_name`; `chat.message`; `hook_type: 'custom'`; `meta.execution_time` | `src/App/Flow/Components/Nodes/NodeClient.tsx:67`, `:83`, `:85`; `src/App/Flow/Types/nodeModels.ts:364` (`message?: string // Legacy fallback`); `src/App/Docs/catalog/source/agentSelection.ts:40` (y `expert.ts:310`, `capabilities.ts:190`, `:870`, `starter.ts:463`); `src/components/chat/tool-execution-view-model.ts:401-404`. **confirmado** |

- Falsos positivos de la búsqueda: `magic-assistant`, `magic-worlds-api-head`, `workspace-r1` y `mw-wt` (solo `magic_llm_config`). **confirmado**
- `magic-agents` declara `magic_llm @ git+…@master` (`setup.cfg`, `install_requires`), así que siempre recibe el `magic-llm` más reciente. **confirmado**
- Ningún consumidor menor tiene `.venv`, así que no se puede saber qué versión ejecutan hoy. **confirmado**

## Manifiesto de limpieza: magic-agents

Rutas relativas a `/home/andres/PycharmProjects/magic-agents`.

| ID | Candidato | Dónde | Evidencia de uso o de trabajo pendiente | Veredicto | Qué se borra y qué pruebas caen | Riesgo para consumidores | Estado |
|---|---|---|---|---|---|---|---|
| LA-01 | Literal `ModelAgentFlowType` | `magic_agents/models/factory/Nodes/BaseNodeModel.py:5-27` | Una sola referencia, la definición. Se sigue editando por inercia (`git log -S`: `3112ebd`, 2026-10-01, añadió `skills`). `ModelAgentFlowTypesModel` sí se usa (45 refs en `api.magic_llm`). | DELETE | Solo el `Literal`. Ninguna prueba. | Ninguno | confirmado |
| LA-02 | `EndNodeModel` | `magic_agents/models/factory/Nodes/EndNodeModel.py` (7 líneas, 2025-02-21) | 0 refs. `create_node` mapea END a `(NodeEND, None)` (`agt_flow.py:302`). | DELETE | El archivo. Ninguna prueba. | Ninguno | confirmado |
| LA-03 | `ModelClientAvailableType` y `ClientEngineAvailableModel` | `ClientNodeModel.py:5-33` | 0 refs. Importa los 7 motores de `magic_llm.engine` sin usarlos. | DELETE | Líneas 5-33 y el import. Ninguna prueba. | Ninguno; quizá baja el tiempo de import (sospecha) | confirmado |
| LA-04 | `detect_cycles` | `magic_agents/node_system/__init__.py:135` | Solo en `__all__` (`:392`) y en `docs/wiki/VALIDATION.md:92`, `:97`. | DELETE | Función, entrada de `__all__`, líneas de la doc. Ninguna prueba. | Ninguno | confirmado |
| LA-05 | `CallbackEmitter` de módulo (`agt_flow`) y `docs/hooks/CALLBACK_EMITTER.md` | `agt_flow.py:111-135`; llamadas en `reactive_executor.py:550-551`, `1142-1154`, `1280-1281` | Nadie registra callbacks (0 refs en `api.magic_llm`). Líneas 119-135 sin cobertura. La doc dice que lo usa `api.magic_llm`, y es falso. No confundir con `debug/emitter.py:330`, que sí se usa (`debug/registry.py:99`). | DELETE | Clase, llamadas `emit` y el `.md`. Ninguna prueba (la de `tests/debug/test_debug_system.py:479` es del otro `CallbackEmitter`). | Ninguno | confirmado |
| LA-06 | Envoltorio `execute_graph_loop` | `agt_flow.py:433-489` | Solo lo usa `tests/hooks/test_runtime_config.py:17`, `:190`. | DELETE | Función e import. Cae una prueba de `test_runtime_config.py` (la de la línea 190; reescribir contra `run_agent`). | Ninguno | confirmado |
| LA-07 | `NodeConditional._template` | `NodeConditional.py:149-155` | Se compila y nunca se lee. `ConditionalNodeModel.py:190` ya valida la plantilla. | DELETE | Líneas 149-155. Ninguna prueba. | Ninguno | confirmado |
| LA-08 | Seguimiento de depuración antiguo (`NodeDebugInfo`, `GraphDebugFeedback`, `get_debug_info`) | `Node.py:62-68`, `:285-291`, `:341`, `:366`, `:413-503`, `:566`; `NodeInner.py:242`; `models/debug_feedback.py` (105 líneas) | Solo corre cuando no hay observador. `get_debug_info` tiene 0 llamadores. `GraphDebugFeedback` no se usa en código (solo en comentarios de `debug/collector.py`). Conservar `_safe_copy_dict`, que usa la ruta del observador (`Node.py:282`). | DELETE | Esos rangos y `debug_feedback.py`. Cae `tests/debug/test_node_debug_tracking.py` (3 pruebas). | Ninguno (0 refs en `api.magic_llm`) | confirmado |
| LA-09 | `NodeLLMHookContext`, `NodeMcpHookContext`, `NodeLoopHookContext` (obsoletos) | `hooks/flow_hooks.py:258-296` | Sin consumidores. Solo los importa una prueba de existencia. | DELETE | Clases y reexportaciones de `hooks/__init__.py`. Cae la prueba de `tests/hooks/test_flow_hooks.py:491-497`. Actualizar `docs/hooks/MIGRATION_GUIDE.md` y `CONTRACTS.md`. | Ninguno | confirmado |
| LA-10 | Ramas síncronas de reserva en `NodeLLM` | `NodeLLM.py:1064-1102`, `1267-1339` | Solo se activan si `magic_llm` no tiene métodos async, y siempre los tiene porque se instala desde `master`. Sin cobertura y sin pruebas. Es el único llamador del bucle síncrono de `magic-llm` (LL-03). | DELETE | Esos rangos y `docs/nodes/llm.md:123-130`. Ninguna prueba. | Ninguno | confirmado |
| LA-11 | Cuatro páginas de redirección de la wiki | `docs/wiki/ARCHITECTURE_AND_EXECUTION_MODEL.md`, `CONDITIONALS_AND_COMPATIBILITY.md`, `DEVELOPMENT_AND_TESTING.md`, `GRAPH_VALIDATION.md` (3-7 líneas) | Ningún enlace entrante. | DELETE | Los 4 archivos. | Ninguno | confirmado |
| LA-12 | Campo `master` del grafo | Solo docs: `docs/wiki/GRAPH_FORMAT.md:22`, `:39`; `USAGE_GUIDE.md:12`, `:101`; `EXECUTION_MODEL.md:30`; `PROJECT_OVERVIEW.md:63` | 0 refs en código. `AgentFlowModel` lo ignora (`extra='ignore'`). | DELETE (solo docs) | Menciones en la doc. | Ninguno | confirmado |
| LA-13 | Interruptor `ENABLE_TASK_SUBAGENTS`, `get_code_registry`, `_load_subagents_if_enabled` | `agt_flow.py:158-189`; `NodeLLM.py:589-625`; `docs/wiki/TASK_SUBAGENTS.md` | Nadie lo activa. `magic-llm` lo tiene apagado por defecto (`agent/config.py:17`). Depende de la capa YAML de `magic-llm` (LL-05). | DELETE, sujeto a la decisión de LL-05 | Ese código y la doc. Revisar pruebas de NodeLLM que importen `SubagentBundle` (sospecha: ninguna lo ejercita activado). | Ninguno | confirmado (uso); la decisión es de producto |
| LA-14 | `__version__ = "0.1.0"` de `hooks` | `magic_agents/hooks/__init__.py` | Versión propia desfasada de la del paquete (0.0.65). | DELETE | La constante. | Ninguno (sospecha: no se buscó en consumidores externos a fondo) | confirmado |
| LA-15 | `ChatNodeModel.message` | `ChatNodeModel.py:34` | `build` lo escribe (`agt_flow.py:790`) y `NodeChat` nunca lo lee. `magic-ui` lo tipa como "Legacy fallback". | DEPRECATE-THEN-DELETE | El campo, tras aviso. Quitarlo de `magic-ui/nodeModels.ts:364`. | Con `extra='forbid'`, un grafo guardado que lo traiga fallaría al construir. | confirmado; grafos guardados: sospecha |
| LA-16 | `ChatNodeModel.memory` | `ChatNodeModel.py:35`; avisos en `NodeChat.py:66-87` | Deprecación en curso; la doc pospone el borrado a la próxima versión mayor (`docs/nodes/chat.md:365`). | DEPRECATE-THEN-DELETE (en curso) | Campo y avisos. | Grafos guardados (sospecha) | confirmado |
| LA-17 | `HookNodeModel.hook_type` | `HookNodeModel.py:53`; eco en `NodeHook.py:96`, `:357` | Solo se repite en la salida. El catálogo de `magic-ui` lo escribe; la doc de `magic-ui` lo marca "ignored" (`src/App/Docs/content/nodes/logic.ts:288`). | DEPRECATE-THEN-DELETE | Campo, tras quitarlo del catálogo de `magic-ui`. | `magic-ui`, grafos guardados | confirmado |
| LA-18 | `EdgeHookConfig.hook_type` | `EdgeNodeModel.py:40-65` | Ya obsoleto con aviso desde `83232df` (2026-05-06). | DEPRECATE-THEN-DELETE (en curso) | Campo y aviso. | Grafos guardados (sospecha) | confirmado |
| LA-19 | `LlmNodeModel.iterate` | `LlmNodeModel.py:51`; `NodeLLM.py:1641-1647` | Probablemente redundante: `reset_iteration_nodes` (`reactive_executor.py:324-344`) ya limpia `_response` (sospecha). Pero lo escriben los 32 nodos `llm` de `magic-worlds-api` y su compilador lo exige. | DEPRECATE-THEN-DELETE: aceptarlo e ignorarlo primero | Campo, tras cambiar `magic-worlds-api` (`compiler.py:58`, `:116`) y los 26 grafos. | **Alto** si se borra de golpe: con `extra='forbid'`, los 26 grafos de producción fallarían en `build`. | confirmado (uso); redundancia: sospecha |
| LA-20 | Alias de campos | `TextNodeModel` `text/content`; `ParserNodeModel` `text/content/template`; `InnerNodeModel` `magic_flow/flow/graph/subgraph`; `FetchNodeModel` `url/endpoint`, `query/params`, `json_body/json_data`; `LlmNodeModel` `json_mode`, `max_output_tokens`; `ClientNodeModel.py:36-62` `provider`, `config`, `credentials`, `model_name` | Los usan `magic-ui` (`magic_flow` 41, `subgraph` 31, `model_name` 24, `json_mode` 13…), `magic-worlds-api` (`_NESTED_GRAPHS`) y `api.magic_llm` (`agt_flow.py:590`). | DEPRECATE-THEN-DELETE, con migración de grafos guardados | Un alias por campo, empezando por los que ningún consumidor escribe. | `magic-ui`, `magic-worlds-api`, `api.magic_llm`, grafos en base de datos | confirmado; base de datos: sospecha |
| LA-21 | Tubería de observadores (`ObserverRegistry`, `DefaultObserver`, `CompositeObserver`, `EmitterRegistry`) y `debug_callback`; `DEBUG_ENABLED` | `debug/registry.py:46-109`; `reactive_executor.py:586-598`, `1299-1311` (`DEBUG_ENABLED`, por defecto `'true'`, en `:587` y `:1300`) | Su única salida es `debug_callback`, y `api.magic_llm` pasa `debug_callback=None` (`agt_flow.py:1223`) y usa `DebugSSEHook`. Ningún nodo sobrescribe `get_debug_observer` (solo la base, `Node.py:393`), así que `CompositeObserver` es inalcanzable. `api.magic_llm` sí lee `graph.debug` y `resolved_debug_config.enabled` (`agt_flow.py:881-888`). | MERGE en hooks; `DebugConfig` sobrevive | `CompositeObserver` y la tubería sin salida. El kwarg `debug_callback`, con aviso (lo pasa `api.magic_llm`). Afecta a `tests/debug/` (unas 79 pruebas en 11 archivos; revisar una por una). | `api.magic_llm` (kwarg) | confirmado |
| LA-22 | `ChatNodeModel.handles` | `ChatNodeModel.py:36`; respaldo en `NodeChat.py:98` | `create_node` saca `handles` del `data` (`agt_flow.py:291`), así que con `build` el campo siempre llega vacío. | MERGE en los handles del nodo | El campo y el respaldo. | Ninguno vía `build` (sospecha para construcción directa) | confirmado |
| LA-23 | Dos planificadores (reactivo y de loop) | `execution/reactive_executor.py`: validación duplicada `438-461` frente a `1206-1229`; `GRAPH_START` `545-551` frente a `1267-1281`; observadores `586-598` frente a `1299-1311` | Ver MA-01. El de loop no emite `GRAPH_END` por `CallbackEmitter`. Loop con coordinación lanza `unsupported_coordination_topology` (`:496-497`). | MERGE; sobrevive el reactivo | Ejecutor de loop, tras portar loops. Pruebas de `tests/execution/loop/test_loop_execution.py` a migrar, no borrar. | Ninguno directo; `magic-worlds-api` no usa `loop` | confirmado |
| LA-24 | Cuatro entornos Jinja | `util/template_parser.py:8` (filtros `fromjson/tojson/regex`); `node_system/fetch_request.py:319-335`; `execution/condition_evaluator_jinja2.py:40`, `:76` (uno nuevo por llamada; variante `StrictUndefined`); `NodeConditional.py:152`; entornos solo de parseo en `condition_evaluator_jinja2.py:55`, `:83`, `util/fetch_template_validation.py:24`, `ConditionalNodeModel.py:190` | Ver MA-12. | MERGE; sobrevive el de `template_parser` | Entornos sueltos. | Un condicional que hoy falla por no tener `fromjson` empezaría a funcionar (cambio de comportamiento). | confirmado |
| LA-25 | Decorador de telemetría | `util/telemetry.py:36-100`, aplicado a todo `process` (`Node.py:197-200`) | **Defecto vivo.** Emite dos chunks `content` vacíos por nodo con tiempos en `extras.meta`. Sonda: grafo de 4 nodos con `debug: False` → `{'debug': 1, 'content': 10}`, 10 vacíos, 10 con `meta`. `magic-ui` lee `meta.execution_time`. | MERGE: llevar los tiempos a `NODE_END` (hook o depuración) y dejar de emitir contenido vacío | El decorador, tras mover los tiempos. | `magic-ui` y `api.magic_llm` si leen `meta` del stream (sospecha) | confirmado (sonda) |
| LA-26 | `contract_config` en modo `strict` | `AgentFlowModel.py:18-53` ("deferred to follow-up"; `strict_runtime` nunca se lee); `agt_flow.py:977-1017` solo registra en `warn`; `graph_validator.py:529` solo cambia la gravedad | `strict` se comporta como silencioso. `magic-worlds-api` exige `strict` y cree que bloquea. | KEEP-PENDING: terminar `strict` | — | `magic-worlds-api` depende de que bloquee | confirmado |
| LA-27 | `flow_state` en `run_agent` | `run_agent` (`agt_flow.py:1021-1087`) no lo acepta; `execute_graph` sí lo pasa | Lo leen `NodeInner.py:224`, `authored_tools.py:48` y las pruebas de hooks de arista (`chat_log.flow_state`). Ver MA-13. | KEEP-PENDING: añadir el parámetro o quitar `parent_state_mapping` | — | Ninguno | confirmado |
| LA-28 | `client_binding` / `client_factory` | `api.magic_llm`: `src/services/llm_execution.py:245-251`, `src/util/inline_execution_recovery.py:266`; `magic-agents`: `create_node` solo aplica dependencias a `memory` (`agt_flow.py:347-350`) | Es la "Gen B" sin implementar: en `api.magic_llm` hay pruebas `xfail(strict=True)` con el motivo "Gen B no implementado … ClientNodeModel rechaza client_binding (extra_forbidden)" (`tests/unit/test_messages_hook.py:19-22`, más `test_shared_skills_example.py:60`, `test_llm_usage.py:101`). `magic-worlds-api` envía `client_binding`, pero lo traduce antes (`llm_execution_transport.py:145-175`). | KEEP-PENDING | — | Si se implementa, las `xfail` estrictas pasan a fallar: es la señal esperada | confirmado |
| LA-29 | Loop con coordinación y loops anidados | `reactive_executor.py:496-497`; `tests/execution/loop/test_loop_execution.py:559-670` documenta que el loop anidado no itera | Limitación documentada en pruebas. | KEEP-PENDING (se resuelve con LA-23) | — | Ninguno | confirmado |
| LA-30 | `session_required` en `chat` | `ChatNodeModel.py:24`; solo se repite en el estado de depuración (`NodeChat.py:368`) | `docs/nodes/chat.md:360` lo deja como prioridad P2. | KEEP-PENDING | — | Ninguno | confirmado |
| LA-31 | `NodeMcpProxy` / `get_node_mcp` | `node_system/__init__.py:82-121` | Es el import diferido que respalda `node_system.NodeMcp`, que importa `agt_flow.py:59`. Motivo en `mcp/__init__.py:1-20`: evitar la cadena `mcp` → `pydantic_settings`. Medido: `NodeMcp` unos 470 ms acumulados frente a unos 270 ms de `node_system`. Prueba: `tests/graph/test_factory_mcp.py:273`. Nota: `mcp==2.3.0` ya es dependencia obligatoria (`setup.cfg`, commit `1900ca7`), así que el ahorro es de tiempo, no de dependencia. | KEEP | — | — | confirmado |
| LA-32 | Presets de diseño de UI y posiciones | `node_system/__init__.py:18-60` (`LAYOUT_PRESETS`, `ALLOWED_PRESETS`, `resolve_preset`), `arrange_with_sizes`, `assign_node_positions`, `sort_nodes` (lo usa `build`, `agt_flow.py:774`) | `api.magic_llm` usa `arrange_with_sizes` (8), `resolve_preset` (4), `ALLOWED_PRESETS` (6). | KEEP. Moverlo a `api.magic_llm` cuando se ataque MA-17. Se pueden quitar de `__all__` `perform_topological_sort`, `sort_edges_by_nodes_order`, `assign_node_positions` y `LAYOUT_PRESETS` (uso solo interno). | — | `api.magic_llm` | confirmado |
| LA-33 | Frames `type: debug` en el stream | `reactive_executor.py` | `api.magic_llm` los consume (`agt_flow.py:1401-1440`: `HOOK_RESULT`, `TOOL_CALL`, `TOOL_RESULT`). | KEEP | — | — | confirmado |
| LA-34 | Recorder (almacenamiento durable) | `execution/recorder`, `storage`, `recovery` | Muy usado por `api.magic_llm`. | KEEP | — | — | confirmado |
| LA-35 | `FlowHooks`, `HookRegistry`, `RuntimeConfig`, `DebugSSEHook` | `hooks/` | `api.magic_llm` usa `LangfuseHook` y `_AgentExecutionStatus` sobre `FlowHooks`, y `DebugSSEHook` (`agt_flow.py:1110-1117`). | KEEP | — | — | confirmado |
| LA-36 | `DebugConfig` | `debug/config.py` | `api.magic_llm` lee `graph.debug` y `resolved_debug_config.enabled`. | KEEP | — | — | confirmado |
| LA-37 | `coordination/persistence.py` | Cobertura 33 % | Lo usa `coordination/invocation.py:215` (motor de mensajería en base de datos), de 2026-10. | KEEP (falta endurecerlo y cubrirlo con pruebas) | — | — | confirmado |

## Manifiesto de limpieza: magic-llm

Rutas relativas a `/home/andres/PycharmProjects/magic-llm`.

| ID | Candidato | Dónde | Evidencia de uso o de trabajo pendiente | Veredicto | Qué se borra y qué pruebas caen | Riesgo para consumidores | Estado |
|---|---|---|---|---|---|---|---|
| LL-01 | `download_embedding_search_model`, `download_tagger_model`, `download_tags_dictionary` | `magic_llm/__init__.py:220-257` | Lanzan `NotImplementedError` desde el commit inicial `06f8046` (2024-01-04). 0 consumidores. | DELETE | Los 3 métodos. Ninguna prueba. | Ninguno | confirmado |
| LL-02 | Adaptadores de herramientas obsoletos y kwarg `adapter=` | `magic_llm/agent/adapters/*` (399 líneas) y `agent/tool_adapters.py` (144); `self._adapter` se asigna en `agent_loop.py:133-135` y `async_agent_loop.py:164-166` y nunca se lee | Obsoletos desde `66a9641` (2026-05-17). Ningún consumidor pasa `adapter=`. | DELETE | Esos archivos y el kwarg. Caen `tests/test_tool_adapters.py` (49) y `tests/test_gemini_tool_adapter.py` (20), y partes de `test_agent_loop.py` (`adapter=` en `:478`, `:1428`), `test_async_agent_loop.py:101`, `test_gemini_tool_integration.py`, `test_nested_llm_node.py`, `test_gemini_tool_e2e_provider.py`. | Ninguno | confirmado |
| LL-03 | Bucle de agente síncrono: `AgentLoop`, `MagicLLM.run_agent`, `run_agent_stream` | `magic_llm/agent/agent_loop.py` (742 líneas); `magic_llm/__init__.py:326`, `:435` | Único llamador: las ramas muertas de `NodeLLM` (LA-10). Ningún consumidor externo. La doc lo presenta como entrada principal: `README.md:41`, `:138`, `:164`, `:173`; `docs/agents/index.md:8-25`; `tool-calling.md`; `budget-hooks.md`; `request-integrity.md:11`. | DELETE, después de LA-10 | Archivo y métodos; reescribir esa doc con `run_agent_async`/`run_agent_stream_async`. Pruebas: `test_agent_loop.py` (87 pruebas, 56 refs síncronas: portar las que cubren comportamiento compartido), `test_agent_wrapper_defaults.py` (5), y partes de `test_gemini_tool_integration.py`, `test_openai_responses.py`, `test_agent_loop_control.py`, `test_final_answer_call.py`, `test_async_agent_loop.py` (2), `test_provider_attempt_control.py` (1), `test_agent_loop_integration_smoke.py`, `test_agent_safety_regressions.py`, `test_tool_execution_options.py`. | Ninguno | confirmado |
| LL-04 | Métodos síncronos de motor, interceptores síncronos y `nest_asyncio` | `engine/base_chat.py:120` (`_execute_callback_sync`), `:418` (`sync_intercept_stream_generate`), `:588` (`sync_intercept_generate`); `is_running_in_jupyter`; `MagicLLM.list_models` síncrono; dependencia `nest-asyncio` (`setup.cfg:30`) | **Se usan fuera.** `magic-reports` llama a `generate` y `stream_generate` (`start.py:284`, `:512`). `DeepResearch` llama a `embedding` síncrono (`embeddings.py:421`). El plan de rendimiento de `api.magic_llm` cita a `magic-reports` como contrato de la librería. | DEPRECATE-THEN-DELETE, nombrando `magic-reports` y `DeepResearch` | Tras migrar esos dos a async o fijarlos a un tag. Pruebas síncronas de motores (a contar al hacerlo). | `magic-reports`, `DeepResearch` (instalan `git@master`: se rompen en la siguiente instalación) | confirmado |
| LL-05 | Capa YAML de subagentes: `loader.py` (239), `registry.py` (229), `binder.py` (188), `bundle.py` (145), `decorator.py` (104), `definitions.py` (121) y parte de `errors.py` | `magic_llm/agent/` | Añadida en `d707135` (2026-04-23) y `3bcb1cb` (2026-04-25); desde entonces solo refactors. 0 consumidores externos. Apagada por defecto en los dos repos (`agent/config.py:17`; LA-13). Documentada como funcionalidad (`README.md:41`, `docs/agents/subagents.md`). `docs/external/magic-llm.md` ML-6: `load_subagents` devuelve vacío sin avisar. | DELETE, **decisión de producto** (junto con LA-13). Conservar `TaskExecutor`, `TaskManifest`, `register_task`, `DEPTH`. | Esos archivos. Caen `test_binder.py` (23), `test_bundle.py` (20), `test_decorator.py` (19), `test_load_subagents.py` (21), `test_manifest_loader.py` (19), `test_subagent_registry.py` (23): 125 pruebas. | Ninguno externo; `magic-agents` importa `SubagentBundle` (`NodeLLM.py:23`) | confirmado (uso); intención: sospecha |
| LL-06 | Tokenizador `from_file`, `from_hf` y dependencia `tokenizers` | `magic_llm/util/tokenizer.py:5`, `:11`; `setup.cfg:25` | Sin uso fuera de una prueba. `from_openai` sí se usa (`ModelChat`, `agent/request.py`, `util/private_limits.py`, `magic-agents` `coordination/invocation.py:37-41`, `DeepResearch`). `tokenizers` solo lo importa `tokenizer.py:2`. | DELETE | Las dos funciones y la dependencia. Cae la prueba `from_hf` de `tests/test_tokenizer.py` (1 de 2). | Ninguno | confirmado |
| LL-07 | Guardas `TOOL_WIRING_NOT_IMPLEMENTED` en Azure | `engine/engine_azure.py:106-133` | El chat de Azure lanza `NotImplementedError` de todos modos (`:103-138`; `docs/providers/azure.md`). La guarda no añade nada. | DELETE | Las llamadas a `guard_tools_supported` en Azure. | Ninguno | confirmado |
| LL-08 | Bucle de reintento antiguo (stream async) | `engine/base_chat.py:297-411`; `retries=3` por defecto (`:65`) | **Defecto vivo, no código muerto.** Al reintentar a mitad de stream vuelve a emitir desde el principio. Sonda: motor falso que emite "Hola " y falla una vez → salida `'Hola Hola mundo'`, 2 llamadas. Es la ruta por defecto para `callbot`, `api_if_game`, `cline-x`, `DeepResearch`, `magic-reports`, llamadas directas de `api.magic_llm` sin control, y `NodeLLM` sin coordinación (`execution/llm_storage.py:216-219`; `NodeLLM.py:896-898`). `ColWrite-api` usa la ruta controlada. Ver ML-02. | MERGE en la semántica controlada (`attempt_control`): no reintentar después del primer chunk emitido | La rama antigua, cuando la controlada sea la única. Pruebas de la controlada: `tests/test_provider_attempt_control.py:261-500`. Las ramas de fallo antiguas (`:357-364`, `:382-387`) no tienen cobertura. | Todos los consumidores directos; cambio de comportamiento deseado | confirmado (sonda) |
| LL-09 | `ModelChat.get_messages` con recorte de historial | `model/ModelChat.py:346-420` | Descarta mensajes `user`/`assistant` sin avisar y conserva los demás; puede dejar mensajes `tool` huérfanos (sospecha). `magic-agents` ya recorta (`node_system/utils.py:257-364`) y además pasa `max_input_tokens` a `ModelChat` (`NodeChat.py:109`): se recorta dos veces con estimadores distintos. `api.magic_llm` copia `max_input_tokens` (`src/util/llm.py:886-887`). Ver ML-01. | MERGE; sobrevive el recorte explícito de `magic-agents`, y `get_messages` debe rechazar en lugar de recortar | El recorte de `get_messages`. | Consumidores que dependan del recorte implícito (sospecha) | confirmado |
| LL-10 | Estimadores de tokens duplicados | `util/tokenizer.py:17` `from_openai` (gpt-4o) frente a `magic-agents` `node_system/utils.py:15-68` (tiktoken propio, gpt-5/cl100k) | Ver la sección D de 02. | MERGE; un solo estimador aproximado | — | Ninguno | confirmado |
| LL-11 | Parser propio de EventStream | `util/eventstream.py` (223 líneas, cobertura 78 %) | Lo usa el motor Amazon. `botocore` ya es dependencia (`setup.cfg:18`) y trae su propio parser (sospecha: no se comprobó que encaje). | MERGE con `botocore.eventstream` (sospecha) | — | `api.magic_llm` usa Amazon para Polly (TTS), no para chat | sospecha |
| LL-12 | Nodos LLM anidados (`ENABLE_NESTED_LLM_NODES`) | `agent/config.py:23` (apagado) | La revisión de `.dev/` indica que los bucles hijos no heredan `request_guard`, `provider_attempt_control`, `control` ni `tool_result_observer` (`agent/task_executor.py:493-531`). | KEEP-PENDING | — | — | confirmado (flag); herencia: leída en `.dev`, sin reverificar |
| LL-13 | Defectos ML-1 a ML-6 de `docs/external/magic-llm.md` (en `magic-agents`) | ML-1 `engine/attempt_control.py:365-379` (los callbacks pueden sustituir la cancelación); ML-2 `model/ModelChat.py:82-83` (`set_system` inserta en vez de reemplazar); ML-3 `asyncio.wait_for` en `agent/task_executor.py:453`, `agent/tool_executor.py:488`, `util/python_executor.py:119`; ML-4 nombres privados usados por `magic-agents` (`CURRENT_TOOL_CALL` `tool_executor.py:37`, `_inline_local_refs` `engine/tooling.py:70`, `AsyncAgentLoop._response_json` `async_agent_loop.py:323`); ML-5 `AgentHooks` síncronos; ML-6 `load_subagents` vacío sin avisar | Siguen abiertos en 0.1.55. | KEEP-PENDING (corregir aguas arriba) | — | — | confirmado |
| LL-14 | Discovery de modelos (3.025 líneas en `engine/discovery/`) | — | `api.magic_llm` lo usa: `get_adapter(...).async_discover()` (`src/util/discovery_client.py:26-36`, `:277`). | KEEP. `MagicLLM.list_models` síncrono va con LL-04. | — | — | confirmado |
| LL-15 | SigV4 | `util/sigv4.py` (211 líneas) | Envuelve `botocore` `SigV4Auth`; no es una implementación propia. | KEEP | — | — | confirmado |
| LL-16 | Motor Anthropic | `engine/engine_anthropic.py:223` (`anthropic-version: 2023-06-01`), `:229-239` (betas `messages-2023-12-15`, `pdfs-2024-09-25`, `prompt-caching-2024-07-31`), `:385` (`max_tokens` 4096 por defecto), `:154-195` (solo maneja deltas `text` e `input_json_delta`) | Se usa. Según la referencia actual de la API, PDF y caché de prompts ya no necesitan cabecera beta. Se pierden los bloques de razonamiento y sus firmas; los modelos recientes exigen devolverlos sin cambios, y quitarlos puede dar 400 (sospecha). Los parámetros de muestreo dan 400 en los modelos más nuevos (sospecha de impacto). Ver ML-04. | KEEP (arreglar) | — | — | confirmado (código); efecto en la API: sospecha |
| LL-17 | Motores sin herramientas: Amazon, Cohere, Cloudflare | `engine/tooling.py:624-637` (`guard_tools_supported`); `engine_cloudflare.py:48`; `engine_cohere.py:50` (API v1); `engine_amazon.py` | Limitación documentada. Amazon y Azure se usan para audio en `api.magic_llm`. Cohere y Cloudflare: uso desconocido; dependería del catálogo de modelos en base de datos (sospecha). | KEEP | — | — | confirmado (código); uso: sospecha |
| LL-18 | Motor Azure (solo voz) | `engine/engine_azure.py` | `api.magic_llm` lo usa para voz (`src/routes/audio.py:189-191`). | KEEP | — | — | confirmado |
| LL-19 | Cliente `fallback` del motor | `engine/base_chat.py:186-197`; cadena en `engine/attempt_control.py:178-202`; `is_fallback` | No se encontró ningún consumidor que pase `fallback=` (sospecha). Coste bajo. | KEEP | — | — | sospecha |
| LL-20 | `TaskExecutor`, `TaskManifest`, `register_task`, `DEPTH`, `AgentBudget`, `AgentState` | `magic_llm/agent/` | `ColWrite-api` usa `DEPTH`, `AgentBudget`, `AgentState` y `TaskExecutor` (en pruebas). | KEEP | — | — | confirmado |

## Desacuerdos con la pasada anterior

| Candidato anterior | Por qué no es código muerto | ID |
|---|---|---|
| `NodeMcpProxy` / `get_node_mcp` | Es el mecanismo de import diferido de `NodeMcp`, que importa `agt_flow.py:59`; tiene prueba. | LA-31 |
| Deriva de `client_binding` / `client_factory` | Es la Gen B pendiente, con `xfail` estrictas que esperan esa implementación. | LA-28 |
| `contract_config` strict ≈ shadow | `magic-worlds-api` exige `strict`. Es trabajo pendiente: hay que terminarlo, no borrarlo. | LA-26 |
| Indicador `iterate` | Lo escriben los 32 nodos `llm` de `magic-worlds-api` y su compilador lo exige. Borrarlo rompe los 26 grafos. | LA-19 |
| `flow_state` nunca se pasa | Lo leen `NodeInner`, las herramientas escritas por el autor y los hooks de arista. Falta exponerlo. | LA-27 |
| `debug_callback` y frames de depuración | `api.magic_llm` pasa el kwarg y consume los frames `debug`. | LA-21, LA-33 |
| Recorder, `FlowHooks`, `DebugSSEHook` | Los usa `api.magic_llm`. | LA-34, LA-35 |
| Presets de diseño de UI | `api.magic_llm` usa `arrange_with_sizes`, `resolve_preset` y `ALLOWED_PRESETS`. | LA-32 |
| Métodos síncronos de motor e interceptores | `magic-reports` y `DeepResearch` los llaman. | LL-04 |
| Bucle de reintento antiguo | Es la ruta por defecto de casi todos los consumidores y tiene un defecto: hay que arreglarlo, no borrarlo. | LL-08 |
| Discovery (unas 3.000 líneas) | `api.magic_llm` lo usa. | LL-14 |
| SigV4 propio | Usa `botocore` `SigV4Auth`; solo el parser de EventStream es propio. | LL-15, LL-11 |

## Duplicados y superviviente

| Concepto | Copias | Superviviente | Estado |
|---|---|---|---|
| Planificador de grafos | reactivo y de loop (`reactive_executor.py`) | reactivo (LA-23) | confirmado |
| Entorno Jinja | 4 entornos con filtros distintos y 4 solo de parseo | el de `util/template_parser.py` (LA-24) | confirmado |
| Recorte de historial | `ModelChat.get_messages`; `node_system/utils.py:257-364`; `NodeChat.py:109` | recorte explícito de `magic-agents`; `get_messages` rechaza (LL-09) | confirmado |
| Estimación de tokens | `magic_llm/util/tokenizer.py:17`; `magic_agents/node_system/utils.py:15-68` | uno, en `magic-llm` (LL-10) | confirmado |
| Reintentos de proveedor | bucle antiguo (`base_chat.py:297-411`) y controlado (`attempt_control.py`) | controlado (LL-08) | confirmado |
| `CallbackEmitter` | `agt_flow.py:111` (sin uso) y `debug/emitter.py:330` | el de `debug/` mientras exista la tubería; LA-05 borra el otro | confirmado |
| Bucle de agente | `AgentLoop` síncrono y `AsyncAgentLoop` | `AsyncAgentLoop` (LL-03) | confirmado |
| Salida de depuración | frames `debug`, `ObserverRegistry`, `FlowHooks`, `NodeDebugInfo`, `CallbackEmitter`, `debug_callback`, recorder, telemetría, `DEBUG_ENABLED` | hooks (`FlowHooks`/`RuntimeConfig`) + frames `debug` + recorder + `DebugConfig` (LA-05, LA-08, LA-21, LA-25) | confirmado |
| Validación del grafo | `reactive_executor.py:438-461` y `1206-1229` | una, con LA-23 | confirmado |
| Parser de EventStream | `util/eventstream.py` y `botocore.eventstream` | `botocore` (LL-11) | sospecha |

## Trabajo pendiente encontrado

### Marcadores en código

| Archivo:línea | Qué dice | Relación |
|---|---|---|
| `magic-agents/magic_agents/node_system/NodeLLM.py:1198`, `:1242`, `:1446`, `:1475` | TODO: verificar que `on_llm_end` lleve tokens de caché, razonamiento y audio (también `docs/nodes/llm.md:137`) | contabilidad de uso |
| `magic-agents/magic_agents/util/handle_registry.py:538` | modo `strict` aplazado | LA-26 |
| `magic-agents/magic_agents/util/handle_registry.py:556`, `:567` | mapear alias de handle a puertos canónicos (P2) | LA-20 |
| `magic-agents/magic_agents/util/graph_validator.py:351`, `:414` | handles desconocidos como error en `strict`, aplazado | LA-26 |
| `magic-agents/magic_agents/models/factory/AgentFlowModel.py:29-30` | `strict` y `strict_runtime` (fase 4) aplazados | LA-26 |
| `magic-agents/magic_agents/models/factory/Nodes/McpNodeModel.py:114` | se ignora `server.instructions` de MCP | MCP |
| `magic-agents/magic_agents/mcp/discovery.py:28`, `:218` | notificación `tools/list_changed` para la v2 | MCP |
| `magic-agents/magic_agents/hooks/emit_context.py:137` | marcador de un mecanismo de feedback futuro | hooks |
| `magic-llm/magic_llm/agent/registry.py:8`, `:29` | backends de registro v2 (base de datos o API) | LL-05 |

En `magic-llm` no hay ningún `TODO`, `FIXME`, `XXX` ni `HACK` en código ni en docs (`grep -rnE "\b(TODO|FIXME|XXX|HACK)\b"`). **confirmado**

### Pendiente en documentos

| Documento | Qué queda pendiente | Estado |
|---|---|---|
| `magic-agents/docs/nodes/hook.md:68`; `NodeHook.py:303`; `node_system/python_code_runner.py:9`, `:106-108` | `NodeHook` ejecuta con `exec()` sin aislamiento; el ejecutor de Python declara "NOT a security boundary" | confirmado |
| `magic-agents/docs/hooks/PROTOCOL.md:96-110` | cinco hooks de `NodeInner` diseñados y sin implementar | confirmado |
| `magic-agents/docs/JSON_CONTRACT.md:822-866` | limitaciones conocidas de `memory`; integración con disparadores de Codex aplazada | confirmado |
| `magic-agents/docs/nodes/chat.md:356-365` | fuera de alcance: `session_required` (P2), truncado `middle`, presupuesto multimodal (P3), borrado de `memory` en la próxima versión mayor | confirmado |
| `magic-agents/docs/wiki/VALIDATION.md:44`, `:74-76`; `docs/nodes/memory.md:9` | validaciones y comportamiento de memoria aplazados | confirmado |
| `magic-agents/docs/external/magic-llm.md` | ML-1 a ML-6 abiertos (LL-13) | confirmado |
| `magic-llm/.dev/.rdd/22-11-26/agentic-loops-integration/review.md` (sin commit) | anunciar una herramienta no equivale a autorizarla; el checkpoint se guarda después del efecto; los bucles hijos no heredan políticas (`task_executor.py:493-531`); `budget_cascade` en `false` por defecto; 150 iteraciones sin topes por defecto | leído en `.dev`, sin reverificar (sospecha) |
| `magic-llm/docs/providers/{anthropic,cohere,cloudflare,google}.md:23` (google `:100`), `amazon.md:41`, `azure.md:28` | `embedding()` devuelve `None` en lugar de fallar con un error claro. Choca con la regla de rechazar con error. | documentado; código no revisado (sospecha) |
| `api.magic_llm/docs/performance_optimization_plan.md` (sin commit) | Gen B (`client_binding`, plan de `llm_execution`) "No existe en src" | confirmado |

## Documentación obsoleta

| Documento | Problema | Estado |
|---|---|---|
| `magic-agents/AGENTS.md` (sin commit) | Dice que la suite de `magic-llm` está en `test/` y cita `test/test_openai_responses.py`; el directorio real es `tests/` | confirmado |
| `magic-agents/docs/wiki/DEVELOPMENT.md:20-22` | Da por hecho que `.gitignore` excluye `examples/` y `Makefile`; ese `.gitignore` no está commiteado | confirmado |
| `magic-agents/docs/hooks/CALLBACK_EMITTER.md` | Dice que `api.magic_llm` usa el `CallbackEmitter` de módulo; tiene 0 usos (LA-05) | confirmado |
| `magic-agents/docs/wiki/VALIDATION.md:92`, `:97` | Documenta `detect_cycles` (LA-04) | confirmado |
| `magic-agents/docs/wiki/GRAPH_FORMAT.md:22`, `:39`; `USAGE_GUIDE.md:12`, `:101`; `EXECUTION_MODEL.md:30`; `PROJECT_OVERVIEW.md:63` | Documentan el campo `master`, que el código ignora (LA-12) | confirmado |
| `magic-agents/docs/JSON_CONTRACT.md:769` | Dice que solo bloquea `GraphValidationError`; `reactive_executor.py:448` bloquea tres tipos | confirmado |
| `magic-agents/docs/nodes/llm.md:123-130` | Documenta las ramas síncronas muertas (LA-10) | confirmado |
| `magic-agents/docs/wiki/TASK_SUBAGENTS.md` | Documenta un interruptor que nadie activa (LA-13) | confirmado |
| `magic-agents/docs/hooks/MIGRATION_GUIDE.md`, `CONTRACTS.md` | Citan los contextos de hook obsoletos (LA-09) | confirmado |
| `magic-agents/docs/external/README.md` | Dice `magic-llm` 0.1.54; la versión actual es 0.1.55 | confirmado |
| `magic-agents/magic_agents/hooks/__init__.py` | `__version__ = "0.1.0"`, independiente del paquete (LA-14) | confirmado |
| `magic-agents/docs/wiki/*` (4 páginas de redirección) | Sin enlaces entrantes (LA-11) | confirmado |
| `magic-llm/README.md:41`, `:138`, `:164`, `:173`; `docs/agents/index.md:8-25`; `tool-calling.md`; `budget-hooks.md`; `request-integrity.md:11` | Presentan `run_agent` síncrono como entrada principal; ningún consumidor la usa (LL-03) | confirmado |
| `magic-llm/README.md:41`; `docs/agents/subagents.md` | Anuncian los subagentes YAML como funcionalidad; están apagados por defecto y nadie los usa (LL-05) | confirmado |
| `api.magic_llm/docs/node_types.md:81`, `:387` | Presentan `client_binding` como actual; las pruebas dicen que la Gen B no existe (LA-28) | confirmado |
| `DeepResearch` (docstring) | Cita `magic_llm.util.agentic.run_agentic`, borrado en `ada70f2` | confirmado |

Una búsqueda de símbolos citados en la doc de `magic-agents` (`docs/**/*.md` frente al código) no encontró ningún símbolo inexistente sin aviso: `docs/hooks/PERSISTENCE.md` señala los tipos que faltan aguas arriba y `PROTOCOL.md` marca los hooks sin implementar. **confirmado**

## Superficie pública y exportaciones sin consumidor

| Paquete | Exportaciones con consumidor | Exportaciones sin consumidor externo | Estado |
|---|---|---|---|
| `magic_agents` (raíz) | `run_agent` (`magic_agents/__init__.py`) | — | confirmado |
| `magic_agents.node_system` | nodos, `sort_nodes`, `build_graph`, `arrange_with_sizes`, `resolve_preset`, `ALLOWED_PRESETS` | `detect_cycles` (LA-04), `perform_topological_sort`, `sort_edges_by_nodes_order`, `assign_node_positions`, `LAYOUT_PRESETS` (uso solo interno; quitar de `__all__`) | confirmado |
| `magic_agents.hooks` | `FlowHooks`, `HookContext`, `RuntimeConfig`, `DebugSSEHook`, `GraphPersistenceHook`, `AssistantMessageContext` | `ExecutionPersistencePort`, `EmitInterface`, `HookContextFactory` (interno), contextos obsoletos (LA-09) | confirmado |
| `magic_agents.debug` | `DebugConfig` | casi todo: `LogEmitter`, `DebugCaptureHook`, `get_preset`, `PRESETS`, `GraphExecutionSummary`, `BaseObserver`, `CompositeObserver`, `DebugEmitter`, `DebugTransformer`… (LA-21) | confirmado |
| `magic_agents` (otros que usa `api.magic_llm`) | `build`, `create_node`, `validate_graph`, `execution.storage`/`recorder`/`recovery`, el privado `llm_storage._tool`, `NodeLLM`, `NodeChat`, `NodeFetch`, `NodeSendMessage`, `Node`, `LlmNodeModel`, `ChatNodeModel`, `HookNodeModel`, `ContractConfig`, `AgentFlowModel`, modelos y validación de coordinación, `skills.validate_skills_topology`, `env_resolver`, `QdrantVectorDB`, `mcp.errors.ToolNameCollisionError`, `messages_hook` | — | confirmado |
| `magic_llm.agent` | `AsyncAgentLoop`, `ToolExecutor`, `AgentBudget`, `AgentState`, `DEPTH`, `TaskExecutor`, `CanonicalToolCall`, `ToolResult`, `SubagentBundle` (`magic-agents`), `PARENT_BUDGET` (solo un comentario en `api.magic_llm` `src/hooks/content_token_buffer.py:149`), `AgentRequestContext` (pruebas de `magic-agents`) | `TaskError`, `TaskBudget`, `TaskState`, `ResultNormalizer`, `GLOBAL_DEPTH` y sus `get/increment/decrement/reset_global_depth`, `PARENT_STATE`/`PARENT_HOOKS` (solo pruebas de `magic-agents`), `BoundSubagent`, `ManifestLoader`, `ManifestLoadError`, `SubagentRegistry`, `RegistryBackend`, `Binder`, `subagent`, `register_callable`, `is/enable/disable_subagents`, `ENABLE_SUBAGENTS`, `MAX_SUMMARY_LENGTH`, `DEFAULT_MAX_CONCURRENCY`, `DEFAULT_MAX_DEPTH`, flags de anidado, `MAX_GLOBAL_DEPTH`, `DuplicateSubagentError`, `SubagentValidationError`, `BinderValidationError`, `UnknownSubagentError` | confirmado |
| `magic_llm.engine` | los 7 motores; `EngineOpenAI` en pruebas de `api.magic_llm` y en `ColWrite-api` | en `magic-agents` solo los importa el código muerto de LA-03 | confirmado |
| `magic_llm.model` | `ModelChat`, `ModelChatResponse`, `ModelEmbeddingResponse` | — | confirmado |
| `magic_llm.util` | `is_async_callable`; `tokenizer.from_openai` | `from_file`, `from_hf` (LL-06) | confirmado |
| `magic_llm` (`MagicLLM`) | `llm.*` async, `run_agent_async`/`run_agent_stream_async`, `async_audio_speech`; síncronos en `magic-reports` y `DeepResearch` | `download_*` (LL-01), `run_agent`/`run_agent_stream` (LL-03), `list_models` síncrono (LL-04) | confirmado |

Nombres privados que usan los consumidores y que bloquean refactors: `llm_storage._tool` y `_request_options` (`api.magic_llm`), `_loop_shared._build_initial_chat` (`ColWrite-api`), y `CURRENT_TOOL_CALL`, `_inline_local_refs`, `AsyncAgentLoop._response_json` (`magic-agents`, ML-4). **confirmado**

## Inventario de pruebas

| Repo | Comando | Resultado | Duración | Credenciales | Archivos |
|---|---|---|---|---|---|
| `magic-agents` | `env OPENAI_API_KEY= OPENROUTER_API_KEY= SERPER_API_KEY= JINA_API_KEY= .venv/bin/python -m pytest --strict-config --strict-markers tests/ --timeout=30 -m 'not needs_api and not credential_gated' -q -p no:cacheprovider` | 2.737 pasan, 1 omitida (`test_chat_file_attachments.py:270`, falta `pdf_inspector`), 4 deseleccionadas (`tests/live/test_live_graphs.py`, necesitan claves) | 32,18 s (35 s de reloj), Python 3.14.4 | ninguna con ese filtro | 188 |
| `magic-llm` | `.venv/bin/python -m pytest -q -p no:cacheprovider --no-cov` | 2.041 pasan, 330 deseleccionadas (`provider_functional`; 24 también `provider_health`) | 7,80 s (9 s de reloj) | ninguna con la selección por defecto | 113 |

Las 330 deseleccionadas de `magic-llm`, por archivo: `test_engine_models_providers` 228, `function_calling` 27, `discovery_smoke` 24, `image` 18, `embedding` 10, `pydantic_tools` 9, `audio` 7, `error_handle` 4, `gemini e2e` 2, `tokenizer` 1. Necesitan `MAGIC_LLM_KEYS` y red. **confirmado**

Cobertura (ejecutada con `coverage` desde un directorio temporal; el `.coverage` de los repositorios no se tocó):

| Repo | Total | Zonas más bajas |
|---|---|---|
| `magic-agents` | 84,60 % | `VectorDBProtocol` 0 % (protocolo), `coordination/persistence.py` 33,4 %, `debug/composite_observer` 43,8 %, `debug/emitter` 44,6 %, `execution/llm_storage` 55 %, `primitive_coercion` 57,5 %, `debug_feedback` 61 %, `recovery` 64 %, `hooks/persistence` 68 %; `NodeLLM` 83 % (ramas síncronas `1066-1102`, `1269-1339` sin cubrir); `agt_flow` 91 % (`CallbackEmitter` `119-135` sin cubrir); `reactive_executor` 91 % |
| `magic-llm` | 86,84 % (`fail_under` 78) | adaptadores anthropic 50 % y gemini 52 % (LL-02), `private_http` 57 %, `tokenizer` 57 %, `errors` 69 %, `engine_azure` 70 %, `base_provider` 71 %, `engine_google` 72 %, `engine_anthropic` 74 %, `eventstream` 78 %; ramas de fallo del reintento antiguo `base_chat.py:357-364`, `382-387` sin cubrir |

Huecos de cobertura que importan para este plan:

- **Ninguna prueba cubre la repetición del reintento antiguo (LL-08).** La sonda la reproduce en 20 líneas: un `BaseChat` falso con `@BaseChat.async_intercept_stream_generate` que emite "Hola ", lanza `ConnectionError` en la primera llamada y luego emite "mundo", con `retries=3` y `retry_config.delay = 0`. **confirmado**
- **Ninguna prueba fija que el stream público no lleve chunks vacíos (LA-25).** La sonda: un grafo `user_input` → `text` → `parser` → `end` con `debug: False`, contando eventos de `run_agent`. **confirmado**
- `tests/nodes/python_exec/test_process_groups.py::test_code_runner_reaps_descendants_for_every_exit_path[success]` falló una vez bajo `coverage` (`ProcessLookupError` en `:79`) y pasa sin `coverage`: prueba inestable (sospecha).
- `contract_config: strict` no tiene ninguna prueba que exija que bloquee (LA-26). **confirmado**
- Las pruebas no corren en Python 3.11, que es el mínimo declarado (`python_requires >=3.11`). No se probó.

## Riesgos y orden seguro

1. **Antes de borrar.**
   - Commitear `magic-agents/.gitignore` y `AGENTS.md` (decisión del dueño), corrigiendo antes `test/` → `tests/`.
   - Fijar en un tag los consumidores que instalan `git@master` y no se van a migrar enseguida: `magic-reports`, `DeepResearch`, `cline-x`, `ColWrite-api`, y el Docker de `api.magic_llm`.
   - Declarar `magic_llm` en `callbot/requirements.txt`.
2. **Borrados sin consumidor** (un commit por ID, las dos suites en verde y además la de `api.magic_llm`): LA-01 a LA-09, LA-11, LA-12, LA-14, LL-01, LL-02, LL-06, LL-07.
3. **Bucle síncrono en orden.** Primero LA-10 (el único llamador), luego LL-03 y la reescritura de la doc de `magic-llm`. Portar a async las pruebas de `test_agent_loop.py` que cubren comportamiento compartido antes de borrar.
4. **Arreglar los defectos vivos, con prueba primero:**
   - LL-08: no reintentar después del primer chunk emitido.
   - LA-25: tiempos fuera del stream de contenido. Avisar a `magic-ui` (`meta.execution_time`).
   - LL-16: Anthropic.
5. **Decisión de producto sobre subagentes:** LL-05 y LA-13 juntos. Si se borran, caen 125 pruebas de `magic-llm` y la doc `docs/agents/subagents.md`.
6. **Deprecaciones con aviso** (LA-15 a LA-20, LA-21 kwarg, LL-04). Orden:
   - Aceptar e ignorar en `magic-agents`.
   - Migrar `magic-ui`, `magic-worlds-api` (`iterate`, alias de subgrafo) y los grafos guardados en base de datos.
   - Migrar `magic-reports` y `DeepResearch` a async.
   - Borrar.
   - Riesgo principal: `extra='forbid'` convierte cualquier campo borrado en un fallo de `build` para grafos ya guardados.
7. **Fusiones grandes** (LA-23, LA-24, LA-21, LL-09, LL-10): después de lo anterior. Primero las pruebas de comportamiento: loop anidado, condicionales con `fromjson`, recorte que rechaza en vez de truncar.
8. **Pendiente que no se toca en la limpieza:** LA-26 a LA-30, LL-12, LL-13. Al implementar LA-28, las `xfail(strict=True)` de `api.magic_llm` fallarán: es la señal esperada.

Riesgos transversales:

- **Sin versiones fijadas,** cualquier commit en `master` llega a todos los consumidores. **confirmado**
- **Grafos guardados:** el contenido de la base de datos de `api.magic_llm` no se revisó, así que el uso real de alias y campos obsoletos es sospecha.
- **Instalación editable de `api.magic_llm`:** prueba contra el checkout local, no contra lo que instala Docker. Ejecutar su suite tras cada paso.

## Lo que no se revisó

- Grafos guardados en la base de datos de `api.magic_llm` (alias, `iterate`, `hook_type`, `message`, motores del catálogo como Cohere y Cloudflare).
- `/home/andres/WebstormProjects/magic-worlds/.dev/backups/novel-assistant-install-20261017/` (incluye `magic-llm-before-revert-150923`).
- Detalle interno de los motores Gemini, Cohere y Cloudflare, y si `embedding()` devuelve `None` en el código.
- Pruebas que necesitan proveedores o claves (4 en `magic-agents` y 330 en `magic-llm`), y Python 3.11.
- `magic-ui` completo (solo se buscaron los campos y alias citados) y el uso profundo de `ColWrite-api`.
- Flujos de CI de los dos repositorios.
- Si `magic-agents` o `magic-llm` se publican en PyPI. Todos los consumidores encontrados instalan desde git.
- La suite de `api.magic_llm` no se ejecutó en esta auditoría.
- El comportamiento real de la API de Anthropic ante bloques de razonamiento descartados (LL-16): se basa en la referencia de la API, sin llamada real.
