# 08 · Primitivas objetivo

Diseño al que apunta el refactor: un catálogo corto de nodos primitivos, normalizado y alineado con los estándares de agentes, y un mecanismo de nodos custom (subgrafos) para todo lo demás. Cualquier agente se arma conectando nodos y ningún proyecto lleva su propia integración.

Los identificadores (`MA-08`, `BE-07`…) remiten a [02_hallazgos.md](02_hallazgos.md).

## Filosofía

1. **Es un runtime de grafos, y todo es un nodo.** El grafo da controles que un bucle de agente no da: orden explícito, ramas, puntos de validación, subgrafos.
2. **Las capacidades se enchufan por conexión.** Herramientas, skills, servidores MCP, memoria y modelo son nodos que se conectan a un puerto del nodo que los usa. No son opciones escondidas dentro de otro nodo.
3. **Un bucle de agente son cuatro nodos.** Entrada, cliente de modelo, ejecución del modelo y salida. Si a la ejecución se le conectan herramientas, skills o MCP, se comporta como un bucle de agente nativo. Sin ellas, es una llamada simple.
4. **El catálogo de primitivas es corto.** Un nodo primitivo existe solo si no se puede construir conectando otros. Búsqueda web, lectura de páginas, generación de imagen o un guardrail no son primitivas: son una llamada HTTP, un servidor MCP o un subgrafo.
5. **Todo lo demás es un nodo custom:** un subgrafo con entradas y salidas declaradas, que se usa como un nodo más o se entrega a un `llm` como herramienta. Es lo que hoy hace `inner`.
6. **Los grafos pueden ser grandes.** Menos primitivas significa diseños más largos. Es aceptable: los diseños los escriben sobre todo agentes de IA, que manejan bien JSON extenso si el catálogo es pequeño y regular.
7. **Agnóstico.** Ningún nodo primitivo está atado a un proveedor, a un proyecto ni a un servicio concreto.
8. **Se consolida, no se acumula.** Los nodos actuales se conservan donde son primitivos; donde dos hacen lo mismo se unifican, sin perder la capacidad.

El modelo de referencia es ComfyUI: cada nodo declara sus entradas con tipo (obligatorias y opcionales) y sus tipos de salida, y admite tipos propios como cadenas ([propiedades de un nodo](https://github.com/comfy-org/docs/blob/main/custom-nodes/backend/server_overview.mdx), [entradas diferidas](https://github.com/comfy-org/docs/blob/main/custom-nodes/backend/lazy_evaluation.mdx)).

## Qué significa normalizar

### 1. Cada nodo se describe a sí mismo

Hoy la definición de un tipo de nodo está repartida en al menos siete sitios de `magic-agents` (lista de tipos, constantes, modelo pydantic, clase, mapa y ramas por tipo en `agt_flow.py`, tabla de handles, validación de hooks), cuatro de `api.magic_llm` (tipos admitidos, campos que quita antes de construir, heurística de salida pública, comprobaciones de `node_tool`) y los tipos del editor en `magic-ui`.

Objetivo: una sola definición por tipo de nodo, en el motor.

```json
{
  "type": "llm",
  "version": 2,
  "category": "model",
  "title": "Ejecución de modelo",
  "inputs": {
    "model":    { "port": "MODEL",    "required": true },
    "messages": { "port": "MESSAGES", "required": false },
    "system":   { "port": "TEXT",     "required": false },
    "tools":    { "port": "TOOL",     "multiple": true },
    "skills":   { "port": "SKILL",    "multiple": true },
    "schema":   { "port": "SCHEMA",   "required": false }
  },
  "outputs": {
    "content":   { "port": "TEXT", "stream": true },
    "json":      { "port": "JSON" },
    "reasoning": { "port": "TEXT", "stream": true },
    "messages":  { "port": "MESSAGES" }
  },
  "config_schema": { "type": "object", "properties": { "temperature": { "type": "number" } } }
}
```

- La API sirve el registro completo de definiciones.
- `magic-ui` dibuja el editor a partir del registro, sin catálogo propio.
- La validación del grafo sale del registro: tipos de puerto, cardinalidad y esquema de configuración.
- El registro lista con el mismo formato los nodos primitivos y los nodos custom. Para el editor y para un agente de IA que diseña grafos, es un solo catálogo.

### 2. Puertos con tipo

Una conexión es válida si los tipos de puerto son compatibles. Tipos base:

| Puerto | Qué transporta | Lo producen hoy |
|---|---|---|
| `TEXT` | Cadena, con o sin streaming | `user_input`, `text`, `parser`, `llm` |
| `JSON` | Valor estructurado | `constant`, `parser`, `llm`, `fetch`, `python_exec` |
| `MESSAGES` | Lista de mensajes de chat | `chat`, `llm` |
| `MODEL` | Cliente de modelo listo para llamar | `client` |
| `TOOL` | Definición de herramienta, ejecutable o de solo esquema | `node_tool`, `fetch`, `python_exec`, `inner`, `mcp` |
| `SKILL` | Catálogo de skills | `skills` |
| `SCHEMA` | JSON Schema | `constant` con valor JSON |
| `CONTEXT` | Fragmentos recuperados para el prompt | `codex`, `memory` |
| `IMAGE`, `AUDIO`, `FILE` | Contenido multimodal | `user_input`, `fetch` |
| `ANY` | Sin restricción | — |

Los nombres de handle siguen una sola convención. Hoy conviven `handle-client-provider`, `handle_user_message`, `handle-tool-<n>` y `handle_generated_content`.

### 3. Un nombre por campo

De los catorce alias de campo, trece no aparecen en ningún grafo ([11](11_refactor_de_los_json.md)). Cada campo queda con un nombre.

### 4. La interfaz fuera de `data`

Posición, nombre visible y estado del editor van en una clave `ui` por nodo, que el motor ignora. Desaparece el filtro previo a `build()`.

### 5. Validación que bloquea, con versión

`schema_version` en el grafo. `build()` rechaza campos desconocidos, aristas a puertos inexistentes, tipos incompatibles y entradas obligatorias sin conectar. Resuelve MA-03.

### 6. Los fallos se propagan

Un nodo que falla entrega el fallo a sus salidas; el grafo no espera al timeout (MA-02). Cada nodo admite una política declarada:

```json
"policy": { "timeout_s": 120, "retry": { "max": 2, "on": ["rate_limit", "timeout"] }, "on_error": "fail" }
```

`on_error` admite `fail`, `skip` o `route`. Los nodos `hook` siguen existiendo para lógica a medida; la política cubre los casos comunes sin escribir Python (MA-09).

### 7. Un solo planificador

`loop`, `conditional`, `inner` y la coordinación funcionan en el ejecutor reactivo y se pueden anidar entre sí. Hoy un `loop` desvía todo el grafo a un ejecutor secuencial que solo maneja el primer loop y no admite coordinación (MA-01).

### 8. El grafo declara sus entradas y salidas

La interfaz de un grafo son sus propios nodos, no una sección aparte:

- **Entradas:** un nodo `user_input` con `data: {"input": "<nombre>", "port": "<TIPO>", "required": …, "default": …}` declara una entrada con nombre y entrega su valor por el puerto `value`. El llamador pasa los valores por nombre. Una entrada de tipo `TOOL` es una lista de herramientas que alimenta el puerto `tools` de un `llm`.
- **Salidas:** un nodo `end` con `data: {"output": "<nombre>"}`. Cada salida declarará si se transmite, si solo se entrega al final o si es interna (MA-06).
- **Modelos:** un nodo `client` con `data: {"ref": "<rol>"}`. La petición trae, por rol, motor, modelo, credenciales, ajustes de generación y presupuestos de `chat` (D-7).

Una función del runtime devuelve la interfaz de cualquier grafo: entradas, salidas y roles. La leen el editor, la API y los nodos custom.

Las aristas usan nombres de puerto cortos (`model`, `messages`, `tools`, `content`), sin el prefijo `handle`. Un `llm` tiene un solo puerto `tools` que admite varias conexiones.

## El bucle de agente de cuatro nodos

```
user_input ──▶┐
client ──────▶│ llm │──▶ end
              ▲  ▲  ▲
   herramientas  skills  mcp   (nodos, conectados a sus puertos)
```

Lo que se conecta al nodo `llm`, siempre como nodo:

| Puerto | Nodos que lo alimentan | Estándar que sigue |
|---|---|---|
| `model` | `client` | — |
| `messages` | `chat` | Mensajes de chat |
| `tools` | `node_tool` (la ejecuta el cliente), `fetch` (HTTP), `python_exec` (código), `inner` (nodo custom como herramienta), `mcp` | Function calling; MCP |
| `skills` | `skills` | Agent Skills (`SKILL.md`) |
| `context` | `codex`, `memory` | — |
| `schema` | `constant` con un JSON Schema | Salida estructurada con JSON Schema |

El bucle ya existe: con herramientas ejecutables conectadas, `NodeLLM` delega en `AsyncAgentLoop` de `magic-llm`. Seis agentes de la base lo usan y los fixtures de `magic-ui/docs/agent-review/tooling` lo prueban con Python, `inner` y MCP a la vez.

El presupuesto ya es declarativo: `agent_config` en el `llm` fija iteraciones (150 por defecto), tiempo total, tiempo por herramienta (30 s), herramientas en paralelo (8), tamaño de salida de herramienta y deduplicación.

Lo que falta para que sea un bucle nativo completo:

| Falta | Hallazgo |
|---|---|
| Mezclar en un mismo `llm` herramientas ejecutables y de solo esquema | MA-10 |
| Presupuesto de tokens en `agent_config`, junto a los de pasos y tiempo que ya existen | — |
| Mensajes `role: tool` aceptados de punta a punta, para continuar tras una herramienta del cliente | BE-07 |
| Salida estructurada con el mecanismo nativo del proveedor, validada y con reintento | MA-08, ML-06 |
| Razonamiento como salida propia, en todos los motores | RT-02, ML-04, ML-05 |
| Aprobación de una herramienta antes de ejecutarla (necesita `interrupt`) | — |
| Más de un servidor por nodo `mcp`, o dejar de aceptar una lista en el modelo | — |
| Reintento que no repite texto ya emitido | LL-08 |
| MCP según la revisión vigente de la especificación (sin estado, sobre HTTP) | — |
| Skills según el formato Agent Skills | — |

`NodeLLM` tiene hoy ocho ramas internas (MA-07). Se reorganiza por dentro en dos caminos, llamada simple y bucle, sin cambiar el nodo que ve el autor.

## Catálogo de primitivas

Un nodo es primitivo si no se puede construir conectando otros. Con ese criterio, los nodos actuales se quedan y solo se añade uno.

| Grupo | Nodo | Papel | Qué se normaliza |
|---|---|---|---|
| Entrada y salida | `user_input` | Entradas del grafo | Entradas declaradas y tipadas |
| | `end` | Salida del grafo | Entrega sus entradas; visibilidad declarada |
| | `send_message` | Mensaje al usuario a mitad de ejecución | Visibilidad declarada |
| | `void` | Sumidero | Sin cambios |
| Valores | `text`, `constant` | Valores fijos | `constant` admite JSON, y así alimenta el puerto `schema` |
| | `parser` | Plantillas Jinja | Un solo entorno con los mismos filtros en todo el runtime (MA-12) |
| Modelo | `client` | Cliente de modelo | Referencia a un rol; la petición trae motor, modelo, ajustes y credenciales por rol (D-7) |
| | `chat` | Historial y contexto | Única capa de recorte; nunca descarta el turno actual (ML-01) |
| | `llm` | Llamada al modelo y bucle de agente | Ver la sección anterior |
| Control | `conditional` | Rutas, por expresión o por juicio de un modelo | Mismos filtros que `parser` |
| | `loop` | Iteración sobre una lista | Anidable; varios por grafo; opción de ejecutar en paralelo; sin el tope oculto de 100 (MA-05) |
| | `hook` | Lógica a medida sobre nodos y aristas: observar, reintentar, redirigir, cortar | Sus tres mecanismos documentados por separado |
| | `interrupt` (nuevo) | Pausa la ejecución hasta recibir un valor de fuera | Necesita ejecuciones reanudables |
| Capacidades | `fetch` | HTTP, como nodo o como herramienta | Mismo adaptador de herramienta que el resto |
| | `python_exec` | Código, como nodo o como herramienta | Sus tres modos en una sola definición |
| | `mcp` | Herramientas de un servidor MCP | Especificación vigente; `server.instructions` |
| | `node_tool` | Herramienta que ejecuta el cliente | Nombre coherente entre tipo, clase y enumerado |
| | `skills` | Skills | Formato Agent Skills; su lógica sale de la clase base `Node` |
| Contexto | `codex` | Contexto por palabras clave | Puerto `CONTEXT` |
| | `memory` | Memoria a largo plazo | Almacén declarado en el JSON, no inyectado por Python |
| Composición | `inner` | Instancia un nodo custom | Ver la sección siguiente |

`interrupt` es el único nodo nuevo: pausar y reanudar no se puede componer con los demás. Cubre la aprobación humana y cualquier espera de un dato externo.

### Lo que no entra como primitiva

Cada fila es algo que la versión anterior de este documento proponía como nodo nuevo. Todas se construyen con lo que hay.

| Capacidad | Cómo se construye | Ya existe en los ejemplos de `magic-ui` |
|---|---|---|
| Búsqueda web | `fetch` a un buscador, o `mcp` | Sí: Tavily aparece copiado en 5 ejemplos, Serper en 3, Exa en 2 |
| Lectura de una página | `fetch` a un lector | Sí: Jina Reader, copiado en 4 ejemplos |
| Generación y edición de imagen | `fetch` a un proveedor | Sí: `image-generation-tool` |
| Voz a texto y texto a voz | `fetch` a un proveedor | No |
| Embeddings y recuperación vectorial | `fetch` al proveedor y al almacén, o `memory` | Parcial: `search-rerank-answer` |
| Guardrail | Subgrafo: `llm` o `python_exec` que juzga, más `conditional` | Sí: `llm-judge-guardrail`, `pii-redaction` |
| Salida estructurada | `constant` con el esquema, conectado al puerto `schema` del `llm` | Parcial: `structured-json-routing` |
| Paralelizar sobre una lista | `loop` con la opción de paralelo | No |
| Subagente | `inner` en modo herramienta, con un bucle de cuatro nodos dentro | Sí: `sub-flow-as-tool`, fixture 11 de `tooling` |
| Handoff | `conditional` que elige entre varios `inner` | Sí: `classify-and-route`, `support-desk` |
| Compactación de historial | Subgrafo entre `chat` y `llm` que resume al pasar un umbral | No |
| Agente remoto por A2A | `fetch` (A2A es HTTP con JSON-RPC) | No |
| Estado compartido | Entradas declaradas, cables y el estado que ya pasa de padre a hijo | — |

## Nodos custom

Un nodo custom es un grafo con interfaz declarada. Se usa de dos formas, con la misma definición:

- **Como nodo:** consolida un proceso. Recibe valores por sus puertos y entrega resultados.
- **Como herramienta:** su salida `tool` se conecta a un `llm`, que decide cuándo invocarlo.

Es el equivalente a los subgrafos de ComfyUI. `inner` ya hace ambas cosas; la tabla dice qué le falta.

| Aspecto | Hoy (`inner`) | Objetivo |
|---|---|---|
| Dónde vive el subgrafo | Solo incrustado en el nodo, bajo cuatro nombres de campo (`magic_flow`, `flow`, `graph`, `subgraph`) | Incrustado en `flow`, o por referencia a un agente guardado: `ref: "agt-…"`, con revisión opcional |
| Reutilización | Copiar y pegar el subgrafo en cada grafo | Una definición guardada, referenciada desde cualquier grafo |
| Entradas | Una sola (`handle_user_message`), más extras y el mapeo de estado del padre | Un puerto por cada entrada declarada del subgrafo, con su tipo |
| Salidas | Contenido y extras | Un puerto por cada salida declarada |
| Parámetros | No hay: se edita el subgrafo | El subgrafo marca qué valores expone; aparecen como configuración del nodo |
| Esquema de herramienta | Escrito a mano en `tool_parameters` | Derivado de las entradas declaradas; nombre y descripción vienen de la definición |
| En el catálogo | No aparece | El registro lo lista junto a las primitivas, con el mismo formato |
| Ejecución | Grafo hijo nuevo por invocación; el uso se suma al padre; el contenido del hijo es interno salvo que se declare público | Igual. Ya funciona y está probado (fixtures 02, 10 y 11 de `tooling`) |
| Anidamiento | Permitido | Permitido, con detección de ciclos entre referencias al construir |

**Un agente guardado y un nodo custom son lo mismo.** Cualquier grafo con entradas y salidas declaradas se puede ejecutar por la API, instanciar dentro de otro grafo o entregar como herramienta.

**Resolución de referencias.** `magic-agents` no conoce la base de datos: `build()` recibe una función que, dado un identificador, devuelve el grafo. `api.magic_llm` la implementa contra `tb_agent_flow`. Un consumidor que importa la librería puede resolver desde archivos.

Definición de un nodo custom, tal como la sirve el registro:

```json
{
  "type": "custom",
  "ref": "agt-…",
  "title": "Búsqueda web",
  "description": "Busca en la web y devuelve resultados con título, URL y extracto.",
  "inputs":  { "query": { "port": "TEXT", "required": true }, "max_results": { "port": "JSON", "default": 5 } },
  "outputs": { "results": { "port": "JSON" }, "tool": { "port": "TOOL" } },
  "params":  { "provider_key": { "port": "TEXT", "default": "{{env.TAVILY_API_KEY}}" } }
}
```

### Biblioteca estándar de nodos custom

Nodos custom que se entregan con el runtime, como archivos JSON versionados en el repositorio y cargados en la base. Sustituyen a las copias del mismo subgrafo repartidas por los ejemplos y a las herramientas integradas de `api.magic_llm`.

| Nodo custom | Hecho con | Sustituye |
|---|---|---|
| `web_search` | `fetch` | Navegación integrada de `api.magic_llm`; las copias de Tavily, Serper y Exa de los ejemplos |
| `web_read` | `fetch` | Las copias de Jina Reader |
| `image_generate`, `image_edit` | `fetch` | Herramientas de imagen de `api.magic_llm` |
| `speech`, `transcribe` | `fetch` | Rutas de audio |
| `embed`, `retrieve` | `fetch` | RAG de `api.magic_llm`; embeddings fijos en el código (RT-01) |
| `guardrail_llm`, `guardrail_pii` | `llm`, `python_exec`, `conditional` | Moderación de `magic-worlds-api` |
| `judge` | `llm` con esquema | Los jueces repetidos en los ejemplos de selección y verificación |
| `compact_history` | `llm`, `conditional` | Compactación de `ColWrite-api` |
| `agent_loop` | `client`, `llm` | El bucle de cuatro nodos listo para usar como subagente |
| `a2a_call` | `fetch` | — |

La biblioteca es un punto de partida, no un catálogo cerrado: un nodo custom de un proyecto se crea igual.

## Catálogo de ejemplos

`magic-ui` ya tiene el corpus. Hoy está repartido y no cubre lo que este diseño añade.

| Conjunto | Dónde | Grafos | Estado |
|---|---|---|---|
| Catálogo de la documentación | `src/App/Docs/catalog` (fuente en TypeScript, JSON generado) | 90 | 90 de 90 con proveedor y HTTP simulados, el 4-oct, contra `magic_agents` 0.0.49; no se ha repetido desde entonces |
| Patrones de agente | `docs/example` | 15 | 12 son copia generada del catálogo; `browing.json`, `arz.json` y `browsing_loop_v2.json` son anteriores |
| Demos por nodo | `docs/agent-review/demos` | 31 | Uno por tipo de nodo y modo |
| Herramientas y límites del bucle | `docs/agent-review/tooling` | 11 | 11 de 11 con proveedor real (26-sep) |
| Loops, `inner` y condicionales anidados | `docs/agent-review/complex-demos` | 12 | — |
| Juicio por modelo en `conditional` | `docs/agent-review/jev-demos` | 5 | — |
| Ejemplos de la librería | `magic-agents/examples` | 36 | No pasan su propia validación (auditoría del 21-nov de `magic-ui`) |

El catálogo de 90 usa `inner` en 33 grafos y `hook` en 43: el patrón de subgrafo ya es la forma normal de componer. Solo 2 lo usan como herramienta, 2 usan `mcp`, 2 `skills`, 2 `memory` y 1 `node_tool`.

**Consolidar:**

1. Un solo catálogo, con tres niveles: un ejemplo por primitiva y modo, patrones de agente, y la biblioteca estándar con un ejemplo de uso de cada nodo custom.
2. Una sola fuente. Los JSON de `docs/example`, los demos de `agent-review` y los ejemplos de `magic-agents` se generan del catálogo o se borran.
3. Los subgrafos repetidos (búsqueda, lectura, juez) se sustituyen por referencias a la biblioteca estándar.
4. Todos en formato versión 2, con entradas y salidas declaradas.
5. Cada ejemplo guarda el hash del grafo con el que se validó. Si el grafo cambia, pasa a "sin verificar".
6. El catálogo es también el corpus de regresión del runtime: `magic-agents` lo ejecuta con proveedor simulado en su suite.

**Ejemplos que faltan:**

| Ejemplo | Qué demuestra |
|---|---|
| Bucle de cuatro nodos mínimo, y el mismo con cada tipo de herramienta | La base de todo agente |
| Herramientas del runtime y del cliente en el mismo `llm` | Mezcla que hoy se rechaza |
| Nodo custom por referencia, como nodo y como herramienta | Reutilización sin copiar |
| Nodo custom con parámetros expuestos | Configuración sin editar el subgrafo |
| `loop` en paralelo y `loop` dentro de `loop` en el mismo grafo | Planificador único |
| `interrupt`: aprobación antes de una herramienta | Pausa y reanudación |
| Salida estructurada con esquema y reintento | Puerto `schema` |
| Razonamiento como salida aparte | Salida `reasoning` |
| Política de reintento sin `hook` | `policy` |
| Compactación de historial | `compact_history` |
| Subagentes: un `llm` que reparte trabajo a varios `agent_loop` | Orquestador con nodos custom |
| Handoff entre agentes | Enrutado a nodos custom |
| Skills desde una carpeta `SKILL.md` | Formato Agent Skills |
| Voz, embeddings y recuperación | Biblioteca estándar |
| Un agente llamado por MCP y por A2A desde fuera | Protocolos del borde |

## Lo que hoy se integra a mano y pasa a ser del runtime

| Proyecto | Código propio | Primitiva |
|---|---|---|
| `magic-worlds-api` | Parchear prompts, esquemas y herramientas en el grafo | Entradas declaradas |
| `magic-worlds-api` | Sustituir `client_binding` por un cliente | `client` con referencia |
| `magic-worlds-api` | Parsear JSON parcial para mostrar texto mientras llega | Salida `json` del `llm` con deltas por campo |
| `magic-worlds-api` | Quitar `<think>` del texto | Salida `reasoning` |
| `magic-worlds-api` | Ocultar la salida de nodos internos | Visibilidad de salida |
| `magic-worlds-api` | Validar y reparar JSON de tarjetas | Puerto `schema` del `llm` |
| `magic-worlds-api` | Bucle del asistente de la app observado el 11 de diciembre | [Contrato propuesto para el asistente](README.md#grafo-y-permisos) |
| `magic-worlds-api` | Lorebook por palabras clave | `codex` |
| `magic-worlds-api` | Moderación de voz | Nodo custom `guardrail_llm` |
| `magic-worlds-api` | Lease, heartbeat y recuperación | Ejecuciones reanudables |
| `ColWrite-api` | `src/agent_engines`, enrutador y compactación | `llm` con herramientas; nodo custom `compact_history` |
| `callbot` | Bucle de herramientas propio | `llm` con herramientas |
| `api.magic_llm` | Ruta de modelo directo con herramientas forzadas | El grafo de cuatro nodos |
| `api.magic_llm` | Navegación, imagen y RAG como rutas y herramientas integradas | Nodos custom de la biblioteca estándar |

## Protocolos

| Protocolo | Dónde entra |
|---|---|
| OpenAI Chat Completions | Borde HTTP, exacto, con lo propio en un objeto `magic_llm` ([04](04_conformidad_openai.md)) |
| OpenAI Responses y Open Responses | Borde HTTP; los eventos de nodo como `magic_llm:*` |
| MCP, como cliente | Nodo `mcp` |
| MCP, como servidor | Cada agente guardado se expone como herramienta MCP |
| A2A | Nodo custom `a2a_call`; tarjeta de agente para los agentes guardados |
| Agent Skills | Nodo `skills` |
| AG-UI o AI SDK | Adaptador del stream de eventos para interfaces |
| OpenTelemetry GenAI | Spans por grafo, por nodo `llm` y por herramienta |

## Eventos

El motor emite eventos tipados y se serializan una vez, en el borde (RT-04).

| Evento | Significado |
|---|---|
| `run.started`, `run.completed`, `run.failed`, `run.interrupted` | Ciclo de vida |
| `node.started`, `node.completed`, `node.failed` | Por nodo, con tiempos |
| `output.text.delta`, `output.json.delta` | Contenido de las salidas que se transmiten |
| `reasoning.delta` | Razonamiento |
| `tool.call`, `tool.result` | Herramientas que ejecuta el runtime |
| `tool.request` | Herramienta que debe ejecutar el cliente |
| `interrupt.request` | Pausa a la espera de un valor |
| `usage` | Uso reportado por el proveedor |

Los tiempos de nodo viajan en `node.completed`, no en chunks de contenido vacíos (MA-19).

## Ejemplo: agente con herramientas como nodos

```json
{
  "schema_version": 2,
  "inputs":  { "question": { "port": "TEXT", "required": true } },
  "outputs": { "answer": { "from": "run.content", "visibility": "stream" } },
  "nodes": [
    { "id": "in",     "type": "user_input" },
    { "id": "model",  "type": "client",    "data": { "ref": "primary" } },
    { "id": "search", "type": "inner",     "data": { "ref": "agt-…", "tool_mode": true } },
    { "id": "docs",   "type": "mcp",       "data": { "servers": [{ "url": "https://…/mcp" }] } },
    { "id": "save",   "type": "node_tool", "data": { "tool": { "name": "save_note", "parameters": { "type": "object" } } } },
    { "id": "howto",  "type": "skills",    "data": { "source": "skills/" } },
    { "id": "run",    "type": "llm",       "data": { "agent_config": { "max_iterations": 8 } } },
    { "id": "out",    "type": "end" }
  ],
  "edges": [
    { "source": "in",     "sourceHandle": "text",    "target": "run", "targetHandle": "user_message" },
    { "source": "model",  "sourceHandle": "model",   "target": "run", "targetHandle": "model" },
    { "source": "search", "sourceHandle": "tool",    "target": "run", "targetHandle": "tools" },
    { "source": "docs",   "sourceHandle": "tools",   "target": "run", "targetHandle": "tools" },
    { "source": "save",   "sourceHandle": "tool",    "target": "run", "targetHandle": "tools" },
    { "source": "howto",  "sourceHandle": "skills",  "target": "run", "targetHandle": "skills" },
    { "source": "run",    "sourceHandle": "content", "target": "out", "targetHandle": "in" }
  ]
}
```

Cuatro nodos forman el bucle (`in`, `model`, `run`, `out`); el resto son capacidades enchufadas. `search` es un nodo custom por referencia (la búsqueda web de la biblioteca estándar) usado como herramienta. `search` y `docs` las ejecuta el runtime; `save` vuelve al cliente como tool call. Los nombres exactos de campos y handles se fijan al implementar.

## Reparto de responsabilidades

| Tema | Runtime | Proyecto |
|---|---|---|
| Modelo | Resuelve la referencia a un cliente | Decide qué modelo usa cada rol |
| Prompt | Renderiza plantillas con las entradas | Escribe el contenido y arma el contexto con sus datos |
| Herramientas | Ejecuta el bucle y valida argumentos | Implementa las suyas, expuestas por MCP o ejecutadas como herramienta del cliente |
| Salida | Valida contra el esquema y reintenta | Valida reglas propias de su dominio |
| Persistencia | Guarda la ejecución para reanudar o repetir | Guarda sus propios datos |
