# 07 · Limpieza de `magic-worlds-api` y `magic-worlds` (integración LLM): muerto, pendiente y duplicado

> **Nota de la segunda pasada (11-dic):** varios veredictos de este documento se corrigieron. Antes de borrar nada, consulta "Correcciones a los manifiestos" en [09_plan.md](09_plan.md).

**Fecha:** 2026-12-11.

**Repos auditados (solo la parte de integración LLM):**

| Prefijo | Repo | Rama y commit |
|---|---|---|
| **BE** | `/home/andres/PycharmProjects/magic-worlds-api` | `master` en `5f29444` (2026-12-09) |
| **FE** | `/home/andres/WebstormProjects/magic-worlds` | `master` en `352c74ea` (2026-12-09) |

Las rutas que siguen a un prefijo son relativas a ese repo.

**Alcance:** solo lectura. Este archivo es el único creado. No se tocó ninguna base de datos ni se ejecutó git con efectos. Del backend solo se ejecutó `pytest --collect-only`, con `PYTHONDONTWRITEBYTECODE=1` y sin cache.

**Convención:**
- **confirmado**: verificado en esta auditoría con un comando o leyendo el código.
- **sospecha**: inferido, sin prueba directa.
- Veredictos: **DELETE**, **KEEP-PENDING** (falta terminar algo), **MERGE** (se indica el superviviente), **ARCHIVE** (solo documentos), **KEEP**.

---

## 1. Resumen

### Hallazgos principales

- **El código LLM del backend casi no tiene código muerto** (confirmado).
  - 504 de 506 módulos son alcanzables desde `src.main` y `src.serve`, según el grafo AST de imports.
  - Solo sobran dos: `src/services/chat_stream_lease.py`, que perdió su último llamador en `9b391ac`, y el paquete vacío `src/utils/__init__.py`.
  - Los módulos que la pasada anterior clasificó como B/C (transporte, SSE, streams, catálogo, Agent Studio…) **están todos vivos**. Son deuda de arquitectura, no limpieza.
- **Los 26 grafos y el catálogo `builtin_agents.v1.json` se cargan todos** (confirmado, §4.2).
  - No queda ninguna versión v1 reemplazada por una v2. Las antiguas ya se borraron en el historial: `read_card_preflight.v1`, `manifest.v1` ×2 y `knowledge/*.json`.
  - Solo queda un directorio vacío: `BE:src/agent_graphs/knowledge/`.
- **No hay rutas huérfanas en el alcance LLM, salvo una** (confirmado). `GET` y `PUT /user/llm/preferences` (documento completo) no tienen llamador de producción en el FE.
- **El código muerto del FE es pequeño** (confirmado): 6 símbolos de `llmProfileModel.ts`, que se quedaron sin llamador en `08187b0b`, y la rama de usuario de `get/saveLlmPreferences`.
- **El grueso de la limpieza está en tres sitios:**
  - Documentos: más de 70 archivos históricos o con líneas que contradicen el código.
  - Worktrees: 13 en BE y 6 en FE.
  - Duplicados: 6 tablas de códigos de error en el FE y 4–7 copias de la lista de actividades entre ambos repos.

### Sorpresas

1. **Los documentos de estado dicen «Nothing is committed», pero el trabajo sí está en git** (confirmado).
   - Lo dicen `FE:docs/profiles_rework/README.md:90`, `08_implementation_plan.md:78,94` y `docs/llm_profiles/18_selector_y_modelo_de_lectura.md:3`.
   - Está confirmado en `FE 08187b0b` (2026-11-27), `BE 0ee251f` y `BE 24150db`. Por ejemplo, `git log -1 -- src/shared/ai/modelContext.ts` devuelve `08187b0b`.
2. **`FE:AGENTS.md:61` remite a una carpeta sin seguimiento en git** (confirmado). Dice «Design and status: `docs/profiles_rework/`», y `CLAUDE.md` es un enlace simbólico a `AGENTS.md`. Esa carpeta está **sin seguimiento**: borrarla pierde la única copia.
3. **`FE:package.json:16-17` ejecuta scripts sin seguimiento en git** (confirmado). Los comandos `check:feature-flags` y `assistant:guide` ejecutan `scripts/*.mjs`, que no están en git: un clon limpio no puede correrlos.
4. **Agent Studio permite crear y publicar agentes propios que producción nunca usa** (confirmado). Lo dice `BE:src/agent_graphs/README.md:84-87`. Son unas 1.206 líneas, 3 tablas y una página del FE (decisión D-3 abierta).
5. **El README de grafos se contradice con el código** (confirmado). `BE:src/agent_graphs/README.md:7-8` dice que no hay una lista Python paralela del inventario. Pero `BE:src/services/builtin_agent_graphs.py:89-122` y `:186` enumeran las 21 claves runtime.
6. **El árbol de trabajo del FE cambió durante la auditoría** (confirmado).
   - Al empezar había 9 archivos modificados y 2 sin seguimiento.
   - A las 00:47 había 14 archivos en stage (+295/−111) del asistente de novela.
   - Alguien trabaja en paralelo: **no pisar**.
7. **Solo una rama del backend tiene commits sin fusionar, pero 10 worktrees guardan cambios sin commit que no están en `master`** (confirmado, §3). La rama es `fix/llm-admission-deadlock`.

### Recuento de veredictos de código (§4–§5)

| Repo | DELETE | KEEP-PENDING | MERGE | KEEP |
|---|---|---|---|---|
| BE | 4 | 8 | 4 | 4 |
| FE | 2 | 5 | 5 | 3 |

**Documentos (§9):** ARCHIVE para 12 grupos (unos 83 archivos, 19 de ellos sin seguimiento). KEEP con correcciones para unos 30 documentos.

---

## 2. Cómo se verificó

| Técnica | Comando / fuente |
|---|---|
| Alcance BE | Grafo AST de imports, incluidas cadenas `src.*`, desde `src.main` y `src.serve`. Script en el scratchpad. |
| Símbolos BE sin referencia | Para cada nombre de nivel superior de los 506 módulos se contaron apariciones en `src/`, `tests/` y `scripts/`. |
| Rutas BE | Se importó `from src.main import app` (sin lifespan ni BD). Hay 502 rutas en `app.routes`. |
| Rutas FE | Literales `'/…'` y plantillas en código no-test, normalizando `${…}`, comparadas con las rutas BE. Los compuestos (`${base}/…`) se revisaron a mano en `FE:src/infrastructure/api/index.ts:784-960, 5095-5125`. |
| Alcance FE | Grafo de imports desde `src/main.tsx`, incluidos `import()` y `@/`. Se separó lo alcanzable solo por tests o stories. |
| Exports FE sin uso | `src/shared/ai`, `src/infrastructure/api`, `features/{llmProfiles,aiSettings,appAssistant,imageProfiles,musicModels}`, `ui/components/ai`, `shared/voice`. También los métodos de `ApiService` (478 nombres). |
| Worktrees | `git hash-object` de cada archivo modificado comparado con los blobs de ese archivo en todo el historial de `master`. Un blob ya visto en `master` cuenta como «aterrizado»; uno nunca visto, como «único». |
| Pruebas BE | `pytest --collect-only -q -p no:cacheprovider` sin variables de BD. |
| Documentos | Tres sub-auditorías de solo lectura, una por grupo de carpetas, que verificaron cada afirmación contra el código con archivo:línea. Volví a comprobar 9 afirmaciones clave: «nothing committed», `ImageKeyDialog`, `_lock_project`, `EffectiveProfile` sin `name`, KeyBar, `AGENTS.md:61`, D-3, el `moderation` de 16:27 y la ausencia de `LLM_PROFILES_ENABLED`. |

---

## 3. Estado de los repositorios y worktrees (no pisar)

### 3.1 Cambios sin commit al momento de la auditoría

| Repo | Qué hay | Relación con LLM | Nota |
|---|---|---|---|
| FE | **En stage (00:47):** 14 archivos del asistente de novela (`useNovelAssistant.ts`, `NovelAssistantDrawer.tsx`, `NovelAssistantEvidence.tsx`, `AssistantComposer.tsx`, locales, tests). Incluye dos archivos nuevos: `NovelAssistantScope.tsx` y `assistantStarters.ts`. | Sí (`novel_assistant`) | Trabajo activo. Cualquier limpieza en `features/novel`, `creation/common/components/assistant` o `i18n/locales` debe esperar al commit. |
| FE | Sin seguimiento: `docs/profiles_rework/`, `docs/legacy_fix_291126/`, `docs/llm_profiles/18_…md`, `docs/db_audit_241026/08_…md`, `docs/111226_refactor/`, `reports/`, `research_notes/`, `scripts/` | Sí (docs) | Borrar es irreversible. `scripts/` lo usa `package.json`. |
| BE | `docker-compose.yml`: añade `LANG: C.UTF-8` al servicio MySQL | No | Arreglo del charset de la inicialización de `db.sql`. Hacer commit. |
| BE | Sin seguimiento: `.coveragerc`, `docs/api_usage/voices_context.md`, `docs/deployment.md`, `docs/test-audit.md`, `skills/` | Parcial | `voices_context.md` está enlazado desde el `docs/api_usage/README.md:50`, que sí tiene seguimiento. |
| Ambos | `git stash list` vacío en los dos repos y en todos los worktrees | — | confirmado |

### 3.2 Worktrees del backend (`git -C magic-worlds-api worktree list`)

El sufijo `+N` es el número de commits de la rama que no están en `master`.

| Worktree | HEAD / rama | Commits sin fusionar | Cambios sin commit | ¿Únicos vs `master`? | Veredicto |
|---|---|---|---|---|---|
| `magic-worlds-api-head` | `6529536` (detached; ancestro de `master`) | 0 | 0 | — | Copia congelada del 2026-09-21. Quitar cuando quieras (confirmado). |
| `magic-worlds-api-workspace-r1` | `workspace-r1` (fusionada) | 0 | 203 | 180 aterrizados, **23 únicos**: `assistant_cutover.py`, `image_profile_cutover.py`, `llm_profile_migration.py`, `models.py`, `db.sql`… | Borradores de módulos que `c056d82` borró después. Sospecha: superados. |
| `mw-wt/admission-deadlock` | `fix/llm-admission-deadlock` **+2** (`c70bb50` sobre el WIP `6801548`) | **2** | 0 | — | **KEEP-PENDING.** Es el arreglo del deadlock 1213 de admisión (db_audit README:60). No está en `master`. |
| `mw-wt/profiles-phase0` | `perf/profiles-phase0` (fusionada) | 0 | 20 | 8 aterrizados, **12 únicos** en `llm_context.py`, `llm_profile_resolution.py`, `routes/llm_profiles.py`… | Superado según `FE:docs/profiles_rework/08:187-191`. `master` contiene la versión posterior (difiere en 20–127 líneas por archivo). Sospecha: nada que rescatar. |
| `mw-wt/expressive-charge` | `fix/expressive-double-charge` (fusionada) | 0 | 5 | **5 únicos**, sobre el nivel de narración | Superado: el nivel se eliminó en `0ee251f` (confirmado). |
| `mw-wt/base`, `r1`…`r5`, `tests` | `refactor/*` (todas fusionadas) | 0 | 38–141 cada uno | 29–120 aterrizados; 12–29 únicos, casi todos `scripts/smoke_novel_*` y `db.sql`/`models.py` | Borradores de las fases R1–R6 (aplicadas el 2026-10-26). Sospecha: superados. |
| `mw-wt/integ` | `c056d82` detached | 0 | 255 | 260 aterrizados, 2 únicos (`.coveragerc`, `docs/deployment.md`) | Los mismos 2 archivos están sin seguimiento en el checkout principal. Nada perdido. |

Las ramas `database-cleanup` y `fish-audio` están fusionadas y no tienen worktree. **La retirada de worktrees y ramas la hace el dueño** (`CLAUDE.md` global).

### 3.3 Worktrees y ramas del frontend

| Worktree / rama | Commits sin fusionar | Cambios sin commit | Contenido | ¿LLM? |
|---|---|---|---|---|
| `../magic-worlds-compat` (`workspace-r1-compat`, fusionada) | 0 | 27, **todos únicos** | `WorkspaceRequiredProvider.tsx`, `workspaceRequired.ts`, `WorkspaceRequiredNotice.tsx`, `toastSuppression.ts`, más cambios en `chatSocket.ts`, `voiceSocket.ts` e `index.ts` | Adyacente: toca `chatSocket.ts`. **Ninguno de los nuevos existe en `master`** (confirmado). Revisar antes de quitar. |
| `../magic-worlds-workspace-r1` (`workspace-r1`, fusionada) | 0 | 297 | 276 aterrizados, 21 únicos (locales, `useAdventureChatSocket.ts`, lorebook…) | Sospecha: superado. |
| `console-polish-v1` / `claude/wonderful-wiles-d5ea10` | 2 / 3 | 0 / 1 | Pulido de la consola de voces (2026-10-15) | No |
| `claude/practical-satoshi-6ea7a0` | 1 | 0 | «Make the Vitest suite green and hermetic» (2026-10-31) | No |
| `claude/serene-ishizaka-957d50` | 1 | 2 | Arte de marketing reducido | No |
| `claude/hungry-einstein-47b80f` y el resto de ramas locales | 0 | 0 | Fusionadas | — |

---

## 4. Manifiesto de limpieza del backend

### 4.1 Tabla

| ID | Elemento | Evidencia | Veredicto | Qué muere con él / qué puede romperse |
|---|---|---|---|---|
| BE-D1 | `src/services/chat_stream_lease.py` (41 l.) | Ningún import en `src/` (grafo AST). `9b391ac` quitó el import y el uso en `route_chat.py`. Hoy el lease vive en `conversation_turn_store.py:408,685` (`CHAT_TURN_LEASE_LOST`). Confirmado. | **DELETE** | `tests/services/test_chat_stream_lease.py` (3 pruebas). Sin objetos de BD. Riesgo nulo. |
| BE-D2 | `src/utils/__init__.py` (paquete vacío) | Sin importadores (AST). Confirmado. | **DELETE** | Nada. |
| BE-D3 | Directorio vacío `src/agent_graphs/knowledge/` | `ls` vacío. Los JSON se movieron a `src/knowledge/` en `0ee251f` y se leen en `assistants/app_guide.py:10`. Confirmado. | **DELETE** | Nada (git no rastrea directorios vacíos). |
| BE-D4 | `GET`/`PUT /user/llm/preferences` (documento completo, `routes/llm_profiles.py:312,317`) | El FE solo llama `getLlmPreferences(true)` y `saveLlmPreferences(…, true)`, que van a `/admin/llm/policy` (`FE:src/shared/ai/modelContext.ts:402-430`). `07:433` justifica mantener el `PUT` completo solo por la política de root. Confirmado sin llamador. | **DELETE (requiere decisión)** | 2 archivos de tests BE que usan la ruta, y FE-D2. El diseño de *recommended* (`07:206`) cita `recommended_features` en este documento: comprobar que la vista de contexto lo cubre. |
| BE-K1 | Rama de «observación» del recibo terminal: `terminal_observation`, `TerminalExecutionObservation` y `retain_observation` (`models/llm_execution_control.py:23,55,88`) | `terminal_observation` solo se usa en tests desde `24150db`. En producción siempre se emite `unobservable=True` (`database/mysql/novel_assistant_control_store.py:136-137`). La rama solo lee recibos antiguos (`:170-180`). Confirmado. | **KEEP-PENDING** | Depende del parón nativo en el ejecutor: la «isla Gen B», `llm_execution_recovery` sin montar, decisión D4 del doc 05 §5.1. Si D4 se cierra como «borrar», hay que quitar la rama y sus tests después de comprobar en BD que no quedan recibos con `observation` (no verificado). |
| BE-K2 | `with_model_budgets` (`services/llm_profile_resolution.py:133`) y `scripts/profiles/migrate_budgets_to_model_limits.py` | Solo los usan tests (7) y ese script de migración única (`24150db`). Confirmado. | **KEEP-PENDING** | No se puede verificar si se aplicó en cada entorno. Después: DELETE del script, la función y sus tests. |
| BE-K3 | `scripts/profiles/create_low_thinking_variants.py` | Script operativo único (publica variantes Claude 5.5 de root). Confirmado. | **KEEP-PENDING** | Igual que BE-K2. |
| BE-K4 | Agent Studio: `services/agent_studio/*`, `routes/admin_agents.py`, `database/mysql/workflow_models.py`, `models/agent_studio.py` (1.206 l.); tablas `tb_llm_workflow`, `_current` y `_revision` (`db.sql:2191-2236`); FE `features/admin/agents`, `workflowContract.ts`, `agent.types.ts` | Producción usa siempre los built-in de archivo, y publicar un agente propio no lo enlaza a ninguna ruta (`README.md:84-87`). Decisión D-3 sin resolver (`FE:docs/db_audit_241026/06_migration_plan.md:378`). Confirmado. | **KEEP-PENDING (decisión D-3)** | Es el candidato más claro a borrar si el dueño quiere menos lógica de agentes en el consumidor (también BE-08 en `02_hallazgos.md`). Morirían 13 archivos de tests, 3 tablas (más la migración que las borre) y una página del FE. |
| BE-K5 | Contrato de actividad `moderation` (`services/llm_features.py:83-84`) | Lo usa en vivo `speech/moderation_transport.py:242`. `FE:docs/llm_profiles/16:27` lo marca para retirar con el plan de moderación nativa (`docs/moderation/`, sin implementar). Confirmado. | **KEEP-PENDING** | Se retira junto con MOD-01..06. |
| BE-K6 | Pasos de upgrade `scripts/upgrades/steps/{core_features,schema_cleanup,model_defaults,job_model,file_store,novel_stash,assistant_preferences}.py` y `tests/integration/test_*_upgrade_database.py` | Son las únicas referencias a tablas ya eliminadas, como `tb_llm_*_defaults` o `image_job` (sub-auditoría db_audit). Confirmado. | **KEEP-PENDING** | Retirar solo cuando todos los entornos estén en `2026_12_assistant_preferences` (`database/mysql/bootstrap.py:16`). No verificable desde el código. |
| BE-K7 | Valor de pagador `unattributed` (`db.sql:2558`, `database/mysql/operation_receipts.py:7`, `services/llm_provider_usage.py:17`; FE `llmProfileContract.ts:96`, `locales/llmProfiles.ts:91-92,412-413`) | Es el resto de recibos anteriores a `tb_operation_receipt`. Confirmado. | **KEEP-PENDING** | Retirar si no quedan filas (requiere consulta a BD, no hecha). |
| BE-K8 | Restos de «tier» en voz: `speech/types.py:22,44`, `chat_tts_delivery.py:126,136`, `tts_turn_charge.tier` (`db.sql:568,586`) | `FE:docs/profiles_rework/README.md:106`, `08:389`. Confirmado por la sub-auditoría. | **KEEP-PENDING** | Fuera del núcleo LLM. `tier_fallback` se conserva a propósito en metadatos guardados. |
| BE-M1…M4 | Duplicados | Ver §7. | **MERGE** | — |
| BE-K9 | Los 26 grafos y el catálogo | Ver §4.2. | **KEEP** | Hay que corregir `README.md`: omite `story_inline` (tabla `:47-54`) y describe el rol `metadata` de callbot (`:67-69`), que ya no existe. |
| BE-K10 | `MODERATION_OPERATION` (`speech/moderation_transport.py:88`) | Solo en `__all__` y en un test. Confirmado. | **KEEP** | Inofensivo. |
| BE-K11 | Comentarios caducados en `db.sql:620-623` («does not enforce», DOC-09 en `FE:docs/ROADMAP.md:77`) y `db.sql:736-738` (`ledger_entry_id`) | Sub-auditorías. Confirmado. | **KEEP (corregir el comentario)** | — |
| BE-K12 | `VITE_AI_CARD_CLIENT_TIMEOUT_MS` en `BE:.env.example:210` | Es una variable del FE (`FE:src/shared/types/aiCard.types.ts:6`). Ningún código del BE la lee. Confirmado. | **KEEP (mover o aclarar)** | — |

**Sin muertos en el resto del backend** (confirmado):
- **BD:** las 110 tablas de `db.sql` tienen referencia en Python, y todas las columnas de las tablas LLM (`tb_llm_*`, `assistant_*`, `model_default`, `tb_operation_*`, receipts) se nombran en `src/`. Es una heurística por nombre.
- **Variables de entorno:** las de `.env.example` que `src/` no lee son de tests en vivo (`AUTH_PROVIDER_TEST_*`, `FISH_STAGING_*`, `RUN_*`). `LLM_PROFILES_ENABLED` ya no existe (`0ee251f`).
- **Feature flags:** las 9 de `services/feature_flags/catalog.json` siguen en uso.
- **Marcadores:** no hay `TODO`, `FIXME`, `XXX` ni `HACK` en `src/`.
- **Tests:** no hay `xfail`. Las 26 líneas con `skip`/`importorskip` son de proveedores en vivo, dependencias opcionales o la puerta de BD (`tests/db_harness.py:41`), y ninguna es de LLM.

### 4.2 Grafos: quién los carga (todos confirmados)

| Grafo(s) | Cargado por | Validado al arrancar |
|---|---|---|
| `content_generation/{character,world,item,adventure_template}.v2.json`, `story_writer/story_writer.v3.json` (`studio_agents`) | `services/agent_studio/builtin_registry.py:149`, `services/symbolic_workflows.py:25` | `main.py:1890-1896` |
| `runtime/{adventure,character,character_group,callbot}_chat.v2.json` | `services/chat_workflows.py:16-20`; callbot vía `voice_orchestration/callbot_execution.py:190` | Sí |
| `runtime/card_assistant_*_{patch,no_patch}.v2.json` (×8), `lorebook_assistant`, `app_assistant`, `novel_assistant` | `services/assistants/core.py:283` (claves en `assistants/card.py:563`) | Sí |
| `runtime/image_prompt_generation.v2.json` | `services/image_generation/prompt_agent.py:38,228` | Sí |
| `runtime/theme_song_prompt_{ace_step,minimax_music_3}.v2.json` | `services/theme_song_generation/prompt_agent.py:45-46,241` | Sí |
| `runtime/lorebook_resource_extraction.v2.json` | `services/lorebook_resources.py:65,798` | Sí |
| `runtime/speech_moderation.v1.json` (versión interna `mw-speech-moderation-v2`) | `services/speech/moderation_transport.py:242` | Sí |
| `runtime/story_inline.v1.json` | `services/story_inline_graph.py:71`, importado en `story_generation.py:352` | Sí |

`.v1` y `.v3` son la única versión de su grafo. No hay versiones paralelas.

---

## 5. Manifiesto de limpieza del frontend

| ID | Elemento | Evidencia | Veredicto | Qué muere / riesgo |
|---|---|---|---|---|
| FE-D1 | En `src/features/llmProfiles/llmProfileModel.ts`: `helperRolesOf` (:84), `stableJson` (:110), `modelOptions` (:212), `AssignmentIssue`/`AssignmentIssues` (:233-238), `issueOf` (:241) y `assignmentIssuesFrom` (:250) | `grep -rlw` solo los encuentra en su propio archivo. `git log -S "assignmentIssuesFrom("` y `"modelOptions("` dan `08187b0b` como último cambio: ahí se borraron `AssignmentsTable.tsx` y los selectores viejos. Confirmado. | **DELETE** | Ningún test. La clave i18n `llmProfiles.editor.context` sigue en uso (`ModelFacts.tsx:22`, `CatalogModelField.tsx:46`). `SYSTEM_DEFAULT_REQUIRED` solo aparece aquí y en `aiContext.ts`. |
| FE-D2 | Rama `systemAdmin=false` de `getLlmPreferences` y `saveLlmPreferences` (`src/infrastructure/api/index.ts:809-815`) | Ningún llamador de producción la usa (`modelContext.ts:402,404,420,427` pasa `true`). La usan `llmProfiles.test.ts:19,123-138`. Confirmado. | **DELETE (junto con BE-D4)** | Esos tests. |
| FE-M1 | `features/interaction/hooks/useChatImageProfiles.ts` (50 l.) frente a `features/imageProfiles/useImageGenerationProfile.ts` (135 l.) | Los dos leen el store `imageModels`. `docs/profiles_rework/08:556` preveía borrar el primero. Confirmado que ambos están vivos (`InteractionCenterPanel.tsx` y `MediaStudioSection.tsx`). | **MERGE** (sobrevive `useImageGenerationProfile`) | Pendiente del plan. |
| FE-M2 | `features/imageProfiles/ImageKeyDialog.tsx` frente a `KeyRequestDialog` y `KeyBar` (`features/llmProfiles/KeyBar.tsx:59-65`) | `08:555` lo daba por borrado, pero lo usan `MediaStudioSection.tsx:625`, `InteractionCenterPanel.tsx` y `ChatImageDetailsDialog.tsx`. Confirmado. | **MERGE** (sobrevive KeyBar con el diálogo de respaldo) | Pendiente del plan. |
| FE-M3…M5 | Lista de actividades ×3, 6 tablas de códigos de error, `PROFILE_PAGE_SIZE` | Ver §7. | **MERGE** | — |
| FE-P1 | Dos políticas de parseo de la API. `aiContext.ts:37-41` (`record()`) rechaza **cualquier clave nueva** y deja sin contexto a todos los selectores. `chatModelsContract.ts:17-23` ignora las añadidas. | Confirmado (pasada anterior) | **KEEP-PENDING (decisión)** | Riesgo: añadir un campo a `GET /llm/context` rompe todo el FE desplegado. Se propone tolerar claves añadidas y validar solo las conocidas. |
| FE-P2 | Tiempos fijos sin un contrato común. `sse.ts:70` espera 45 s de inactividad (el BE manda latido cada 15 s, `BE:services/text_stream.py:43`). `chatSocket.ts:25-31` usa latido de 25 s, liveness de 55 s y reconexión máxima de 30 s. `index.ts:1801` usa 180 s, igual que `BE:services/assistants/app_workflow.py:202,232`. Hay `timeoutMs: 5000` en 5 sitios (`index.ts:885,978,1701,4476,4932`). | Confirmado | **KEEP-PENDING** | Poner cada número con su razón al lado (regla de `CLAUDE.md`) o reunirlos en un módulo. Sospecha: se desincronizan si el BE cambia. |
| FE-P3 | Mensajes de transporte en inglés fijo: 39 `new ApiError(n, '…')` y 24 `throw new Error('…')` en `index.ts`, como `:985`, `:1750` y `:4492` | Confirmado (pasada anterior) | **KEEP-PENDING** | Pasarlos a códigos con texto en i18n. |
| FE-P4 | `AI_CARD_DESCRIPTION_MAX_CHARS = 4000` sin comentario de razón (`src/shared/types/aiCard.types.ts:5`). El BE sí la da: `varchar(4000)`, en `BE:routes/cards/_common.py:66-67`. | Sub-auditoría (research_notes). Confirmado. | **KEEP-PENDING** | Añadir el comentario (regla «No arbitrary limits»). |
| FE-P5 | Códigos que el BE emite **sin texto en el FE**, ni en `LLM_RECOVERY_CODES` ni en `src/app/i18n`: `LLM_EXECUTION_RETRY_NOT_TERMINAL`, `LLM_EXECUTION_RETRY_PLAN_INVALID`, `LLM_EXECUTION_RECOVERY_NOT_PENDING`, `PLATFORM_CREDENTIAL_FORBIDDEN`, `BYOK_EXPECTED_REVISION_REQUIRED`, `FEATURE_SELECTION_DISABLED`, `SYSTEM_DEFAULT_REQUIRED`, `ASSISTANT_TOOL_LIMIT`, `CHAT_TURN_LEASE_LOST` y `LLM_WRITER_PROFILE_INVALID` | Que se emiten y que no hay texto: confirmado (`grep` = 0 en `src/app/i18n`; origen en `BE:database/mysql/llm_execution_admission.py:266,390,408,569`, `llm_profile_models.py:653,827`, `assistants/app_workflow.py:135,146`, `conversation_turn_store.py:408`, `system_writer_execution.py:29`). Que llegan al usuario: sospecha. | **KEEP-PENDING** | Incumple la regla de `CLAUDE.md`: «every failure code … has its own copy». `ASSISTANT_TOOL_LIMIT` es un límite y debería tener texto propio. |
| FE-K1 | `src/shared/tokenEstimate.ts` ↔ `BE:services/token_estimate.py` | Espejo intencionado, mismo nombre de estimador (`utf8-bytes-per-4-v2`). Los envoltorios `features/lorebook/lorebookTransforms.ts:224` y `BE:lorebook_activation.py:168` delegan. Confirmado. | **KEEP** | Detalle menor: `appAssistant/appKnowledge.ts:17` importa `estimateTokens` desde `features/lorebook` en lugar de `shared`. |
| FE-K2 | `ui/components/ai/StoryModelPicker.tsx` y `shared/ai/pretendModelServer.ts` | Solo para stories y tests, por diseño (comentario de cabecera). Confirmado. | **KEEP** | — |
| FE-K3 | `scripts/export-assistant-guide.mjs` y `scripts/sync-feature-flags.mjs` (sin seguimiento) | `package.json:16-17` los ejecuta. Confirmado. | **KEEP (hacer commit)** | — |

**Sin muertos en el resto del FE** (confirmado):
- **Archivos:** todos los de producción en el alcance LLM son alcanzables desde `main.tsx`.
- **ApiService:** ningún método público está sin usar. `getLlmExecutionState` solo lo usa `index.ts:997`, y está bien.
- **Marcadores:** no hay `TODO`, `FIXME`, `.skip`, `.only` ni `.todo` en `src/`.

---

## 6. Rutas huérfanas frontend ↔ backend

| Sentido | Resultado | Evidencia |
|---|---|---|
| BE → FE (rutas LLM sin llamador) | **Solo `GET` y `PUT /user/llm/preferences`** (BE-D4). Todas las demás tienen llamador en `index.ts`: `/llm/*`, `/user/llm/*`, `/admin/llm/*`, `/admin/agents*`, `/assistant/*`, `/images/{catalog,profiles,preferences}`, `/user/images/profiles*`, `/admin/images/*`, `/{adventure-sessions,character-chats}/{id}/{llm,image}-selection`, `/{characters,worlds,items,adventure-templates}/ai/{stream,result}` (vía `generateCard`, `index.ts:3071,3349,3370,4671`), `/stories/{id}/generat*`, `/stories/assistant-*`, las extracciones de lorebook, `/theme-songs/{models,preferences}` y los WS `/ws` y `/ws-voice`. | Lista de 502 rutas importando `app`. Literales FE normalizados. Compuestos revisados a mano (`index.ts:795-960, 5100-5125, 3611-3663`). Confirmado. |
| FE → BE (llamadas sin ruta) | **Ninguna** en el alcance LLM. Los 11 «no encontrados» del script eran falsos positivos por sufijos `?query` o prefijos de URL de medios (`mediaUrl.ts`). | Confirmado. |
| Rutas retiradas que no vuelven | `GET /llm/features`, `…/effective-profile`, `/voices/preview-texts`, `/llm/receipts*`, `/adventure-sessions/{id}/voice-settings` y `/voices/capabilities`: no hay rastro en ninguno de los dos `src/`. | Sub-auditorías y `grep`. Confirmado. |

---

## 7. Duplicados y superviviente

| ID | Concepto | Copias | Superviviente propuesto | Estado |
|---|---|---|---|---|
| BE-M1 | Carga del catálogo de ejecución | `fetch_execution_catalog` se envuelve aparte en cada camino: `card_execution.py:54`, `story_execution.py`, `lorebook_extraction_execution.py:75`, `conversation_execution.py:200`, `assistants/execution.py:89` y `routes/llm_profiles.py:380`. Mientras, `LlmCatalogCache` (`llm_profile_api.py:36,95`) solo la usan el contexto y callbot (`callbot_execution.py:15,90`). | `LlmCatalogCache` para todo, salvo donde se exija frescura. | KEEP-PENDING. Decisión «until phase 1 decides» sin tomar (`FE:docs/profiles_rework/baseline.md:61`, `07:230`, `08:86`). Confirmado. |
| BE-M2 | Lista de actividades LLM (BE) | `services/llm_features.py:52-86` (`FEATURES`), `models/llm_execution.py:66-69` (`FeatureKey` Literal), `services/llm_context.py:24-34` (`GROUPS`) y `models/llm_profiles.py:124,132` (`max_length=14`, fijado por un test) | `FEATURES`. Derivar de ahí el Literal y el límite (`07:265`, ítem 1). | MERGE. Confirmado. |
| BE-M3 | Inventario de grafos runtime | `builtin_agent_graphs.py:89-122` (`_WORKFLOW_METADATA_KEYS`, 21 claves), `:186` (el conjunto `symbolic`, que hoy es igual a todas las claves runtime), `:246` y `chat_workflows.py:16` (el conjunto de los chats) | `builtin_agents.v1.json`. `symbolic` pasa a ser «clave runtime» y los chats, una sola constante. Los metadatos por clave pueden quedarse como contrato. | MERGE. Sospecha: los metadatos por clave son intencionales, pero `:186` es una copia pura. |
| BE-M4 | Quitar `<think>` | `roleplay_stream.py:24` (`ThinkingFilter`, en streaming) y `speech/text_pipeline.py:226-227` (regex sobre texto completo) | Un solo helper ahora; a la larga, que el runtime separe el razonamiento (BE-04 en 02). | MERGE. Sospecha: contextos distintos (stream frente a texto entero). |
| FE-M3 | Lista de actividades LLM (FE) | `shared/types/llm.types.ts:3-9` (unión), `infrastructure/api/aiContext.ts:15-19` (`KNOWN_FEATURES`, tipado con `satisfies`) y `infrastructure/api/llmProfileContract.ts:94-95` (`LLM_FEATURES`, un `Set` **sin tipo**: no avisa si falta una) | Exportar una constante tipada desde `llm.types.ts` y usarla en los dos contratos. | MERGE. Confirmado. |
| FE-M4 | Tablas de códigos de error (FE) | `llmRecovery.ts:11-34` (`LLM_RECOVERY_CODES`), `profileErrors.ts:6-7` (`KNOWN_ERRORS`), `llmIntent.ts:17-22` (`SPENT`), `aiContext.ts:209-213` (`STALE_VIEW_CODES`), `locales/aiModels.ts:21-30` (`reason.*`) y `llmProfiles.errors.*` | Un solo catálogo de códigos con atributos (texto, gasta el request-id, invalida el contexto), en `llmRecovery.ts`. | MERGE. Confirmado. |
| X-1 | Tablas de códigos entre repos | BE `llm_execution_transport.py:245-260` (`PROVIDER_ERROR_STATUS`), `voice_orchestration/callbot_execution.py:53-56` y más de 320 códigos `ProfileError(...)` sueltos. FE: las 6 tablas de FE-M4. | Que el BE publique el catálogo de códigos públicos (sospecha: export JSON o OpenAPI) y que el test de `llmRecovery.test.ts` lo compare. | KEEP-PENDING (diseño). |
| X-2 | Lista de actividades entre repos | BE-M2 (4 copias) y FE-M3 (3 copias) | `GET /llm/context` ya envía las actividades. El FE podría dejar de fijarlas salvo para los tipos. | Sospecha. |
| X-3 | Tipos de perfil y modelo | BE `models/llm_profile_api.py:86-99` (`EffectiveProfile`) y `models/llm_context.py`. FE `shared/types/{llm,llmProfile,aiContext}.types.ts`. | Generarlos desde OpenAPI. | Sospecha. Sin urgencia. |
| X-4 | Estimador de tokens | FE-K1 | Espejo documentado | KEEP |
| FE-M5 | Tamaño de página de perfiles | `useProfileList.ts:10` (`PROFILE_PAGE_SIZE=25`) frente a `limit=25` escrito tal cual en `index.ts:792,936` | La constante | MERGE (menor). Confirmado. |

---

## 8. Trabajo pendiente encontrado (por documento de origen)

**No borrar nada de lo que sigue.** Salvo que se diga otra cosa, «confirmado» significa que la sub-auditoría lo verificó con archivo:línea. Lo marcado con ✱ también lo comprobé yo.

### 8.1 `FE:docs/profiles_rework/` (sin seguimiento; es «Design and status» según `AGENTS.md:61`)

| Ítem | Origen | Evidencia en código | Estado |
|---|---|---|---|
| Medir los tiempos del código viejo (la tabla de baseline está vacía) | `README:106`, `baseline:5,63-73`, `08:84,476` | — | confirmado pendiente |
| Test que cuente las peticiones de una pantalla entera. `08:50` afirma que existen tests de presupuesto, y es falso. | `08:50,228,475,539` | `src/test/` no tiene ningún helper de conteo | confirmado pendiente |
| Test del número de consultas de una admisión | `07:238,458` | Solo existe `BE:tests/services/test_llm_profile_resolve_reads.py` | confirmado pendiente |
| La admisión comparte la caché del catálogo | `baseline:61`, `07:230`, `08:86` | BE-M1 | confirmado pendiente ✱ |
| Nombre del modelo en los metadatos del turno y en `EffectiveProfile` (tarea 1.4) | `README:106`, `07:267`, `08:105,121` | `BE:models/llm_profile_api.py:86-99` no tiene `name` ✱; `conversation_turn_store.py:282-288` | confirmado pendiente |
| Reenvío automático tras `PROFILE_REVISION_CHANGED` | `README:106`, `07:308`, `08:159,183`, `05:116` | `FE:aiContext.ts:209-219` solo vuelve a leer ✱ | confirmado pendiente |
| Escribir los metadatos del turno en el estado compartido | `05:151`, `08:540` | Ningún consumidor en `src/shared/ai` | confirmado pendiente |
| Panel de detalles ⓘ en una fila del selector | `README:106`, `06:90`, `08:174,310` | No existe en `src/ui/components/ai` | confirmado pendiente |
| Clave de un endpoint propio antes del primer guardado | `README:106`, `06:371`, `08:309` | `CustomModelEditor.tsx:133` | confirmado pendiente |
| Opción en KeyBar para enviar con el modelo recomendado | `06:246`, `08:311` | `KeyBar.tsx:25-72` solo ofrece enviar y cancelar ✱ | confirmado pendiente |
| El Undo del toast no se pausa con el foco | `08:312` | `ui/primitives/Toast.tsx:38-41` | confirmado pendiente |
| La consola de imágenes aún dice «profile» | `08:313` | `features/imageProfiles`, `/images/profiles` | confirmado pendiente |
| Nombres V2 en el cliente (`VoiceSettingsV2`, `CharacterVoiceV2`, `VoicePresetV2`…) | `08:392` | Entre 2 y 14 archivos por nombre | confirmado pendiente |
| Lecturas de voz fuera del estado compartido | `08:393` | `useVoiceCapabilitiesSnapshot.ts:26-29`, `VoicePerformancePanel.tsx:63-66` | confirmado pendiente |
| Story del selector de música; cancelar una canción en curso | `06:347`, `08:394` | — | confirmado pendiente |
| Borrar `ImageKeyDialog.tsx` y `useChatImageProfiles.ts` | `08:555-556` | FE-M1, FE-M2 ✱ | confirmado pendiente |
| Restos de «tier» en voz | `README:106`, `07:416`, `08:389`, `09:138` | BE-K8 | confirmado pendiente (en parte) |
| D-3: los defaults de imagen dejan de caer al siguiente nivel | `README:118`, `09:7` | `BE:database/mysql/image_profile_models.py:6-8` | confirmado pendiente |
| D-4: el reintento pide la clave solo si fue rechazada (hoy sigue la opción B) | `09:10,72-74` | `FE:LlmSessionProvider.tsx:72-73` | confirmado pendiente (decisión) |
| D-5: voz de narrador por defecto | `README:115`, `09:11,84` | No hay `narrator_voice_key` | confirmado pendiente (decisión) |
| D-6, opción C: ofrecer actualizar los personajes | `09:12,96-98` | Se construyó la opción A | confirmado pendiente (decisión) |
| D-8: bóveda de claves en el servidor («revisit later») | `09:144`, `04:177` | — | diferido |
| Worktrees `profiles-phase0` y `expressive-charge` «left in place» | `08:191` | §3.2 | pendiente del dueño |
| Corregir «nothing committed», el recuento de decisiones (11 o 12) y las referencias a `model_profiles_rework.sql`, `theme_song_user_default` y `r5_card_workspace.py`, que ya no existen | `README:70,90,110`, `07:209,410,452`, `08:390,468` | `git log`, `db.sql:2389` (`model_default`) ✱ | corrección de doc |

### 8.2 `FE:docs/llm_profiles/`

| Ítem | Origen | Evidencia | Estado |
|---|---|---|---|
| Canario de extremo a extremo de no-persistencia BYOK (aceptación de F04) | `README:3,5,11,39`, `05:108-110`; `ROADMAP:13` | El camino en código está hecho (`BE:llm_execution_transport.py:226-231`) | no verificable (aceptación) |
| F05: `NodeClientLLM` crea el cliente en el constructor | `16:24`, `02` G06/G09 | `magic-agents/magic_agents/node_system/NodeClientLLM.py:37-69` | confirmado pendiente (otro repo, ver doc 06) |
| Retirar el contrato `moderation` | `16:27` ✱ | BE-K5 | confirmado pendiente |
| Aplicar `20261010_retire_agent_model_reference.sql` en api.magic_llm, después de arreglar `eval_user_model_access_for_agent` | `14:67` | `api.magic_llm/src/db/user.py:237-249`. **Atención:** el doc 05 §1 avisa de que esa migración rompe el versionado de agentes. | confirmado pendiente (bloqueado) |
| Retención y redacción de payloads de `tb_llm_execution_plan` (D-5) | `14:61` | `BE:database/mysql/retention.py:86-110` no tiene regla para ella | confirmado pendiente |
| Retirar el alias `@id_founder/model` | `04:15` | `api.magic_llm/src/db/model.py:41-54` | confirmado pendiente (otro repo) |
| LLM-R8 (proveedores propios): orden de despliegue, aceptación con proveedor real, suites CP11 | `16:46` | — | no verificable |
| Revisar copias BYOK en snapshots anteriores al 2026-10-19 | `07:43-44`, `16:41` | — | no verificable (BD) |

### 8.3 `FE:docs/db_audit_241026/` y `FE:docs/legacy_fix_291126/`

| Ítem | Origen | Evidencia | Estado |
|---|---|---|---|
| PERF-03: `_lock_project` en cada admisión | `02` PERF-03 | `BE:database/mysql/llm_execution_admission.py:227,833` ✱ | confirmado pendiente |
| Arreglo del deadlock de admisión | `README:60` | Rama `fix/llm-admission-deadlock` +2 sin fusionar ✱ | confirmado pendiente |
| CI (ningún repo tiene `.github`) | `README:121-128`, NEW-04 | — | confirmado pendiente |
| `pytest-timeout` | `06` R0.4 | `BE:pytest.ini` no lo tiene | confirmado pendiente |
| Fijar `mysql:8.4.x` | `README:58`, `06` R0.2 | `BE:docker-compose.yml:272` dice `mysql:8` | confirmado pendiente |
| Separar los payloads en `tb_llm_execution_payload` (opcional) | `README:84`, `06` R4 | No existe en `db.sql` | confirmado pendiente |
| Borrar `.dev/backups/stale-magic-worlds-copies-20261024.sql.gz` (**destructivo; necesita aprobación**) | `README:190-191` | El archivo sigue ahí | pendiente del dueño |
| Diferidos C1, C2, C3 y C9 (renombres `tb_`, BIGINT, DATETIME(3)); fusión de billing; fusión de `llm_execution` | `06` §4 | `db.sql:2520,2587,2607` | diferido |
| legacy_fix: gates por entorno G01, G03, G08 y G10, y registro de cierre | `03:17-19`, `04:22-33`, `05:60-66` | Fases P1–P6 hechas en código | no verificable |

### 8.4 Otros documentos

| Ítem | Origen | Estado |
|---|---|---|
| AIMP-04 Q07: facturación por ejecución del asistente (`app_workflow.py` no tiene código de cobro) | `FE:docs/ROADMAP.md:46`, `assistant_improvement/13` | confirmado pendiente |
| AIMP-05: despliegue gradual | `ROADMAP:47` | confirmado pendiente |
| ASST-R3 / ASST-02: borrar una conversación no redacta `frozen_payload` (el borrado de cuenta sí, `BE:user_models.py:637-656`) | `app_assistant/README:265`, `ROADMAP:34` | confirmado pendiente |
| MOD-01..06: moderación nativa (no existe `moderation_enabled`) | `ROADMAP:48-53`, `docs/moderation/` | confirmado pendiente |
| LORE F01: la activación solo mira la entrada actual (`lorebook_loader.py:242`) | `lorebook_update/12` | confirmado pendiente |
| LORE F03: el presupuesto del primer libro vale para todos (`lorebook_activation.py:494-496`) | `lorebook_update/12` | confirmado pendiente |
| CHAT-01: decidir si se reintenta o repara el JSON (hoy es estricto, sin reparación) | `ROADMAP:23` | decisión |
| CL-04: camino compartido inline/asistente (en parte: `story_assistant_context.py:131`) | `novel_refactor/14:84-85,259` | parcial |
| Callbot con razonamiento apagado (R10) y watchdog de TTFT (F1-B1) | `call_realtime/18:41,116` | confirmado pendiente |
| SEC F01–F03 y F05–F08; SEC-01, protected path sin montar en api.magic_llm | `security/README:19-26`, `ROADMAP:14` | confirmado pendiente (ver doc 05) |
| DOC-09: el comentario de `db.sql:620-623` | `ROADMAP:77` | confirmado pendiente |
| Nativo en el ejecutor: `LLM_EXECUTION_RESULT_INVALID` intermitente; contabilidad BYOK después del envío | `novel_refactor/14:73-74,251,256` | no verificable |

---

## 9. Documentación: vigente, reemplazada u obsoleta

**Regla para los documentos sin seguimiento en git:** no borrar sin confirmación. Preferir **ARCHIVAR**: hacer commit y luego moverlos a `docs/_archive/`.

### 9.1 Frontend

| Documento(s) | Git | Veredicto | Nota |
|---|---|---|---|
| `profiles_rework/README.md`, `05`, `06`, `07`, `08`, `09`, `baseline.md` | **sin seguimiento** | **KEEP** (estado vigente; corregir §8.1, última fila) | Es la autoridad de estado. **Hacer commit ya.** |
| `profiles_rework/04_best_practices_research.md` | sin seguimiento | KEEP (referencia) | Su recomendación de TanStack quedó superada por D-1. |
| `profiles_rework/01`, `02`, `03` | sin seguimiento | **ARCHIVE** | Fotos de `65fd34af`. El estado de cada hallazgo vive en `08:522-533`. |
| `llm_profiles/README.md`, `05`, `16` | con seguimiento | KEEP (corregir) | `16:19,21,26,29,48` contradicen el código: `LLM_PROFILES_ENABLED`, «no existe kind novel», `credentialSession.ts`, el marcador. |
| `llm_profiles/18_selector_y_modelo_de_lectura.md` | **sin seguimiento** | KEEP (vigente) | Corregir `:3` («nada está confirmado en git») y `:83` (`tb_llm_user_feature_profile` → `model_default`). |
| `llm_profiles/07_api_changes.md` | con seguimiento | KEEP (corregir) | `:61` cita `/llm/receipts`, que no existe. `:71` dice que BYOK va dentro de `agt`, y no es así. `:75` cita `LLM_PROFILES_ENABLED`. |
| `llm_profiles/14_operations_runbook.md` | con seguimiento | KEEP (corregir) | `:9,11,20,24,48` contradicen el código. `:67` sigue siendo un pendiente válido. |
| `llm_profiles/02`, `04`, `09`, `10` | con seguimiento | **ARCHIVE** | Superados por `16`, `18` y `profiles_rework`. |
| `legacy_fix_291126/*` (6) | **sin seguimiento** | **ARCHIVE** (no borrar) | Todo hecho (P1–P6). Su SQL de censo usa tablas que ya no existen. |
| `db_audit_241026/README.md` | con seguimiento | KEEP (corregir `:46` 120→110 tablas, `:81` xfails, `:99` estado de 08) | Tiene pendientes abiertos (§8.3). |
| `db_audit_241026/01`…`07` | con seguimiento | **ARCHIVE** | Históricos. 07 se declara superado a sí mismo (`:5`). |
| `db_audit_241026/08_storage_consolidation_plan.md` | **sin seguimiento** | **ARCHIVE** (no borrar) | Implementado: pasos `model_defaults`, `job_model` y `file_store`. |
| `README.md`, `FEATURE_STATUS.md`, `ROADMAP.md`, `STATUS_MATRIX.md` | con seguimiento | KEEP (corregir) | `README:19` y `FEATURE_STATUS:45` citan `LLM_PROFILES_ENABLED` y «Models page». `ROADMAP:17` (VOICE-01) y `STATUS_MATRIX:13` son imprecisos sobre las claves de plataforma (son `{{env.*}}`, `BE:llm_execution_transport.py:139`). |
| `interactive-text-streaming.md` | con seguimiento | KEEP (**contradice el código**) | `:14,72` dicen que se guarda el texto parcial (`BE:conversation_turn_store.py:823`). `:15,55-56` hablan de etapas de progreso que no se emiten. `:5` cita un marcador viejo. |
| `chat-image-websocket-delivery.md` | con seguimiento | KEEP | Vigente. |
| `app_assistant/README.md` | con seguimiento | KEEP (corregir `:199`, «1 to 4,000 chars») | Es el contrato del asistente. |
| `assistant_improvement/00`–`14` (16) | con seguimiento | **ARCHIVE** | Superados por `app_assistant/README.md` (lo dice `README:3`). |
| `novel_refactor/README.md` y `14` | con seguimiento | KEEP (corregir `14:43,91`) | Autoridad de entrega. |
| `novel_refactor/08`, `10`, `11` | con seguimiento | KEEP (corregir) | `08:13` dice que no existe el kind `novel`, y sí existe. `10:34` (NE-012) ya está hecho. `11:37` cita una ruta eliminada. |
| `novel_refactor/01`, `05`, `07`, `12`, `13` | con seguimiento | **ARCHIVE** | Evidencia o diseño con fecha. |
| `call_realtime/00`–`17` y `audits/call-*-2026-10-21.md` | con seguimiento | **ARCHIVE** | Ellos mismos se declaran históricos (`call_realtime/README:10`). |
| `call_realtime/18_improvement_plan.md` | con seguimiento | KEEP-PENDING | Plan ejecutado en parte (R10 y F1-B1 abiertos). |
| `moderation/*` | con seguimiento | KEEP (propuesta sin implementar) | `00:44` cita `LLM_PROFILES_ENABLED`. |
| `lorebook_update/01`–`11` | con seguimiento | **ARCHIVE** | Superados por `12`. |
| `lorebook_update/12` | con seguimiento | KEEP | F01 y F03 abiertos. |
| `security/README.md` | con seguimiento | KEEP (corregir la redacción de `:9`) | — |
| `security/secret-resolution-audit-2026-10-11.md` | con seguimiento | **ARCHIVE** | Evidencia. |
| `chara_studio/*` | con seguimiento | KEEP (corregir enlaces `ImageProfilePicker.tsx` → `ImageModelPicker.tsx` en `01:54`, `03:58`, `07:67`) | — |
| `reports/` (3) y `research_notes/` | **sin seguimiento** | **ARCHIVE** (no borrar) | Históricos. `stack-audit.md:137,147` enlaza `profiles_rework`. |
| Enlaces rotos a `src/database/mysql/models.py`, borrado en `BE 24150db` | con seguimiento | Corregir | `membership-management-review.md:10`, `assistant_improvement/00,04,11`, `novel_refactor/10,14`, `billing/plan-audit…`, `call_realtime/03`, `lorebook_update/01,02`, `onboarding/README:18`, `workspace_r1/02,04,16`, `audits/voice-presets…` |

### 9.2 Backend

| Documento | Git | Veredicto | Nota |
|---|---|---|---|
| `docs/README.md` | con seguimiento | KEEP (corregir `:31`, «transport disabled») | — |
| `docs/architecture.md` | con seguimiento | KEEP (corregir `:93-94`, rol `metadata` de callbot) | El grafo tiene solo `primary` desde `1faf8a1`. |
| `docs/configuration.md` | con seguimiento | KEEP (**contradice el código**) | `:111` dice que BYOK va en `api_info`, y va aparte en `request_credentials`. `:114,131-132` es redacción del gate retirado. `:115` describe callbot con `metadata`. `:118` dice «five timeouts», y son cuatro. |
| `docs/custom_llm_profiles.md`, `database.md`, `development.md`, `operations.md`, `api_usage/profiles.md`, `app_assistant_tools.md` | con seguimiento | KEEP | Vigentes. |
| `docs/api_usage/adventure_sessions.md:21,34-35`, `voice.md:5,27-29`, `assistant.md:74`, `stories.md:1776` | con seguimiento | KEEP (corregir) | Gate retirado, `metadata` de callbot y el límite de 4.000 caracteres, que ya no existe (`BE:models/assistant.py:231-232`). |
| `docs/api_usage/voices_context.md` | **sin seguimiento** | KEEP (hacer commit) | Está enlazado desde el `README` del mismo directorio, que sí tiene seguimiento. |
| `docs/test-audit.md` | **sin seguimiento** | **ARCHIVE** | Foto del 2026-10-26. |
| `src/agent_graphs/README.md` | con seguimiento | KEEP (corregir `:7-8`, `:47-54` y `:67-69`) | Ver BE-K9 y BE-M3. |
| `skills/system/run-workflow/SKILL.md` | **sin seguimiento** | Fuera de alcance | Herramienta de agente; nadie la referencia. |

---

## 10. Inventario de pruebas

### Frontend

| | Valor |
|---|---|
| Comandos | `pnpm test` (vitest, `vitest.config.ts`: `dir: 'src'`, `cache: false`, jsdom), `pnpm build` (`tsc -b && vite build`: es la señal real), `pnpm lint` (con errores previos del React Compiler) y `pnpm typecheck:stories` |
| Recuento (estático) | 698 archivos `*.test.ts(x)` y unos 5.205 `it(`/`test(`. 274 stories. Ningún `.skip`, `.only` ni `.todo`. |
| Alcance LLM | `shared/ai`: 7 archivos / 133 casos. `infrastructure/api`: 114 / 576. `llmProfiles`: 6 / 38. `aiSettings`: 6 / 33. `ui/components/ai`: 1 / 44. `appAssistant`: 14 / 102. `imageProfiles`: 3 / 17. `musicModels`: 1 / 7. |
| BD o credenciales | Ninguna. Todo usa mocks (`src/test/aiContextServer.ts`, `pretendModelServer.ts`). |
| Sin test directo (sospecha de hueco) | `llmProfiles/{useProfileEditor,useConsoleActivity,useCompatibility,useProfileTest,useProfileList,catalogSearch,profileErrors,llmProfileModel}.ts`, `aiSettings/{useCustomModelEditor.ts,CustomModelEditor.tsx}` y `shared/ai/useProviderKey.ts`. Algunos se cubren de forma indirecta por `LlmProfilesConsole.test.tsx` o `AiSettingsPage.test.tsx`. Tampoco hay test de presupuesto de peticiones por pantalla (§8.1). |
| No ejecutado | `pnpm build` escribe `dist/` y tsbuildinfo, y no se debía crear nada. Tampoco se ejecutaron `test`, `lint` ni `typecheck:stories`. |

### Backend

| | Valor |
|---|---|
| Runner | `.venv/bin/python -m pytest` (`pytest.ini`: `asyncio_mode=auto`, `-p no:cacheprovider`). Se excluyen las marcas `live_stt_provider`, `live_elevenlabs_provider` y `live_fish_provider`. |
| Recuento | 615 archivos `test_*.py`. **15.740 pruebas recogidas** (12 deseleccionadas) en 13,8 s. Por carpeta: `services` 8.137, `routes` 2.074, `models` 1.889, `voice` 1.118, `integration` 733, `scripts` 230, `agent_graphs` 161. |
| Necesitan BD | `tests/integration/` (64 archivos; 32 tests LLM más el helper `retained_novel_execution.py`, como `test_llm_execution_admission_database.py`, `test_llm_context_database.py` o `test_*_upgrade_database.py`) y todo lo que pasa por `tests/db_harness.py:27-29`. Sin `LLM_PROFILE_TEST_MYSQL_SOCKET` o `NOVEL_STORY_TEST_MYSQL_CONFIG` se omiten, y con `REQUIRE_DB_TESTS=1` fallan. También `scripts/smoke_novel_*`. **No se ejecutaron.** |
| Necesitan credenciales | Marcas `live_*` y `RUN_*_PROVIDER_CONTRACT_TESTS` (Fish, ElevenLabs, STT, api.auth). |
| Módulos LLM sin test directo | `services/llm_completion_metadata.py` (50 l.), `services/llm_output_guards.py` (16 l.) y `services/story_inline_graph.py` (87 l.; el grafo se valida en `tests/agent_graphs/test_builtin_agent_registry.py:45,331`). Con un solo archivo de test: `roleplay_stream`, `llm_model_compatibility`, `token_estimate` y `llm_provider_usage`. Muy cubiertos: `llm_profile_resolution` (149 archivos) y `llm_execution_transport` (60). |
| No ejecutado | Solo se hizo `--collect-only`. Hay un resultado previo en `docs/test-audit.md` (sin seguimiento, del 2026-10-26). |

---

## 11. Riesgos y orden seguro

1. **No pisar el trabajo activo.**
   - FE: 14 archivos del asistente de novela en stage.
   - BE: `docker-compose.yml` sin commit.
   - Hacer commit (lo hace el dueño) antes de tocar `features/novel`, `creation/common/components/assistant` o `i18n/locales`.
2. **Asegurar lo que no está en git antes de archivar o borrar cualquier documento.**
   - FE: `docs/profiles_rework/`, `docs/llm_profiles/18_…`, `docs/legacy_fix_291126/`, `docs/db_audit_241026/08_…`, `reports/`, `research_notes/` y **`scripts/`** (lo usa `package.json`).
   - BE: `docs/api_usage/voices_context.md`, `.coveragerc` y `docs/test-audit.md`.
3. **Borrados de código sin riesgo** (ni BD ni API pública):
   - BE-D1 con su test.
   - BE-D2.
   - BE-D3.
   - FE-D1.
   - Verificar con `pnpm build`, `pnpm test` y `pytest`, sin BD.
4. **Fusiones pequeñas:** FE-M3 y FE-M5. Después BE-M2 y BE-M3: cambian validaciones, así que hay que correr `tests/agent_graphs` y `tests/models`.
5. **Fusiones con diseño:** FE-M4 junto con X-1 (catálogo de códigos), FE-P5 (texto que falta) y FE-P1 (política de parseo). Hacer FE-P1 **antes** de añadir campos a `/llm/context`.
6. **Pendientes de decisión** (no borrar hasta que se decidan):
   - BE-D4 / FE-D2: preferencias del documento completo.
   - BE-K4: Agent Studio, D-3.
   - BE-K1: rama de observación, ligada a D4 del doc 05.
   - BE-M1: caché del catálogo en la admisión.
   - FE-M1 y FE-M2: según `profiles_rework/08`.
7. **Después de comprobar la BD de cada entorno** (consultas que esta auditoría no hizo): BE-K2, BE-K3, BE-K6 y BE-K7.
8. **Worktrees** (los retira el dueño):
   - Mantener `mw-wt/admission-deadlock` hasta decidir sobre el arreglo del deadlock.
   - Revisar `magic-worlds-compat`, que tiene 10 archivos nuevos que no están en `master`.
   - El resto parecen borradores superados (sospecha). Si se quiere evidencia, exportar `git diff` antes de quitarlos.
9. **Documentos:** corregir primero las líneas de §9 que contradicen el código. Luego archivar.

---

## 12. Desacuerdos y precisiones sobre la pasada anterior

- **«26 grafos + builtin_agents.v1.json» es correcto.** Hay 4 en `content_generation`, 21 en `runtime` y 1 en `story_writer`. Los 26 se cargan y ninguno es una versión superada (§4.2).
- **Los módulos clasificados B/C no son código muerto.** Todos son alcanzables y tienen llamadores. Limpiarlos es trasladar responsabilidades al runtime, no borrar. El único módulo muerto, `chat_stream_lease.py`, no estaba en la lista anterior.
- **Se confirman los tres hallazgos de la pasada anterior en el FE:**
  - Parser estricto frente a tolerante (FE-P1).
  - Tiempos fijos (FE-P2).
  - Mensajes en inglés (FE-P3).
- **Los códigos sin texto son más de los que se pensaba** (FE-P5). Además hay 6 tablas de códigos en el FE (FE-M4), no una.

---

## 13. Lo que no se revisó

- El estado de las bases de datos: upgrades aplicados por entorno, recibos con `observation`, filas `unattributed` y si se ejecutaron los scripts de `scripts/profiles/`.
- No se ejecutó ninguna suite: ni `pnpm test`, `build`, `lint` o `typecheck:stories`, ni `pytest`. Solo se recogieron las pruebas.
- Los diffs de los worktrees, línea a línea. Solo se compararon blobs con el historial de `master`.
- Las claves i18n que quedarían huérfanas al borrar FE-D1, y las claves i18n sin uso en general.
- `api.magic_llm`, `magic-agents` y `magic-llm` están en los documentos 05 y 06. Aquí solo se citan sus dependencias.
- Las áreas que no son LLM: voz (salvo los restos de tier), Story Studio fuera del asistente y `src/app/offline/shellWorkerRuntime.ts`, alcanzable solo desde tests.
- Los documentos los leyeron tres sub-auditorías. Volví a verificar las afirmaciones marcadas con ✱ y las de §1. El resto conserva la evidencia archivo:línea que ellas dieron.
- El contenido de las ramas remotas (`origin/*`): solo se listaron.
