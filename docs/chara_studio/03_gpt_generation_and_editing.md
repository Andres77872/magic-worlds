# Compatibilidad de las referencias visuales

**Propuesta de producto · [MW-25](https://arz.youtrack.cloud/issue/MW-25)**

**El modelo de imagen elegido para cada solicitud determina si se envían referencias de personaje.** La regla incluye GPT Image 2.5 y GPT Image 2.6, tanto Flare como Sunburst. El estudio, la organización de los recursos y la elección de portada y referencia siguen disponibles con cualquier modelo. Una imagen subida o creada con otro modelo también puede ser una buena referencia.

## Qué se envía

| Situación | Comportamiento propuesto |
|---|---|
| GPT Image 2.5 o 2.6, operación visual habilitada, personaje visible con referencia autorizada | Enviar la descripción de la escena y la imagen elegida para ese personaje. |
| Mismos modelos, personaje sin referencia o escena sin personajes | Generar a partir de texto. La falta de una referencia es normal. |
| Otro modelo válido para esa pantalla | Generar con el modelo seleccionado y la descripción habitual. Omitir las entradas visuales de Chara, sus identificadores y cualquier instrucción que presuponga imágenes adjuntas. Mostrar el aviso discreto. |
| Perfil de una versión admitida cuya ruta solo permite texto | Mantener disponible la generación de imágenes desde texto. Indicar que esta configuración no admite referencias. |
| Imágenes automáticas desactivadas | Respetar la preferencia y omitir el trabajo automático. Mostrar la ayuda al elegir modelo y en las acciones manuales. Con el control de imágenes oculto, dejar libre el espacio de escritura. |
| Perfil desconocido, cargando, sin clave, sin tarifa o rechazado | Usar el estado de carga o recuperación existente. No confundirlo con una incompatibilidad ni prometer una operación disponible. |

**Edición en la ficha.** El botón **Editar imagen** depende de que el perfil pueda editar el original elegido. La primera integración propuesta utiliza las operaciones de fal para las cuatro variantes de GPT. Conservar cualquier otra herramienta del estudio que admita el perfil. Si solo genera desde texto, ofrecer **Generar desde texto** por separado y guardar el borrador de edición. El cambio de modelo nunca envía la instrucción pendiente.

## Aviso discreto

Mostrar una sola línea de ayuda con el tratamiento de texto secundario de Reverie. Debe verse al cerrar el selector, funcionar con teclado y poder ocupar dos renglones en móvil sin truncarse. No requiere confirmación. Evitar ventanas, avisos rojos, mensajes del asistente y notificaciones repetidas por turno.

| Contexto | Español | Inglés |
|---|---|---|
| Se elige otro modelo | Este modelo no usará las referencias del personaje. | This model won’t use character references. |
| Versión admitida, ruta sin entrada visual | Este perfil genera imágenes solo desde texto. | This profile generates images from text only. |
| Ayuda ampliada al abrir el selector | Para usar referencias, elige GPT Image 2.5 o 2.6. | Choose GPT Image 2.5 or 2.6 to use references. |
| Edición desde imagen no disponible | Puedes generar otra imagen desde texto. Conservaremos el original. | You can generate a new image from text. We’ll keep the original. |
| Detalle de una escena generada por texto | Generada solo con texto. | Generated from text only. |
| Detalle de una escena con referencias | Referencias usadas · Mara e Iven | References used · Mara and Iven |

**Ubicación.** En la ficha, situar la ayuda bajo el selector de imagen. En la sala, mantener [ChatImageControl](../../src/features/interaction/components/ChatImageControl.tsx) como selector. Colocar la ayuda en el espacio `notice` de [ChatComposer](../../src/features/interaction/components/ChatComposer.tsx) que el [panel del chat](../../src/features/interaction/components/InteractionCenterPanel.tsx) ya usa para las claves y el coste. Se mantiene legible con la barra plegada. En [Imagen de escena](../../src/features/interaction/components/ChatImageDetailsDialog.tsx), situarla junto al modelo de esa regeneración. En [Ajustes de IA](../../src/features/aiSettings/ImagesTab.tsx), explicar que se aplica a los chats que siguen el valor predeterminado.

**Ejemplo con el mismo proveedor.** En una sala con Mara, el jugador pasa de GPT Image 2.5 Sunburst a Krea 2 Turbo, ambos en fal. Al cerrar el menú, el compositor queda así.

```text
Este modelo no usará las referencias del personaje.
[ Escribe tu mensaje…                          ]  [ Enviar ]
  Imágenes activadas   [ Krea 2 Turbo ▾ ]
```

La próxima escena usa texto. Elegir después GPT Image 2.6 Flare retira la indicación. Si Mara está en plano, su referencia vuelve a utilizarse. Este ejemplo supone que los tres perfiles están disponibles para esa cuenta.

**Duración.** Mostrar la línea al resolver un modelo incompatible, también si se hereda o se vuelve a abrir el chat. Mantenerla mientras se use ese modelo, sin repetirla bajo cada ilustración. Al elegir uno compatible, retirarla y recuperar las selecciones guardadas. Si no se pudo guardar el cambio, restaurar el estado del modelo anterior junto al error habitual. Anunciar el cambio una vez con el mecanismo accesible del selector.

El contenido de ayuda de [ImageModelPickerView](../../src/features/imageProfiles/ImageModelPickerView.tsx) se muestra dentro del [menú del selector](../../src/ui/components/ai/PickerView.tsx). Usarlo para la explicación ampliada. La línea breve debe quedar en la pantalla que contiene el selector porque el menú normalmente se cierra al elegir.

## Cómo resolver el modelo sin duplicar lógica

Usar el perfil efectivo de la operación. En la ficha manda la elección del editor. En un turno automático y en **Regenerar** desde el mensaje cuenta el modelo de imagen actual de la sala o el predeterminado que hereda. El diálogo parte de ese mismo valor y permite cambiarlo para una única solicitud. El modelo de texto, el nombre personalizado del perfil, el proveedor por sí solo y el modelo que produjo el dibujo original no deciden la compatibilidad.

En [Imagen de escena](../../src/features/interaction/components/ChatImageDetailsDialog.tsx), sustituir el `Select` actual por el [ImageModelPicker](../../src/features/imageProfiles/ImageModelPicker.tsx) que ya usa el proyecto. Usar `value` y `onChange` para la elección local y `offered` para los perfiles admitidos en el chat. Así se conserva el acceso a las claves y a la lista compartida sin modificar las preferencias.

La propuesta es que el [catálogo](../../../../PycharmProjects/magic-worlds-api/src/services/image_generation/catalog.py) declare en cada [perfil](../../src/shared/types/imageProfile.types.ts) si admite referencias de personaje y edición en su ruta. Obtener esa información con la lectura compartida actual. El servidor vuelve a comprobar el identificador exacto y la operación al preparar el trabajo. Si el perfil cambia tras la selección, actualizar el aviso y la cotización antes de enviar datos o cobrar. No cambiar el modelo, proveedor ni pagador por cuenta del jugador.

| Variante en fal | Identificador registrado para generar | Operación visual documentada que falta conectar |
|---|---|---|
| 2.5 Flare | `openai/gpt-image-2.5/flare/text-to-image` | [2.5 Flare Edit](https://fal.ai/models/openai/gpt-image-2.5/flare/edit/api) |
| 2.5 Sunburst | `openai/gpt-image-2.5/sunburst/text-to-image` | [2.5 Sunburst Edit](https://fal.ai/models/openai/gpt-image-2.5/sunburst/edit/api) |
| 2.6 Flare | `openai/gpt-image-2.6/flare/text-to-image` | [2.6 Flare Edit](https://fal.ai/models/openai/gpt-image-2.6/flare/edit/api) |
| 2.6 Sunburst | `openai/gpt-image-2.6/sunburst/text-to-image` | [2.6 Sunburst Edit](https://fal.ai/models/openai/gpt-image-2.6/sunburst/edit/api) |

Las cuatro rutas de edición de fal aceptan `image_urls` y admiten hasta 16 imágenes por solicitud. Ese límite del proveedor se aplica a la solicitud completa, incluida la fuente. La ficha puede conservar más imágenes. Si la selección excede la capacidad real, indicar qué debe ajustarse antes de generar y evitar descartes silenciosos.

El catálogo también identifica las variantes de OpenRouter con el formato `openai/gpt-image-2.6-flare`. Su [API de imágenes](https://openrouter.ai/docs/guides/overview/multimodal/image-generation) describe `input_references` según el modelo y la ruta. El [motor de escenas](../../../../PycharmProjects/magic-worlds-api/src/services/image_generation/engine.py) actual exige fal. Se mantiene esa disponibilidad. Un modelo que el chat ya rechaza no pasa a ser utilizable por el hecho de omitir referencias.

## Coste y disponibilidad real

En la comprobación local del [piloto Plus 10](../../../../PycharmProjects/magic-worlds-api/src/services/billing/plus10.py), la generación desde texto a calidad baja devolvió estos créditos de plataforma para Flare y Sunburst.

| Versión | Retrato 3:4 | Escena 16:9 | Operación visual de fal |
|---|---:|---:|---|
| GPT Image 2.5 | 3 | 1 | Tarifa pendiente |
| GPT Image 2.6 | 5 | 3 | Tarifa pendiente |

Reutilizar la [cotización de la ficha](../../src/features/credits/MediaCreditHint.tsx) y el [cálculo de escena](../../src/features/credits/imagePrice.ts). El [contrato de cotización](../../src/shared/types/credits.types.ts) todavía distingue solo la generación de ficha y la música. Para ofrecer una operación visual, la interfaz y el servidor deben distinguir su precio del que corresponde a generar por texto. Las tarifas anteriores solo describen la generación por texto. Si falta precio para una operación solicitada, conservar la selección, explicar la indisponibilidad de esa imagen y permitir que continúe la conversación. No cobrar una segunda generación como recuperación automática.

La [guía de OpenAI](https://developers.openai.com/api/docs/guides/image-generation) describe ambas versiones y las limitaciones de continuidad visual. La compatibilidad permite enviar referencias. La semejanza efectiva del personaje requiere comprobar resultados reales.
