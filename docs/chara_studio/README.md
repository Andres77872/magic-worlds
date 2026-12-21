# Chara Studio

**[Consistencia visual en el chat · prueba real con imágenes](Consistencia-visual-en-chat.pdf)** · [Recorrido, recibos y limitaciones de MW-42](24_consistencia_visual.md) · [Auditoría anterior del MCP](../mcp_findings_201226/README.md)

La ficha muestra el retrato y los recortes etiquetados en **Referencias de escena**. En el chat de personaje, el agente reconoce a quienes aparecen en la escena y elige sus imágenes al responder. El informe de MW-42 usa la web y la API locales con proveedores reales.

## Del editor de Mundo a la escena del chat

**[A · Abrir la maqueta por plantillas](Mundo-A-Plantillas.pdf)** · **[B · Abrir la maqueta con el asistente](Mundo-B-Asistente.pdf)**

Las dos empiezan en **Editar mundo** con la misma tarjeta de prueba, **Casa de la Balanza**, sin portada ni imágenes guardadas. Pulsa el control enmarcado en dorado o usa **Siguiente**. La barra inferior permite saltar a cualquier etapa del PDF.

| Páginas | A · Plantillas | B · Asistente |
|---|---|---|
| 1–4 | Abre Chara Studio desde la tarjeta, elige Patio interior y genera la vista de día. | Pide la vista en el Asistente de tarjeta, revisa la propuesta y confirma la generación. |
| 5–8 | Abre el original, cambia la luz y compara las versiones en la mesa de edición. | Pide el cambio sobre la imagen guardada y compara las versiones dentro de la conversación. |
| 9–11 | Guarda ambas vistas en la ficha y elige la nocturna para el chat. | La misma ficha muestra el resultado del asistente. La portada sigue vacía. |
| 12–15 | Actualiza la sala existente y selecciona el patio junto al retrato de Mara para ilustrar su respuesta. | La sala usa la misma selección y el mismo turno para que puedas comparar los dos recorridos. |
| 16–17 | Revisa la escena debajo del mensaje y abre su información. | En **Referencias usadas** aparecen Mara y la vista nocturna. |

**Qué existe y qué se propone.** Se renderizaron [Editar mundo](../../src/features/creation/world/components/WorldCreator.tsx), [Chara Studio](../../src/features/charaStudio/CharaStudio.tsx), el [panel del asistente](../../src/features/creation/common/components/assistant/AssistantShell.tsx), el [turno del chat](../../src/features/interaction/components/ChatTurn.tsx) y el [diálogo de imagen de escena](../../src/features/interaction/components/ChatImageDetailsDialog.tsx) con datos locales. Son propuestas las plantillas y la ficha visual de mundo, las acciones de imagen del asistente de mundo, el acceso directo a la sala y el uso de una vista de mundo como referencia en el chat. El ejemplo presupone que la tarjeta ya está activa en el Codex de la sala de Mara.

Las imágenes y los créditos son de muestra. Los enlaces del PDF cambian de pantalla. No se ejecutaron generaciones de Magic Worlds, escrituras en tarjetas ni envíos al chat para estas maquetas.

## Estudios anteriores de mundos y objetos

**20 de diciembre de 2026 · [MW-40](https://arz.youtrack.cloud/issue/MW-40) · Propuesta visual**

[**Comparar las seis maquetas**](23_maquetas_estudios.md) · [**PDF visual de escritorio y móvil**](Maquetas-Worlds-Object-y-Studio-unificado.pdf) · [Informe con anexo visual](Estudios-de-personajes-mundos-y-objetos.pdf)

El estudio prepara las imágenes que guían la ilustración del rol. Se propone mantener la ficha visual, la mesa de edición y **Probar en chat**. Las plantillas dependen del tipo de tarjeta. La portada, la colección privada y la referencia elegida para el chat siguen teniendo funciones distintas.

| Diseño | Variante A | Variante B | Mismo encargo para ambas |
|---|---|---|---|
| [Worlds Studio](19_worlds_studio.md) | [Vistas](maquetas/estudios/w1-lamina.webp) | [Comparación](maquetas/estudios/w2-comparacion.webp) | Elegir el patio al anochecer como referencia de la casa, manteniendo la fachada de portada. |
| [Object Studio](20_object_studio.md) | [Detalles](maquetas/estudios/o1-detalles.webp) | [Recorte](maquetas/estudios/o2-recorte.webp) | Usar el medallón de ámbar como referencia sin enviar la llave ni el estuche. |
| [Chara Studio](21_estudio_unificado.md) | [Referencias](maquetas/estudios/u1-referencias.webp) | [Probar en chat](maquetas/estudios/u2-prueba.webp) | Probar en la misma sala el retrato de Mara, la imagen del patio y el destello visible de un hechizo. |

[![Tres pares de variantes del estudio de arte de Magic Worlds](maquetas/estudios/comparativa.webp)](23_maquetas_estudios.md)

[Auditoría de la web y la API](17_auditoria_estudios.md) · [Investigación visual](18_investigacion_estudios.md) · [Arquitectura, brechas y aceptación](22_decision_y_brechas.md)

## Chara Studio en la aplicación

**[Guía ilustrada de Mara · MW-43](https://arz.youtrack.cloud/issue/MW-43)** · [Ejercicio paso a paso](http://localhost:5173/#/docs?view=chara-studio&section=studio-mara) · [Ocho layouts y prompts](http://localhost:5173/#/docs?view=chara-studio&section=studio-layouts) · [Instalación y uso por MCP](http://localhost:5173/#/docs?view=chara-studio&section=studio-skill)

[**Descargar las nueve imágenes de Mara**](../../public/chara-studio/mara.zip) · [Originales por plantilla, medidas, envío por MCP y prompts finales](25_recursos_mara.md). Las dos versiones de la portada usan `portrait`. Cada lámina se envía completa como un único WebP.

La [skill descargable](../../src/features/docs/assets/magic-worlds-chara-studio.zip) contiene las [instrucciones](../../src/features/docs/assets/magic-worlds-chara-studio/SKILL.md) y la [referencia al servidor MCP](../../src/features/docs/assets/magic-worlds-chara-studio/agents/openai.yaml). La conexión y los permisos se configuran aparte. En [ChatGPT](https://help.openai.com/en/articles/20001066-skills-in-chatgpt), la opción de subir una skill depende de la cuenta y del espacio. Para probar sin guardar cambios, pide «Consulta la plantilla de expresiones de mi personaje en este espacio y prepara el prompt sin generar ni enviar nada».

La app publica la skill desde `src/features/docs/assets/`. Si cambia, actualiza el ZIP desde ese directorio con `zip -0 -X magic-worlds-chara-studio.zip magic-worlds-chara-studio/SKILL.md magic-worlds-chara-studio/agents/openai.yaml`. Si cambia la guía, ejecuta `pnpm assistant:guide` en la raíz de la web para sincronizar la búsqueda del asistente.

[**Imágenes del cliente por MCP · MWA-26**](../mcp_server/15_chara_studio.md) · Entrega independiente de los asistentes. En una ficha guardada, abre **Borradores de imagen** para comprobar la lámina con guías de recorte y guardarla en privado.

**19 de diciembre de 2026 · [MW-38](https://arz.youtrack.cloud/issue/MW-38) · Uso desde el asistente general y el de ficha.**

[**Reporte de asistentes**](16_reporte_asistentes.md) · [**Plan, alcance y pruebas**](15_plan_asistentes.md) · [Estudio independiente · MW-32](https://arz.youtrack.cloud/issue/MW-32)

**Magic tiene activas las dos revisiones privadas de ficha.** El general y las fichas nuevas y existentes devolvieron propuestas estructuradas con Haiku 5.5, Sonnet 5.5 y Sol 6.2. Sol se probó en Magic y aún carece de tarifa de plataforma en Worlds. Queda pendiente desplegar la web y la API. Consulta las [revisiones activas](16_reporte_asistentes.md#publicación-en-magic) y las [pruebas con modelos reales](16_reporte_asistentes.md#pruebas-con-modelos-reales).

Desde el asistente general, activa **Biblioteca**, **Leer y buscar tarjetas** y **Crear y editar tarjetas** en Contexto. En el asistente de personaje o persona ya tienes la ficha abierta. Escribe «Cambia el gesto 5 por una sonrisa» y pulsa **Chara Studio** para preparar el cambio sin enviar un turno de texto. También puedes enviar la petición y revisar la propuesta en la conversación. Comprueba el recorte y el precio antes de generar.

Abre **Crear → Chara Studio** en la barra lateral. En inglés es **Create → Chara Studio**. El enlace directo es [`#/chara-studio`](http://localhost:5173/#/chara-studio). Desde **Editar personaje** también puedes pulsar **Chara Studio** sin perder el borrador narrativo.

La guía de uso dentro de la aplicación está en **Docs → Chara Studio** ([`#/docs?view=chara-studio`](http://localhost:5173/#/docs?view=chara-studio)). La sección **Chara Studio** de la Guía ([`#/docs?section=character-images`](http://localhost:5173/#/docs?section=character-images)) la resume y enlaza a cada parte.

[**Auditoría de UX y prueba real con fal**](14_auditoria_ux.md) · [**Guía, estado y verificación**](13_chara_studio.md) · [**Plan**](10_plan_implementacion.md) · [**Maquetas**](09_maquetas_ui.md) · [**Diagnóstico inicial**](11_reporte.md) · [**PDF del plan original**](Chara-Studio-plan-y-reporte.pdf)

**Si ya generaste expresiones**, abre **Expresiones**. Encima de la lámina puedes **Cambiar un gesto**, **Regenerar los 8** o **Cambiar lámina**. Si el resultado todavía no está en la ficha, pulsa **Ver generaciones anteriores**. [Cómo editar y recuperar versiones](13_chara_studio.md#cambiar-expresiones-ya-generadas).

Para crear gestos, abre **Expresiones → Elegir retrato** o suelta un retrato sobre **Expresiones**. También puedes elegir una imagen en **Portada** y pasar a **Expresiones**. Cualquier plantilla acepta un archivo o una versión guardada arrastrados. [Qué hace cada plantilla con la imagen](13_chara_studio.md#soltar-imágenes-en-una-plantilla). Un doble clic o `Enter` abre la miniatura. El estudio conserva el trabajo de cada plantilla mientras la ficha esté abierta. Revisa los ocho rostros y pulsa **Confirmar posiciones y guardar** para conservar los recuadros al recargar.

Para probar una escena, guarda una portada, un retrato o una imagen de cuerpo entero. Usa **Probar en chat** o abre la conversación desde Biblioteca. Con las imágenes activadas y un modelo compatible basta con continuar el relato. **Referencias usadas**, debajo de la ilustración, muestra las identidades, los gestos y las poses que se utilizaron. Las salas ya iniciadas conservan sus imágenes. **Actualizar imágenes en esta sala** incorpora cambios posteriores.

Los agentes privados de Magic para chat individual y grupal se actualizaron y verificaron. [La prueba de consistencia](24_consistencia_visual.md) describe las generaciones automáticas locales con sus recibos de Worlds. [La prueba anterior de Mara](14_auditoria_ux.md) cubrió la creación, la regeneración completa y el cambio de un único gesto. La comparación de todos los perfiles y la factura del proveedor quedan fuera de ambos ensayos.

## Recorrido

La **ficha visual** reúne los recursos del personaje. **Crear por chat** acompaña al jugador desde su primera idea. La **mesa de edición** sirve para portada y cuerpo completo. En las láminas se puede [cambiar solo la pose 3](09_maquetas_ui.md#cambiar-la-pose-3) o [retocar uno de los ocho gestos](09_maquetas_ui.md#editar-un-gesto) con instrucciones y marcadores.

![Ficha de Mara con sus cuatro plantillas visuales y la referencia de chat](maquetas/ficha-visual.webp)

**Chara Studio se puede abrir con cualquier modelo de imagen.** Solo GPT Image 2.5 y GPT Image 2.6, en sus variantes Flare y Sunburst, pueden usar las imágenes de la ficha como referencia en esta versión. El usuario conserva el modelo que eligió.

## Del retrato a la escena

1. En **Crear por chat**, describes a Mara o eliges una imagen de la galería. Si ya tienes su ficha, pulsas **Imágenes del personaje**. Puedes pedir solo las plantillas que te interesen.
2. Guardas un retrato o la portada. La opción **Usar en chats** permite fijar otra identidad para las próximas conversaciones.
3. Si quieres más variedad, revisas las láminas de gestos o posturas y confirmas sus posiciones. En **Etiquetas de escena** puedes describir los recortes de una lámina personalizada. El agente solo recibe las etiquetas asociadas a las posiciones, nunca las notas privadas de edición.
4. En la conversación, el agente detecta a quién se ve y busca las referencias que correspondan al relato. La aplicación muestra el coste máximo antes de enviar. Al seleccionar una parte de la ficha, la imagen se cobra según las entradas usadas.
5. En **Detalles de la imagen** puedes comprobar a quién se ilustró y qué recursos se usaron. Si falta una identidad necesaria, el texto continúa sin generar ni cobrar una ilustración automática.

## Qué cambia al elegir el modelo

| Acción | GPT Image 2.5 y 2.6 con entrada visual | Otro modelo disponible |
|---|---|---|
| Abrir el estudio, organizar imágenes y elegir portada o referencia | Disponible | Disponible |
| Generar desde una descripción | Disponible | Disponible |
| Editar desde una imagen elegida | Se envían el original y la instrucción si la ruta permite edición | Depende de las herramientas de edición del perfil. Si solo genera por texto, se ofrece esa acción por separado. |
| Ilustrar automáticamente una respuesta con un personaje visible | El agente usa su identidad y los recortes pertinentes | La ilustración automática se omite |
| Turno de personaje sin una identidad visible verificable | Se mantiene el texto sin cobrar imagen | Se mantiene el texto sin cobrar imagen |

Al elegir cualquier modelo distinto de GPT Image 2.5 o 2.6, queda una línea discreta junto al control incluso después de cerrar el selector.

> Este modelo no usará las referencias del personaje.

El aviso desaparece al volver a un modelo compatible. Cambiar el modelo conserva las fichas y el historial. La siguiente ilustración, incluida una regeneración rápida, usa la elección actual de la sala. El jugador puede elegir otro modelo para una sola imagen desde el diálogo de escena.

## Documentación

| Documento | Decisión que explica |
|---|---|
| [24 · Consistencia visual](24_consistencia_visual.md) · [PDF](Consistencia-visual-en-chat.pdf) | Elección automática, pruebas locales de chat individual y de grupo, consumo y ejemplos |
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
