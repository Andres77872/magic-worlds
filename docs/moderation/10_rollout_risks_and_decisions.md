# Entrega y aceptación de la moderación

**Plan pendiente de implementación** · [Decisiones finales](README.md) · [Hoja de ruta](../ROADMAP.md#main-assistant-improvement-and-native-moderation)

## Alcance

Implementar en `magic-worlds-api` el protocolo, los adaptadores, la persistencia y las comprobaciones antes de cada transferencia. En `magic-worlds` limitar el trabajo a los editores de perfiles LLM e imagen, Administración → Moderación, el cierre neutro y los avisos de procesamiento afectados. Reutilizar autenticación, permisos, contratos de transporte, trabajos, facturación y controles de seguridad existentes.

Mantener intactos `api.magic_llm`, los grafos, los precios y los flujos de reportes y asistencia en crisis. Se excluyen un servicio adicional, un editor de políticas, la selección automática de motor y las sanciones.

## Evidencia local y preparación

**Listo para iniciar por fases.** Empezar por el contrato de los adaptadores y la persistencia. Antes de activar cada servicio, demostrar el rechazo sin despacho posterior, el coste neto cero y la continuidad del usuario. El código revisado todavía permite cobrar la transcripción antes de resolver el turno de voz.

**Corte del 18 de diciembre de 2026.** Se revisaron las copias de trabajo locales de `magic-worlds` (base `8c3298d457c4`) y `magic-worlds-api` (base `7ac8f9d99395`), con cambios sin confirmar. El contraste cubre código, contratos, documentación de proveedores y pruebas con dobles. Se desconoce la configuración efectiva de producción. No se hicieron inferencias reales ni se midieron latencia, precisión o coste de los moderadores.

| Comprobación | Evidencia actual | Consecuencia para el plan |
|---|---|---|
| Control de voz | En [`ModerationGate`](/home/andres/PycharmProjects/magic-worlds-api/src/services/speech/moderation.py:435) el modo obligatorio detiene una unidad sin clasificar y el opcional puede dejarla pasar. Las [pruebas de ambos modos](/home/andres/PycharmProjects/magic-worlds-api/tests/services/test_moderation_gate.py:260) conservan los rechazos explícitos. | Distinguir un apagado autorizado de un fallo técnico. |
| Despacho de texto | [`complete_execution`](/home/andres/PycharmProjects/magic-worlds-api/src/services/llm_execution_transport.py:595) y [`stream_execution`](/home/andres/PycharmProjects/magic-worlds-api/src/services/llm_execution_transport.py:636) tienen un paso `on_dispatch` opcional. | Verificar la carga definitiva y su autorización en las dos rutas. |
| Perfiles y administración | En [`ProfileConfig`](/home/andres/PycharmProjects/magic-worlds-api/src/models/llm_profiles.py:39) y [`ImageProfileFields`](/home/andres/PycharmProjects/magic-worlds-api/src/models/image_profiles.py:22) falta el ajuste previsto. [La vista actual](../../src/features/admin/voices/components/metrics/ModerationMetricsView.tsx:12) consume [agregados de voz](/home/andres/PycharmProjects/magic-worlds-api/src/routes/admin_voice_metrics.py:200). | Probar migración, edición y registros individuales nuevos. Los agregados no permiten reconstruir el historial. |

### Un crédito de transcripción pese al rechazo de síntesis

En dos llamadas independientes con audio sintético de 1 000 ms y la misma frase de respuesta, se usó [`VoiceCallEngine.accept_segment`](/home/andres/PycharmProjects/magic-worlds-api/src/services/voice_orchestration/engine.py:2116) con servicios simulados y saldo en memoria. Solo cambió el veredicto del control previo a síntesis. En ambos casos el segmento quedó en `accepted`.

| Caso | Transcripción | Frases enviadas a síntesis | Audio de respuesta | Créditos de prueba |
|---|---:|---:|---:|---:|
| Permitido | 1 000 ms | 1 | 1 384 ms | 1 |
| Denegado por el control anterior | 1 000 ms | 0 | 0 ms | 1 |

[`_intake_segment`](/home/andres/PycharmProjects/magic-worlds-api/src/services/voice_orchestration/engine.py:2435) registra la transcripción antes de conocer la decisión de síntesis. [`next_charge`](/home/andres/PycharmProjects/magic-worlds-api/src/services/billing/audio.py:87) redondea hacia arriba los milisegundos acumulados en [bloques de 10 000 ms](/home/andres/PycharmProjects/magic-worlds-api/src/services/billing/policy.py:15) y resta los créditos confirmados. Al inicio, 1 000 ms ya consumen un crédito. En el caso denegado solo quedó ese registro. La corrección deberá dejar **cero créditos y cero cuota consumida** por el intento sin alterar turnos anteriores. Esta reproducción no acredita cargos en cuentas reales.

<details>
<summary>Pruebas de referencia y reproducción local</summary>

- **API.** Pasaron 249 pruebas de moderación de voz, llamadas, transporte, liquidación y percentiles.
- **Interfaz.** Pasaron 122 pruebas de métricas, contratos, narración y conexiones de chat y voz. La respuesta 503 de [la prueba de indisponibilidad](../../src/infrastructure/api/__tests__/adminVoiceMetricsApi.test.ts:64) es simulada.
- **Reproducción adicional.** En dos instancias nuevas de [`_engine`](/home/andres/PycharmProjects/magic-worlds-api/tests/voice/test_voice_call_billing.py:50), configurar `FakeGroqSttClient` con `fake_stt_transcript(duration_ms=1000)`, `FakeTurnScopedSpeechCall` y la misma `SENTENCE` del [caso de bloqueo](/home/andres/PycharmProjects/magic-worlds-api/tests/services/test_speech_moderation_call_path.py:50). Alternar `allow_all_gate()` y `ScriptedModerationGate(BLOCK)`. Ejecutar `_start_and_upload` con 1 000 ms y perfil `call`. Comparar `result.status`, `call.pushed_texts()`, `billing.records` y los tiempos de `metadata.billing`. Estas dos llamadas se realizaron aparte de las 371 pruebas.

En `magic-worlds-api`

~~~bash
.venv/bin/python -B -m pytest -q -p no:cacheprovider --disable-warnings \
  tests/services/test_moderation_gate.py \
  tests/services/test_speech_moderation_call_path.py \
  tests/services/test_llm_execution_transport.py \
  tests/services/test_turn_charge.py \
  tests/voice/test_voice_call_billing.py \
  tests/services/test_speech_metrics.py::test_percentile_is_nearest_rank
~~~

En `magic-worlds`

~~~bash
pnpm exec vitest run \
  src/features/admin/voices/components/metrics/ModerationMetricsView.test.tsx \
  src/infrastructure/api/__tests__/adminVoiceMetricsApi.test.ts \
  src/features/interaction/utils/narrationQueue.test.ts \
  src/features/interaction/voiceCallLabels.test.ts \
  src/infrastructure/api/chatSocket.test.ts \
  src/infrastructure/api/voiceSocket.test.ts \
  --reporter=dot --no-cache
~~~

</details>

## Paquetes de entrega

| Paquete | Trabajo delimitado | Evidencia para cerrar |
|---|---|---|
| MOD-01 | Integrar los dos adaptadores y su política en la API. | Probar [el contrato común](README.md#protocolo-y-adaptadores) con respuestas válidas, incompletas, incompatibles, errores y un tercer adaptador de prueba. El consumidor no distingue proveedores. |
| MOD-02 | Persistir los ajustes de servicio, los dos campos de perfil y la marca privada. | Aplicar el valor predeterminado activo a perfiles y trabajos anteriores sin campo. Conservar `false` explícito, revisiones e idempotencia al editar, publicar, revertir, recuperar o reiniciar en otra réplica. |
| MOD-03 | Conectar editores, [Motores y Detecciones](README.md#administración) y respuestas públicas. | Verificar cambios simultáneos, aislamiento por rol y ámbito, privacidad, filtros y estadísticas. Probar navegación directa, teclado, móvil, español e inglés. |
| MOD-04 | Controlar entradas, salidas y herramientas. Sustituir la ejecución del clasificador de voz anterior. | Interceptar los envíos normales y en streaming, las rutas directas, las repeticiones y la recuperación. Una detección temprana no produce ningún envío de generación. |
| MOD-05 | Cubrir archivos, imágenes, voz, música y liquidación de operaciones mixtas. | Verificar bytes reales, retención previa a entrega, liberación única del cargo, concurrencia, reconexión y continuidad. |
| MOD-06 | Validar cobertura, calidad, privacidad, coste y latencia por servicio y modalidad. | Registrar pruebas con datos autorizados y mediciones desde la región de la API. Verificar fallos, alertas y reversión antes de habilitar tráfico. |

## Secuencia de integración

1. **Contratos y datos.** Registrar adaptadores en el ciclo de vida de la API. Añadir `moderation_enabled NOT NULL DEFAULT 1` a `tb_llm_profile_revision` y `tb_image_profile`. Sembrar únicamente filas ausentes de configuración. Excluir los controles de `provider_options` y del plan enviado a Magic.
2. **Primer turno completo.** Revisar lo conocido antes de [admitir](/home/andres/PycharmProjects/magic-worlds-api/src/database/mysql/llm_execution_admission.py). Contrastar `admission.payload` una vez cerrada la transacción. Exigir autorización antes de `on_dispatch` en `complete_execution` y `stream_execution`. Cubrir también [las devoluciones anticipadas](/home/andres/PycharmProjects/magic-worlds-api/src/services/llm_workflow_execution.py). Conectar la marca y la liberación antes de exponer controles al usuario.
3. **Herramientas y medios.** Incluir resultados reutilizados, escritores, colas y llamadas directas a fal y OpenRouter. Verificar todos los candidatos en almacenamiento privado antes de la transacción final. La entrega asíncrona conserva la configuración original. Si un trabajo anterior a la migración carece de revisión de servicio, fijar la vigente antes del siguiente envío. Una referencia ilegible detiene el trabajo.
4. **Voz.** Separar disponibilidad de llamadas, narración y estudio. Sustituir el control anterior sin apagar toda la voz ni restaurar su modo opcional. Evitar que `callbot` o una transcripción facturen el turno antes de aprobar el audio. Desconectar la actividad anterior `moderation` sin romper las [referencias de despliegue](/home/andres/PycharmProjects/magic-worlds-api/src/services/agent_releases.py) ni migrar otros grafos.
5. **Activación.** Publicar cada combinación de servicio y modalidad solo cuando todas sus rutas, incluidas recuperación y entrega, tengan evidencia de aceptación. Antes de habilitar un motor, comprobar credenciales, tratamiento de datos, permisos del destino, política y compatibilidad de todas las réplicas. Actualizar los avisos de procesamiento aplicables. No enviar tráfico real rechazado para medir otro proveedor.

## Casos críticos de aceptación

| Escenario | Resultado verificable |
|---|---|
| Servicio o perfil apagado, cobertura incompleta, credencial ausente, respuesta inválida, 429 o plazo agotado | Reproducir la [tabla de precedencia](README.md#perfiles-y-precedencia). Distinguir una omisión válida de indisponibilidad. Sin sustitución de motor, permiso implícito ni marca falsa. |
| Entrada denegada o salida generada denegada | Contar llamadas y bytes. Cero transferencias posteriores del material, cero entrega no autorizada, marca privada única y siguiente turno permitido. Verificar errores sin traducir, historial, subtítulos, tareas, recibos y notificaciones. |
| Último uso disponible, operación con clave propia, caída tras reservar o reintento concurrente | Liberar reserva y cuota una sola vez. Conservar el despacho real, conciliar el uso diario y permitir una solicitud nueva. Un error de persistencia impide entregar hasta cerrar la operación de forma segura. |
| Chat permitido con imagen hija denegada, webhook y sondeo simultáneos, caché o descarga | Conservar el chat y cerrar únicamente el trabajo hijo. El trabajo denegado queda sin cargo, enlaces, permisos nuevos ni candidatos visibles. |
| Micrófono, transcripción, voz de respuesta, muestra, lote de narración y canción instrumental | Comprobar principio, solapamientos y final. Si se detecta riesgo en la entrada, impedir la transcripción. Si se detecta después, liberar también su coste. Probar interrupción y reconexión sin bloquear la producción de audio. |
| Cambio de motor, apagado o revocación | El siguiente turno usa la nueva revisión. El histórico conserva la anterior. Las operaciones en curso nunca cambian de motor en silencio. Probar dos editores y una respuesta tardía de otra sesión. |
| Detecciones con varias categorías, fechas iguales y tiempos ausentes | Con 51 marcas simultáneas y páginas de 50 devolver 50 y 1 sin duplicados. Una marca en dos categorías suma una al total. Para 5, 80, 120, 300, 420 ms y un nulo, el rango más próximo da p50 de 120 y p95 de 420 ms sobre cinco medidas. |
| Pérdida del rol, otro proyecto, borrado o vencimiento | Denegar acceso también por ID o cursor anterior. Verificar opciones, cifras y detalle. Vaciar la vista al cambiar de cuenta. Ninguna consulta administrativa ejecuta inferencia o cambia el saldo. |

## Rendimiento y reversión

Reutilizar conexiones asíncronas independientes por origen. Aplicar un único plazo, medido con reloj monotónico, a la cola, la preparación, la red y la decisión. Nunca esperar a proveedores manteniendo bloqueos de MySQL ni adelantar generación o transcripción para ocultar latencia. Reutilizar evidencia solo para la misma unidad, operación, contenido, contexto, destino y revisiones. Separar las consultas estadísticas del procesamiento del turno.

Medir en frío y en caliente p50, p95 y p99, tiempo hasta primer texto o audio aprobado, errores, coste, cobertura y omisiones. Separar servicio, modelo, política, modalidad, idioma y tamaño. Comparar falsos positivos y omisiones de detección con ejemplos etiquetados en español e inglés, separados de los de calibración. Incluir ficción, consultas de ayuda, texto en imágenes, ruido, canto y música instrumental. Los objetivos de latencia y umbrales requieren evidencia por combinación.

Ante un envío o entrega indebidos, un cargo incorrecto, una marca perdida o una fuga de información, alertar y detener la ruta afectada. Restaurar una configuración validada como nueva revisión. Conservar las liquidaciones y las marcas vigentes. Si falla la consulta administrativa, aislar esa lectura sin desactivar la protección ni el registro.
