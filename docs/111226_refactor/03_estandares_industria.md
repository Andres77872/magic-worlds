# 03 · Estándares de la industria

Qué hace el resto del sector en diciembre de 2026 y qué conviene adoptar. Cada afirmación lleva su fuente. Lo marcado "sin verificar" no se pudo confirmar en una página viva.

## Conclusión

No existe un servidor genérico de "agente = documento JSON" en Python sin dependencia de un proveedor. Mantener el runtime propio es defendible. Lo que conviene es alinear sus primitivas, su API y sus protocolos con los estándares, no reemplazarlo.

## 1. Formatos declarativos de agentes

| Producto | ¿Agente como datos? | Notas | Fuente |
|---|---|---|---|
| OpenAI Agent Builder | Cerrado el 30-nov-2026 | Exportaba código del Agents SDK, no un grafo | https://developers.openai.com/api/docs/guides/agent-builder/migrate-from-agent-builder |
| OpenAI Agents SDK | No, código | Agentes, handoffs, guardrails, sesiones, tracing, MCP, humano en el bucle | https://openai.github.io/openai-agents-python/ |
| Google ADK Agent Config | Un agente en YAML | `sub_agents` por `config_path`; se sirve con `adk api_server` | https://adk.dev/agents/config/ |
| Microsoft Agent Framework | Sí, flujo completo en YAML | 1.0 el 23-jul-2026; condiciones, bucles, herramientas MCP y HTTP, checkpoint | https://learn.microsoft.com/agent-framework/workflows/declarative |
| Oracle Agent Spec | Sí, JSON o YAML | Único formato explícitamente entre frameworks; WayFlow es su runtime | https://github.com/oracle/agent-spec |
| LangGraph | No, código | Sin formato JSON oficial | https://docs.langchain.com/oss/python/langgraph/persistence |
| Pydantic AI Agent Specs | Un agente en YAML o JSON | No expresa grafos multiagente | https://pydantic.dev/docs/ai/core-concepts/agent-spec/ |
| CrewAI | Agentes y tareas en YAML | Los flujos son código | https://docs.crewai.com/concepts/flows |

## 2. Superficie de API

- **OpenAI recomienda Responses para proyectos nuevos.** Chat Completions sigue soportado. Assistants se retiró el 26-ago-2026. https://developers.openai.com/api/docs/guides/migrate-to-responses
- **Responses ofrece** ítems de salida tipados, eventos SSE semánticos, herramientas integradas, conversaciones, `previous_response_id` y salida estructurada con `text.format`.
- **Modo en segundo plano.** Sondeo, cancelación y reanudación de un stream con `starting_after=sequence_number`. https://developers.openai.com/api/docs/guides/background
- **Open Responses** es una especificación neutral derivada de Responses, con pruebas de conformidad. Las extensiones llevan prefijo, por ejemplo `acme:event`. https://openresponses.org/specification
- **Anthropic Messages.** Razones de parada: `end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, `pause_turn`, `refusal`, `model_context_window_exceeded`. https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons

**Qué significa hoy "compatible con OpenAI":** mantener `/v1/chat/completions` exacto para clientes existentes, añadir `/v1/responses` conforme a Open Responses, y emitir los eventos de grafo como extensiones con prefijo. El detalle está en [04_conformidad_openai.md](04_conformidad_openai.md).

## 3. Protocolos de interoperabilidad

- **MCP, revisión 2026-07-28.** Sin estado: sin handshake `initialize` ni `Mcp-Session-Id`. Las tareas son una extensión con sondeo `tasks/get`. Roots, Sampling y Logging están deprecados. `traceparent` viaja en `_meta`. https://modelcontextprotocol.io/specification/2026-07-28/changelog
- **A2A v1.0** (congelado el 12-mar-2026). Tarjeta de agente en `/.well-known/agent-card.json`; tareas con nueve estados. Solo útil si agentes externos van a llamar a los tuyos. https://aaif.io/blog/a2a-v1-0-a-builder-s-guide-part-1-discovery-tasks-and-clients
- **AG-UI.** Eventos de ciclo de vida, mensajes, tool calls y razonamiento hacia una interfaz. https://docs.ag-ui.com/concepts/events
- **Vercel AI SDK UI message stream.** Partes SSE para texto, razonamiento, `tool-input-*`, `tool-output-available` y `data-*`. https://ai-sdk.dev/docs/ai-sdk-ui/stream-protocol

**Qué adoptar:** un cliente MCP sobre Streamable HTTP y un adaptador de interfaz (AI SDK o AG-UI) delante del SSE. A2A no hace falta.

## 4. Patrones agénticos estándar

- **Taxonomía de Anthropic.** LLM aumentado, encadenado de prompts, enrutado, paralelización, orquestador-trabajadores, evaluador-optimizador y agentes autónomos. https://www.anthropic.com/engineering/building-effective-agents
- **Humano en el bucle.** Forma común: la ejecución termina "interrumpida" con peticiones pendientes por id, y el cliente reanuda aportando respuestas. Aparece en LangGraph (`interrupt` y `Command(resume)`), AG-UI, AI SDK (`tool-approval-request`), A2A (`input-required`) y MCP.
- **Ejecución durable.** Temporal, DBOS, Prefect y Restate tienen integraciones con los SDK de agentes. https://pydantic.dev/docs/ai/capabilities/durable_execution/overview/
- **Memoria.** Checkpoint de hilo para el corto plazo y un almacén entre hilos para el largo plazo.
- **Compactación.** Ya es del lado del servidor en OpenAI y Anthropic. https://platform.claude.com/docs/en/build-with-claude/compaction.md
- **Skills.** Formato Agent Skills: carpeta con `SKILL.md`; nombre y descripción cargan al inicio y el cuerpo al activarse. https://agentskills.io/specification.md

## 5. Abstracción de proveedores en Python

- **LiteLLM.** Normaliza a formato Chat Completions. Hay bugs reportados de razonamiento perdido y recuentos de caché a cero al traducir entre formatos. El 24-mar-2026 las versiones 1.82.7 y 1.82.8 de PyPI incluyeron un ladrón de credenciales: fijar versiones exactas. https://docs.litellm.ai/blog/security-update-march-2026
- **any-llm** (Mozilla.ai). `completion()`, `responses()` con forma de Responses, y `messages()` con formato Anthropic sobre todos los proveedores. https://docs.mozilla.ai/api-reference/responses
- **Pydantic AI.** Proveedores nativos, pero es un framework, no una capa fina.
- **Cuándo se justifica una capa propia:** para conservar intactas las funciones nativas del proveedor (firmas de razonamiento, puntos de caché, bloques de compactación, herramientas alojadas).

## 6. Contexto, caché y memoria

- **Anthropic.** El prefijo cacheado va herramientas → system → mensajes. Hasta 4 puntos de corte. Las lecturas cuestan 0,1× en la mayoría de modelos. Cambiar herramientas invalida todo. https://platform.claude.com/docs/en/build-with-claude/prompt-caching.md
- **OpenAI.** Coincidencia de prefijo exacto, mínimo 1.024 tokens; `prompt_cache_key` dirige las peticiones a la misma caché. https://developers.openai.com/api/docs/guides/prompt-caching.md
- **Gemini.** Caché implícita por defecto desde 2.5; mantener idéntico el orden de herramientas y claves JSON. https://aistudio.google.com/docs/caching
- **Lorebooks (enfoque de SillyTavern).** Activación por palabras clave sobre una profundidad de escaneo; presupuesto como porcentaje del contexto o tokens; aviso al desbordar. https://docs.sillytavern.app/usage/worldinfo.md

**Regla de orden del prompt:** prefijo estable (system y tarjeta) primero; lo que cambia por turno (lorebook activado, memorias recuperadas) después del prefijo cacheado.

## 7. Salida estructurada

- **OpenAI `json_schema` estricto.** `additionalProperties: false`, todos los campos requeridos, opcionales como anulables. Revisar el campo `refusal`. https://developers.openai.com/api/docs/guides/structured-outputs.md
- **Anthropic.** `output_config.format` estable; herramientas con `strict: true`. No soporta esquemas recursivos, `oneOf` ni límites de longitud. https://platform.claude.com/docs/en/build-with-claude/structured-outputs.md
- **Validar siempre en el servidor** y permitir un reintento acotado al fallar, separado de los reintentos de transporte. https://python.useinstructor.com/concepts/reask_validation

## 8. Pasarela: reintentos, cortes y cuotas

- **Reintentar en una sola capa**, con backoff exponencial acotado, jitter y presupuesto de reintentos. https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter
- **Streams (modelo de LiteLLM).** Uno que se rompe antes del primer token se reintenta; uno que se rompe después de emitir contenido falla. https://docs.litellm.ai/docs/router/learn/reliability
- **Desconexión del cliente.** Abortar la conexión solo detiene el cobro en proveedores que lo soportan. https://openrouter.ai/docs/api/reference/streaming.md
- **Streaming reanudable.** Numerar cada evento y reanudar desde un cursor, con buffer en servidor. https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-resume-streams.md

## 9. Tokens y facturación

- **Antes de la petición,** los endpoints de recuento del proveedor son estimaciones.
- **Después,** facturar con el uso reportado. Anthropic: entrada total = `cache_read` + `cache_creation` + `input_tokens`. https://openrouter.ai/docs/guides/administration/usage-accounting
- **Reservar y liquidar.** Reservar una estimación, liquidar con el uso real y liberar la diferencia. Solo encontrado en fuentes secundarias. https://www.infoworld.com/article/4254088/when-ai-pricing-moves-to-credits-billing-becomes-a-control-system.html

## 10. Observabilidad

- **Convenciones GenAI de OpenTelemetry** (estado "Development"; fijar versión). Spans `invoke_workflow`, `invoke_agent`, `execute_tool`. Atributos `gen_ai.usage.*`, incluidos tokens de caché y de razonamiento. https://raw.githubusercontent.com/open-telemetry/semantic-conventions-genai/main/docs/gen-ai/gen-ai-agent-spans.md
- **Langfuse** recibe OTLP en `/api/public/otel`. https://langfuse.com/integrations/native/opentelemetry

**Qué emitir:** `invoke_workflow` por ejecución de grafo, `invoke_agent` por nodo LLM, un span de chat por llamada al modelo y `execute_tool` por herramienta o llamada MCP.

## Primitivas que los estándares dan por supuestas

Síntesis propia a partir de las secciones 1 y 4. Es el suelo que debe cubrir el catálogo de nodos, no su techo: cada punto se resuelve como uno o varios nodos en [08_primitivas_objetivo.md](08_primitivas_objetivo.md).

1. **Agente:** referencia a modelo, instrucciones, herramientas, esquema de salida, reintentos.
2. **Herramienta:** función (ejecutada por el cliente o el servidor), MCP o alojada por el proveedor; agente como herramienta y handoff.
3. **Grafo:** aristas condicionales, fan-out y fan-in, bucle con condición de salida, subgrafo.
4. **Estado compartido tipado** con reductores.
5. **Guardrail:** validar y reintentar sobre esquema o política.
6. **Interrupción y reanudación** con peticiones pendientes por id.
7. **Checkpoint por paso,** por hilo, más un almacén de memoria a largo plazo.
8. **Política de contexto:** ventana de mensajes más compactación.
9. **Skills:** `SKILL.md`, cargadas bajo demanda.
10. **Stream de eventos:** ítems y deltas al estilo Responses, mapeables a AI SDK o AG-UI, y spans GenAI de OpenTelemetry.
