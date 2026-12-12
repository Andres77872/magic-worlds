# 05 · Limpieza de `api.magic_llm`: muerto, pendiente y duplicado

> **Nota de la segunda pasada (11-dic):** varios veredictos de este documento se corrigieron. Antes de borrar nada, consulta "Correcciones a los manifiestos" en [09_plan.md](09_plan.md).

**Fecha:** 2026-12-11. **Repo auditado:** `/home/andres/PycharmProjects/api.magic_llm`, rama `master` = `origin/master` en `512f756` (2026-12-07).
**Alcance:** solo lectura. No se tocó ningún archivo del repo auditado (`git status --porcelain` idéntico antes y después de ejecutar las pruebas).

Convención: **confirmado** = verificado con comando o lectura de código en esta auditoría. **sospecha** = inferido, sin prueba directa.
Las rutas `src/…`, `scripts/…`, `tests/…`, `docs/…` son relativas a `api.magic_llm` salvo que se indique otro repo.

---

## 1. Resumen

- El árbol contiene **dos contratos a la vez** (confirmado). *Gen A* es el código montado desde `src.main:app`. *Gen B* es un contrato de ejecución "solo delegado" con plan `llm_execution`, cabecera `X-LLM-Execution-Version` y catálogo `/v1/llm-execution/catalog`. Gen B entró en un solo commit (`157faf6`, 2026-10-11, 4.337 líneas) y **nunca se montó**: `git log --all -S` no encuentra ningún commit que lo importe en `src/routes/__init__.py` ni en `src/main.py`.
- Gen B no es código olvidado. Es una **decisión abierta del dueño** (D4 en `docs/performance_optimization_plan.md:355`: «terminarlo y montarlo o borrar el código muerto»). Los documentos de seguridad de magic-worlds lo citan como posible solución para F03/F05. Aun así, el BFF ya resolvió el mismo problema por otro camino: renderiza `client_binding` él mismo, envía las claves de plataforma como `{{env.NAME}}` y `512f756` bloquea nombres reservados. **Recomendación: cerrar D4 como "borrar"** (detalle en §5.1).
- Alcance estático: 169 de 203 módulos de `src` son alcanzables desde `src.main` (confirmado, grafo AST de imports). Los 34 restantes suman ~5.600 líneas: Gen B (~3.400) y restos de generaciones anteriores (~2.200).
- Además hay ~1.300 líneas muertas dentro de módulos vivos (funciones sin llamador, no-ops, una caché de solo escritura) y 6 rutas sin consumidor.
- **La premisa «solo magic-worlds-api consume este servicio» no se sostiene** (confirmado por grep en otros repos). magic-ui, portfolio4, magic-slider, DeepResearch y magic_chat_app llaman a rutas que el BFF no usa. Que estén desplegados hoy es sospecha. Ver §4.
- **Tres hallazgos no son limpieza y deben ir primero:**
  - El camino de modelo directo está **roto** desde magic-llm `30dd41f` (2026-11-21): `TypeError` en `src/util/direct_execution_persistence.py:288`. 22 de los 24 fallos y los 2 errores de la suite vienen de ahí.
  - Hay un bug vivo de **duplicación de `%`** que corrompe texto guardado (`src/db/messages.py:97`, `src/db/user_resources.py:251`). Su script de reparación está en borrador.
  - Hay una migración pendiente (`scripts/migrations/20261010_retire_agent_model_reference.sql`) que **rompería el versionado de agentes** si se aplicara.
- Suite: 4.148 pruebas en 290 archivos y ~27 s. Resultado: 3.418 pasan, 24 fallan, 2 errores, 283 omitidas (necesitan BD, Docker o red), 357 xfail y 67 xpass. Cobertura de ramas: 64,3 %.

**Recuento de veredictos (§5–§6):** 41 DELETE · 5 MERGE · 2 KEEP-PENDING · 7 KEEP.

---

## 2. Cómo se verificó

| Técnica | Comando / fuente |
|---|---|
| Alcance | Grafo AST de imports desde `src.main` (incluye imports relativos e `import_module`). Lo único dinámico en `src` es `importlib.metadata` (`src/util/execution_snapshot.py:11`). Entrada real: `Dockerfile:132` `uvicorn src.main:app`. No hay CI: `.github/` está vacío. |
| Símbolos muertos | Escaneo AST de funciones y clases de nivel superior en módulos alcanzables. Cuenta usos como `Name`, `Attribute`, alias e identificadores en cadenas. Se revisó a mano cada caso citado. |
| Historia | `git log --diff-filter=A`, `git log --all -S "<símbolo>" -- <ruta>`, `git show --stat`, ramas, worktrees y stash. |
| Pendiente | `docs/`, `AGENTS.md`, docs no versionados, marcas `xfail` con motivo; docs de magic-worlds (`docs/llm_profiles`, `docs/security`, `docs/profiles_rework`, `docs/111226_refactor`) y backups en `magic-worlds/.dev/backups/novel-assistant-install-20261017/`. |
| Consumidores | `grep` de rutas en magic-worlds-api, magic-ui, magic-slider, colwrite-ui, ColWrite-api, portfolio4, magic_chat_app, DeepResearch, api.findit.moe y magic-assistant. |
| Pruebas | `.venv/bin/python -B -m pytest -q -o addopts='' -p no:cacheprovider tests`. Cobertura con `COVERAGE_FILE` y el informe en un directorio temporal, nunca en el repo. |

---

## 3. Estado del repositorio (no pisar)

| Elemento | Estado | Evidencia | Qué hacer |
|---|---|---|---|
| Rama | `master` = `origin/master`, `512f756` | `git status` (confirmado) | — |
| Cambios versionados | Ninguno (`git diff --stat` y `--cached` vacíos) | confirmado | — |
| `AGENTS.md` (no versionado, 2026-11-23) | Instrucciones de instalación editable | `ls -la` (confirmado) | Conservar; versionarlo |
| `requirements-local.txt` (no versionado) | Paso 2 de la instalación local | `AGENTS.md:27-47` (confirmado) | Conservar |
| `docs/performance_optimization_plan.md` (no versionado, 2026-10-22) | Plan con decisiones abiertas D1–D13 y OPT pendientes | §7 de este doc | **Conservar y versionar** antes de limpiar |
| `docs/llm_execution_catalog.md` (no versionado, 2026-10-10) | Contrato Gen B; contradice el código | §8 | Borrar o archivar junto con Gen B |
| `coverage.xml` (826 KB, 2026-10-22), `uvicorn.log` (2026-05-25) | Artefactos | confirmado | Borrar (dueño) |
| `stash@{0}` (2026-05-12, WIP sobre `b4a2faa`) | `SyncPool`/DBUtils, ya en master (`src/db/connection.py:20`, `requirements.txt:56`) | `git diff stash@{0}^ stash@{0}` (confirmado) | Obsoleto; `git stash drop` (dueño) |
| Ramas locales | 6, todas con 0 commits por delante de master | `git rev-list --count master..<rama>` (confirmado) | Borrables (dueño) |
| Worktree `/home/andres/PycharmProjects/api.magic_llm-head` | `c116e45` detached; solo `.cache/` sin versionar | confirmado | Sin trabajo; eliminable (dueño) |
| Worktrees `notch-plateau`, `sotol-siesta` | `prunable`; el directorio no existe | `git worktree list` (confirmado) | `git worktree prune` (dueño) |
| Backups fuera del repo | Estado de api.magic_llm antes de revertir Gen B (2026-10-17) | `magic-worlds/.dev/backups/novel-assistant-install-20261017/{api.magic_llm,api.magic_llm-before-revert-150328,…}` (confirmado) | Referencia histórica; no tocar |

---

## 4. Consumidores HTTP reales

Contradice la premisa de un único consumidor. Que cada consumidor esté desplegado es **sospecha**; el código que llama está **confirmado**.

| Consumidor (último commit) | Qué llama | Evidencia |
|---|---|---|
| magic-worlds-api | `POST /v1/chat/completions` `{agt, messages, stream, request_credentials}`, `GET /models`, `GET /providers`, cabeceras `X-Delegation-API-Key` e `Idempotency-Key` | `magic-worlds-api/src/services/llm_execution_transport.py:32-34,82-95,227-231,411-412` |
| magic-ui (2026-11-02) | `/chat/thread`, `/chat/completions` (anónimo, por `model`), `/chat/playground`, `/chat/agents`, `/agents/*`, `/chat/agent/layout`, `/chat/agent/coordination/capabilities`, `/admin/{providers,models,model-groups,vendors,engines,observability,settings}`, `/runs`, `/resources`, `/chat/history`, `/chat/retrieval`, `/chat/search`, `/auth/*` | `magic-ui/src/api/chat/send.ts:201,508,690`, `src/api/agents.ts:25,40`, `src/api/flow.ts:123`, `src/api/coordination.ts:20`, `src/api/admin/` |
| portfolio4 (2026-09-29) | `POST https://llm.arz.ai/v1/completions` con `model=agt-…`, sin auth | `portfolio4/src/config/chatConfig.ts:18,39`, `.env.example:1-3` |
| magic-slider (2026-09-30) | `/v1/chat/completions`, `/chat/agent/coordination/*`, `/v1/models`; usa `scripts/manage_agent.py` de este repo | `magic-slider/scripts/publish-agent-v2.py:4-8,74` |
| DeepResearch (2026-02-01) | `POST https://llm.arz.ai/rag/source/arxiv` | `DeepResearch/deep_research/components/tools/search/providers/academic/arz_arxiv.py:40` |
| magic_chat_app (2026-05-13) | `/chat/thread`, `/chat/credits`, `/chat/agent/{id}`, `/models`, `/auth/*` | grep (confirmado) |
| magic-assistant (2025-06-10) | `POST /model`, `/user/login`, `/files`, `/providers` | grep (confirmado; repo inactivo) |
| ColWrite-api (2026-11-18) | `MAGIC_LLM_API` es una pasarela compatible con OpenAI; detecta OpenRouter | `ColWrite-api/.env.example:94`, `src/config/image_generation.py:38`. **sospecha**: no está claro que apunte a este servicio |

El propio plan del repo lista los mismos consumidores (`docs/performance_optimization_plan.md:66-77`) y fija como invariante el conjunto de rutas, incluidos los duplicados `/chat` y `/v1/chat` y los alias de `/completions` (`:83`, INV-1). Borrar rutas es un **cambio de contrato** según ese plan (§3 del plan).

---

## 5. Manifiesto de limpieza

Columnas: alcance = ¿lo importa o monta la app? · pendiente u obsoleto = historia y documentos · pruebas = las que mueren o hay que reescribir.

### 5.1 Isla Gen B (añadida en `157faf6`, nunca montada)

Contexto común (confirmado):
- Los backups de magic-worlds muestran que Gen B se instaló y se revirtió el 2026-10-17 (`api.magic_llm-before-revert-150328/src/services/{llm_execution,profile_admission,inline_profile_protocol,execution_private_client}.py`).
- El BFF manda `{agt, messages, stream}` ya renderizado y nunca `llm_execution` ni `X-LLM-Execution-Version` (`llm_execution_transport.py:210-232`). `git log --all -S "llm-execution/catalog"` en magic-worlds-api está vacío.
- El plan lo etiqueta «Gen B… No existe en `src`» y saca su migración del alcance (`performance_optimization_plan.md:62,393`).
- Las pruebas de Gen B ya están marcadas `xfail` con el motivo «Gen B no implementado».

| # | Elemento | Líneas | Alcance | Pendiente / obsoleto | Veredicto | Pruebas afectadas |
|---|---|---|---|---|---|---|
| G1 | `src/routes/agent_directory.py` | 408 | Ningún importador. **Ni siquiera importa**: `ImportError: get_user_credits_by_user_id` (confirmado al importarlo). | Copia de `routes/catalog.py` sin `/models`, `/v1/models`, `/models/{id}`, `/providers`, `POST /model` ni `/chat/agent/playground` (`diff` → 195 líneas distintas, todas esas rutas). El BFF necesita justo `/models` y `/providers`. | DELETE | `tests/unit/test_execution_catalog_cut.py` (xfail de módulo) |
| G2 | `src/db/agents.py` | 308 | Solo lo importa G1 | Las 17 funciones existen con el mismo nombre en `src/db/model.py` (confirmado) | DELETE | ninguna |
| G3 | `src/db/groups.py` | 106 | Ningún importador | Duplica la mitad de grupos de usuario de `src/db/groups_model_groups.py:30-130` | DELETE | ninguna |
| G4 | `src/routes/llm_execution_recovery.py` + `src/util/inline_execution_recovery.py` | 111 + 303 | Nunca montado (`git log --all -S llm_execution_recovery -- src/routes/__init__.py src/main.py` vacío) | **D4 abierta** (`performance_optimization_plan.md:355`). Depende de `get_async_llm_pool`, que no existe; hay un stub en `src/repositories/llm_execution_catalog.py:14-21`. El BFF trata la respuesta perdida como terminal (`llm_execution_transport.py:11-12,332-335`). | DELETE, **cerrando D4** | `tests/unit/test_inline_execution_recovery.py` (354 l, xfail) |
| G5 | `src/services/llm_execution.py` + `src/models/llm_execution.py` | 413 + 104 | Solo Gen B, pruebas y 3 scripts | Docs de magic-worlds: «propuesta de solución, no un soporte que este BFF haya adoptado» (`magic-worlds/docs/llm_profiles/07_api_changes.md:89`; `docs/security/README.md:13`). La custodia de claves de plataforma ya usa `{{env.NAME}}` (`magic-worlds-api/src/services/magic_llm_catalog.py:79-80`) más la lista reservada (`src/util/reserved_env.py`, `512f756`). | DELETE, **cerrando D4** y actualizando esos docs | `tests/unit/test_llm_execution.py` (376), `test_llm_execution_catalog.py` (106), `test_llm_execution_catalog_configuration.py` (72), `test_native_llm_execution.py` (156), `test_chat_profile_execution.py` (20), `test_conditional_jev_integration.py` (56), `test_undeclared_embedding.py` (71), `test_openrouter_profile_defaults.py` (173), `test_moderation_feature.py` (90), `test_catalog_metadata.py` (123), `test_completion_ingress.py` (75), `tests/test_routes/test_agent_native_streaming.py` (157), `tests/fixtures/profile_runtime.py` (35); reescribir la prueba xfail de `tests/unit/test_coordination_transport.py:145-200` |
| G6 | `src/services/profile_admission.py` | 53 | Ningún importador (`git log -S profile_admission -- src/routes src/main.py src/util` vacío) | Gen B | DELETE | `tests/unit/test_saved_profile_routes.py` (324; mixto, triage) |
| G7 | `src/services/llm_features.py` | 69 | Solo G5 | Gen B. El BFF tiene su propio `services/llm_features.py`. | DELETE | `tests/fixtures/llm_catalog_metadata.py` (18) |
| G8 | `src/services/llm_usage.py` + `src/models/llm_catalog_metadata.py` | 77 + 132 | Solo pruebas y scripts | Atribución de uso por rol y plan de Gen B. El cobro es del BFF. | DELETE | `tests/unit/test_llm_usage.py` (178), `tests/integration/test_catalog_metadata_database.py` (63) |
| G9 | `src/repositories/llm_execution_catalog.py` + `src/db/llm_execution_catalog_schema.py` + `src/db/catalog_transaction_cleanup.py` | 164 + 146 + 36 | Solo Gen B y scripts | Catálogo `cat_provider_target`/…; el DDL no está en `scripts/schema_config.py:16-24` | DELETE | `tests/integration/test_llm_execution_catalog_database.py` (218), `test_fresh_catalog_retirement.py` (30) |
| G10 | `src/db/catalog_cutover.py` | 215 | Solo `scripts/retire_provider_catalog.py` | Retira el catálogo que usan magic-ui (admin) y el BFF (`/models`) | DELETE | `tests/unit/test_catalog_cutover.py` (41, xfail strict), `tests/integration/test_catalog_cutover_database.py` (169) |
| G11 | `src/db/usage_cutover.py` + `src/db/usage_schema.py` | 268 + 224 | Solo `scripts/upgrade_usage_profiles.py` | Conversión de `tb_usage_fact` a 41 columnas (Gen B) | DELETE | `tests/unit/test_usage_cutover_review.py` (38), `tests/integration/test_usage_cutover_database.py` (247) |
| G12 | `src/services/embedding_credentials.py` | 50 | Ningún importador | Los embeddings vivos usan `OPENAI_API_KEY` (`src/util/embedding.py:7,22`). El xfail lo dice: «no está cableada». | DELETE (idea reutilizable si se quiere una clave propia) | `tests/unit/test_embedding_custody.py` (190) |
| G13 | `src/services/media_credentials.py` | 50 | Ningún importador | El audio vivo usa credenciales del catálogo (`src/routes/audio.py:14,103`) | DELETE | `tests/unit/test_media_custody.py` (159) |
| G14 | `src/util/usage_accumulator.py` | 156 | Ningún importador | Copia recortada de `RuntimeUsageAccumulator` en `src/util/memory_usage_tracking.py:78-246`, sin la parte de MEMORY (`diff`, confirmado) | DELETE | ninguna |
| G15 | Roles simbólicos en `src/util/agt_flow.py` (`d86273d`): `:488-492`, `:540-636`, `:1191-1192`, `:1347`, `:1363` | ~105 | Alcanzable, pero **inerte**. Un nodo `client` con `client_binding` no construye: `ClientNodeModel` tiene `extra='forbid'` (verificado: `ValidationError extra_forbidden`). El BFF lo quita antes de enviar. | Solo tiene efecto con Gen B (`magic-worlds/docs/llm_profiles/16_current_status_and_roadmap.md:33`) | DELETE con Gen B | `tests/unit/test_symbolic_helper_privacy.py` (239) |
| G16 | Scripts y SQL de Gen B: `scripts/provision_execution_catalog.py` (68), `retire_provider_catalog.py` (41), `upgrade_usage_profiles.py` (60), `prepare_openrouter_defaults.py` (102), `scripts/schemas/catalog/07_llm_execution_catalog.sql` (74), `scripts/schemas/migrations/22_usage_source.sql` (89) | 434 | No están en la imagen (`Dockerfile:115` copia solo `src/`); sin referencias fuera de Gen B | `07_…sql` no figura en `CATALOG_SCHEMA_FILES` (confirmado). `prepare_openrouter_defaults` generó defaults fuera de línea que no se publicaron (`16_current_status_and_roadmap.md`, «Evidencia y precedencia»). | DELETE | `tests/unit/test_catalog_runtime_retirement.py` (117, xfail strict) |
| G17 | `scripts/migrations/20261010_retire_agent_model_reference.sql` | 7 | Ningún runner lo aplica | `DROP COLUMN magic_manage.tb_agent_flow.id_model`, pero el código vivo **lee esa columna** (`src/repositories/agent_versioning.py:28`). Aplicarla rompe `/agents/*`. | DELETE (peligroso si se aplica) | `tests/integration/test_agent_model_retirement_database.py` (120) |

### 5.2 Restos de generaciones anteriores (módulos sin importador)

| # | Elemento | Líneas | Alcance | Pendiente / obsoleto | Veredicto | Pruebas afectadas |
|---|---|---|---|---|---|---|
| L1 | `src/db/persistence.py` | 1.084 | Último importador en `src` retirado en `27a6d06` (2026-05-06) (`git log -S "from src.db.persistence import"`) | Lo sustituyen `src/db/native_execution.py` y `src/util/direct_execution_persistence.py` | DELETE | `tests/test_graph_agent_tool_persistence.py::TestToolStatusNormalization` (compara dos normalizadores); `tests/test_six_verified_fixes.py` (1.721 l, mixto; triage) |
| L2 | `src/db/persistence_session.py` | 843 | Último importador retirado en `2306935` (2026-10-05) | Mismo reemplazo | DELETE | `tests/db/test_persistence_session.py` (1.088, 29 pruebas), `tests/db/test_browsing_conversation_fk_guard.py` (154), `tests/test_routes/test_completions_usage_details.py` (mixto; 3 fallan hoy) |
| L3 | `src/models/execution.py` | 96 | `git log -S src.models.execution` vacío; nunca se importó | Modelos Pydantic paralelos al DDL | DELETE | ninguna |
| L4 | `src/models/chat_stream.py` (2024-01), `src/models/common/` (2024-02), `src/models/model_tagger.py` (2024-02), `src/models/register.py` (importador retirado en `8236c89`, 2026-04-19) | 49 + 14 + 26 + 41 | Ningún importador | Restos de 2024-2025 | DELETE | ninguna |
| L5 | `src/db/browsing.py` (importador retirado en `580732e`), `src/builtin/tools/persistence/__init__.py` (retirado en `f1f571d`) | 9 + 10 | Ningún importador | Retirada del módulo de navegación anterior | DELETE | ninguna |
| L6 | Shims «Backward-compat re-export»: `src/util/auth_forwarding.py`, `auth_profile_sync.py`, `csv_export.py`, `errors.py` | 30 | Ningún importador en `src` (retirados en `ce9a195` y `6769591`) | Los módulos reales están en `src/auth/`, `src/export/` y `src/errors/` | DELETE | Reapuntar `tests/test_db/test_auth_forwarding_unit.py` (138) y `test_auth_profile_sync_unit.py` (257) a `src.auth.*` |
| L7 | `src/auth/proxy.py` `forward_auth_form` y `build_proxy_response` (`:38-~70`); en `src/main.py`, imports sin uso (`:26-50`: `build_proxy_response`, `forward_auth_form`, `AUTH_*_URL`, `AUTH_FORWARD_TIMEOUT_SECONDS`, `AUTH_SESSION_COOKIE_NAME`) y `_decode_upstream_body` (`:506-514`) | ~50 | Sin llamador (confirmado) | Restos del proxy anterior a `magic_auth_client` (`6769591`, 2026-06-14) | DELETE | `tests/test_db/test_auth_forwarding_unit.py` (parte) |

### 5.3 Funciones y bloques muertos dentro de módulos vivos

| # | Elemento | Líneas | Alcance | Pendiente / obsoleto | Veredicto | Pruebas afectadas |
|---|---|---|---|---|---|---|
| F1 | `run_completions_stream_raw` (`src/util/llm.py:2311-2717`) | ~407 | Ninguna llamada en `src`; solo aparece en un log interno (`:2640`) | — | DELETE | `tests/test_langfuse_direct_route_wiring.py`, `tests/test_six_verified_fixes.py` (parte) |
| F2 | `establish_thread_edit_source` y `establish_completion_edit_source` más sus helpers exclusivos (`src/util/llm.py:457-469`, `:497-705`) | ~225 | Llamadas retiradas en `f1f571d` (2026-05-17). Los helpers compartidos `:406-456` y `:470-496` siguen vivos vía `src/services/regeneration_images.py`. | — | DELETE | `tests/test_db/test_messages_images.py` (parte) |
| F3 | `eval_filter_content` (`src/util/llm.py:1203-1214`) y sus 3 llamadas (`:1499`, `:1614`, `:1773`) | ~15 | **Sí tiene llamadas**, pero el cuerpo es `return` más código de moderación comentado | Stub de moderación abandonado | DELETE | `tests/test_routes/test_completions_thread.py` (mock) |
| F4 | Caché de pasarela de solo escritura: `get_hs` (`src/util/llm.py:1217-1222`), `set_gateway_chat_cache` y `get_gateway_chat_cache` (`src/db/messages.py:31-36`), 4 escrituras (`src/util/llm.py:2041-2046`, `:2438-2443`, `:2785-2790`, `:3457-3462`) y el envoltorio `get_chat_cache` (`:1225-1232`) | ~40 | Se escribe en cada completion directa con `persist`; **`get_gateway_chat_cache` no tiene llamadas** | Guarda la respuesta completa 1 h en Redis db=1 (`src/util/const.py:140-161`) sin que nadie la lea; es retención de contenido sin uso | DELETE | ninguna |
| F5 | `_build_heartbeat_callback` (`src/routes/completions.py:1146-1168`) | 23 | Se pasa a `AsyncAgentLoop` (`:1251`), que lo invoca cada 8 s (`magic-llm/magic_llm/agent/async_agent_loop.py:1088-1092`) | Es un no-op (solo `logger.debug`). Su docstring afirma que el bucle inyecta `: keepalive`, y es falso: **no hay keepalive** durante herramientas en modelo directo (sospecha de bug latente) | DELETE, o implementar un keepalive real (decisión) | ninguna |
| F6 | `MessageSerializer.to_openai_responses` (`src/util/message_builder.py:395-416`) | 22 | Sin llamadas | Stub `NotImplementedError` «para compatibilidad futura»; no hay plan que lo cite | DELETE | `tests/util/test_message_builder.py:511-518` |
| F7 | `_not_implemented_resource_route` (`src/routes/resources.py:377-392`) | 16 | Sin llamadas | Marcador de una tarea SDD ya cerrada | DELETE | ninguna |
| F8 | Restos de `/chat/agent/flow` (rutas retiradas en `2306935`): `AgentVisibilityUpdate`, `_parse_graph_runtime_options`, `_validate_authored_coordination`, `_save_graph_configuration`, `has_non_zero_positions`, `strip_transient_size_fields` (`src/routes/catalog.py:59-160`); `_public_agent_not_found_error` (`src/routes/completions.py:143`) | ~110 | Sin llamadas en `src` | — | DELETE | `tests/test_routes/test_agent_graph_runtime_options.py`, `tests/test_routes/test_position_preservation.py` (solo prueban esos helpers; borrar) |
| F9 | En `src/db/model.py`: `delete_agent_by_id`, `get_agent_schema_by_id`, `get_model_id_and_price_id`, `get_model_information_by_id_model`, `get_model_price_by_model_id`, `get_user_id_by_user_hash`, `set_agent_visibility_by_id`, `update_model_price`, `verify_agent_permission`, `verify_agent_permission_owner` | ~250 | Sin llamadas en `src` | Restos de las rutas de flujo y precio retiradas | DELETE | 2 archivos (triage) |
| F10 | En `src/db/messages.py`: `_extract_token_from_metadata`, `deactivate_downstream_messages`, `extract_images_from_storage`, `get_chat_history_thread_by_id_v2`, `get_last_assistant_message_id`, `get_last_message_in_branch`, `get_message_descendants`, `get_message_role`, `get_parent_message_id`, `update_conversation_last_message`, alias `usage_calculator` (`:134`) | ~300 | Sin llamadas en `src` | Restos del modelo de ramas y créditos anterior | DELETE | pruebas en `tests/test_db/` que las importan (triage) |
| F11 | `src/db/user.py` (`eval_user_model_access`, `eval_user_model_access_for_agent`, `get_model_id_from_model_name`); `src/db/access.py` (`check_access_token`); `src/db/execution.py` (`get_run_usage`, `get_aggregate_run_cost`, `get_usage_fact_by_id`); `src/db/usage.py` (`get_run_usage_breakdown`, `get_loop_iteration_usage`) | ~250 | Sin llamadas en `src` | `get_run_usage` es el único lector de `v_run_usage` (§9) | DELETE | `tests/test_db/` (triage) |
| F12 | Sueltos: `run_parser_llamaindex` (`src/routes/rag/util/data_source_arxiv.py:183`), `_iter_runtime_graph_nodes` (`src/util/agt_flow.py:178`), `normalize_usage_attempts` y `aggregate_usage_for_message` (`src/util/usage_extractor.py:316`, `:488`), `retain_coordination_on_update` (`src/util/coordination_config.py:192`), `_extract_model_suffix` (`src/export/provider_csv.py:69`), `detect_image_dimensions` (`src/resource/normalize.py:221`), 5 clases de `src/models/chat.py` (`MessageContent`, `ToolCallEntry`, `ChatCompletion`, `ChatCompletionLog`, `ThreadChatCompletionLog`) | ~200 | Sin llamadas en `src` | — | DELETE | pocas (triage) |

### 5.4 Rutas

| # | Ruta | Alcance | Consumidor | Pendiente / obsoleto | Veredicto |
|---|---|---|---|---|---|
| R1 | `POST /model` (`src/routes/catalog.py:607-640`) | Montada | Solo magic-assistant (inactivo desde 2025-06) | Docstring: «DEPRECATED… retained for one release cycle» | DELETE |
| R2 | `POST /chat/agent/playground` (`src/routes/catalog.py:643-662`) | Montada; responde 410 | magic-ui solo la menciona en un comentario (`MagicChatAgent.tsx:480`) | Retirada; su reemplazo es `POST /chat/playground` | DELETE |
| R3 | `POST /rag/colpali/arxiv` y `GET /rag/colpali/arxiv/{page}` (`src/routes/rag/router_arxiv.py:80-~200`) | Montadas | Ninguno encontrado | IP de LAN fija `http://192.168.1.90:8005/text` (`data_source_arxiv.py:38`), imágenes en disco local; la validación de límite nunca se cumple (`if 1 > limit > 20`, `router_arxiv.py:98`); dos funciones llamadas `colpali` | DELETE |
| R4 | `POST /rag/parse/arxiv` (`router_arxiv.py:53`) | Montada | Ninguno encontrado (sospecha) | Usa LlamaCloud y r.jina.ai | DELETE (sospecha; confirmar en logs) |
| R5 | `POST /rag/source/arxiv` (`router_arxiv.py:22`) | Montada | DeepResearch | — | KEEP mientras DeepResearch siga vivo |
| R6 | Alias `/user/{login,register,logout,refresh}` (`src/main.py:609,644,655,694`) | Montados | Solo magic-assistant (2025); magic-ui, colwrite y magic_chat_app usan `/auth/*` | Duplicado heredado | DELETE (sospecha: clientes externos desconocidos) |
| R7 | `/chat/agents` frente a `/agents` | Montadas | magic-ui usa las dos (`agents.ts:25` lista; `agents.ts:40` y `agent-versioning.ts` para CRUD y versionado) | **No son duplicados** | KEEP |
| R8 | Camino de agente público anónimo (`model=agt-…`, `completions.py:1431-1435`) | Montado | portfolio4 | — | KEEP |
| R9 | Camino de modelo directo (`src/util/llm.py`, 3.968 l; `direct_execution_persistence.py`) | Montado | magic-ui (`send.ts:508`, `/chat/thread`) | **Roto hoy** (§7, P0) | KEEP (decisión de producto; arreglar o retirar con magic-ui) |
| R10 | Catálogo y admin (`routes/admin.py`, `services/catalog.py`, `repositories/catalog.py`, `db/model.py`, `db/groups_model_groups.py`) | Montado | magic-ui admin; el BFF vía `/models` y `/providers` | Los docs Gen B lo dan por retirado (§8) | KEEP |
| R11 | `scripts/manage_agent.py` | Script | magic-slider (`publish-agent-v2.py:5`) | — | KEEP |

Rutas sin consumidor encontrado que no se proponen aquí (decisión del dueño, sospecha): `/audio/*`, `/embeddings`, `/files`, `/usage/{me,conversations}`, `/chat/{message-usage-facts,execution-tree,execution-events}`, `/chat/credits` (solo magic_chat_app) y `/v1/chat/thread|playground`. Antes de retirarlas hay que mirar los logs de acceso, porque el plan las protege con INV-1.

---

## 6. Duplicados y superviviente propuesto

| # | Duplicado | Evidencia | Superviviente | Veredicto |
|---|---|---|---|---|
| M1 | Ejecutores de grafo `run_agent_public_completion` (`src/util/agt_flow.py:2302-2431`) y `run_agent_authenticated_inline` (`:2434-2575`) | Cuerpos casi iguales. Solo difieren en `request_credentials`, `safe_error`, `source_is_saved_agent`, `anonymous` e `id_user` (lectura, confirmado) | `run_agent_authenticated_inline` con parámetros `anonymous` y `saved` | MERGE |
| M2 | Manejadores `_handle_public_agent_completion` (`src/routes/completions.py:896-978`) y `_handle_inline_agent_completion` (`:994-1112`); colectores `_collect_public_agent_completion` (`:785`) y `_collect_inline_agent_completion` (`:820`) | **Ya divergieron**: el inline mapea errores de proveedor (`public_provider_error` y `ERROR_STATUS`) y salta `tool_result`; el público corta con `break` en el primer error | Versión inline | MERGE (detrás de las pruebas golden, porque el BFF valida una lista cerrada de claves) |
| M3 | Bloque de dependencias MEMORY repetido 5 veces (`agt_flow.py:2073-2118`, `:2248-2280`, `:2340-2381`, `:2479-2520`, `:2785-2830`) | Mismo `get_qdrant_vector_db`, `MagicLLM(text-embedding-3-small, OPENAI_API_KEY)` y `UsageTrackingMagicLLM` | Una función auxiliar | MERGE |
| M4 | Montaje del router de completions en `/chat` y `/v1/chat` más `alias_router` `/completions` y `/v1/completions` (`src/routes/__init__.py:22-29`, `completions.py:1537-1538`) | Cuatro rutas de entrada para completions. Tres tienen consumidor: `/chat/completions` (magic-ui), `/v1/chat/completions` (BFF, magic-slider) y `/v1/completions` (portfolio4). `/completions` y `/v1/chat/{thread,playground}` no tienen consumidor encontrado (sospecha). | Montar en `/v1/chat` solo `/completions`; retirar el alias suelto `/completions` | MERGE (cambio de contrato; requiere logs y decisión, INV-1) |
| M5 | `GET /chat/agent/{id}` (`catalog.py:586`) frente a `GET /agents/{id}` (`src/routes/agents.py:24`) | magic-ui migró a `/agents/{id}` (`agents.ts:40`); magic_chat_app (2026-05) aún usa la antigua | `/agents/{id}` | MERGE (sospecha: magic_chat_app) |
| — | `routes/catalog.py` frente a `agent_directory.py`; `db/model.py` frente a `db/agents.py`; `groups_model_groups.py` frente a `groups.py`; `memory_usage_tracking` frente a `usage_accumulator` | §5.1 G1–G3, G14 | El primero de cada par | (contados en DELETE) |
| — | `_escape_percent_params` en `src/db/messages.py:75-100` y `src/db/user_resources.py:244-251` | Misma función y **mismo bug** (§7, P1) | Ninguno: hay que borrar ambos y pasar los parámetros tal cual | (contados en P1) |

**Afirmaciones de la pasada anterior que no se sostienen:**
- «Cinco ejecutores casi idénticos»: son 4 (`run_agent`, `run_agent_public_completion`, `run_agent_authenticated_inline`, `run_agent_playground`) más `prepare_saved_agent_execution`. Cada uno tiene una ruta viva (`regenerate.py:163`, `completions.py:932`, `:1054`, `:1651`, `:1994`). Solo 2 son casi idénticos (M1).
- «Cuatro implementaciones de contabilidad de uso»: en código vivo hay 3 responsabilidades distintas (acumulador `memory_usage_tracking`, normalizador `usage_extractor`, cobro `regeneration_accounting` más consultas `db/usage`). Las copias son las muertas: `usage_accumulator` (G14), `llm_usage` (G8) y el alias `usage_calculator` (F10).
- «Copias del estimador de tokens»: en este repo hay **una** (`src/util/token_estimator.py`, solo la usa `memory_usage_tracking.py:17`). Las otras están en magic-llm (`magic_llm/util/tokenizer.py`) y magic-agents (`node_system/utils.py`). La unificación entre repos queda fuera de esta limpieza.

---

## 7. Trabajo pendiente encontrado

No hay ningún `TODO`, `FIXME`, `XXX` ni `HACK` en `src/`, `scripts/` ni `docs/` (`grep -rnwE`, confirmado). Lo pendiente vive en el plan no versionado, en los motivos de las pruebas `xfail` y en código a medio hacer:

| ID | Pendiente | Evidencia | Estado |
|---|---|---|---|
| P0 | **Arreglar el camino de modelo directo.** `direct_execution_persistence.py:25` importa el helper privado `magic_llm.engine.attempt_control._request_options`; su firma cambió de `(engine, kwargs)` a `(kwargs)` en magic-llm `30dd41f` (2026-11-21). | Llamada en `:288`. 22 fallos y 2 errores con el mismo `TypeError` (confirmado). | Regresión. No es limpieza, pero debe ir antes de cualquier borrado para tener una base verde. |
| P1 | **Bug de `%` y su reparación.** `scripts/repair_percent_doubling.py` (417 l, «DRAFT») repara texto guardado con `%%`. **El bug sigue activo**: `src/db/messages.py:97` y `src/db/user_resources.py:251`. | PyMySQL 2.2.8 `mogrify('… %s', ('50%%…',))` → `'50%% discount'` (confirmado). | KEEP-PENDING. Primero el fix y su fecha de despliegue, después el dry-run del script. |
| P2 | Plan de rendimiento: Fase 3 pendiente (run y claim en 1 transacción, OPT-10, OPT-7, OPT-2), OPT-4b, 5, 6, 8, 9, 11 y decisiones D1–D13. | `docs/performance_optimization_plan.md:218-232,271-278,341-345,348-364` | KEEP-PENDING. Versionar el documento. Su cabecera «OPT-4a… sin commit» está desfasada (§8). |
| P3 | D4 (Gen B) | §5.1 | Cerrar como «borrar» |
| P4 | Clasificación de errores de discovery tras magic-llm `9155668`: 2 pruebas `xfail(strict)` ahora pasan, y por eso fallan | `tests/util/test_discovery_resolution.py` (`XPASS(strict)`, «pendiente del dueño») | Revisar los marcadores |
| P5 | Gen B en las pruebas: 357 xfail y 67 xpass; las xpass son los dos módulos marcados enteros | `performance_optimization_plan.md:210` | Desaparece con G1–G17 |
| P6 | Límites de tamaño y profundidad del esquema de `node_tool` «deferred to v1 operational review» | `docs/node_types.md:274` | Pendiente menor |
| P7 | Keepalive real durante herramientas en modelo directo | F5 | Decidir |
| P8 | Inventario fresco del esquema: `19_agent_versioning.sql` no está en `MESSAGES_SCHEMA_FILES`; solo lo aplica `scripts/initialize_agent_versioning.py:26` (`AGENT_VERSIONING_SCHEMA_FILES`, `scripts/schema_config.py:157`) | confirmado | Documentar o unificar |
| P9 | Hallazgos de seguridad F01–F11 abiertos o parciales (magic-worlds) que citan archivos de este repo | `magic-worlds/docs/security/README.md` | Actualizar sus enlaces al borrar Gen B |

---

## 8. Documentación obsoleta

Origen común (confirmado): `ba573b7` (2026-10-19) **volvió a añadir** toda la carpeta `docs/`, redactada contra Gen B, dos días después de revertir el código Gen B (2026-10-17). El plan ya recomendaba marcar qué está vivo (`performance_optimization_plan.md:397`).

| Archivo | Qué está obsoleto | Contradice |
|---|---|---|
| `docs/llm_execution_catalog.md` (no versionado) | Da por retirados `src/util/llm.py`, `direct_execution_persistence.py`, `memory_usage_tracking.py`, `db/persistence*.py`, `db/regeneration_accounting.py` y `db/model.py` (`:67-69`), las rutas `/models`, `/providers` y `/model` (`:61`) y `OPENAI_API_KEY` (`:75`) | Todos existen y los dos primeros grupos son alcanzables. `OPENAI_API_KEY` está en `src/util/const.py:94`. |
| `docs/public_agent_completions.md`, `docs/playground_endpoint.md` | «Ejecución pública anónima… retirada»; exigen `X-LLM-Execution-Version` y `llm_execution` | `completions.py:1408-1435` admite anónimos; portfolio4 depende de ello |
| `docs/STREAMING/README.md:7-13`, `INDEX.md:5-9`, `ENDPOINT_OVERVIEW.md:85`, `QUICK_REFERENCE.md:54` | «Current contract: delegated only», `client_binding`, códigos `422 LLM_CLIENT_BINDING_*`, «no model catalogue» | Código Gen A; `src/static/llms.txt:9,13,206-207` (vivo) anuncia `/v1/models` y `/providers` |
| `docs/node_types.md:79-85,380-406` | `client` = `{"client_binding": …}` solamente; Memory, Fetch, MCP y Codex «rechazados» | magic-agents rechaza `client_binding` (`extra_forbidden`, verificado); el ejecutor inline crea dependencias MEMORY (`agt_flow.py:2479-2520`) |
| `docs/agent_example.json:81`, `docs/skills_support/examples/*.json`, `skills_support/08:191`, `11:16`, `12:33` | Grafos de ejemplo con `client_binding` | No construyen en Gen A (mismo motivo) |
| `docs/admin_groups_rules.md:7-12` | «Model groups were retired… `/model-groups` no longer exist» | Montadas en `routes/admin.py:775-963`; magic-ui las usa (12 referencias) |
| `docs/browsing.md:3-9` | Navegación «retirada»; «`features` rejected with 400» | `/chat/completions` directo activa navegación siempre (`completions.py:1459-1467`) |
| `docs/messages_llm_refactor/README.md:3` | Banner «superseded by… `llm_execution_catalog.md`» | El cuerpo es histórico y válido; el banner apunta a Gen B |
| `docs/performance_optimization_plan.md:3-5,286` | «OPT-4a implementada, **sin commit**» | Está en `33dcc65` (PR #5, 2026-10-22; `NATIVE_COMMIT_BATCHING`, `native_execution.py:55-57`) |
| `docs/performance_optimization_plan.md:148,152` | «Suite verde en lo que sea Gen A» como estado alcanzado | Hoy hay 24 fallos y 2 errores (P0) |
| `docs/node_tool_rollout_rollback.md:9-10` | «`requirements.txt` pinned to that runtime SHA» | `AGENTS.md:57,65` prohíbe fijar SHA; lo impone `tests/test_requirements_pins.py` |
| `docs/db/{magic_llm,magic_manage,magic_messages}.sql` (2026-09-27) | Volcados sin `tb_interaction` ni tablas `native_*` | `scripts/schemas/tables/18_*.sql` y `20_*.sql` (grep: 0 apariciones en los volcados) |
| `AGENTS.md:121-124` | Presenta magic-ui como «the frontend that calls this API»; no menciona magic-worlds-api | §4 |
| Fuera del repo: `magic-worlds/docs/security/README.md:9-13`, `docs/llm_profiles/07_api_changes.md:77,89`, `14_operations_runbook.md:22`, `16_current_status_and_roadmap.md:33`, `call_realtime/15_gap_analysis.md:727` | Enlazan a `services/llm_execution.py`, `profile_admission.py` y `llm_execution_recovery.py` | Se rompen al borrar G4–G6; actualizar en el mismo cambio |

---

## 9. BD y almacenamiento que quedan huérfanos

| Objeto | Situación | Evidencia |
|---|---|---|
| `cat_provider_target`, `cat_llm_model_descriptor`, `cat_llm_project_target`, `cat_platform_connection`, `cat_llm_model_metadata` (magic_llm) | Solo existen si alguien ejecutó `provision_execution_catalog --apply`. No forman parte del esquema canónico. | `scripts/schemas/catalog/07_llm_execution_catalog.sql` fuera de `CATALOG_SCHEMA_FILES` (confirmado). Antes del intento del 2026-10-17 la base tenía solo las 14 tablas de Gen A (`executor-db-tables-before-catalog.json`). Estado actual: **sospecha**, sin acceso a BD. |
| Vistas `v_run_usage` y `v_execution_usage` (magic_messages) | Sin lector vivo; el único es `get_run_usage` (F11) | `scripts/schemas/tables/08_create_usage_views.sql:18,38`; grep (confirmado) |
| Columnas Gen B de `tb_usage_fact` | Solo si se ejecutó `upgrade_usage_profiles --apply` | sospecha; revisar `SHOW CREATE TABLE tb_usage_fact` antes de borrar G11 |
| Redis db=1, claves de la caché de pasarela | Huérfanas tras F4; caducan en 1 h | `src/db/messages.py:31-32` (`ex=3600`) |
| `magic_manage.tb_agent_flow.id_model` | **No** queda huérfana: la lee `agent_versioning.py:28` | confirmado |
| Tablas `tb_model_group`, `tb_group_model_group`, `tb_model_group_model` | **No** quedan huérfanas: admin y magic-ui las usan | confirmado |

---

## 10. Inventario de pruebas

| Dato | Valor |
|---|---|
| Comando seguro | `cd api.magic_llm && PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -B -m pytest -q -o addopts='' -p no:cacheprovider tests`. `pytest.ini:7` añade `--cov` y escribe `coverage.xml` en el repo: anular con `-o addopts=''`. |
| Archivos y pruebas | 290 archivos `test_*.py`; 4.148 pruebas recogidas; ~86.900 líneas de pruebas frente a ~60.200 de `src` |
| Tiempo | 25-28 s de reloj (confirmado, 3 ejecuciones) |
| Resultado | **3.418 pasan · 24 fallan · 2 errores · 283 omitidas · 357 xfail · 67 xpass** |
| Fallos | 22 fallos y 2 errores por P0 (`TypeError _request_options`) en `tests/util/test_llm.py` (7), `tests/unit/test_anonymous_direct_execution.py` (8), `tests/test_routes/test_completions_usage_details.py` (3), `tests/test_run_completions_with_tools_fix.py` (3), `tests/builtin_tools/test_image_gen_feature_gating.py` (1) y errores de teardown en `tests/unit/test_memory_usage_tracking.py` (2). Los otros 2 fallos son `XPASS(strict)` en `tests/util/test_discovery_resolution.py` (P4). |
| Aislamiento | Red denegada por defecto (`tests/isolation.py`): puertos MySQL/Redis bloqueados salvo petición explícita |
| Requieren credenciales o infraestructura | BD: `TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER`, `TEST_DB_PASSWORD` (marcador `real_db` y fixtures de BD; `tests/conftest.py:44-75`). e2e: `RUN_E2E=1` y Docker (`scripts/e2e/run_e2e.py --full`). Qdrant: marcador `integration`. Proveedores reales o Langfuse: `ALLOW_TEST_NETWORK=1` y claves (`slow`, `langfuse_live`). |
| Por carpeta | `unit` 1.345 · `test_routes` 841 · raíz 392 · `test_db` 300 · `image_gen` 251 · `util` 202 · `db` 174 · `test_resource` 157 · `hooks` 122 · `builtin_tools` 114 · `integration` 65 · `routes` 59 · `browsing` 53 · `golden` 39 · `e2e` 29 · `test_util` 4 · `perf` 1 |
| Cobertura (ramas, ejecución por defecto) | 64,3 % de 23.639 sentencias |
| Zonas poco cubiertas (alcanzables, ≥60 sentencias) | `db/native_execution.py` 33,4 % (**núcleo del camino inline del BFF**), `util/llm.py` 27,8 %, `util/execution_recovery.py` 26,3 %, `routes/regenerate.py` 22,2 %, `db/user.py` 22,0 %, `repositories/catalog.py` 20,8 %, `rag/util/data_source_arxiv.py` 18,3 %, `db/groups_model_groups.py` 12,3 %, `db/usage.py` 31,8 %. La mayor parte es código de BD que se omite sin `TEST_DB_HOST` (confirmado). |
| Pruebas de bajo valor | Solo comprueban nombres retirados: `tests/test_legacy_browsing_routes_removed.py`, `tests/test_routes/test_ollama_routes_removed.py` y `tests/unit/test_catalog_runtime_retirement.py` (esta última es Gen B, xfail strict). |
| Pruebas que mueren con este manifiesto | ~30 archivos y ~7.800 líneas (columnas «Pruebas afectadas» de §5). Hay 5 archivos mixtos para revisar uno a uno: `test_six_verified_fixes.py`, `test_graph_agent_tool_persistence.py`, `test_completions_usage_details.py`, `test_saved_profile_routes.py` y `test_coordination_transport.py`. |

---

## 11. Riesgos y orden seguro de borrado

**Antes de empezar (dueño):** versionar `docs/performance_optimization_plan.md` y `AGENTS.md`; decidir qué hacer con `docs/llm_execution_catalog.md`; `git stash drop`; `git worktree prune`. Comprobar en la BD dev si existen las tablas de §9.

| Paso | Contenido | Riesgo | Control |
|---|---|---|---|
| 0 | P0 (arreglar la llamada a `_request_options` o dejar de importar un helper privado de magic-llm) y P4 (marcadores) | Bajo | La suite debe quedar sin fallos antes de borrar nada; si no, los diffs se mezclan con regresiones previas |
| 1 | P1: quitar la doble escritura de `%` en `messages.py` y `user_resources.py`, anotar la fecha de despliegue y lanzar el dry-run de `repair_percent_doubling.py` | Medio: datos | Copia de seguridad; el script tiene ledger y rollback (`scripts/repair_percent_doubling.py:1-45`) |
| 2 | Hojas sin importador ni pruebas: L3, L4, L5, G2, G3, G14, F7, F12 | Mínimo | Volver a pasar el grafo de imports |
| 3 | L6 y L7 (shims y restos de proxy), reapuntando 2 archivos de prueba | Bajo | — |
| 4 | **Gen B entero en un solo cambio**: G1, G4–G13, G15–G17, sus pruebas y fixtures, y los docs Gen B (§8). Cerrar D4 en el plan y actualizar los docs de magic-worlds listados en §8. | Medio: enlaces cruzados y reescritura de `test_coordination_transport.py:145-200` | No aplicar nunca `20261010_…sql`. Si §9 muestra tablas o columnas Gen B, decidir su retirada con un SQL revisado y aparte. |
| 5 | L1 y L2 (persistencia antigua) y revisión de las 5 pruebas mixtas | Medio: cobertura de regresiones antiguas | Conservar las aserciones que prueban comportamiento vivo, reapuntadas a `native_execution` y `direct_execution_persistence` |
| 6 | F1–F6 y F8–F11 en `util/llm.py`, `completions.py` y `db/*` | Bajo-medio | F4 elimina una escritura Redis por turno; F5 cambia una llamada periódica (no hay cambio observable) |
| 7 | Rutas R1–R4 y R6 | **Cambio de contrato** (INV-1 del plan) | Revisar logs de acceso (`TurnTimingMiddleware` y uvicorn) durante una ventana. Avisar a magic-assistant si sigue vivo. |
| 8 | MERGE M1–M3 | Medio: el BFF rechaza cualquier clave nueva en los chunks (`performance_optimization_plan.md:70`) | Hacerlo detrás de `tests/golden` (SSE dorado) y del diff de BD (H1/H2 del plan) |
| 9 | M4 y M5 | Contrato | Igual que el paso 7 |

**Qué puede romperse:** magic-worlds-api solo depende de `/v1/chat/completions`, `/models`, `/providers` y `/health`; ninguno de esos se toca en este manifiesto. magic-ui, portfolio4, magic-slider y DeepResearch dependen de rutas marcadas KEEP. Lo único observable son R1–R4, R6, M4 y M5.

---

## 12. Desacuerdos con la pasada anterior

| Afirmación anterior | Esta auditoría |
|---|---|
| Gen B («nunca importado»: `llm_execution`, `profile_admission`, `llm_execution_recovery`, `inline_execution_recovery`, catálogo, cutovers, credenciales de media y embeddings, `llm_usage`, `llm_features`) es código muerto | Es inalcanzable (confirmado), pero es **trabajo con decisión abierta** (D4) y los docs de seguridad de magic-worlds lo citan como posible solución. Se propone borrarlo **cerrando D4** y actualizando esos docs, no como limpieza silenciosa. |
| `eval_filter_content`, `get_hs` y `_build_heartbeat_callback` no tienen referencias | **Sí tienen llamadas** (`llm.py:1499,1614,1773`; `llm.py:2044,2441,2788,3460`; `completions.py:1251`). Se borran porque son no-ops o de solo escritura, no porque estén sin referenciar. |
| `/chat/agents` frente a `/agents` duplicados | No: lista frente a CRUD y versionado; magic-ui usa ambas |
| Tres alias de chat completions | Son cuatro rutas de entrada y tres tienen consumidor; solo sobra `/completions` (sospecha) |
| Copias del estimador de tokens | Una sola en este repo |
| Cinco ejecutores casi idénticos | Cuatro con ruta viva; solo dos casi idénticos |
| Solo consume magic-worlds-api | No (§4) |
| No detectados | La regresión P0, el bug de `%` con reparación pendiente (P1), la migración peligrosa (G17), que G1 no importa, la caché de solo escritura (F4), el stash obsoleto y los docs Gen B presentados como contrato vigente |

---

## 13. Lo que no se revisó

- **Sin acceso a MySQL, Redis ni Qdrant:** no se comprobó qué tablas, columnas o vistas existen (§9) ni el tráfico real por ruta. No se sabe qué consumidores de §4 están desplegados ni qué versión de magic-llm corre en producción (de eso depende que P0 afecte a producción).
- No se ejecutaron las 283 pruebas omitidas: BD, e2e Docker, Qdrant y proveedores reales.
- Alcance **estático** desde `src.main`. No se revisaron tareas cron ni units de systemd del host. El escaneo de símbolos no ve despachos por `getattr` con nombres calculados; los casos citados se revisaron a mano.
- No se auditaron por dentro: herramientas integradas (`src/builtin/tools/**`), `services/resources.py` (1.737 l), `db/messages.py` (2.648 l) más allá del escaneo de símbolos muertos, ni la calidad del catálogo y admin. De magic-agents y magic-llm solo se leyeron los puntos citados.
- ColWrite-api y api.findit.moe: no se confirmó si su pasarela apunta a este servicio.
