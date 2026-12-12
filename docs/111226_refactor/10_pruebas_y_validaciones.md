# 10 · Pruebas y validaciones

Qué hay que ejecutar, qué pruebas nuevas hacen falta y qué debe cumplirse para cerrar cada fase del [plan](09_plan.md). Los identificadores (`MA-08`, `LL-08`, `F4`…) remiten a [02_hallazgos.md](02_hallazgos.md) y a los manifiestos 05 a 07.

## Reglas

1. **Base verde antes de borrar.** No se borra nada con la suite en rojo: los diffs se mezclarían con regresiones previas.
2. **Prueba primero en los defectos vivos.** Cada corrección empieza por una prueba que falla hoy.
3. **Las pruebas ejercen comportamiento por la interfaz normal.** No se escriben pruebas que solo busquen nombres retirados ni que comprueben el texto de comentarios (regla del `CLAUDE.md` del proyecto).
4. **Un cambio en `magic-llm` o `magic-agents` se valida en los proyectos que se usan:** `api.magic_llm`, `magic-worlds-api` y `ColWrite-api`.
5. **Nada de artefactos en el repo.** Cobertura, volcados y capturas van a un directorio temporal.

## Línea base (11-dic-2026)

| Repositorio | Comando | Resultado | Tiempo |
|---|---|---|---|
| `magic-llm` | `.venv/bin/python -m pytest -q -p no:cacheprovider --no-cov` | 2.041 pasan; 330 deseleccionadas (necesitan claves de proveedor) | ~8 s |
| `magic-agents` | `env OPENAI_API_KEY= OPENROUTER_API_KEY= SERPER_API_KEY= JINA_API_KEY= .venv/bin/python -m pytest --strict-config --strict-markers tests/ --timeout=30 -m 'not needs_api and not credential_gated' -q -p no:cacheprovider` | 2.737 pasan; 1 omitida; 4 deseleccionadas | ~32 s |
| `api.magic_llm` | `PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -B -m pytest -q -o addopts='' -p no:cacheprovider tests` | 3.418 pasan; **24 fallan; 2 errores**; 283 omitidas; 357 xfail; 67 xpass | ~27 s |
| `magic-worlds-api` | `env -u MYSQL_HOST -u MYSQL_PASSWORD -u MYSQL_USER -u MYSQL_DATABASE .venv/bin/python -m pytest -q` | 15.017 pasan; 723 omitidas (necesitan una base MySQL aislada, `LLM_PROFILE_TEST_MYSQL_SOCKET`); 12 deseleccionadas | ~107 s |
| `magic-worlds` | `pnpm test -- --run` | 6.497 pasan; 33 omitidas. `pnpm build`, `pnpm lint` y `pnpm typecheck:stories` no se ejecutaron | ~50 s |

Notas:

- En `api.magic_llm`, `-o addopts=''` evita que `pytest.ini` escriba `coverage.xml` en el repo.
- En `magic-worlds`, `pnpm build` es la señal real de verde o rojo; `pnpm lint` tiene errores previos de las reglas del React Compiler.
- Los 24 fallos de `api.magic_llm` tienen dos causas: RT-20 (22 fallos y 2 errores) y dos marcadores `xfail(strict)` que ahora pasan.
- Cobertura: `magic-agents` 84,6 %, `magic-llm` 86,8 %, `api.magic_llm` 64,3 % (ramas).

## Matriz de validación por cambio

Qué suites deben pasar según el repositorio que se toca.

| Se toca | `magic-llm` | `magic-agents` | `api.magic_llm` | `magic-worlds-api` | `magic-worlds` | Otros |
|---|---|---|---|---|---|---|
| `magic-llm` | ✔ | ✔ | ✔ | humo | — | `ColWrite-api`; arranque de `callbot` |
| `magic-agents` | — | ✔ | ✔ | humo | — | Abrir y ejecutar un grafo desde `magic-ui` |
| `api.magic_llm` | — | — | ✔ | ✔ | humo | `magic-ui`, `portfolio4`, `magic-slider` si cambia una ruta |
| `magic-worlds-api` | — | — | — | ✔ | ✔ build y test | — |
| `magic-worlds` | — | — | — | — | ✔ build, test, stories | — |

"Humo" es el conjunto de la sección [Pruebas de humo de extremo a extremo](#pruebas-de-humo-de-extremo-a-extremo).

## Pruebas nuevas por hallazgo

### A · Defectos vivos (prueba que falla hoy)

| ID | Repositorio | Caso | Aserción |
|---|---|---|---|
| T-01 | `api.magic_llm` | Modelo del catálogo por `/v1/chat/completions`, atendido por el grafo integrado (sustituye a la ruta directa, RT-20) | Responde con y sin streaming |
| T-02 | `api.magic_llm` | RT-21: guardar y leer un mensaje con `50% de descuento` | El texto leído es idéntico al guardado |
| T-03 | `magic-llm` | LL-08: motor falso que emite `"Hola "`, falla una vez y emite `"mundo"` | La salida no contiene `"Hola "` dos veces; tras el primer chunk emitido no se reintenta |
| T-04 | `magic-llm` | LL-08: el motor falla antes de emitir nada | Sí se reintenta |
| T-05 | `magic-agents` | LA-25: grafo `user_input → text → parser → end` con `debug: false` | Ningún evento de contenido vacío en el stream público |
| T-06 | `magic-llm` | ML-01: historial que no cabe, con el último mensaje del usuario muy largo | Se rechaza con código claro; nunca se descarta el turno actual |
| T-07 | `api.magic_llm` | RT-05: `temperature: 0` en la petición | El proveedor falso recibe `temperature=0` |
| T-08 | `magic-llm` | ML-04: stream de Anthropic con evento `type: "error"` a mitad | Termina como error, no como éxito |
| T-09 | `magic-llm` | ML-05: respuesta de Gemini bloqueada y `finishReason` distinto de `STOP` | No lanza `KeyError`; se expone la razón de parada |
| T-10 | `magic-llm` | ML-03: stream con líneas de comentario SSE (`: keep-alive`) | No aparecen en el texto del asistente |
| T-11 | `magic-agents` | MA-02: nodo LLM que falla; nodo siguiente esperando | El fallo se propaga de inmediato; no se espera al timeout del grafo |
| T-12 | `magic-agents` | MA-03 / LA-26: grafo con `contract_config: strict` y una arista a un handle inexistente | `build()` lo rechaza con un diagnóstico que nombra la arista |

### B · Limpieza (red de seguridad antes de borrar)

| ID | Repositorio | Caso | Aserción |
|---|---|---|---|
| T-20 | `api.magic_llm` | Grafo de imports desde `src.main` | Tras cada borrado, ningún módulo vivo importa uno borrado; la app arranca |
| T-21 | `api.magic_llm` | Stream dorado de un grafo inline (`tests/golden`) | Byte a byte igual antes y después de fusionar ejecutores (M1 a M3) |
| T-22 | `api.magic_llm` | Rutas montadas | El conjunto de rutas solo cambia en las que el plan retira explícitamente |
| T-27 | migrador | Cada regla de la tabla de correspondencia de [11](11_refactor_de_los_json.md) | Un caso por regla: entrada v1, salida v2 esperada |
| T-28 | migrador | Los 36 grafos reales migrados | Todos construyen; ejecutados con un proveedor falso dan el mismo stream que en v1 |
| T-29 | `magic-agents` | Grafo v1 tras la migración del runtime | Se rechaza con un error que nombra la versión |
| T-23 | `magic-agents` | Los 26 grafos de `magic-worlds-api/src/agent_graphs` y los agentes conservados de la base | `build()` los acepta todos tras cada paso de la fase 2 |
| T-24 | `magic-ui` | Los tres scripts de fixtures, ya en v2 | Regeneran los agentes de prueba y todos construyen |
| T-25 | `magic-llm` | Pruebas del bucle síncrono que cubren comportamiento compartido | Portadas a `AsyncAgentLoop` antes de borrar LL-03 |
| T-26 | `magic-worlds-api` | Rutas que llama el frontend | Cada una existe en el backend, y al revés (sin huérfanas) |

### C · Primitivas nuevas

| ID | Primitiva | Caso | Aserción |
|---|---|---|---|
| T-30 | Entradas tipadas | Grafo con entrada obligatoria sin enviar | Rechazo antes de ejecutar, con el nombre de la entrada |
| T-31 | Entradas tipadas | Entrada enlazada a prompt, a un campo de esquema y a la lista de herramientas | El valor llega a los tres |
| T-32 | Referencia a modelo | Nodo `client` con `ref: "primary"` y un enlace para ese rol en la petición | El runtime lo resuelve; el JSON no lleva credenciales |
| T-33 | Visibilidad | Grafo con un nodo `internal` y otro `stream` | El stream público solo contiene el segundo |
| T-34 | Salida estructurada | Esquema válido; proveedor con soporte nativo | Se envía el mecanismo nativo; la salida valida |
| T-35 | Salida estructurada | El modelo devuelve JSON que no cumple el esquema | Un reintento con el error como contexto; si vuelve a fallar, error `invalid_output` |
| T-36 | Salida estructurada | Mismo esquema en OpenAI, Anthropic y Gemini (falsos) | Cada motor recibe su forma nativa |
| T-37 | Deltas de campo | `output_stream.path` sobre un JSON que llega en trozos | Se emiten deltas solo de ese campo, en orden, sin caracteres de escape rotos |
| T-38 | Razonamiento | Modelo que emite razonamiento y contenido | Llegan como eventos separados; el contenido no trae etiquetas `<think>` |
| T-39 | Bucle de cuatro nodos | Un `llm` con `mcp`, `fetch`, `python_exec`, `inner` y `node_tool` conectados a la vez, más `skills` | El bucle ejecuta las herramientas del runtime y devuelve el tool call del cliente sin ejecutarlo |
| T-51 | Registro | Cada tipo de nodo | Tiene definición con puertos tipados y esquema de configuración; `build()` valida contra ella |
| T-52 | Puertos | Conectar una salida `TEXT` a un puerto `MODEL` | `build()` lo rechaza nombrando la arista y los dos tipos |
| T-53 | Catálogo | Los fixtures de cada tipo de nodo, antes y después de cada fase | Mismo resultado: ninguna capacidad se pierde |
| T-54 | Nodo custom | `inner` con `ref` a un agente guardado, con y sin revisión | Ejecuta el mismo grafo que incrustado; da el mismo stream |
| T-55 | Nodo custom | Dos agentes que se referencian entre sí | `build()` lo rechaza nombrando el ciclo |
| T-56 | Nodo custom | Subgrafo con dos entradas, dos salidas y un parámetro expuesto | El nodo muestra esos puertos y esa configuración; un cable a un puerto inexistente se rechaza |
| T-57 | Nodo custom | El mismo subgrafo conectado como herramienta a un `llm` | El esquema de la herramienta sale de las entradas declaradas; el resultado es la salida declarada |
| T-58 | Registro | Guardar un agente con entradas y salidas declaradas | Aparece en el registro como nodo custom, con el mismo formato que una primitiva |
| T-59 | `interrupt` | Grafo que pausa antes de una herramienta | La ejecución queda en espera; al recibir el valor continúa desde ese punto sin repetir los nodos anteriores |
| T-60 | `loop` | Lista de 20 elementos en paralelo con un límite de 4 | Nunca más de 4 a la vez; resultados en el orden de la lista |
| T-61 | Ejemplos | Todo el catálogo, con proveedor y HTTP simulados | Cada ejemplo construye y pasa sus casos; el resultado guarda el hash del grafo |
| T-62 | Ejemplos | Cambiar un grafo sin revalidarlo | El ejemplo pasa a "sin verificar" |
| T-63 | Entradas | Grafo con una entrada de tipo lista de herramientas; dos peticiones con listas distintas | El `llm` ve en cada una solo las herramientas enviadas; el JSON del grafo no cambia |
| T-64 | `client` | Grafo con roles `primary` y `metadata`; la petición trae un enlace por rol | Cada `llm` llama al modelo de su rol con sus ajustes; falta de un enlace → error que nombra el rol |
| T-65 | Magic Worlds | Cada grafo migrado: el archivo en disco frente al cuerpo enviado al runtime | Idénticos byte a byte; lo que cambia va en las entradas |
| T-66 | Magic Worlds | Cada grafo migrado, con proveedor simulado, antes y después | La función entrega el mismo resultado al frontend |
| T-67 | `iterate` | Un `llm` dentro de un `loop`, con `iterate` en `true` y en `false` | Establece si el campo cambia algo (D-12) |
| T-40 | Agente | Presupuesto de pasos agotado | Termina con razón `budget_exhausted`, no en silencio |
| T-41 | Política | `on_error: skip` en un nodo que falla | Las aristas de salida se omiten y el resto del grafo termina |
| T-42 | Política | `retry.on: ["rate_limit"]` con dos fallos 429 | Dos reintentos con espera; después, éxito |
| T-43 | `loop` | Lista de 150 elementos | Se procesan los 150, o se rechaza con un límite documentado; nunca se descartan en silencio (MA-05) |
| T-44 | `loop` | Un `loop` dentro de otro, y un `loop` con coordinación | Iteran completos en el ejecutor reactivo |
| T-45 | Contexto | Historial mayor que `max_messages` con `overflow: drop_oldest` | Se descartan mensajes completos, los más antiguos; el último del usuario permanece |
| T-46 | Contexto | Nodo auxiliar sin `history: true` | No recibe el historial (MA-04) |
| T-47 | Replay | Repetir una petición con el mismo `Idempotency-Key` | Devuelve el mismo contenido, sin segunda llamada al proveedor (RT-10) |
| T-48 | Agentes almacenados | `agt-<id>@<versión>` | Ejecuta esa versión; el alias `@stable` ejecuta la estable (RT-16) |
| T-49 | Validación | Grafo con un campo desconocido | Rechazo con el nombre del campo y del nodo |
| T-50 | Eventos | Una ejecución completa | Cada evento se serializa una vez; la secuencia es `run.started … run.completed` |

### D · Conformidad con OpenAI

Los casos están en [04_conformidad_openai.md](04_conformidad_openai.md), sección 7. Se ejecutan con el SDK oficial `openai` contra el servicio. Resumen de lo que deben demostrar:

- Petición y respuesta sin streaming con la forma oficial.
- Stream con la forma oficial de chunk, terminador `[DONE]` y `usage` solo donde lo indica la especificación.
- `finish_reason` siempre dentro del enumerado oficial.
- Tool calls en delta con `index`, `id`, `function.name` y `arguments`.
- `response_format` con `json_schema`.
- Errores antes y durante el stream con el objeto de error oficial y el código HTTP correcto.
- Tolerancia: un cliente estándar ignora las extensiones; el objeto `magic_llm` hace el viaje completo cuando se envía con `extra_body`.
- Ninguna trama que no sea un chunk, un objeto `error`, `[DONE]` o un comentario SSE.
- Modelos, embeddings y audio con los argumentos por defecto del SDK.

### E · Backend (`magic-worlds-api`)

| ID | Caso | Aserción |
|---|---|---|
| T-60 | BE-20: llamada sin streaming de 70 s con perfil de 120 s (runtime falso) | No caduca a los 60 s; devuelve el resultado |
| T-61 | BE-21: la llamada de metadatos falla tras transmitir la respuesta | El turno se guarda con el contenido transmitido |
| T-63 | BE-24: dos turnos seguidos con lorebook distinto | El prefijo enviado al runtime (system e historial) es idéntico byte a byte hasta el contexto volátil |
| T-64 | BE-26: turno por WebSocket con el token del handshake caducado | Se pide reautenticación con un código específico |
| T-65 | BE-27: reserva expirada sin reintento | Se reembolsa y la sesión no queda ocupada |
| T-66 | BE-28: fallo de transporte | El log lleva el tipo de excepción y el request id; el código de fallo queda guardado |
| T-67 | Migración de un grafo a JSON estático con entradas | El stream resultante es equivalente al del grafo parcheado |

### F · Frontend (`magic-worlds`)

| ID | Caso | Aserción |
|---|---|---|
| T-70 | FE-01: stream de novela que sigue emitiendo a los 180 s | No se aborta mientras lleguen deltas; el corte es por inactividad |
| T-71 | FE-05: `GET /llm/context` con un campo nuevo desconocido | Los selectores siguen funcionando |
| T-72 | FE-05: `PUT` de una elección con éxito y respuesta que no se puede interpretar | No se reenvía; la UI no revierte |
| T-73 | FE-03: el watchdog salta mientras se espera una clave | La petición se cancela; no sale después |
| T-74 | FE-04: fallo de parseo de la vista previa | Se envía `cancel` al servidor |
| T-75 | FE-09: envío durante el backoff de reconexión | Reconecta de inmediato; el frame no caduca |
| T-76 | FE-10: cada código de `LLM_RECOVERY_CODES` | Tiene copia en inglés y en español; ningún código del servidor cae al genérico |
| T-77 | FE-06: perfil con 8k de salida y 900k de entrada | El asistente de novela adopta los presupuestos del perfil |

## Pruebas de humo de extremo a extremo

Se ejecutan a mano o con un script contra el entorno de desarrollo, tras cada fase que toque el runtime. Usan la base de datos de desarrollo `magic_worlds`; no modifican el catálogo.

| # | Flujo | Qué se comprueba |
|---|---|---|
| H-1 | Turno de aventura con modelo de la app | Texto en streaming, metadatos, imagen de escena si procede |
| H-2 | Turno de chat de personaje con clave propia | La clave no se guarda; la respuesta llega |
| H-3 | Chat de grupo | Varios hablantes, segmentos correctos |
| H-4 | Detener a mitad de respuesta | Estado final coherente; reintento posible |
| H-5 | Generar una tarjeta con IA (los cuatro tipos) | JSON válido según el modelo de dominio |
| H-6 | Asistente de tarjeta: proponer un parche | Tool call terminal recibido y aplicado |
| H-7 | Asistente de la app: pregunta que requiere dos lecturas | Las lecturas se ejecutan; respuesta final |
| H-8 | Asistente y generación de novela | Streaming de markdown; pasaje largo sin corte |
| H-9 | Extracción de lorebook | Recursos extraídos |
| H-10 | Prompt de imagen y de canción | Salida con `json_schema` válida |
| H-11 | Llamada de voz | Un turno completo |
| H-12 | `magic-ui`: abrir un agente, ejecutarlo en el playground, chat por `/chat/thread` | Sin errores; el editor carga el grafo |
| H-13 | `portfolio4`: agente público por `/v1/completions` | Responde |

## Validaciones de limpieza

Antes de aplicar cualquier borrado de los manifiestos:

- [ ] `git status` limpio en el repositorio afectado, o los cambios sin commit están identificados y no se tocan.
- [ ] Los archivos sin seguimiento que hay que conservar están commiteados (lista en cada manifiesto).
- [ ] El elemento sigue sin referencias: se repite el `grep` o el grafo de imports del manifiesto.
- [ ] Se buscó el elemento en los proyectos que se usan, no solo en el repositorio.
- [ ] Las pruebas que mueren con el borrado están listadas; las mixtas se revisaron una a una.
- [ ] Ningún archivo sin seguimiento ni dato de la base se borra sin haberlo mirado antes: no se recupera.
- [ ] No se aplica la migración `20261010_retire_agent_model_reference.sql`.
- [ ] Antes de retirar una ruta, se comprobó en `tb_run` y `tb_interaction` que no tiene uso reciente.
- [ ] Antes de borrar tablas o columnas, se comprobó su existencia y contenido en la base de datos.

Después de cada borrado:

- [ ] La suite del repositorio pasa, y las de la [matriz](#matriz-de-validación-por-cambio).
- [ ] La aplicación arranca (`uvicorn src.main:app` o `pnpm build`).
- [ ] Los documentos que enlazaban al elemento están actualizados en el mismo cambio.

## Criterios de salida por fase

Las fases son las del [plan](09_plan.md).

| Fase | Se cierra cuando |
|---|---|
| 0 · Arreglar lo roto | T-02 a T-06 y T-11 existen y pasan; las suites pasan, salvo las pruebas de la ruta directa |
| 1 · Limpieza de código muerto | No queda ningún módulo inalcanzable; ningún tipo de nodo ni capacidad ha desaparecido; T-20 a T-22 y T-26 pasan |
| 2 · Normalización | El registro describe todos los nodos primitivos; `magic-ui` dibuja el editor desde él; T-12, T-23, T-24, T-27 a T-33 y T-49 pasan; el runtime solo acepta la versión 2 |
| 3 · Motor | Un solo planificador; T-41 a T-46 y T-50 pasan; los fixtures de loops anidados pasan |
| 4 · Bucle de cuatro nodos | T-08, T-34 a T-40 pasan; un grafo de cuatro nodos con herramientas mixtas, skills y MCP ejecuta un bucle completo |
| 5 · Protocolos del borde | Los casos de la sección D y T-01, T-47 y T-48 pasan con el SDK oficial sin modificar; ningún campo no estándar fuera de `magic_llm` |
| 6 · Nodos custom, biblioteca y ejemplos | T-54 a T-62 pasan; ningún subgrafo copiado entre ejemplos; todos los ejemplos validados contra su hash actual; ninguna herramienta integrada fuera del grafo |
| 7 · Integraciones de los proyectos | Los 26 grafos de Magic Worlds cumplen el criterio de [12](12_magic_worlds_prueba_de_integracion.md) (T-65, T-66); los módulos de clase B y C de 02 (sección E) están borrados o reducidos; H-1 a H-13 pasan |

## Métricas de seguimiento

Se miden al cerrar cada fase, para comprobar que el refactor reduce lo que pretende.

| Métrica | Valor hoy | Objetivo |
|---|---|---|
| Líneas de fontanería de agente en `magic-worlds-api` (clases B y C) | ~5.900 | Menos de 1.000 |
| Funciones de Python que parchean un grafo antes de enviarlo | 9 o más | 0 |
| Grafos enviados como JSON estático | 0 de 26 | 26 de 26 |
| Nodos primitivos descritos en el registro | 0 | Todos |
| Nodos custom en la biblioteca estándar | 0 | Los de 08 |
| Subgrafos copiados entre ejemplos (búsqueda, lectura, juez) | Tavily en 5, Jina en 4, Serper en 3 | 0 |
| Conjuntos de ejemplos mantenidos por separado | 7 | 1 |
| Grafos de Magic Worlds que Python modifica antes de enviar | 26 de 26 | 0 |
| Grafos de Magic Worlds | 26 | Unos 12, más 3 o 4 nodos custom |
| Catálogos de nodos mantenidos a mano fuera del motor | 2 (`magic-ui` y el filtro de `api.magic_llm`) | 0 |
| Convenciones de nombre de handle | Varias | 1 |
| Planificadores en `magic-agents` | 2 | 1 |
| Capas que recortan historial | 4 o más | 1 |
| Fallos en la suite de `api.magic_llm` | 24 y 2 errores | 0 |
| Módulos inalcanzables en `api.magic_llm` | 34 | 0 |
| Agentes en la base sin contenido o repetidos | 4 vacíos y 17 títulos repetidos | 0 |
| Alias de campo en los modelos de nodo | 14 | 0 |
| Filtro de campos de interfaz antes de `build()` | Existe | Eliminado |
| Desviaciones del contrato de OpenAI | 45 (12 críticas) | 0 |
| Comportamientos no estándar de los que depende `magic-worlds-api` | 19 | 0 |
