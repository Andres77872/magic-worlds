# 11 · Refactor de los JSON de agentes

Inventario de todos los grafos que existen y plan para migrarlos al formato normalizado en una sola pasada. La migración cambia la forma de los JSON, no su alcance: ningún tipo de nodo desaparece.

Los datos son del 11-dic-2026, leídos en solo lectura de la base en `192.168.1.90:3306` (esquemas `magic_manage` y `magic_messages`) y de `magic-worlds-api/src/agent_graphs/`. No se escribió nada en la base.

## Todo lo que hay

| Origen | Grafos | Qué son |
|---|---|---|
| `magic-worlds-api/src/agent_graphs/` | 26 | Los de producción de Magic Worlds. Se envían inline en cada petición. |
| Base, agentes reales | 10 | `a1`, `a2`, `t1`, `t2`, `magic-slider-r1`, `arz-docs`, `CORTEX-7: The Last Quiet Room`, `Studio E2E Assistant`, `magic-slider-v2`, `Shared Python Hook: two targets` |
| Base, fixtures de prueba | 78 | Los crean `magic-ui/scripts/validate-agent-integration.py`, `validate-agent-complex.py` y `verify-saved-conditionals.py`. 17 títulos están repetidos. Todos del 26 y 27 de septiembre. |
| Base, agentes vacíos | 4 | Sin título ni revisión, del 5 de octubre |
| Base, borradores | 13 | De 8 agentes; 5 son de los agentes vacíos o de experimentos |

- Son 92 filas en `tb_agent_flow` y 88 en `tb_agent_revision`. **Cada agente tiene una sola revisión**, y todas son de tipo `seed`: el almacenamiento por parches nunca se ha usado.
- Todas las revisiones llevan `definitionFormatVersion: 1`. Ya existe un campo de versión; el formato nuevo es la versión 2.
- **Los 101 grafos de la base construyen con el motor actual** una vez pasan por el filtro de `api.magic_llm` (`prepare_agent_graph_for_runtime`). Sin ese filtro fallan 12, por campos de interfaz guardados dentro de `data`.
- Los 26 del repositorio no construyen tal cual: llevan `client_binding`, que el backend sustituye antes de enviar.

### Qué se ejecuta de verdad

Según `tb_run` y `tb_interaction`:

| Qué | Ejecuciones | Última |
|---|---|---|
| Grafos inline (`inline-agt`, es decir Magic Worlds) | 405 | 11-dic-2026 |
| `magic-slider-v2` | 5 | 23-nov-2026 |
| Navegación integrada (ruta de modelo directo) | 50 | 17-nov-2026 |
| `CORTEX-7` | 22 | 6-oct-2026 |
| Playground | 1.196 | 6-oct-2026 |
| `Shared Python Hook` | 5 | 5-oct-2026 |
| Modelo directo | 5 | 4-oct-2026 |
| `magic-slider-r1` | 3 | 28-sep-2026 |
| `arz-docs` | 1 | 27-sep-2026 |
| `Studio E2E Assistant` | 2 | 26-sep-2026 |
| `a1`, `a2`, `t1`, `t2` | 0 registradas | — |
| Los 78 fixtures | Solo 2 tienen alguna ejecución | sep-2026 |

Conclusiones:

- **El uso real es Magic Worlds.** Los agentes guardados se ejecutan muy poco; el último fue `magic-slider-v2` hace tres semanas.
- **La ruta de modelo directo está rota desde el 21 de noviembre (RT-20)** y la última conversación directa es del 3 de noviembre. El plan la sustituye por el grafo de cuatro nodos.
- En `tb_interaction`, las peticiones de Magic Worlds figuran como `draft_preview`: 107 en diciembre.

## Qué usan los grafos reales

Nodos en los 36 grafos reales (10 de la base y 26 del repositorio), frente a los 78 fixtures. Cuenta los nodos de subgrafos.

| Tipo | Nodos en reales | Grafos reales | Nodos en fixtures |
|---|---|---|---|
| `llm` | 48 | 35 | 25 |
| `client` | 42 | 35 | 37 |
| `user_input` | 40 | 36 | 104 |
| `end` | 40 | 36 | 105 |
| `parser` | 34 | 19 | 157 |
| `node_tool` | 34 | 15 | 2 |
| `chat` | 32 | 28 | 13 |
| `fetch` | 13 | 6 | 2 |
| `text` | 13 | 6 | 17 |
| `python_exec` | 7 | 3 | 12 |
| `conditional` | 5 | 1 (`CORTEX-7`) | 40 |
| `inner` | 4 | 4 | 26 |
| `hook` | 2 | 1 (experimento) | 36 |
| `memory` | 1 | 1 (`t1`) | 3 |
| `codex` | 1 | 1 (`CORTEX-7`) | 1 |
| `loop` | **0** | 0 | 26 |
| `send_message` | **0** | 0 | 18 |
| `mcp` | **0** | 0 | 3 |
| `constant` | **0** | 0 | 1 |
| `void` | **0** | 0 | 1 |
| `skills` | **0** | 0 | 0 |

Lo que esto dice:

- **`loop`, `send_message`, `mcp`, `constant`, `void` y `skills` solo aparecen en fixtures o en ninguno.** Siguen siendo parte del runtime; lo que significa es que normalizarlos no obliga a migrar ningún agente tuyo, solo a regenerar fixtures.
- **Los fixtures cubren casi todo el catálogo:** son el corpus de regresión natural para la migración y para el cambio de planificador.
- **Los 13 `fetch` reales están todos en modo herramienta.**
- **El bucle de agente con herramientas ejecutables ya se usa:** `magic-slider`, `arz-docs`, `a1`, `a2`, `t2` y `CORTEX-7` conectan `fetch` o `inner` como herramienta a un `llm`. Magic Worlds no, por las restricciones descritas en BE-07.
- **`conditional` con juicio por LLM** (`questions`, `evaluation_mode`) lo usa `CORTEX-7`, en 2 nodos, y 10 nodos de fixtures.

### Campos y alias

Qué nombre se usa de verdad para cada campo con alias:

| Campo | Nombre usado | Alias que no aparecen en ningún grafo |
|---|---|---|
| Plantilla de `parser` | `text` en los 34 reales; `template` en 150 nodos de fixtures | `content` |
| Texto de `text` | `text` | `content` |
| Subgrafo de `inner` | `magic_flow` en los 30 | `flow`, `graph`, `subgraph` |
| Cuerpo de `fetch` | `json_data` (12), `data` (2) | `json_body` |
| URL de `fetch` | `url` | `endpoint` |
| Cliente | `engine`, `model`, `api_info`; `endpoint` en 5 | `provider`, `config`, `credentials`, `model_name` |
| Salida JSON de `llm` | `json_output` | `json_mode` |
| Tokens de salida de `llm` | `max_tokens` | `max_output_tokens` |

**Trece alias existen solo en el código.** Se borran sin migración. El único alias con uso es `template` en `parser`, y solo en fixtures.

Campos sin efecto que sí están guardados:

| Campo | Dónde | Apariciones |
|---|---|---|
| `iterate` en `llm` | 32 en el repositorio, 14 en reales de la base, 16 en fixtures | 62 |
| `hook_type` en `hook` | 2 en reales, 2 en fixtures, 6 en borradores | 10 |
| `handles` dentro de `data` | fixtures: `inner` 5, `llm` 11, `python_exec` 9 | 25 |
| `session_required` | `user_input` 2, `chat` 2 | 4 |

Estado de interfaz guardado dentro de `data` (hoy lo quita un filtro antes de construir): `inputs` en `parser` y `conditional`, `toolInputs` en `llm`, `customName`. Además `position` en cada nodo.

### Clientes y credenciales

| Modelo | Clave | Nodos |
|---|---|---|
| `gpt-6-sol`, `gpt-6.1-sol`, `gpt-6-luna` con `endpoint` | `{{env.…}}` | 5 |
| `gpt-4.1-2025-04-14`, `gpt-4o-mini` | `{{env.…}}` | 3 |
| `openai/gpt-5.4` | `{{env.…}}` | 1 |
| `openai/gpt-5.4` | **clave literal guardada en el grafo** | 1 (agente `t1`) |
| `gpt-4o-mini` (fixtures) | `{{env.…}}` | 37 |

El agente `t1` tiene una `api_key` y una `base_url` en texto plano dentro de `api_info`. Conviene rotarla y sustituirla por la referencia de entorno, o borrar el agente.

## Formato versión 2

Las reglas son las de [08_primitivas_objetivo.md](08_primitivas_objetivo.md), "Qué significa normalizar". Aplicadas a los JSON:

1. **Los tipos de nodo no cambian de nombre.** Un grafo sigue siendo `user_input`, `client`, `llm`, `end` y las capacidades conectadas.
2. **Un solo nombre por campo.** Sin alias.
3. **Nombres de handle con una sola convención** y con tipo de puerto. Hoy conviven `handle-client-provider`, `handle_user_message`, `handle-tool-<n>` y `handle_generated_content`.
4. **Nada de interfaz dentro de `data`.** Posición, nombre visible, entradas dibujadas y estado de colapso van en una clave `ui` por nodo.
5. **`schema_version: 2` en el grafo**, y `definitionFormatVersion: 2` en el contenedor de la revisión.
6. **Validación que bloquea.** `contract_config` desaparece porque estricto pasa a ser el único modo.
7. **Sin credenciales en el JSON.** El nodo `client` lleva una referencia.
8. **El grafo declara sus entradas y sus salidas.**

### Qué cambia en cada grafo

| Cambio | Tipo | Nodos o grafos afectados |
|---|---|---|
| Renombrar handles a la convención única | Mecánico | Todas las aristas: 256 en los 36 grafos reales |
| `template` → `text` en `parser` | Mecánico | 150 nodos, solo fixtures |
| Mover `position`, `customName`, `inputs`, `toolInputs` y `handles` de `data` a `ui` | Mecánico | Todos los grafos de la base |
| Quitar el campo sin efecto `hook_type` | Mecánico | 10 apariciones |
| `iterate` se conserva hasta probar si es redundante (D-12) | — | 62 apariciones |
| `magic_flow`, `graph` y `subgraph` → `flow` en `inner` | Mecánico | Todos los `inner` |
| Quitar `contract_config`; añadir `schema_version` | Mecánico | Todos |
| `api_info` literal o `client_binding` → referencia en `client` | Mecánico | 42 nodos reales |
| Declarar entradas y salidas del grafo | Semiautomático: se deducen de `user_input` y `end` | Todos |
| Sustituir marcadores `{{runtime.*}}` por entradas declaradas | A mano, por grafo | Los 26 del repositorio |
| Visibilidad de salida en nodos internos | A mano | Los 3 grafos de chat de Magic Worlds, 16 nodos cada uno |

La migración no convierte subgrafos incrustados en referencias: eso se hace después y a mano, al crear la biblioteca estándar de nodos custom ([08](08_primitivas_objetivo.md)).

Ningún cambio altera qué hace el grafo. Los que no son mecánicos son los que hoy resuelve Python en `magic-worlds-api` al parchear el grafo.

## Cómo migrar

Todos los grafos y todos los que los escriben son tuyos, así que no hay periodo de convivencia: el runtime pasa a aceptar solo la versión 2 y los JSON se migran en el mismo cambio.

| Paso | Qué |
|---|---|
| 1 | **Ordenar la base.** Borrar los 4 agentes vacíos y los fixtures con título repetido. El resto de fixtures se queda como corpus de regresión. |
| 2 | **Escribir el migrador** `v1 → v2`: una función pura de JSON a JSON, con una prueba por regla de la tabla anterior. |
| 3 | **Probarlo sobre todos los grafos:** cada uno migrado debe construir, y su ejecución con un proveedor falso debe dar el mismo stream que antes. |
| 4 | **Migrar los 26 del repositorio** y commitear el resultado. Actualizar `builtin_agents.v1.json`, que guarda el SHA de cada grafo. |
| 5 | **Migrar la base:** una revisión nueva por agente con `definitionFormatVersion: 2`, marcada como estable. La anterior queda en el historial. |
| 6 | **Actualizar `magic-ui`:** el editor lee el registro de nodos y escribe la versión 2; sus tres scripts de fixtures también. |
| 7 | **Quitar del runtime** los alias, los campos sin efecto y el filtro de campos de interfaz. |

Los pasos 4 a 7 van en la misma ventana. Si algo falla, la revisión anterior de cada agente sigue en la base y el repositorio se revierte con git.

### Qué deja de hacer falta en `magic-worlds-api`

Con la versión 2, los 26 grafos pasan a ser JSON estático:

| Hoy lo hace Python | En la versión 2 |
|---|---|
| Sustituir `client_binding` por un cliente concreto | El nodo `client` lleva `ref: "primary"` y la petición trae los enlaces por rol (D-7) |
| Reemplazar el system prompt y los marcadores `{{runtime.*}}` | Entradas declaradas del grafo |
| Inyectar nodos `node_tool` según la política del usuario | Entrada de tipo lista conectada al puerto `tools` del `llm` |
| Parchear `maxLength` y `enum` del esquema | Nodo `schema` alimentado por una entrada |
| Clonar nodos `chat` por rol y fijar `max_messages` | Un `chat` por `llm`, con sus límites en el propio nodo |
| Exigir `iterate: false` en el compilador | Pendiente de D-12 |

## Limpieza de la base

Datos comprobados, que cierran sospechas de los documentos anteriores:

| Objeto | Estado | Qué hacer |
|---|---|---|
| 78 fixtures de prueba en `tb_agent_flow` y sus revisiones | Regenerables con los scripts de `magic-ui`; 17 títulos repetidos | Conservar un juego como corpus de regresión; borrar los repetidos |
| 4 agentes vacíos y sus 5 borradores | Sin contenido | Borrar |
| Tablas del contrato sin montar en `magic_llm`: `cat_llm_model_descriptor` (3 filas), `cat_llm_model_metadata` (3), `cat_provider_target` (1), `cat_platform_connection` (1), `cat_llm_project_target` (1) | Existen, con datos de prueba. Ningún código montado las lee. | Borrar junto con el código (G1 a G17 de [05](05_limpieza_api_magic_llm.md)) |
| `tb_usage_fact` | 25 columnas: la ampliación del contrato sin montar no se aplicó | Nada |
| `tb_agent`, `tb_agent_capability`, `tb_agent_example`, `tb_agent_command_receipt`, `cat_capability`, `cat_context_policy` | 0 filas | Comprobar si algún código las lee y borrar las que no |
| `magic_worlds.tb_llm_workflow`, `tb_llm_workflow_current`, `tb_llm_workflow_revision` | 0 filas: el Estudio de agentes de Magic Worlds nunca ha guardado nada | El editor y el versionado son del runtime; retirar la copia del backend (BE-08) |
| Clave literal en el agente `t1` | En texto plano | Rotar y sustituir, o borrar el agente |

## Lo que no se revisó

- El contenido de los prompts de cada grafo.
- Los grafos guardados dentro de `tb_interaction` y `tb_llm_execution_plan` como parte de ejecuciones pasadas: son historial, no definiciones.
- Si `magic-ui` tiene grafos de ejemplo embebidos en su catálogo de documentación que también haya que migrar.
- El stream de cada grafo antes y después de migrar: es el paso 3 del plan, no se hizo.
