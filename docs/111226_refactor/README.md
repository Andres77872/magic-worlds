# Un solo agent loop para el asistente general de Magic Worlds

**[MWA-8](https://arz.youtrack.cloud/issue/MWA-8) · 12 de diciembre de 2026 · Implementado y verificado en desarrollo local**

Cada intento de `kind=app` se resuelve en **una ejecución de `api.magic_llm`**. El motor compartido consulta al modelo, ejecuta las herramientas autorizadas y continúa hasta obtener una salida final. Magic Worlds decide qué puede leer o cambiar el usuario y guarda los cambios en su propia base.

La aplicación local ya usa este recorrido. Se retiró el ciclo local y se migraron los reintentos anteriores. La publicación y el despliegue a otros entornos siguen fuera de esta verificación.

[Alcance](#alcance) · [Ejemplo](#un-turno-completo) · [Grafo y permisos](#grafo-y-permisos) · [Tarjetas](#crear-o-editar-una-tarjeta) · [Limpieza](#implementación-y-limpieza) · [Resultados](#pruebas-de-cierre) · [Archivos](#archivos-modificados)

## Alcance

| Componente | Responsabilidad implementada |
|---|---|
| `magic-worlds` | Envía la pregunta, las fuentes, los identificadores elegidos y el destino. Muestra progreso, citas, propuestas y recibos. Solo contacta con su API. |
| `magic-worlds-api` | Conserva grafos, instrucciones, perfiles, usuarios, permisos, catálogo, consultas, edición, revisión, almacenamiento y cobro. Sirve las operaciones de selección e invocación. |
| `api.magic_llm` | Autentica la sesión delegada, resuelve una conexión por proyecto, transporta una credencial efímera y entrega eventos, consumo y resultado. [Contrato HTTP](../../../../PycharmProjects/api.magic_llm/docs/public_agent_completions.md). |
| `magic-agents` | [Conecta el nodo de lenguaje](../../../../PycharmProjects/magic-agents/magic_agents/remote_tools.py) con el servicio de la ejecución. Distingue herramientas ejecutables y decisiones terminales. |
| `magic-llm` | [AsyncAgentLoop](../../../../PycharmProjects/magic-llm/magic_llm/agent/async_agent_loop.py) conserva el catálogo base y usa la selección de cada ronda en modo normal y streaming. |

Los nombres `mw_*`, `app_reply` y sus esquemas pertenecen a Magic Worlds. La extensión compartida es opcional. Otro proyecto puede utilizar su propio catálogo y su propio destino, u omitir la conexión.

El [contrato de los cuatro asistentes](../app_assistant/README.md) distingue el asistente general de los editores `card`, `lorebook` y `novel`. Estos editores, la generación directa, los chats, las aventuras, la voz, Agent Studio, `api.auth` y el [MCP público](../../../../PycharmProjects/magic-worlds-api/docs/api_usage/mcp.md) conservan sus recorridos. `app` solo puede consultar los contenidos que habilitan el catálogo del proyecto y los permisos del usuario.

## Un turno completo

En la app real se preguntó por el peligro de un mundo guardado. La pregunta incluía el nombre del mundo y omitía la respuesta.

1. La SPA envió `POST /assistant/conversations/{id}/messages/stream` con la sesión, `X-Workspace-Id` y `X-Request-Id`. [La API de Magic Worlds](../../../../PycharmProjects/magic-worlds-api/src/routes/assistant.py) comprobó la identidad, el grupo, el espacio y la conversación, y admitió una operación.
2. [AppWorkflow](../../../../PycharmProjects/magic-worlds-api/src/services/assistants/app_workflow.py) preparó el historial autorizado, las fuentes, los límites del perfil y el catálogo. Envió un único `POST /v1/chat/completions` con el grafo.
3. En la primera ronda el modelo pidió `mw_search_content`. En la segunda pidió `mw_read_card` con la referencia encontrada. El motor vinculó cada resultado con su `tool_call_id`.
4. En la tercera ronda el modelo devolvió `app_reply`. Magic Worlds comprobó la fuente, guardó la respuesta y liquidó el crédito. Después de recargar seguían presentes la cita y el dato del borrador, «el viento de cobre apaga los faros a las 03:17».

Las tres rondas corresponden a este caso. El modelo también puede responder directamente o solicitar varias lecturas en paralelo.

## Grafo y permisos

El [grafo estático](../../../../PycharmProjects/magic-worlds-api/src/agent_graphs/runtime/app_assistant.v3.json) contiene el alias `tools` y los nueve nombres ejecutables en `agent_config.remote_tools`. El [registro](../../../../PycharmProjects/magic-worlds-api/src/agent_graphs/builtin_agents.v1.json) fija la huella del archivo. [Las entradas](../../../../PycharmProjects/magic-worlds-api/src/services/assistants/app.py) aportan `locale`, `page` y los esquemas máximos autorizados para la pregunta.

- **Identidad.** El usuario autenticado y el proyecto de origen determinan la admisión, el historial de ejecuciones conectadas y la clave de idempotencia. `TOOL_CONNECTIONS` en el servicio de agentes asigna el alias al destino del proyecto. Se admite HTTP en loopback y HTTPS para otros destinos. El transporte rechaza redirecciones.
- **Credencial efímera.** Magic Worlds genera un secreto por intento, ligado a su ejecución y a la reserva vigente. [El transporte](../../../../PycharmProjects/magic-worlds-api/src/services/llm_execution_transport.py) envía `tool_credentials.token` separado de `agt`, `inputs`, mensajes y credenciales del proveedor. Solo el transporte de herramientas lo utiliza como bearer ante el destino autorizado. [El registro temporal](../../../../PycharmProjects/magic-worlds-api/src/database/mysql/app_tool_store.py) guarda la huella y los recibos del intento. Al terminar se vacía `tool_state`.
- **Selección.** Antes de cada ronda, `POST /internal/assistant/tools/select` limita las funciones según permisos, fuentes, preparación y presupuesto. El motor valida el lote completo antes de ejecutarlo. Hay hasta diez rondas, diez llamadas contando la decisión final, ocho lecturas contando las fijadas y 180 segundos por ejecución.
- **Invocación.** `POST /internal/assistant/tools/invoke` [comprueba](../../../../PycharmProjects/magic-worlds-api/src/services/assistants/app_remote.py) el intento, ejecución, permisos, destino y argumentos. Una repetición autorizada con los mismos argumentos recupera su recibo. Reutilizar la identidad con argumentos distintos produce conflicto. El orden de finalización de las lecturas puede variar.
- **Progreso y parada.** La SPA recibe `tool_progress`, `progress`, `assistant_delta` y `assistant_reset`. Una parada aceptada impide confirmar cambios y se propaga al motor. Si la transacción ya terminó, la interfaz recupera el recibo. Se distingue un consumo parcial informado, un cero explícito y la ausencia de medición.

### Operaciones del asistente general

| Tratamiento | Herramientas | Efecto en Magic Worlds |
|---|---|---|
| Lectura HTTP | `mw_search_guide`, `mw_search_content`, `mw_map_content`, `mw_read_card`, `mw_get_content` | Consultar guía y contenido visible, respetando borradores, páginas, mapas y referencias. |
| Lectura HTTP | `mw_search_conversations`, `mw_read_conversation`, `mw_search_novels` | Respetar el acceso al historial y el límite de escena. Las novelas siguen en lectura. |
| Preparación HTTP | `mw_prepare_edit` | Cargar únicamente el destino seleccionado en modo edición. Conservar su versión sin escribir. |
| Salida final | `mw_replace_card`, `mw_patch_card`, `mw_no_card_change` | Entregar a la aplicación la decisión sobre la tarjeta preparada. |
| Salida final | `mw_propose_lorebook`, `mw_no_lorebook_change` | La propuesta requiere revisión y aplicación expresa del autor. |
| Salida final | `app_reply` o texto directo | Validar la respuesta y sus fuentes. Conservar el texto ya mostrado. |

Las nueve operaciones HTTP vuelven al motor con su resultado. Las seis salidas declaradas terminan la ejecución y devuelven el control a Magic Worlds. Los endpoints públicos de inspección `/assistant/tools` y `/assistant/tools/read` conservan su contrato.

### Crear o editar una tarjeta

En **Asistente**, el autor activa la lectura y edición de tarjetas, elige **Editar selección** y escoge una tarjeta guardada o el tipo de tarjeta nueva. `mw_prepare_edit` recupera ese destino y su revisión. El modelo puede aportar campos o dejar el documento intacto. El servidor fija propietario, espacio e identificador.

Una creación con `mw_replace_card` produce una tarjeta privada. Un reemplazo sobre una tarjeta guardada conserva su identidad. `mw_patch_card` requiere una tarjeta existente. [El comando de documento](../../../../PycharmProjects/magic-worlds-api/src/services/assistants/document_commands.py) vuelve a comparar la revisión y la huella bajo bloqueo. Si el documento cambió, evita sobrescribirlo. La mutación, el mensaje final, el recibo y la liquidación se confirman [en una sola transacción](../../../../PycharmProjects/magic-worlds-api/src/database/mysql/assistant_turn_store.py).

En el **editor de tarjetas**, la conversación `card` ya lleva el tipo y la tarjeta vinculada, cuando existe. [Su propio grafo](../../../../PycharmProjects/magic-worlds-api/src/services/assistants/card.py) devuelve una decisión final. Ambos recorridos comparten validación y persistencia. Para un lorebook la aplicación guarda primero la propuesta y exige revisión y aplicación expresa. Las novelas, los recursos y las conversaciones quedan en lectura.

## Implementación y limpieza

- Se retiraron el bucle de `AppWorkflow._produce`, los envíos `_step`, la reconstrucción local de `tool_messages` y la suma de consumo por pasos. [El coordinador](../../../../PycharmProjects/magic-worlds-api/src/services/assistants/execution.py) usa el ciclo de vida de una admisión. Se eliminaron `execute_admitted_app` y `APP_STEP_CONTRACT`.
- Desaparecieron `step_source` y `legacy_app_step_source`. Los turnos de `app_assistant` rechazan un grafo antiguo y un envío sin autorización de herramientas. El diagnóstico de perfiles usa un grafo independiente, sin acceso a los documentos del usuario. No hay selector de versión, segundo envío por ronda ni retorno automático a la integración retirada. Los lectores de registros congelados que necesitan otras actividades siguen separados.
- La SPA dejó de construir una copia del contenido para estimar el prompt. Selector, fichas, enlaces y referencias enviadas usan los mismos permisos. Se corrigieron el mapa de usos de tarjetas y la carrera entre la parada y la siguiente solicitud de herramienta.
- Si falta la confirmación final del motor, la API consulta `GET /runs/{run_id}` bajo la misma delegación. Solo acepta el resultado completo del intento esperado. Un trabajador que recupere la reserva rota la credencial y puede leer el resultado. Un registro ajeno o incompleto impide guardar. Un nuevo intento explícito queda vinculado al original.

### Datos existentes y despliegue

En `magic_worlds` de desarrollo se aplicó el [ejecutor de migraciones](../../../../PycharmProjects/magic-worlds-api/docs/database.md) con `--apply-dev`. No había turnos activos en el corte. [app_tools](../../../../PycharmProjects/magic-worlds-api/scripts/upgrades/steps/app_tools.py) normalizó 29 políticas. [app_intents](../../../../PycharmProjects/magic-worlds-api/scripts/upgrades/steps/app_intents.py) comprobó siete reintentos históricos elegibles contra su intención original. El nuevo intento usa el grafo actual y conserva perfil, presupuesto, destino y vínculo al original. Los planes, recibos y saldos anteriores permanecen intactos. Los recuentos de filas se conservaron. Repetir el ejecutor en `2026_12_app_intents` no aplicó pasos adicionales.

Para publicar en otro entorno, distribuir primero `magic-llm`, después `magic-agents` y luego `api.magic_llm`. Verificar qué módulos se cargan y [configurar el destino privado por proyecto](../../../../PycharmProjects/magic-worlds-api/docs/api_usage/app_assistant_tools.md#private-connection-for-the-general-assistant). Pausar admisiones de `app`, terminar o reconciliar reservas por identificador, respaldar y verificar la migración antes de iniciar el backend y la SPA compatibles. Comprobar búsqueda, edición y parada en un espacio de prueba. Si fallan, mantener las admisiones detenidas y reconciliar los recibos antes de volver a una versión compatible con los datos.

## Pruebas de cierre

### App local con sesión y proveedor reales

Se usó el navegador, la SPA, `api.auth`, ambas API de aplicación, el motor, MySQL y el perfil configurado con Claude Sonnet 5.5. Los documentos de prueba son privados de un espacio de QA. Se restauraron el espacio original, el enfoque y los permisos. Se conservaron las conversaciones de prueba y las dos creaciones para poder revisar los recibos.

| Caso | Resultado observado |
|---|---|
| Guía y biblioteca | Consulta de guía con fuente. La búsqueda y lectura del mundo devolvieron la hora guardada. Una admisión, tres rondas, dos operaciones, una respuesta, una cita y un crédito. El total informado fue de 16.112 tokens. |
| Mundo «Archipiélago Nimbo 8472» | Creación privada, parche de la descripción sobre el mismo identificador y decisión posterior sin cambios. El mapa de usos funcionó después de corregir la consulta a `story_card_ref.card_kind`. |
| Lorebook «Bitácora Nimbo 8472» | La propuesta quedó pendiente sin crear el libro. Se comprobó la selección del destino, se aplicó la propuesta expresamente y se verificó una sola entrada. Otra petición devolvió una decisión sin cambios. |
| Conversación y novela | La búsqueda del mismo texto de prueba produjo dos fragmentos distintos, uno de la conversación y otro de la novela. Se verificaron citas, enlaces y recarga sin editar el manuscrito. |
| Fuentes y enfoque | Al apagar la biblioteca desaparecieron las tarjetas del selector y del enfoque activo. Se excluyó el intercambio que dependía de la fuente retirada. Al reactivarla volvió la selección previa. |
| Lecturas paralelas | Tras aislar el historial por proyecto, dos búsquedas y dos lecturas en tres rondas devolvieron dos citas. La tarjeta indicó 03:17 y el lorebook 06:23. En una pestaña nueva se verificó que cada cita abría el documento y el fragmento correctos. Se registraron 18.643 tokens y un crédito. |
| Parada y recuperación | Se corrigió una carrera entre la revocación y la siguiente solicitud de herramienta. Las dos últimas paradas de prueba quedaron como `cancelled` en ambos servicios. Conservaron 4.709 y 4.601 tokens parciales respectivamente, con cargo neto cero. |

En total se recorrieron las **nueve operaciones y las seis decisiones terminales**. De 18 intentos, 13 terminaron con éxito, tres se cancelaron y dos fallaron durante el diagnóstico del mapa y de la parada. La consulta fallida se completó mediante un reintento vinculado. Se consumieron 13 créditos incluidos en el plan y se reembolsaron cinco. No quedaron reservas abiertas ni autorizaciones de herramientas activas para estas pruebas.

Los 13 turnos completados sumaron 29 rondas del modelo. El consumo de cada turno coincidió entre las dos API y los registros del proveedor. Se revisaron los 18 planes de Magic Worlds y 2.235 eventos persistidos en la API de agentes. Ningún plan contenía el campo `tool_credentials`. Los eventos tampoco contenían ese campo, la ruta de la conexión privada ni la cabecera de delegación.

### Pruebas automatizadas con datos aislados

- [Dos servicios por TCP](../../../../PycharmProjects/magic-worlds-api/tests/integration/test_app_assistant_stack.py). Se ejecutaron los routers reales, el motor y MySQL de Magic Worlds con identidad de prueba, registro del motor en memoria y respuestas de modelo controladas por HTTP. Dos cuentas buscaron mundos del mismo nombre en espacios distintos. Cada una obtuvo su dato privado y su cita. Al suprimir el último evento se recuperó el resultado con una consulta por ejecución, sin repetir la generación.
- En esa misma prueba se perdió el último evento en nueve decisiones de documento. Se crearon cinco tarjetas privadas (personaje, persona, mundo, objeto y plantilla de aventura), se aplicó un parche, se conservó una tarjeta sin cambios y se probaron propuesta, aplicación y ausencia de cambios de lorebook. La repetición devolvió el mismo recibo y dejó un crédito por intento exitoso.
- Un recurso de dos páginas se leyó con una clave personal de prueba. La lectura del turno guardado funcionó sin clave. El POST sin clave devolvió 409 y el POST con clave recuperó el resultado. Hubo una ejecución y cero créditos de plataforma. Retirar el permiso del plan antes de la lectura o antes de guardar impidió escribir y liberó la reserva.
- [Autorización y recuperación en MySQL](../../../../PycharmProjects/magic-worlds-api/tests/integration/test_app_tool_connection_database.py). Se probaron cruces de identidad, intento vencido, repetición concurrente, orden inverso, alteración de argumentos, revocación, límites, parada, pérdida de trabajador y de confirmación. Una respuesta incompleta o de otra ejecución no autorizó la escritura. [Las pruebas de edición](../../../../PycharmProjects/magic-worlds-api/tests/integration/test_app_assistant_tools_database.py) cubren también un destino editado por otro escritor. Se forzó un fallo de transacción después de insertar tarjeta y recibo. Tanto con clave personal como con cargo de plataforma se revirtieron los cambios, quedó registrado el fallo y el saldo se conservó.
- [Servicio de inventario independiente](../../../../PycharmProjects/api.magic_llm/tests/test_routes/test_tool_connections.py). Dos proyectos usaron el mismo usuario, alias y clave simultáneamente. Cada uno consultó únicamente sus ejecuciones conectadas. El otro proyecto recibió 404. Se verificaron streaming, respuesta completa, reanudación con una credencial nueva, redirecciones rechazadas y ausencia de un secreto sintético en solicitudes al proveedor, eventos, errores, registros y persistencia. [MySQL del servicio de agentes](../../../../PycharmProjects/api.magic_llm/tests/integration/test_run_execution_lookup_database.py) confirmó la separación.
- [Diagnóstico de perfiles](../../../../PycharmProjects/magic-worlds-api/tests/integration/test_llm_profile_execution_database.py). Un control demasiado amplio rechazó la prueba de perfil de `app_assistant` junto con las solicitudes antiguas. Se acotó el bloqueo al turno con herramientas y se probó el diagnóstico de perfil de plataforma y personal sin credencial de herramientas.
- [Migración y reintentos](../../../../PycharmProjects/magic-worlds-api/tests/integration/test_assistant_terminal_attempts_database.py). Se verificaron el esquema nuevo, las actualizaciones desde revisiones anteriores, la repetición del migrador, el borrado de cuenta y la conservación del intento original.

El siguiente comando pasó las 19 pruebas de integración seleccionadas. Se ejecuta desde `magic-worlds-api` con ambos entornos Python preparados y el socket de una instancia MySQL desechable dedicada a las pruebas.

```bash
MAGIC_LLM_TEST_SOURCE="$(cd ../api.magic_llm && pwd)" \
LLM_PROFILE_TEST_MYSQL_SOCKET=/ruta/al/mysql-de-pruebas.sock \
REQUIRE_DB_TESTS=1 .venv/bin/python -B -m pytest -q \
  tests/integration/test_app_assistant_stack.py \
  tests/integration/test_app_tool_connection_database.py
```

### Regresión y versiones

**32.100 pruebas aprobadas, 82 omitidas, 380 excluidas y 54 fallos esperados.** Ningún fallo inesperado en las ejecuciones finales. Las revisiones identifican las bases de los cinco directorios de trabajo. Los resultados incluyen los cambios locales sin commit.

| Repositorio | Base | Aprobadas | Resto de la selección |
|---|---|---:|---|
| `magic-worlds` | `27ed5947` | 6.606 | 33 omitidas. Compilación y tipos de Storybook correctos. |
| `magic-worlds-api` | `151a5d0` | 16.098 | 3 omitidas y 12 excluidas. MySQL 8.4 y Redis aislados. |
| `api.magic_llm` | `6fc4b38` | 3.424 | 45 omitidas, 34 excluidas y 54 fallos esperados. Incluye persistencia en MySQL. |
| `magic-agents` | `31214eb` | 3.413 | Una omitida y cuatro excluidas. |
| `magic-llm` | `e770be7` | 2.559 | 330 excluidas. |

El cliente usó Node 24.16.0 y pnpm 11.5.1. La API de Magic Worlds usó Python 3.13.18. El entorno Python 3.14.4 de `api.magic_llm` importó directamente los directorios de trabajo de `magic-llm` (módulo 0.1.57) y `magic-agents` (módulo 0.0.67). Los metadatos de instalación editable aún indican 0.1.38 y 0.0.49 respectivamente. Se verificaron las rutas de importación y la presencia de `tool_policy` y `RemoteToolPolicy`.

Entre las pruebas omitidas o excluidas figuran la impresión de PDF sin Chromium, los contratos externos de autenticación y voz, otros proveedores y servicios opcionales. Pytest emitió avisos en la API de Magic Worlds y en el servicio de agentes. Vite avisó del tamaño de algunos paquetes. En los archivos TypeScript afectados, ESLint mantuvo los mismos 38 errores de `no-explicit-any` y cinco avisos de dependencias de hooks que la revisión base. Los resultados se limitan al entorno local y a las selecciones indicadas.

## Archivos modificados

<details>
<summary>Rutas por repositorio de esta entrega</summary>

Se indican las rutas relativas de los archivos editados o creados para este cambio. Algunos ya tenían cambios locales. En la configuración local ignorada de `api.magic_llm/.env` también se añadió el mapa `TOOL_CONNECTIONS`. Su valor queda fuera del repositorio.

**magic-worlds** (24)

```text
docs/111226_refactor/README.md
docs/FEATURE_STATUS.md
docs/README.md
docs/ROADMAP.md
docs/app_assistant/README.md
docs/mcp_server/02_cards_and_assistants.md
src/app/i18n/locales/en.ts
src/app/i18n/locales/es.ts
src/features/appAssistant/appKnowledge.test.ts
src/features/appAssistant/appKnowledge.ts
src/features/appAssistant/components/AppAssistantPage.lorebookReview.test.tsx
src/features/appAssistant/components/AppAssistantPage.tsx
src/features/appAssistant/components/AssistantFocusPicker.tsx
src/features/appAssistant/hooks/useAssistantKnowledge.test.tsx
src/features/appAssistant/hooks/useAssistantKnowledge.ts
src/features/appAssistant/hoverCards/HoverCard.tsx
src/features/appAssistant/hoverCards/HoverCardView.stories.tsx
src/features/appAssistant/hoverCards/HoverCardView.tsx
src/features/appAssistant/hoverCards/HoverCards.test.tsx
src/features/appAssistant/hoverCards/HoverCardsProvider.tsx
src/features/creation/common/components/assistant/useAssistant.test.tsx
src/features/creation/common/components/assistant/useAssistant.ts
src/infrastructure/api/assistantContract.test.ts
src/infrastructure/api/index.ts
```

**magic-worlds-api** (63)

```text
docs/README.md
docs/api_usage/app_assistant_tools.md
docs/api_usage/assistant.md
docs/api_usage/mcp.md
docs/architecture.md
docs/configuration.md
docs/database.md
docs/operations.md
scripts/upgrades/runner.py
scripts/upgrades/steps/__init__.py
scripts/upgrades/steps/app_intents.py
scripts/upgrades/steps/app_tools.py
src/agent_graphs/README.md
src/agent_graphs/builtin_agents.v1.json
src/agent_graphs/runtime/app_assistant.v3.json
src/database/mysql/app_assistant_store.py
src/database/mysql/app_tool_store.py
src/database/mysql/assistant_turn_store.py
src/database/mysql/bootstrap.py
src/database/mysql/db.sql
src/database/mysql/llm_execution_admission.py
src/models/app_assistant.py
src/models/app_assistant_result.py
src/routes/assistant.py
src/services/assistants/app_content.py
src/services/assistants/app_remote.py
src/services/assistants/app_workflow.py
src/services/assistants/execution.py
src/services/builtin_agent_graphs.py
src/services/legacy_frozen_payloads.py
src/services/llm_execution_tools.py
src/services/llm_execution_transport.py
src/services/llm_workflow_execution.py
tests/agent_graphs/test_builtin_agent_registry.py
tests/assistant_route_fixture.py
tests/fixtures/app_tool_client.py
tests/fixtures/llm_transport.py
tests/integration/test_app_assistant_search_database.py
tests/integration/test_app_assistant_stack.py
tests/integration/test_app_assistant_tools_database.py
tests/integration/test_app_tool_connection_database.py
tests/integration/test_assistant_preferences_upgrade_database.py
tests/integration/test_assistant_profile_execution_database.py
tests/integration/test_assistant_terminal_attempts_database.py
tests/integration/test_file_store_upgrade_database.py
tests/integration/test_job_model_upgrade_database.py
tests/integration/test_llm_profile_execution_database.py
tests/integration/test_llm_tools_execution_database.py
tests/integration/test_lorebook_review_database.py
tests/integration/test_model_defaults_upgrade_database.py
tests/integration/test_novel_stash_upgrade_database.py
tests/integration/test_schema_cleanup_upgrade_database.py
tests/integration/test_studio_graphs_upgrade_database.py
tests/models/test_assistant_turn_transactions.py
tests/models/test_user_data_wipe.py
tests/routes/test_assistant_routes.py
tests/services/test_app_assistant_tools.py
tests/services/test_assistant_upstream_contract.py
tests/services/test_llm_execution_tools.py
tests/services/test_llm_execution_transport.py
tests/services/test_tool_call_extra_content.py
tests/test_runtime_config.py
tests/test_schema_bootstrap.py
```

**api.magic_llm** (20)

```text
.env.example
docs/public_agent_completions.md
src/db/interaction.py
src/db/native_execution.py
src/main.py
src/models/completion.py
src/routes/completions.py
src/routes/runs.py
src/routes/strict_json.py
src/services/interaction_admission.py
src/util/agt_flow.py
src/util/execution_recovery.py
src/util/request_credentials.py
src/util/reserved_env.py
src/util/tool_connections.py
tests/fixtures/interaction_admission.py
tests/fixtures/native_runtime.py
tests/fixtures/tool_connection_server.py
tests/integration/test_run_execution_lookup_database.py
tests/test_routes/test_tool_connections.py
```

**magic-agents** (7)

```text
docs/nodes/llm.md
magic_agents/agt_flow.py
magic_agents/hooks/hook_relay.py
magic_agents/models/factory/Nodes/LlmNodeModel.py
magic_agents/node_system/NodeLLM.py
magic_agents/remote_tools.py
tests/nodes/llm/test_mixed_tools.py
```

**magic-llm** (4)

```text
docs/agents/production-integration.md
magic_llm/__init__.py
magic_llm/agent/async_agent_loop.py
tests/test_agent_loop_control.py
```

</details>

<details>
<summary>Archivo de la investigación del 11 de diciembre</summary>

El [registro original de ejecución](https://github.com/Andres77872/magic-worlds/blob/71bd63e97bae6945b9c4be4b8286b18352e32cac/docs/111226_refactor/README.md) conserva las revisiones, resultados y limitaciones de aquella ronda. Los documentos 01 a 13 son antecedentes. La implementación descrita arriba sustituye D-9 y fija el alcance de MWA-8.

- [Arquitectura](01_arquitectura_actual.md), [hallazgos](02_hallazgos.md), [estándares](03_estandares_industria.md) y [conformidad](04_conformidad_openai.md).
- Inventarios de [la API compartida](05_limpieza_api_magic_llm.md), [el motor](06_limpieza_magic_agents_magic_llm.md) y [Magic Worlds](07_limpieza_magic_worlds.md).
- [Diseño inicial](08_primitivas_objetivo.md), [propuesta](09_plan.md), [pruebas](10_pruebas_y_validaciones.md), [grafos](11_refactor_de_los_json.md), [integración](12_magic_worlds_prueba_de_integracion.md) y [agrupación original en YouTrack](13_issues_youtrack.md).

</details>
