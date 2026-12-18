# Ejemplo de uso · Mara, la cartógrafa

Estos ejemplos ilustran la [propuesta de Chara Studio](README.md). La dirección artística y la regeneración a partir de texto existen hoy. Las instrucciones que dependen de una imagen de entrada requieren la integración visual propuesta. Las [maquetas](09_maquetas_ui.md) simulan la edición con ilustraciones preparadas. Estas instrucciones son ejemplos para validar con generaciones reales.

## Crear una referencia reconocible

La ficha cuenta que Mara vive de vender mapas. Para dibujarla hacen falta rasgos visibles. Este ejemplo distingue lo que debería conservarse de lo que puede variar.

| Parte | Decisión del jugador |
|---|---|
| Identidad | Viajera adulta de rasgos de zorro, pelo cobrizo, mejillas crema, ojos ámbar, orejas erguidas, una media luna bajo su ojo izquierdo y punta de la cola color crema. |
| Silueta | Cuerpo compacto y atlético, hocico corto, orejas altas y una cola larga. |
| Vestuario habitual | Abrigo de viaje verde musgo, bandolera de cuero y botas oscuras. |
| Variante | Abrigo de gala azul marino. |
| Escena | Lugar, acción, emoción, luz y encuadre de ese momento. |

En la ficha se puede pedir una primera imagen con esta dirección artística.

> Dibuja a Mara de cuerpo entero, de pie y en tres cuartos. Deja visibles el rostro, las orejas y la cola. Usa su abrigo verde y la bandolera. Fondo sencillo, luz suave e ilustración de fantasía con líneas nítidas.

Si la imagen representa bien a Mara, pulsar **Usar en chats**. Una foto de rostro sirve para empezar si ya se dispone de ella. Una vista de cuerpo entero aporta más información cuando importan el tamaño, la anatomía o la ropa. Una composición con muchas personas puede introducir detalles de otro sujeto. [NovelAI](https://docs.novelai.net/en/image/precisereference/) y [Recraft](https://www.recraft.ai/blog/character-reference-sheet) ilustran prácticas para preparar referencias.

## Editar a partir de un original

Elegir el dibujo que contiene los rasgos que interesa conservar. Las sugerencias del editor ayudan a describir el cambio. El jugador puede escribir en lenguaje natural sin numerar archivos.

| Acción | Instrucción en la ficha | Comparación útil |
|---|---|---|
| Atuendo | «Cambia únicamente el abrigo por uno de gala azul marino. Conserva el rostro, las marcas, las proporciones y la pose». | Revisar que la media luna siga en el mismo lado y que la ropa no oculte la cola. |
| Expresión | «Dale una sonrisa contenida. Mantén el ángulo de la cabeza, el hocico y el encuadre». | Comparar ojos, mandíbula y distancia entre rasgos. |
| Pose | «Mara despliega un mapa con ambas manos. Conserva el abrigo y su complexión». | Revisar manos, articulaciones y silueta. |
| Vista posterior | «Muestra a Mara desde atrás en tres cuartos, con la misma bandolera y las botas». | El modelo inventará los detalles que la fuente no muestra. Guardar solo los que encajen. |
| Fondo | «Sustituye el fondo por una puerta de piedra al anochecer. Conserva el tamaño y la posición de Mara». | Comprobar encuadre y contorno de las orejas. |

Guardar el abrigo azul como **Abrigo de gala**. Si el rostro empieza a cambiar tras varias ediciones, volver al original y rehacer solo el cambio necesario. Para una serie de expresiones, partir del mismo rostro y mantener el encuadre. Las hojas de vistas son una ayuda opcional. [Edición por instrucciones](https://intercom.help/leonardo-ai/en/articles/11483692-using-omni-models-and-the-inline-editor).

## Crear y corregir una lámina por chat

> **Jugador** — Tengo el retrato de Mara. Quiero verla en movimiento.
>
> **Asistente** — ¿Te sirve una lámina con Mara caminando, leyendo un mapa y siguiendo un rastro?
>
> **Jugador** — Sí. De cuerpo entero, con espacio para la cola.
>
> **Asistente** — Aquí están las tres poses. Puedes tocar una o indicarme su número.
>
> **Jugador** — Cambia la pose 3 por una de pie, de perfil. Conserva la capa y la brújula.
>
> **Asistente** — Preparé una propuesta para la pose 3. Puedes compararla con la anterior o verla en la lámina.

La [demostración de posturas](09_maquetas_ui.md#cambiar-la-pose-3) parte de ese último cambio. Se puede indicar **A · Conservar** en la capa y **B · Cambiar** junto a la mano con la nota «Lleva esta mano a la cintura». Si la selección actual es la pose 2, preguntar «Has elegido la 2 y escribiste la 3. ¿Cuál cambio?» antes de generar. Si el mensaje y la selección coinciden, continuar sin otra pregunta.

| Intención | Ejemplo de instrucción para la imagen | Qué revisar |
|---|---|---|
| Crear una lámina de gestos | «Un solo dibujo con dos filas de cuatro retratos de Mara. Arriba, calma, alegría, tristeza y enojo. Abajo, sorpresa, miedo, asco y picardía. Mantén escala y ángulo, deja margen entre rostros y omite texto y números». | Confirmar que hay ocho rostros completos y que las orejas no invaden otro recuadro. |
| Editar la expresión 5 | «Sustituye la sorpresa por una sonrisa segura y sutil. Conserva la media luna bajo el ojo izquierdo, el pelaje y la inclinación de la cabeza». | Comparar ojos, hocico y marca en el [rostro ampliado](maquetas/comparar-expresion.webp). |
| Editar la pose 3 | «Muestra a Mara de pie, de perfil, con la mano sobre la cintura. Conserva la capa verde, la brújula, el tamaño de la figura y la luz. Deja visibles las botas y la cola». | Revisar el [recorte y su posición en la lámina](maquetas/comparar-pose.webp). Comprobar que las dos primeras figuras permanecen intactas. |

La selección identifica el recorte antes de enviar la petición. El modelo trabaja con la figura elegida. Los [marcadores](03_gpt_generation_and_editing.md#marcadores-y-ediciones-locales) aportan detalles opcionales. Al probar en una sala, [separar identidad, gesto y postura](04_assets_in_chat.md#una-pose-o-un-gesto-para-esta-escena).

## La misma sala con distintos modelos

El jugador incluye a Mara y a Iven en un chat grupal. Iven viste armadura plateada. Para el banquete se eligió el abrigo de gala de Mara. Estos ejemplos muestran qué debería recibir el generador. La aplicación prepara las instrucciones de la escena en inglés siguiendo el formato actual del [turno grupal](../../../../PycharmProjects/magic-worlds-api/scripts/agent_seeds/runtime/character_group_chat.v3.json).

**GPT Image 2.5 o 2.6 con referencias.** Se adjuntan el rostro de Mara, su abrigo de gala y la imagen de Iven en ese orden. La instrucción vincula cada imagen con su función.

> Image 1 defines Mara's face, ears and crescent marking. Image 2 supplies only her navy formal coat. Image 3 defines Iven and his silver armor. Mara stands on the left, handing Iven a sealed letter at the entrance to a candlelit hall. Iven stands on the right. Medium-wide view.

**Otro modelo seleccionado.** El jugador ve el [aviso de generación sin referencias](03_gpt_generation_and_editing.md#aviso-discreto). Se utiliza la descripción de la escena sin adjuntos. El abrigo puede aparecer en el texto si el turno o la instrucción lo describen. El sistema omite los datos de las imágenes guardadas.

> A copper-furred fox traveler with upright ears, amber eyes and a crescent below her left eye wears a navy formal coat. On the left, she hands a sealed letter to a knight in silver armor on the right. They stand at the entrance to a candlelit hall. Medium-wide view.

**Vuelta a un modelo compatible.** La ficha sigue teniendo la misma referencia principal. Si el diálogo aún conserva el atuendo elegido, vuelve a mostrarlo activo. Una imagen del salón vacío utiliza únicamente la descripción, aunque Mara e Iven sigan en el chat.

## Cómo valorar la consistencia

Comparar el original con el retrato, la variante de gala y una escena grupal. Revisar si se reconoce a Mara al cambiar la pose o la luz, si la media luna y la cola se mantienen y si cada personaje conserva su vestuario. Una imagen puede parecerse mucho al original y aun así representar el momento equivocado.

En una referencia de cuerpo entero, una vista y un recorte de cara pueden complementarse. Evitar enviar dos atuendos incompatibles para la misma escena. Si se prepara un recorte transparente, comprobar los bordes y el canal alfa. La [guía de OpenAI](https://developers.openai.com/api/docs/guides/image-generation) reconoce limitaciones de consistencia y composición. La comparación queda en manos del jugador.
