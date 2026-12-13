# 09 · Propuesta del refactor del 11 de diciembre

> **Archivo de la investigación.** El [plan consolidado de MWA-8](README.md) sustituye la decisión D-9 y define el alcance, las pruebas y la limpieza del asistente general.

Orden de trabajo por fases. Los identificadores remiten a [02_hallazgos.md](02_hallazgos.md) y a los manifiestos 05 a 07. El diseño está en [08_primitivas_objetivo.md](08_primitivas_objetivo.md), la migración de los JSON en [11_refactor_de_los_json.md](11_refactor_de_los_json.md) y las pruebas (`T-nn`, `H-nn`) en [10_pruebas_y_validaciones.md](10_pruebas_y_validaciones.md).

## Objetivo

Una plataforma de agentes flexible y agnóstica: un runtime de grafos con un catálogo corto de primitivas y nodos custom (subgrafos) para todo lo demás. Cualquier agente se arma conectando nodos y ningún proyecto lleva su propia integración.

Se busca consolidar y estandarizar el runtime, alinearlo con los estándares de agentes y traer a él lo que hoy se integra a mano en cada proyecto.

## Reglas

1. **Ninguna capacidad se pierde.** Los nodos actuales se conservan donde son primitivos. Que algo se use poco no es motivo para quitarlo; que dos cosas hagan lo mismo sí es motivo para unificarlas.
2. **Sí se borra el código muerto, duplicado o roto:** módulos que nada importa, copias de la misma función, caminos que ya no se pueden alcanzar.
3. **Todo es un nodo, y el catálogo de primitivas es corto.** Una capacidad nueva entra como nodo custom (subgrafo), no como nodo primitivo, salvo que no se pueda construir con los que hay. Nunca como opción escondida ni como ruta especial de la API.
4. **Normalizar es cambiar la forma, no el alcance:** una definición por nodo, un nombre por campo, puertos con tipo, validación que bloquea.
5. **Sin periodos de convivencia.** Runtime, JSON y proyectos son del mismo propietario. Por dentro el runtime solo trabaja en versión 2. Mientras se migran los proyectos y la base, un grafo sin `schema_version` pasa por el migrador al entrar en `build()`: es una sola llamada, que se quita al cerrar el paso 2.11.
6. **Fuera del plan:** cobro, protección frente a abuso, seguridad multiusuario y regulación.

## Decisiones

### Cerradas

Lo que ya decidiste durante la auditoría. El plan las da por fijas.

| Decisión | Consecuencia |
|---|---|
| El runtime es de uso personal: sin capas de seguridad multiusuario, cobro ni regulación | Fuera del plan |
| No reducir: normalizar y alinear con los estándares | Ningún nodo ni capacidad se pierde |
| Todo es un nodo; el grafo es la base, inspirado en ComfyUI | Registro de nodos con puertos tipados |
| Catálogo corto de primitivas; lo demás, nodos custom (subgrafos usables como nodo o como herramienta) | Fase 6 |
| El bucle de agente son cuatro nodos y debe funcionar como bucle nativo | Fase 4 |
| Los agentes se identifican por id; no hay alias | `inner` referencia por id |
| El contrato de OpenAI se sigue tal cual; lo propio va aparte | Fase 5 |
| Sin periodos de convivencia | Runtime, JSON y proyectos cambian en la misma ventana |
| Abrir `magic-ui` como producto queda para después | Fuera del plan |
| Magic Worlds es la prueba de integración del runtime | [12](12_magic_worlds_prueba_de_integracion.md); cada fase se cierra con grafos reales |

### Abiertas

| ID | Decisión | Datos | Recomendación |
|---|---|---|---|
| D-1 | **Contrato sin montar de `api.magic_llm`** ("Gen B": plan `llm_execution`, `client_binding`). Es tu decisión D4 abierta. | Unas 3.400 líneas que ninguna ruta monta; `magic-agents` no tiene ninguna referencia a `client_binding`. Los manifiestos se contradecían: 05 decía borrar, 06 decía pendiente. | Borrar el código. Su idea se cumple con D-7. |
| D-2 | **Subagentes YAML de `magic-llm`** | 1.026 líneas y 125 pruebas; apagados por defecto y la API nunca los activa | Un subagente es un nodo custom usado como herramienta. La capa YAML se queda en `magic-llm` hasta que exista `inner` por referencia; después se decide si se borra. |
| D-3 | **Ruta de modelo directo de `api.magic_llm`** | Sigue rota desde el 21-nov: `TypeError` en `direct_execution_persistence.py:288` en sus cuatro entradas. Concentra las desviaciones más graves del contrato de OpenAI. | No repararla. Sustituirla por el grafo de cuatro nodos: una petición con un modelo del catálogo ejecuta ese grafo. |
| D-4 | **Estudio de agentes de `magic-worlds-api`** | 1.206 líneas; sus tablas tienen 0 filas. Pero su compilador lo usa producción: valida los grafos de tarjetas y escenas y construye el grafo de prueba de perfiles. | Retirar servicio, registro, rutas de administración y tablas. Antes, mover el validador y el constructor de prueba fuera de `agent_studio`. |
| D-5 | **Texto parcial al detener o fallar** en Magic Worlds | Hoy se guarda vacío a propósito | Guardarlo marcado como interrumpido, fuera del contexto del modelo |
| D-6 | **Fixtures de la base** | 78 agentes de prueba, 17 títulos repetidos, 4 agentes vacíos | Conservar un juego como corpus de regresión. Borrar los repetidos y los vacíos. |
| D-7 | **Cómo resuelve el runtime un `client` por referencia** | Magic Worlds decide el modelo por usuario y actividad, con claves propias; el runtime no conoce esos datos | El grafo nombra roles (`ref: "primary"`). La petición trae los enlaces: motor, modelo, ajustes y credenciales por rol. Un agente guardado puede traer enlaces por defecto. El runtime no tiene catálogo de perfiles propio. |
| D-8 | **Dónde viven la biblioteca estándar y el catálogo de ejemplos** | Hoy hay siete conjuntos de ejemplos entre `magic-ui` y `magic-agents` | En `magic-agents`, como JSON versionado que su suite ejecuta. `magic-ui` los lee para su documentación; no mantiene copia. |
| D-9 | Ciclo del asistente de la app | Decisión sustituida | [Un solo ciclo en el motor compartido](README.md#un-turno-completo) |
| D-10 | **Lorebook en el chat** | No está comprobado que `codex` reproduzca los presupuestos del producto | La activación se queda en el backend y el resultado entra como entrada declarada. |
| D-11 | **Referencia a un nodo custom: con o sin revisión** | Las revisiones existen en la base; hoy todas son `seed` | Sin revisión usa la estable; se puede fijar una. La ejecución registra cuál usó. |
| D-12 | **Campo `iterate` del `llm`** | Lo llevan los 26 grafos de Magic Worlds. No está probado que sea redundante: los ejecutores ya reinician la respuesta en tres sitios. | No quitarlo en la migración. Escribir primero la prueba; si es redundante, se retira después. |
| D-13 | **Rama `fix/llm-admission-deadlock`** | Sin fusionar, 2 commits. No se puede fusionar: edita un archivo que `master` borró. `master` sigue tomando bloqueos exclusivos en la admisión. | Portar el arreglo a `membership_models.py` y borrar la rama. |

Si no decides otra cosa, el plan sigue las recomendaciones.

### Correcciones a los manifiestos 05, 06 y 07

Esos tres documentos se escribieron con el criterio de la primera pasada. Sus veredictos valen salvo en estas filas, revisadas el 11-dic contra el código.

| Elemento | Veredicto original | Veredicto corregido |
|---|---|---|
| 05 R3, R4: rutas RAG de arXiv | Borrar | Mantener hasta que exista el nodo custom `retrieve`. Corregir el fallo del límite (`router_arxiv.py:44`). |
| 05 F5: heartbeat de la ruta directa | Borrar | Borrar el stub, pero el keepalive falta de verdad (RT-25) |
| 05 M4, M5: retirar `/completions`, `/v1/chat/{thread,playground}`, `/chat/agent/{id}` | Fusionar | Es retirar rutas: `magic_chat_app` aún usa `/chat/agent/{id}`. Va en la fase 5, no en la 1. |
| 06 LA-13, LL-05: subagentes | Borrar | Mantener hasta D-2 |
| 06 LA-19: `iterate` | Deprecar y borrar | Mantener (D-12) |
| 06 LA-28: `client_binding` en `magic-agents` | Pendiente | No se implementa: lo sustituye D-7 |
| 06 LL-03: `AgentLoop` síncrono | Borrar | Mantener las entradas síncronas; el cuerpo duplicado pasa a envolver el bucle asíncrono |
| 06 LL-04: métodos síncronos de motor | Deprecar y borrar | Mantener: los usan `magic-reports` y `DeepResearch` |
| 06 LL-06: tokenizadores `from_file` y `from_hf` | Borrar | Mantener: único tokenizador exacto para modelos que no son de OpenAI |
| 07 BE-K4: Estudio de agentes | Borrar el paquete | Ver D-4: el compilador es dependencia de producción |
| 07 BE-D4, FE-D2: ruta de preferencias | Borrar | Borrar solo los manejadores de ruta; el repositorio lo usa `/admin/llm/policy` |
| 07 FE-D1: `assignmentIssuesFrom` | Borrar | Borrar junto con añadir sus códigos a `LLM_RECOVERY_CODES` |
| 07: worktrees "superados" | Borrar | Mantener hasta exportar cada diff: tienen de 12 a 29 archivos únicos sin commit |
| `lorebook_assistant.v2.json` | — | No es muerto aunque su prompt se sobrescriba: sus esquemas alimentan otras dos funciones |

## Fase 0 · Arreglar lo roto

Defectos que afectan hoy. Prueba primero, después la corrección.

| Paso | Qué | Repositorio | Referencia |
|---|---|---|---|
| 0.1 | Commitear los archivos sin seguimiento que hay que conservar | todos | Listas en 05, 06 y 07 |
| 0.2 | El reintento duplica texto ya emitido | `magic-llm` | LL-08; T-03, T-04 |
| 0.3 | El stream público lleva dos chunks vacíos por nodo | `magic-agents` | MA-19; T-05 |
| 0.4 | `%` se guarda como `%%`; reparar los datos guardados | `api.magic_llm` | RT-21; T-02 |
| 0.5 | Borrar la migración que rompería el versionado de agentes | `api.magic_llm` | RT-22 |
| 0.6 | El mensaje actual puede descartarse al recortar: hacer que rechazar sea el único modo (ya existe como opción) | `magic-llm` | ML-01; T-06 |
| 0.7 | Un nodo que falla sin lanzar excepción deja el grafo esperando al timeout | `magic-agents` | MA-02; T-11 |
| 0.8 | Portar el arreglo de la rama `fix/llm-admission-deadlock` (D-13) | `magic-worlds-api` | 07 |
| 0.9 | El `llm` que no puede extraer JSON termina sin salida y deja el grafo esperando | `magic-agents` | MA-02, MA-08 |

**Cierre:** las suites pasan, salvo las pruebas de la ruta directa, que se resuelven en la fase 5.

## Fase 1 · Limpieza de código muerto y duplicado

Solo código que nada alcanza o que está repetido. Ninguna capacidad.

| Paso | Qué | Referencia |
|---|---|---|
| 1.1 | `api.magic_llm`: contrato sin montar, código y tablas (D-1) | G1 a G17 de 05 |
| 1.2 | `api.magic_llm`: módulos sin importador, persistencia antigua, funciones muertas en módulos vivos | L1 a L7, F1 a F12 de 05 |
| 1.3 | `api.magic_llm`: un solo ejecutor de grafo en lugar de cinco; un solo manejador por ruta | M1 a M3 de 05; RT-01, RT-07 |
| 1.4 | `magic-llm`: bucle de agente síncrono, adaptadores de herramienta obsoletos, stubs que solo lanzan error | LL-01 a LL-03, LL-06, LL-07 de 06 |
| 1.5 | `magic-agents`: símbolos sin referencias, ramas síncronas de `NodeLLM`, seguimiento de depuración antiguo, emisor de callbacks sin uso | LA-01 a LA-12, LA-14 de 06 |
| 1.6 | `magic-worlds-api`: `chat_stream_lease.py`, paquetes vacíos, manejadores de la ruta de preferencias, Estudio de agentes tras mover su compilador (D-4), contenido muerto dentro de los grafos | 07; BE-08; [12](12_magic_worlds_prueba_de_integracion.md) |
| 1.7 | Frontend: símbolos muertos; una tabla de códigos de error en lugar de seis | 07; FE-10 |
| 1.8 | Base: títulos de fixture repetidos y agentes vacíos (D-6); tablas del contrato sin montar | 11 |
| 1.9 | Documentación que describe código que ya no existe o contradice el actual | Sección 8 de 05; 06; 07 |
| 1.10 | Worktrees sin trabajo, ramas ya fusionadas y stashes obsoletos | 05, 06 y 07 |

**Se quedan**, aunque la primera pasada los marcó para borrar: lo listado en "Correcciones a los manifiestos", el descubrimiento de modelos, el nodo `loop` y su ejecutor hasta la fase 3, y todos los tipos de nodo.

**Antes de 1.10:** `magic-worlds-compat` y diez worktrees del backend tienen cambios sin commit que no están en `master`. Hay que mirarlos uno a uno.

**Cierre:** no queda ningún módulo inalcanzable; las suites pasan.

## Fase 2 · Normalización: nodos, puertos y JSON versión 2

La base de todo lo demás. Detalle en [08](08_primitivas_objetivo.md) ("Qué significa normalizar") y [11](11_refactor_de_los_json.md).

| Paso | Qué | Resuelve |
|---|---|---|
| 2.1 | Registro de nodos: una definición por tipo, con puertos, cardinalidad y esquema de configuración | — |
| 2.2 | Tipos de puerto y una sola convención de nombres de handle | — |
| 2.3 | La API sirve el registro; `magic-ui` dibuja el editor a partir de él | Catálogo duplicado en `magic-ui` |
| 2.4 | Esquema de grafo versión 2 publicado; `build()` rechaza lo que no cumple | MA-03 |
| 2.5 | Un nombre por campo: fuera los 13 alias sin uso | MA-14 |
| 2.6 | Estado de interfaz en una clave `ui`; desaparece el filtro previo a `build()` | — |
| 2.7 | Entradas y salidas declaradas del grafo, con visibilidad de salida | BE-10, BE-11, MA-06 |
| 2.8 | `client` por referencia a un rol; la petición trae los enlaces (D-7) | BE-09 |
| 2.9 | Un solo entorno de plantillas | MA-12 |
| 2.10 | Migrador `v1 → v2`, probado sobre todos los grafos: 26 del repositorio, 10 reales y los fixtures | T-27, T-28 |
| 2.11 | Migrar repositorio, base y `magic-ui` en la misma ventana | — |

**Cierre:** el runtime solo acepta la versión 2; todos los grafos migrados construyen y dan el mismo stream que antes.

**En Magic Worlds:** prompt de imagen, canciones y extracción de lorebook quedan como JSON estático.

## Fase 3 · Motor

| Paso | Qué | Resuelve | Pruebas |
|---|---|---|---|
| 3.1 | Un solo planificador: `loop` en el ejecutor reactivo, anidable y compatible con coordinación | MA-01 | T-43, T-44 |
| 3.2 | Política por nodo: `timeout`, `retry`, `on_error` | MA-09 | T-41, T-42 |
| 3.3 | Estado de grafo que los nodos leen y escriben; `inner` lo recibe del padre | MA-13, MA-16 | — |
| 3.4 | Contexto en una sola capa; un solo estimador de tokens; historial solo donde se conecta | LL-09, LL-10, MA-04 | T-45, T-46 |
| 3.5 | Eventos tipados; se serializan una vez; los tiempos de nodo salen del contenido | RT-04, MA-11, MA-19 | T-50 |
| 3.6 | `loop` falla al pasar de `max_iterations` en vez de descartar elementos | MA-05 | T-43 |

**Cierre:** un solo planificador; los fixtures de loops anidados pasan.

**En Magic Worlds:** moderación de voz y llamadas de voz.

## Fase 4 · El bucle de agente de cuatro nodos

Que `user_input`, `client`, `llm` y `end` funcionen como un bucle de agente nativo cuando se les conectan capacidades. Detalle en [08](08_primitivas_objetivo.md).

| Paso | Qué | Resuelve | Pruebas |
|---|---|---|---|
| 4.1 | Reorganizar `NodeLLM` por dentro en dos caminos: llamada simple y bucle | MA-07 | — |
| 4.2 | Herramientas ejecutables y de solo esquema en el mismo `llm` | MA-10 | T-39 |
| 4.3 | Presupuesto de tokens en `agent_config`, junto a los de pasos y tiempo que ya existen | — | T-40 |
| 4.4 | `role: "tool"`: el runtime ya lo acepta en las rutas de agente; falta que la admisión de `magic-worlds-api` deje de rechazarlo | BE-07 | — |
| 4.5 | Puerto `schema` en el `llm` (lo alimenta un `constant` con JSON) y salida estructurada nativa por proveedor, con validación y reintento | MA-08, ML-06 | T-34 a T-36 |
| 4.6 | Deltas por campo de la salida JSON | BE-03 | T-37 |
| 4.7 | Razonamiento como salida propia en todos los motores; motor de Anthropic al día | RT-02, ML-04, ML-05 | T-08, T-38 |
| 4.8 | `mcp` según la especificación vigente; `skills` según Agent Skills | — | — |
| 4.9 | Un adaptador de herramienta común para `fetch`, `python_exec`, `inner`, `mcp` y `node_tool` | — | — |

| 4.10 | Lista de herramientas como entrada del grafo | BE-07 | T-63 |

**Cierre:** el grafo de cuatro nodos con herramientas mixtas, skills y MCP ejecuta un bucle completo.

**En Magic Worlds:** tarjetas y escenas; los asistentes de tarjeta, lorebook y novela; el asistente de la app; el trío de chat. En ese orden.

## Fase 5 · Protocolos del borde

| Paso | Qué | Referencia |
|---|---|---|
| 5.1 | Casos de conformidad con el SDK oficial `openai` | Sección 7 de 04 |
| 5.2 | Chat Completions exacto; lo propio en un objeto `magic_llm` en petición y respuesta | Sección 5 de 04 |
| 5.3 | Un modelo del catálogo ejecuta el grafo de cuatro nodos; se retira la ruta directa (D-3) | 3.A y 3.B de 04; RT-20 |
| 5.4 | `/v1/models/{id}`, embeddings y audio con la forma oficial | 3.F a 3.J de 04 |
| 5.5 | `/v1/responses` según Open Responses, con eventos `magic_llm:*` | Sección 6 de 04 |
| 5.6 | Agentes por `id@versión`; repetir una petición devuelve el resultado guardado | RT-10, RT-16 |
| 5.7 | Ejecuciones reanudables e interrupción | BE-12 |
| 5.8 | Cada agente guardado, expuesto como herramienta MCP y con tarjeta A2A | 08, "Protocolos" |
| 5.9 | `magic-worlds-api`, `magic-ui`, `magic-slider` y `portfolio4` al contrato nuevo | Sección 4 de 04 |

**Cierre:** los casos de conformidad pasan con el SDK sin modificar.

## Fase 6 · Nodos custom, biblioteca estándar y catálogo de ejemplos

Detalle en [08](08_primitivas_objetivo.md), secciones "Nodos custom" y "Catálogo de ejemplos".

| Paso | Qué | Pruebas |
|---|---|---|
| 6.1 | `inner` por referencia a un agente guardado, con revisión opcional; `build()` recibe la función que resuelve referencias; detección de ciclos | T-54, T-55 |
| 6.2 | Puertos del nodo custom derivados de las entradas y salidas declaradas del subgrafo; parámetros expuestos | T-56 |
| 6.3 | Esquema de herramienta derivado de las entradas declaradas | T-57 |
| 6.4 | El registro lista los nodos custom junto a las primitivas; `magic-ui` los muestra en la paleta | T-58 |
| 6.5 | Nodo `interrupt` (necesita 5.7) | T-59 |
| 6.6 | `loop` con ejecución en paralelo | T-60 |
| 6.7 | Biblioteca estándar, en este orden: `web_search`, `web_read`, `image_generate`, `image_edit`; `guardrail_llm`, `guardrail_pii`, `judge`; `agent_loop`; `compact_history`; `embed`, `retrieve`; `speech`, `transcribe`; `a2a_call` | Un ejemplo validado por nodo |
| 6.8 | Retirar de `api.magic_llm` las herramientas y rutas integradas que la biblioteca sustituye (navegación, imagen, RAG) | H-1 a H-13 |
| 6.9 | Consolidar los ejemplos en un solo catálogo en formato versión 2; generar o borrar las copias de `docs/example`, `docs/agent-review` y `magic-agents/examples` | T-61 |
| 6.10 | Sustituir en los ejemplos los subgrafos repetidos por referencias a la biblioteca | T-61 |
| 6.11 | Añadir los ejemplos que faltan (lista en 08) | T-61 |
| 6.12 | El catálogo como corpus de regresión: `magic-agents` lo ejecuta con proveedor simulado; cada ejemplo guarda el hash con el que se validó | T-61, T-62 |

**Cierre:** ningún subgrafo copiado entre ejemplos; todos los ejemplos validados contra su hash actual; ninguna herramienta integrada fuera del grafo.

## Fase 7 · Traer las integraciones de los proyectos

| Paso | Qué | Borra del proyecto |
|---|---|---|
| 7.1 | Magic Worlds: comprobar que los 26 grafos, ya migrados por bloques en las fases 2 a 4, cumplen el criterio de [12](12_magic_worlds_prueba_de_integracion.md); consolidarlos en unos 12 | BE-09, BE-10 |
| 7.2 | Turno de chat: lectura de tarjetas como herramienta; lo que cambia por turno, después del historial | BE-24 |
| 7.3 | Eventos del runtime en lugar de `RoleplayJsonStream`, `ThinkingFilter` y el ensamblado de tool calls | BE-02 a BE-04, BE-11 |
| 7.4 | Alcance sustituido por la [implementación y limpieza de MWA-8](README.md#implementación-y-limpieza) | BE-07 |
| 7.5 | Un fallo de metadatos no anula el turno; texto parcial guardado (D-5) | BE-21, FE-02 |
| 7.6 | Timeout por llamada; cliente HTTP compartido; reservas expiradas | BE-20, BE-25, BE-27 |
| 7.7 | Frontend: corte por inactividad, parser tolerante, copias de error | FE-01, FE-05, FE-10 |
| 7.8 | `ColWrite-api` y `callbot` sobre el runtime | Sus núcleos de agente |
| 7.9 | Lo específico de cada proyecto que se repite, como nodo custom guardado | Copias del mismo subgrafo entre grafos |

**Cierre:** las métricas de [10](10_pruebas_y_validaciones.md) llegan a su objetivo; las pruebas de humo pasan.

## Dependencias

```
Fase 0 ─▶ Fase 1 ─▶ Fase 2 ─▶ Fase 3 ─▶ Fase 4 ─┬─▶ Fase 6 ─┐
                             └────────▶ Fase 5 ─┘           ├─▶ Fase 7
                                                └───────────┘
```

- La fase 5 solo necesita la fase 2 y puede ir en paralelo con las fases 3 y 4, salvo 5.5 (necesita los eventos de 3.5).
- Los pasos 7.5 a 7.7 no dependen del runtime.
- Los grafos de Magic Worlds se migran por bloques al cerrar las fases 2, 3 y 4, no al final. El orden está en [12](12_magic_worlds_prueba_de_integracion.md).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un grafo migrado se comporta distinto | Stream comparado antes y después con un proveedor falso; la revisión anterior queda en la base |
| El cambio de motor rompe la suite de hooks y depuración (unas 28.000 líneas de pruebas) | Los fixtures de la base como corpus de regresión; eventos (3.5) después del planificador (3.1) |
| El registro de nodos y el editor se desalinean | El editor no tiene catálogo propio: lee el registro |
| Trabajo sin commit en worktrees | Revisarlos antes de 1.10 |
| Trabajo en curso en el frontend | Había 14 archivos del asistente de novela preparados para commit durante la auditoría; ningún paso los toca |

## Fuera del plan

- Abrir `magic-ui` como producto: cuentas, permisos y capas de seguridad del Estudio. Se retoma cuando el runtime funcione bien.

- El plan de rendimiento de `api.magic_llm` (`docs/performance_optimization_plan.md`).
- El motor de voz de `magic-worlds-api`, no auditado.
- Los pendientes de `docs/profiles_rework` listados en 07.
