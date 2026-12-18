# De la ficha al chatroom

> Este documento conserva una etapa anterior de diseño o implementación. Para abrir el estudio y comprobar el alcance actual consulta [Chara Studio en la aplicación](13_chara_studio.md).

**Propuesta · [MW-25](https://arz.youtrack.cloud/issue/MW-25) · [MVP manual implementado](12_mvp_referencia_visual.md)**

Mara tiene una portada de perfil, una referencia principal de rostro y un dibujo con abrigo de gala. Al incluirla en una conversación, el jugador ya ha hecho la elección importante en la ficha. Si Mara aparece en una escena con GPT Image 2.5 o 2.6 y la ruta admite referencias, la aplicación usa su imagen automáticamente. La portada sigue sirviendo de avatar.

## Dónde se ve

| Lugar | Qué propone mostrar |
|---|---|
| **Nueva conversación** o **Chat grupal** | Mantener la selección actual de personajes y persona. Los recursos elegidos viajan con la ficha al crear la sala. No hay paso adicional de configuración. |
| Panel de participantes y Codex | Al abrir un personaje, mostrar su imagen **Para chats** o «Sin referencia». Si la ficha cambió en la biblioteca, ofrecer **Actualizar imágenes en esta sala** cuando se permita. |
| Selector de imágenes del chat | Conservar el modelo y el interruptor. Si el modelo elegido genera sin referencias, mostrar el [aviso discreto](03_gpt_generation_and_editing.md#aviso-discreto) junto al control. El chat de texto sigue disponible. |
| Imagen en el mensaje | Mantener la galería, el progreso y las acciones actuales. En **Imagen de escena**, separar el historial de esa imagen de lo que se usará al regenerar. |

Ejemplo del diálogo para una ilustración que ya existe.

```text
Imagen de escena                                           [ Ampliar ]
[ Mara recibe la carta de Iven bajo un arco ]

Referencias usadas           Mara · Rostro      Iven · Armadura

Para la próxima imagen
[ Mara recibe la carta frente a la puerta del salón.                 ]
[ Mara · Rostro + Abrigo de gala ▾ ]     [ Iven · Armadura ▾ ]
[ GPT Image 2.6 Sunburst ▾ ]                           [ Regenerar ]
```

Conservar la fila histórica **Referencias usadas** aunque cambie el modelo para la siguiente imagen. Al seleccionar un modelo sin referencias, mostrar el aviso de inmediato y dejar inactivas las miniaturas de entrada. La descripción seguirá editable. Al volver a GPT Image 2.5 o 2.6 dentro del diálogo, se recupera la selección local. El cambio se aplica solo a esta solicitud.

## Qué personajes entran en la ilustración

La sala puede incluir más personajes de los que aparecen en la imagen. Un personaje que habla por radio, alguien a quien se menciona o una ficha que activó contexto pueden estar fuera de plano.

**Propuesta para ilustraciones automáticas.** Si el modelo admite referencias y está prevista una ilustración, aprovechar la respuesta que ya produce `imagePrompt` para indicar qué fichas aparecen en el encuadre. Validar esa lista contra el reparto y las fichas activas de la sesión. La respuesta identifica personajes. Solo la API decide qué archivos están autorizados y los obtiene cuando el modelo los admite. Esto evita una segunda petición al modelo de texto.

- **Chat individual.** Usar la referencia de Mara cuando esté en plano. Incluir la persona del jugador si también es visible. Una vista del puerto puede ir sola.
- **Grupo.** Resolver cada sujeto por su ficha, incluso si dos participantes tienen el mismo nombre. Al preparar las entradas, mantener cada imagen junto al nombre y los rasgos que aporta.
- **Codex.** Una ficha de personaje habilitada puede aportar una referencia si aparece en la escena. Las desactivadas quedan fuera. Si el personaje ya está en el reparto, darle una sola entrada.
- **Escenas anteriores o ambiguas.** Si faltan datos fiables para identificar sujetos, conservar la generación por texto y permitir seleccionarlos con **Añadir personaje** en el diálogo. No inferir la identidad por coincidencias parciales de nombres. En una solicitud explícita, señalar cualquier referencia que no pueda usarse.

El formato de metadatos es una ampliación propuesta. Hoy [la validación del turno](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_chat.py) admite `imagePrompt`, `forwardOptions` y el idioma. El [contexto de fichas](../../../../PycharmProjects/magic-worlds-api/src/services/card_context.py) ya conoce los identificadores. Mantener compatibles las respuestas anteriores y aislar los errores de selección de la respuesta narrativa.

## Qué imagen utilizar

| Caso | Elección |
|---|---|
| Mara está en plano y tiene una referencia principal | Usar esa imagen. Un solo dibujo puede bastar. |
| El jugador escoge «Abrigo de gala» para esta escena | Conservar el rostro como identidad y tomar la ropa del dibujo elegido. Si ambos apuntan al mismo archivo, enviarlo una vez. |
| La ficha guarda varios atuendos | La referencia principal sigue siendo el valor inicial. Evitar mezclar versiones incompatibles. La elección para una ilustración no modifica la ficha. |
| Mara tiene referencia e Iven solo tiene descripción | Enviar el rostro de Mara e identificar a Iven en el texto. El detalle indicará qué personaje aportó una imagen. |
| Ningún personaje visible tiene referencia | Generar por texto. Una portada sin la marca **Para chats** no se adjunta automáticamente. |
| Modelo distinto de GPT Image 2.5 o 2.6 | Mantener toda la generación habitual por texto. Omitir la búsqueda de recursos visuales, su transferencia y las alusiones a imágenes numeradas. |

## Una pose o un gesto para esta escena

En [Probar en chat](09_maquetas_ui.md#probar-en-chat), Mara usa su retrato como identidad. Si el jugador quiere que se sorprenda al ver el puerto, puede elegir **Expresión 5 · Sorpresa**. Si quiere verla de pie y de perfil, puede añadir la **Pose 3** que acaba de aprobar. Ambos apoyos son opcionales y afectan solo a la próxima imagen. Las ilustraciones anteriores conservan su aspecto.

- Al preparar la escena, mostrar la miniatura de cada selección. Conservar el identificador de la lámina, su versión y el número de posición. Una edición posterior de esa posición no sustituye la ilustración elegida en una sala anterior.
- Si el modelo admite referencias y Mara está en plano, usar la referencia principal y solo los [recortes elegidos](08_roadmap_and_gaps.md#cómo-editar-una-sola-viñeta). Explicar en la instrucción qué imagen aporta identidad, gesto o postura. Dejar fuera la cuadrícula, las anotaciones y las demás figuras.
- Sin referencia principal, ofrecer **Usar en chats** en la ficha. Elegir una pose por sí sola no activa el envío de imágenes. Con otro modelo, conservar la selección y mostrar el [aviso discreto](03_gpt_generation_and_editing.md#aviso-discreto).
- Si un recorte solicitado ya no está disponible, avisar antes de cobrar. Permitir elegir otro o retirarlo. Evitar sustituirlo por la lámina entera o por otra versión de la misma posición.

## Regenerar sin perder el aspecto

Al pulsar **Regenerar** sobre una variante, partir de su descripción y de los personajes de esa ilustración. El resultado anterior permanece en el mismo mensaje.

- **Botón rápido.** Usar el modelo actual de la sala. Si admite referencias, recuperar las de la variante elegida mientras sigan autorizadas. Tras pasar de GPT a otro modelo, regenerar una antigua ilustración de GPT usa solo texto. El modelo histórico queda visible en los detalles de la imagen original.
- **Imagen de escena.** Empezar con el mismo modelo que el botón rápido. Permitir una elección diferente solo para esa imagen. Volver a evaluar las referencias al cambiar esa elección. Conservar los cambios del jugador al introducir una clave o reintentar.

El [botón rápido](../../src/features/interaction/components/ChatTurnImages.tsx) y el [diálogo](../../src/features/interaction/components/ChatImageDetailsDialog.tsx) toman el perfil actual de la sala e identifican la variante mediante `source_job_id`. La [API](../../../../PycharmProjects/magic-worlds-api/src/routes/user/route_chat_images.py) usa la descripción editada si la hay, después la de la variante y por último la del turno. El trabajo de origen permite recuperar la descripción sin adjuntar la imagen completa de la escena.

Si una imagen anterior se generó por texto y ahora se elige GPT, proponer las referencias disponibles de los sujetos identificados. En **Añadir personaje**, ofrecer solo fichas habilitadas de esta sala. Permitir retirar un sujeto para esta imagen sin quitarlo del chat. Para una generación antigua sin registro de entradas, indicar «Sin datos de referencia» en el historial. Mostrar «Generada solo con texto» únicamente cuando se conozca ese hecho.

## Sesiones y permisos

Al incluir la ficha, conservar su selección visual en la copia de la sesión. Si en la biblioteca Mara cambia de abrigo, la partida en curso conserva su aspecto. **Actualizar imágenes en esta sala** incorpora la selección vigente para las próximas ilustraciones. La acción deja intactos el texto de la ficha, los mensajes y las imágenes anteriores. También permite equipar una conversación creada antes de Chara Studio.

Quitar una referencia de la ficha conserva el archivo mientras tenga otros usos. Si pierde acceso al archivo, esa pérdida prevalece sobre la copia de la sesión. Para una referencia elegida que ya no se puede leer, conservar el mensaje, explicar el problema en el espacio de la ilustración y ofrecer **Elegir otra** o **Generar solo con texto**. Una selección incompatible por modelo sigue el comportamiento normal del aviso, sin pedir confirmación.

En el primer alcance, los recursos adicionales son privados. Al importar una ficha compartida se conserva la portada permitida según las reglas actuales. El nuevo propietario puede marcar su propia copia como referencia. Las ilustraciones de la sala permanecen con su mensaje salvo que se elijan expresamente para la ficha.

La prioridad son las salas individuales y grupales. Las aventuras pueden reutilizar la misma selección cuando el reparto y los permisos lo permitan. Ver [integración](08_roadmap_and_gaps.md) y [ejemplos de escenas](05_best_practices_and_prompts.md).
