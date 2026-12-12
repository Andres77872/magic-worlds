# 13 · Issues para YouTrack

Un proyecto por repositorio. Cada issue es un bloque de trabajo del [plan](09_plan.md), no una microtarea. Los avances y los problemas nuevos que aparezcan se registran como comentarios en el issue del bloque, o como issue "A revisar" si son un tema aparte.

**Estado (12-dic):** creados en `https://arz.youtrack.cloud` los issues de `magic-agents` (MA-1 a MA-10), `magic-llm` (ML-1 a ML-7), `api.magic_llm` (AM-1 a AM-7) y `magic-worlds-api` (MWA-1 a MWA-10). Algunos bloques de las tablas de abajo se agruparon en un solo issue. Faltan los proyectos de `magic-worlds` y `magic-ui`: sus issues siguen pendientes.

Rama de trabajo en los seis repositorios: `agent-runtime-refactor-111226`.

## `magic-agents` (MA)

| # | Issue | Fase | Referencias |
|---|---|---|---|
| 1 | Fallos silenciosos de nodo y chunks vacíos en el stream | 0 | MA-02, MA-19 |
| 2 | Limpieza de código muerto y duplicado | 1 | LA-01 a LA-12, LA-14 de 06 |
| 3 | Registro de nodos: una definición por tipo, puertos tipados, convención única de handles | 2 | 08 |
| 4 | JSON versión 2: esquema, validación que bloquea, entradas y salidas declaradas, `client` por rol, migrador | 2 | 11; MA-03; D-7 |
| 5 | Motor: planificador único (`loop` anidable y en paralelo), política por nodo, eventos tipados, visibilidad de salida | 3 | MA-01, MA-05, MA-06, MA-09, MA-11 |
| 6 | Bucle de cuatro nodos: herramientas mixtas, puerto `schema`, deltas JSON por campo, salida `reasoning`, herramientas como entrada | 4 | MA-07, MA-08, MA-10 |
| 7 | Nodos custom: `inner` por referencia, puertos derivados, esquema de herramienta derivado, parámetros expuestos | 6 | 08; D-11 |
| 8 | Nodo `interrupt` | 6 | 08 |
| 9 | Biblioteca estándar de nodos custom y catálogo único de ejemplos | 6 | 08; D-8 |
| 10 | A revisar: `iterate` (D-12), más de un servidor por `mcp`, `flow_state` siempre vacío (MA-13), cuatro entornos Jinja (MA-12) | — | — |

## `magic-llm` (ML)

| # | Issue | Fase | Referencias |
|---|---|---|---|
| 1 | El reintento repite texto ya emitido; el turno actual puede descartarse al recortar | 0 | ML-01, ML-02 |
| 2 | Limpieza de código muerto | 1 | LL-01, LL-02, LL-07 de 06 |
| 3 | Salida estructurada nativa por proveedor, con validación | 4 | ML-06 |
| 4 | Razonamiento uniforme en todos los motores (Anthropic, Gemini, sin streaming) | 4 | ML-04, ML-05, ML-11 |
| 5 | Rarezas de proveedor en un solo sitio (`tool_choice`, razonamiento de OpenRouter), traídas de `magic-worlds-api` | 4 | BE-05; 12 |
| 6 | Una sola capa de recorte de contexto y un solo estimador de tokens | 3 | LL-09, LL-10 |
| 7 | A revisar: subagentes YAML (D-2); `AgentLoop` síncrono como envoltura del asíncrono | — | LL-03, LL-05 |

## `api.magic_llm` (AM)

| # | Issue | Fase | Referencias |
|---|---|---|---|
| 1 | `%` guardado como `%%`; migración que rompe el versionado; marcadores `xfail` obsoletos | 0 | RT-21, RT-22 |
| 2 | Borrar el contrato sin montar y el código muerto | 1 | D-1; G, L, F de 05 |
| 3 | Un solo ejecutor de grafo y un manejador por ruta | 1 | RT-01, RT-07 |
| 4 | Servir el registro de nodos; resolver referencias a agentes; enlaces de `client` por rol en la petición | 2 | D-7; 08 |
| 5 | Chat Completions exacto con el objeto `magic_llm`; un modelo del catálogo ejecuta el grafo de cuatro nodos; retirar la ruta directa | 5 | 04; D-3; RT-20 |
| 6 | `/v1/responses` con eventos tipados | 5 | 04 |
| 7 | Ejecuciones reanudables, interrupción e idempotencia | 5 | RT-10, RT-16, BE-12 |
| 8 | Agentes guardados como herramienta MCP y con tarjeta A2A | 5 | 08 |
| 9 | Migrar la base a versión 2; borrar fixtures repetidos, agentes vacíos y tablas del contrato sin montar | 2 | 11; D-6 |
| 10 | Retirar navegación, imagen y RAG integrados cuando exista la biblioteca estándar | 6 | 08 |
| 11 | A revisar: reparación de los datos ya guardados con `%%` (requiere tu visto bueno antes de escribir en la base) | — | RT-21 |

## `magic-worlds-api` (MWA)

| # | Issue | Fase | Referencias |
|---|---|---|---|
| 1 | Bloqueos exclusivos en la admisión: portar el arreglo de `fix/llm-admission-deadlock` | 0 | D-13 |
| 2 | Limpieza: código muerto, contenido muerto en los grafos, Agent Studio tras mover su compilador | 1 | 07; D-4 |
| 3 | Grafos estáticos, bloque 1: prompt de imagen, canciones, extracción de lorebook | 2 | 12 |
| 4 | Grafos estáticos, bloque 2: moderación y llamadas de voz | 3 | 12 |
| 5 | Grafos estáticos, bloque 3: tarjetas y escenas (`story_inline` desaparece) | 4 | 12 |
| 6 | Grafos estáticos, bloque 4: asistentes de tarjeta, lorebook, novela y app | 4 | 12; D-9 |
| 7 | Grafos estáticos, bloque 5: trío de chat | 4 | 12; D-10; BE-24 |
| 8 | Nodos custom del proyecto y consolidación de 26 grafos a unos 12 | 6 | 12 |
| 9 | Borrar la fontanería de agente y pasar al contrato nuevo del runtime | 7 | BE-01 a BE-14 |
| 10 | Mejoras propias: texto parcial guardado, timeout por llamada, cliente HTTP compartido, reservas expiradas | 7 | D-5; BE-20, BE-21, BE-25, BE-27 |
| 11 | A revisar: worktrees con trabajo sin commit antes de borrar ramas | — | 07 |

## `magic-worlds` (pendiente de proyecto)

| # | Issue | Fase | Referencias |
|---|---|---|---|
| 1 | Streaming: corte por inactividad en vez de tiempo total, parser tolerante, copias para los códigos de error | 7 | FE-01, FE-05, FE-10 |
| 2 | Mostrar y conservar el texto parcial de un turno fallido o detenido | 7 | D-5; FE-02 |
| 3 | Limpieza de símbolos muertos | 1 | 07 |
| 4 | Adaptar el cliente a los eventos del runtime cuando cambie el backend | 7 | 12 |

## `magic-ui` (pendiente de proyecto)

| # | Issue | Fase | Referencias |
|---|---|---|---|
| 1 | Editor dibujado desde el registro de nodos; lee y escribe JSON versión 2 | 2 | 08 |
| 2 | Nodos custom en la paleta; `inner` por referencia | 6 | 08 |
| 3 | Catálogo de ejemplos: pasa a `magic-agents`; scripts de fixtures a versión 2 | 6 | D-8 |
| 4 | Adaptar al contrato nuevo de la API | 5 | 04 |
