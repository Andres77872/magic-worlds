# Diseñar y editar desde la ficha

**Propuesta de interfaz · [MW-25](https://arz.youtrack.cloud/issue/MW-25)**

La acción que prepara el personaje para las salas es **Usar en chats**. Al terminar, el jugador debe poder ver en la ficha qué imagen guiará las próximas ilustraciones del personaje. Basta con una imagen. Quien ya tiene un dibujo puede dejar la ficha preparada sin generar nada.

## Entrada y distribución

En [CharacterCreator](../../src/features/creation/character/components/CharacterCreator.tsx), mostrar **Imágenes del personaje** junto al retrato. Con la vista previa plegada, mostrar el acceso en la ficha. En ambos casos se abre el mismo editor ampliado dentro del creador. Mantener el borrador, la posición y el espacio de trabajo al volver. Los controles rápidos de portada siguen sirviendo para cambiar el retrato.

Ejemplo de distribución cuando Mara ya tiene una referencia y se está probando otro atuendo.

```text
‹ Volver a la ficha          Imágenes de Mara               Galería

Imágenes guardadas           Original   |   Resultado       Ampliar
[Retrato]   Portada
[Rostro]    Para chats           [ Imagen completa de Mara ]
[Viaje]
[+ Subir]                    Origen · Viaje

                             Atuendo   Expresión   Pose   Fondo
                             [ Sustituye el abrigo por uno azul marino. ]
                             [ GPT Image 2.6 Flare ▾ ]   [ Editar imagen ]

                             [ Guardar en ficha ]   Usar en chats   Más ▾
```

La imagen ocupa la mayor parte del espacio. Mostrarla completa al abrir para evitar que el recorte de portada esconda pies, alas o cola. En **Más** caben **Usar como portada**, **Editar resultado** y **Quitar de la ficha** según corresponda. Mostrar el precio o el uso de la clave personal junto al botón de generación.

En móvil, apilar imagen, instrucciones y acción. Usar una tira de miniaturas desplazable y alternar **Original** y **Resultado** en la misma superficie. Abrir la galería en el cajón existente y devolver el foco al control que lo abrió. El [panel de vista previa](../../src/features/creation/common/components/StudioPreviewDock.tsx) oculta también su pie al plegarse, de ahí el acceso directo desde la ficha.

## Empezar y editar

| Situación | Lo que ve y hace el jugador | Resultado |
|---|---|---|
| Ficha vacía | Puede **Generar desde la ficha**, **Subir imagen** o **Elegir de la galería**. | Se muestra un candidato. La descripción y los atributos visuales de la ficha sirven para la generación inicial. |
| Ficha con portada | Puede abrir el retrato y pulsar **Usar en chats**. | El dibujo queda como referencia sin duplicar el archivo ni consumir créditos. |
| Imagen seleccionada | Elige **Editar imagen** y escribe un cambio. **Atuendo**, **Expresión**, **Pose** y **Fondo** ofrecen frases que puede modificar. | Se ve la miniatura de origen antes de generar. Elegir una sugerencia solo prepara la instrucción. |
| Resultado listo | Compara con el original y puede guardarlo, elegirlo para chats o continuar editando desde ese resultado. | El original se conserva. La ficha solo cambia según la acción elegida. |
| Prefiere empezar de nuevo | Elige **Generar desde texto**. | Se mantiene la selección en la galería y el campo pide una descripción completa. El original queda fuera de la solicitud. |

Si el modelo cambia durante una edición, conservar la selección y la instrucción. Cuando la ruta elegida carece de edición desde imagen, mostrar la alternativa **Generar desde texto** con el [aviso del modelo](03_gpt_generation_and_editing.md#aviso-discreto). Una orden como «cambia solo el abrigo» queda en el borrador de edición. El usuario puede volver al modelo anterior o elegir expresamente la alternativa y describir una imagen nueva. Esa transición nunca genera ni cobra por sí sola.

Al reutilizar la [galería de imágenes propias](../../src/features/gallery/media/components/OwnedImagePickerDrawer.tsx), cambiar los textos de portada de novela por **Elegir imagen de origen**. En el [historial de la ficha](../../src/features/creation/common/components/MediaHistoryDrawer.tsx), seleccionar una imagen para editar debe devolver su identificador al estudio. Reservar la acción actual que cambia el retrato para **Usar como portada**.

## Guardar sin sorpresas

| Acción | Qué cambia | Qué conserva |
|---|---|---|
| **Guardar en ficha** | Vincula el archivo a la ficha. Permite un nombre opcional como «Abrigo de gala». | Portada y referencia principal. |
| **Usar en chats** | Guarda el archivo si hace falta y lo marca como referencia principal en una sola acción. | La portada y el resto de imágenes, incluida la referencia anterior. |
| **Usar como portada** | Cambia el retrato mostrado en la ficha. | La referencia de chat. Una imagen puede cumplir ambas funciones. |
| **Dejar de usar en chats** | Desmarca la referencia para nuevas salas. | La imagen permanece en la ficha. |
| **Quitar de la ficha** | Desvincula el recurso y señala si se retira la referencia principal. | El archivo de la galería y las sesiones previamente guardadas según sus permisos. Para quitar una portada, usar la acción de portada. |

Distinguir la imagen bajo inspección, la insignia **Portada** y la marca **Para chats** mediante texto. Si no hay referencia, acompañar el retrato con **Usar en chats**. Si ya existe, mostrar una miniatura y el nombre elegido. Cambiar de modelo conserva esta marca incluso mientras la sala solo usa texto.

En una ficha guardada, confirmar **Usar en chats** con «Referencia para chats nuevos · Rostro». Ofrecer **Deshacer** en la misma confirmación para recuperar la selección anterior. **Iniciar chat** puede reutilizar la [acción de la biblioteca](../../src/features/gallery/hooks/useGalleryCardActions.tsx) y su elección de persona. Un retrato que solo se está probando queda fuera de la sala.

En una ficha nueva, mantener los cambios en el borrador y mostrar «Se guardará al crear la ficha». Una ficha existente confirma el guardado de medios sin publicar cambios narrativos. Si falla la asociación, ofrecer **Reintentar guardado** sobre el archivo existente. Una nueva generación sería otro gasto.

## Respuesta, recuperación y accesibilidad

- Mientras se genera, conservar el original y mostrar el estado real del trabajo. Si termina después de cerrar el editor, dejar el resultado en el historial del espacio de origen. Evitar que cambie la portada o el personaje que se está viendo.
- Permitir inspección en modo lectura. Al volver de una ampliación o comparación, mantener la selección. Separar **Dejar de esperar** de cancelar trabajo en el servidor.
- Dar a cada miniatura un nombre accesible que incluya su función, por ejemplo «Mara, rostro, para chats». Ofrecer botones para navegar y comparar, además de gestos. Anunciar la disponibilidad del resultado sin mover el foco. [Alternativas al arrastre](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) y [mensajes de estado](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html).
- Reutilizar [controles de Reverie](../../src/ui/primitives/index.ts), [tema](../../src/ui/styles/theme.css) y traducciones. Reservar el acento de IA para generar o editar. Los botones del estudio deben evitar enviar el formulario de la ficha.

El patrón de edición junto a la imagen aparece en [Leonardo](https://intercom.help/leonardo-ai/en/articles/11483692-using-omni-models-and-the-inline-editor). [Midjourney](https://docs.midjourney.com/hc/en-us/articles/32764383466893-Editor) muestra cómo ampliar el área de trabajo y [NovelAI](https://docs.novelai.net/en/image/directortools/) ofrece ejemplos de tareas por intención. Aquí todas caben en un campo de instrucciones. El resto del recorrido está en [chatrooms](04_assets_in_chat.md).
