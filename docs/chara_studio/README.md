# Chara Studio · Propuesta de implementación

**[MW-25](https://arz.youtrack.cloud/issue/MW-25) · 16 de diciembre de 2026 · Propuesta pendiente de implementación**

El objetivo es que el jugador diseñe a su personaje una vez en la ficha y pueda reconocerlo en distintas ilustraciones del chat. La ficha guarda la apariencia elegida. Cada escena aporta la acción, el entorno y la composición.

**Chara Studio se puede abrir con cualquier modelo de imagen.** Solo GPT Image 2.5 y GPT Image 2.6, en sus variantes Flare y Sunburst, pueden usar las imágenes de la ficha como referencia en esta propuesta. El usuario conserva el modelo que eligió.

## Del retrato a la escena

1. En la ficha de Mara, pulsas **Imágenes del personaje**. Generas desde la descripción, subes un dibujo o eliges uno de tu galería.
2. Pulsas **Usar en chats** sobre la imagen que mejor muestra su rostro y sus marcas. La ficha la guarda como referencia principal. Puedes dejar otra imagen como portada.
3. Con un modelo que admita edición, abres **Editar imagen** y pides «Cambia el abrigo verde por uno azul marino». Comparas el resultado con el original y lo guardas como **Abrigo de gala**. La portada y la referencia principal siguen como estaban.
4. Abres una sala con Mara. Cuando aparece en una ilustración, se usa su referencia automáticamente si el modelo de esa escena la admite. Puedes elegir el abrigo de gala para esa ilustración desde **Imagen de escena**.
5. Si eliges un modelo sin referencias, sigues generando por texto y conservas todos los recursos de Mara. Al volver a un modelo compatible, recuperas la referencia sin volver a adjuntarla.

## Qué cambia al elegir el modelo

| Acción | GPT Image 2.5 y 2.6 con entrada visual | Otro modelo disponible |
|---|---|---|
| Abrir el estudio, organizar imágenes y elegir portada o referencia | Disponible | Disponible |
| Generar desde una descripción | Disponible | Disponible |
| Editar desde una imagen elegida | Se envían el original y la instrucción si la ruta permite edición | Depende de las herramientas de edición del perfil. Si solo genera por texto, se ofrece esa acción por separado. |
| Ilustrar una escena con un personaje que tiene referencia | Se usa el recurso autorizado de la ficha incluida | Se usa la descripción habitual sin adjuntar imágenes de la ficha |
| Ilustrar un paisaje vacío o un personaje sin referencia | Generación por texto | Generación por texto |

Al elegir cualquier modelo distinto de GPT Image 2.5 o 2.6, queda una línea discreta junto al control incluso después de cerrar el selector.

> Este modelo no usará las referencias del personaje.

El aviso desaparece al volver a un modelo compatible. Cambiar el modelo conserva las fichas y el historial. La siguiente ilustración, incluida una regeneración rápida, usa la elección actual de la sala. El jugador puede elegir otro modelo para una sola imagen desde el diálogo de escena.

## Qué se reutiliza y qué falta

Hoy existen la generación de retratos, las subidas, la portada, el historial de medios y varias ilustraciones por mensaje. El diálogo de escena permite editar la descripción y volver a generar. **Todavía falta enviar la imagen de origen a GPT y guardar referencias por personaje.** La [auditoría de diciembre](01_current_project.md) documenta la diferencia.

La propuesta amplía el editor de ficha, el selector de modelos y los trabajos de imagen existentes. El punto de partida para las escenas es fal, que ya utiliza el chat. Las máscaras y las hojas de vistas son opcionales. No hacen falta para guardar una imagen y usarla en una sala.

| Documento | Decisión que explica |
|---|---|
| [02 · Experiencia desde la ficha](02_ai_image_section.md) | Dónde editar, cómo comparar y qué cambia cada acción |
| [04 · Referencias en chatrooms](04_assets_in_chat.md) | Qué personajes aparecen, qué se envía y cómo se regenera |
| [03 · Compatibilidad y aviso](03_gpt_generation_and_editing.md) | Qué modelo cuenta, textos en español e inglés y límites actuales |
| [08 · Integración y alcance](08_roadmap_and_gaps.md) | Cambios concretos sobre lo existente y cómo verificar el resultado |
| [05 · Ejemplos](05_best_practices_and_prompts.md) | Cómo mantener identidad, vestuario y encuadre en distintas escenas |
| [01 · Estado actual](01_current_project.md) y [07 · Evidencias](07_sources.md) | Revisión del proyecto, proveedores, estudios comparables y pruebas de la base actual |
