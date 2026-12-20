# Chara Studio

[**Imágenes del cliente por MCP · MWA-26**](../mcp_server/15_chara_studio.md) · Entrega independiente de los asistentes. En una ficha guardada, abre **Borradores de imagen por MCP** para comprobar la lámina con guías de recorte y guardarla en privado.

**19 de diciembre de 2026 · [MW-38](https://arz.youtrack.cloud/issue/MW-38) · Uso desde el asistente general y el de ficha.**

[**Reporte de asistentes**](16_reporte_asistentes.md) · [**Plan, alcance y pruebas**](15_plan_asistentes.md) · [Estudio independiente · MW-32](https://arz.youtrack.cloud/issue/MW-32)

**Magic tiene activas las dos revisiones privadas de ficha.** El general y las fichas nuevas y existentes devolvieron propuestas estructuradas con Haiku 5.5, Sonnet 5.5 y Sol 6.2. Sol se probó en Magic y aún carece de tarifa de plataforma en Worlds. Queda pendiente desplegar la web y la API. Consulta las [revisiones activas](16_reporte_asistentes.md#publicación-en-magic) y las [pruebas con modelos reales](16_reporte_asistentes.md#pruebas-con-modelos-reales).

Desde el asistente general, activa **Biblioteca**, **Leer y buscar tarjetas** y **Crear y editar tarjetas** en Contexto. En el asistente de personaje o persona ya tienes la ficha abierta. Escribe «Cambia el gesto 5 por una sonrisa» y pulsa **Chara Studio** para preparar el cambio sin enviar un turno de texto. También puedes enviar la petición y revisar la propuesta en la conversación. Comprueba el recorte y el precio antes de generar.

Abre **Recursos → Chara Studio** en la barra lateral. En inglés es **Assets → Chara Studio**. El enlace directo es [`#/chara-studio`](http://localhost:5173/#/chara-studio). Desde **Editar personaje** también puedes pulsar **Chara Studio** sin perder el borrador narrativo.

La guía de uso dentro de la aplicación está en **Docs → Chara Studio** ([`#/docs?view=chara-studio`](http://localhost:5173/#/docs?view=chara-studio)). La sección **Chara Studio** de la Guía ([`#/docs?section=character-images`](http://localhost:5173/#/docs?section=character-images)) la resume y enlaza a cada parte.

[**Auditoría de UX y prueba real con fal**](14_auditoria_ux.md) · [**Guía, estado y verificación**](13_chara_studio.md) · [**Plan**](10_plan_implementacion.md) · [**Maquetas**](09_maquetas_ui.md) · [**Diagnóstico inicial**](11_reporte.md) · [**PDF del plan original**](Chara-Studio-plan-y-reporte.pdf)

**Si ya generaste expresiones**, abre **Expresiones**. Encima de la lámina puedes **Cambiar un gesto**, **Regenerar los 8** o **Cambiar lámina**. Si el resultado todavía no está en la ficha, pulsa **Ver generaciones anteriores**. [Cómo editar y recuperar versiones](13_chara_studio.md#cambiar-expresiones-ya-generadas).

Para crear gestos, abre **Expresiones → Elegir retrato**. También puedes elegir una imagen en **Portada** y pasar a **Expresiones**. Un doble clic o `Enter` abre la miniatura. El estudio conserva el trabajo de cada plantilla mientras la ficha esté abierta. Revisa los ocho rostros y pulsa **Confirmar posiciones y guardar** para conservar los recuadros al recargar.

Para probar una escena, abre la ficha, elige una imagen y pulsa **Usar en chats**. En **Probar en chat** puedes elegir una conversación, un gesto y una postura. Si esa sala ya existía, pulsa **Actualizar imágenes en esta sala**. **Ilustrar la última respuesta** permite revisar el texto, el perfil y el importe antes de generar. La clave de plataforma de fal se queda en la API.

El envío automático depende de que la versión publicada del chat identifique a los sujetos visibles. Las versiones consultadas en desarrollo aún requieren publicar ese cambio en Magic. La sala informa cuando solo está disponible la ilustración manual con referencias. [La prueba real de Mara](14_auditoria_ux.md) cubrió la creación, la regeneración completa y el cambio de un único gesto con GPT Image 2.6 Sunburst. Siguen pendientes la comparación entre perfiles y la factura del proveedor.

## Recorrido

La **ficha visual** reúne los recursos del personaje. **Crear por chat** acompaña al jugador desde su primera idea. La **mesa de edición** sirve para portada y cuerpo completo. En las láminas se puede [cambiar solo la pose 3](09_maquetas_ui.md#cambiar-la-pose-3) o [retocar uno de los ocho gestos](09_maquetas_ui.md#editar-un-gesto) con instrucciones y marcadores.

![Ficha de Mara con sus cuatro plantillas visuales y la referencia de chat](maquetas/ficha-visual.webp)

**Chara Studio se puede abrir con cualquier modelo de imagen.** Solo GPT Image 2.5 y GPT Image 2.6, en sus variantes Flare y Sunburst, pueden usar las imágenes de la ficha como referencia en esta versión. El usuario conserva el modelo que eligió.

## Del retrato a la escena

1. En **Crear por chat**, describes a Mara o eliges una imagen de la galería. Si ya tienes su ficha, pulsas **Imágenes del personaje**. Puedes pedir solo las plantillas que te interesen.
2. Pulsas **Usar en chats** sobre la imagen que mejor muestra su rostro y sus marcas. La ficha la guarda como referencia principal. Puedes dejar otra imagen como portada.
3. Con un modelo que admita edición, abres **Editar imagen** y pides «Cambia el abrigo verde por uno azul marino». Comparas el resultado con el original y lo guardas como **Abrigo de gala**. La portada y la referencia principal siguen como estaban.
4. Abres una sala con Mara. Si el agente identifica a Mara como visible, el turno puede usar su referencia con un modelo compatible. Puedes elegir el abrigo de gala para esa ilustración desde **Imagen de escena**.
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

## Documentación

| Documento | Decisión que explica |
|---|---|
| [16 · Reporte de asistentes](16_reporte_asistentes.md) | Uso, límites, compatibilidad con los agentes publicados y resultados de verificación |
| [15 · Plan de asistentes](15_plan_asistentes.md) | Acciones de imagen en ambos chats, autorización, protección del borrador y criterios de aceptación |
| [14 · Auditoría de UX](14_auditoria_ux.md) | Generación, cambio de versión y de un solo gesto, recibos y comparación de píxeles repetible en Chromium |
| [13 · Chara Studio](13_chara_studio.md) | Accesos, edición, créditos, pruebas y dependencias de publicación de MW-32 |
| [12 · MVP de referencia visual](12_mvp_referencia_visual.md) | Primer recorrido con una referencia manual de MW-29 y MW-31 |
| [10 · Plan de implementación](10_plan_implementacion.md) | Dependencias, contratos propuestos, pruebas de aceptación y orden de publicación |
| [11 · Reporte de preparación](11_reporte.md) y [PDF](Chara-Studio-plan-y-reporte.pdf) | Punto de partida, decisiones y propuesta de evaluación |
| [09 · Vistas del estudio](09_maquetas_ui.md) | Creación por chat, edición por posición y ejemplos en móvil y escritorio |
| [02 · Experiencia desde la ficha](02_ai_image_section.md) | Dónde editar, cómo comparar y qué cambia cada acción |
| [04 · Referencias en chatrooms](04_assets_in_chat.md) | Qué personajes aparecen, qué se envía y cómo se regenera |
| [03 · Compatibilidad y aviso](03_gpt_generation_and_editing.md) | Qué modelo cuenta, textos en español e inglés y límites actuales |
| [08 · Integración y alcance](08_roadmap_and_gaps.md) | Cambios concretos sobre lo existente y cómo verificar el resultado |
| [05 · Ejemplos](05_best_practices_and_prompts.md) | Cómo mantener identidad, vestuario y encuadre en distintas escenas |
| [01 · Diagnóstico inicial](01_current_project.md) y [07 · Evidencias](07_sources.md) | Revisión del proyecto, proveedores, estudios comparables y pruebas de la base actual |
