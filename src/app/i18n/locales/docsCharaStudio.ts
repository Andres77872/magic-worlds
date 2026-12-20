/**
 * Bilingual EN/ES copy for the dedicated Chara Studio documentation view
 * (`#/docs?view=chara-studio`) and its teaser in the Guide
 * (`#/docs?section=character-images`).
 *
 * Kept in its own module and mounted under `docs.charaStudioGuide` in `en.ts` /
 * `es.ts` so `roadmapContent.test.ts` checks key and interpolation parity
 * automatically. Button and template names quoted here are the ones in
 * `charaStudio.ts` and `chatImages.ts`: change them together.
 */
export const docsCharaStudio = {
    en: {
        eyebrow: 'Character images',
        title: 'Chara Studio',
        intro: 'Chara Studio keeps your cover, full-body image, expressions and poses together. The agent uses these references to keep the same character recognizable across illustrated replies.',
        entryTitle: 'Where to find it',
        entryBody: 'Open Assets → Chara Studio in the sidebar, or choose Chara Studio in Edit Character.',
        entryNote: 'Only you can see the studio. Shared copies of a character leave out its private versions and notes.',
        jump: 'On this page',
        openGuide: 'Open full Chara Studio guide',
        showMatches: 'Show matches in Chara Studio',
        emptyTitle: 'Nothing in the Chara Studio guide matches',
        emptyBody: 'Try a different term, or clear the search to see the full Chara Studio guide.',
        labels: {
            copyDirection: 'Copy direction',
            copied: 'Copied',
            copyFailed: 'Copy manually',
            direction: 'Example direction',
            steps: 'Step by step',
            where: 'Where',
            templatesGroup: 'Templates on the visual sheet',
            actionsGroup: 'What each action does',
            limitsGroup: 'What Chara Studio does not do',
            free: 'Free',
            generates: 'Creates an image',
        },
        teaser: {
            summary: 'Save a portrait and label the expressions and poses you want the agent to recognize. You can change one face or pose without replacing the rest.',
            templatesBadge: 'Cover · Full body · Expressions · Poses',
            editBadge: 'Edit one face or pose',
            chatBadge: 'References in chat scenes',
        },
        sections: {
            start: {
                jump: 'Open the studio',
                eyebrow: 'Getting started',
                title: 'Open a character in Chara Studio',
                intro: 'Work on a character or persona you already have, or sketch someone new. Every way in opens the same visual sheet.',
            },
            sheet: {
                jump: 'The visual sheet',
                eyebrow: 'Templates and actions',
                title: 'What the visual sheet holds',
                intro: 'Each template is optional. A proposal never replaces the cover or the chat reference: you choose what to save and what each image is used for.',
            },
            workflows: {
                jump: 'Step-by-step workflows',
                eyebrow: 'In practice',
                title: 'Workflows to try',
                intro: 'Follow the steps in the studio. Where a workflow has an example direction, copy it and adapt it to your character.',
            },
            rules: {
                jump: 'Models, chats and credits',
                eyebrow: 'Good to know',
                title: 'Models, chat scenes and credits',
                intro: 'Which models can use your images, how chats pick them up, and what uses credits.',
            },
        },
        entries: {
            sidebar: {
                title: 'From the sidebar',
                body: 'Open Assets → Chara Studio. Search your characters and personas and open one to work on its images.',
            },
            editor: {
                title: 'From the character editor',
                body: 'In Edit Character, choose Chara Studio. Your unsaved text stays in the editor, and Character card takes you back to it.',
            },
            newCharacter: {
                title: 'Start a new character',
                body: 'New character opens an empty visual sheet. Your choices stay in the draft until you save the character with a name and a species.',
            },
            guided: {
                title: 'Design it in conversation',
                body: 'Create by chat starts from an idea or an image and builds the character with you. You review each image request before it runs.',
            },
        },
        templates: {
            cover: {
                title: 'Cover',
                detail: 'Main portrait',
                body: 'A portrait with clear facial features. Use as cover puts it on the card. It also works as the portrait behind an expression sheet.',
            },
            body: {
                title: 'Full body',
                detail: 'Head to toe',
                body: 'The entire character against a plain backdrop. A good reference for build and clothing.',
            },
            expressions: {
                title: 'Expressions',
                detail: '8 expressions · 1 sheet',
                body: 'Eight close-ups of the same face on white, made from a portrait you choose. After you confirm the frames, you can change one face at a time.',
            },
            poses: {
                title: 'Poses',
                detail: '3 poses · 1 sheet',
                body: 'Three full-body poses on one sheet. Change a single pose and leave the others as they are.',
            },
            more: {
                title: 'Angles, outfits and your own',
                detail: 'Add template',
                body: 'Add template offers Angles, Outfits, Test scene and Custom idea. A custom template keeps its name, a reusable instruction and a grid of columns and rows.',
            },
        },
        actions: {
            create: {
                title: 'Create an image',
                body: 'Start from a description, from an image you uploaded or picked in Gallery, or with references. The generation button shows the price before you confirm.',
            },
            edit: {
                title: 'Edit from an image',
                body: 'Describe the change and get a proposal next to the original. The original is kept. The model you pick has to support editing.',
            },
            compare: {
                title: 'Compare',
                body: 'Switch between Original, Compare and Proposal. Drag the divider or move it with the arrow keys. Nothing changes on the card until you save.',
            },
            save: {
                title: 'Save to sheet',
                body: 'Links a version to the visual sheet. Unlink from sheet removes the link and the file stays in your gallery.',
            },
            reference: {
                title: 'Use in chats',
                body: 'Optionally pin one image as the identity for new chats. Otherwise the agent uses a saved cover, portrait or full-body image.',
            },
            cover: {
                title: 'Use as cover',
                body: 'Changes the cover on the card. New chats can use it automatically unless you pinned a different identity.',
            },
            history: {
                title: 'Image history',
                body: 'Shows work in progress and finished proposals. If the connection drops, Recover request brings the result back without ordering another image.',
            },
        },
        limits: {
            noAuto: {
                title: 'It saves nothing for you',
                body: 'You decide which images to keep. Until you save the character, pending notes and settings live only in the editor.',
            },
            masks: {
                title: 'No painted masks',
                body: 'You point at what to keep or change with markers and notes. Painting over an area is not available.',
            },
            markers: {
                title: 'Markers guide, they do not isolate',
                body: 'Everything outside the selected figure stays untouched. Inside it, a marker tells the model where to look and does not guarantee that only that spot changes.',
            },
            cardTypes: {
                title: 'Characters and personas only',
                body: 'World, item and adventure cards keep their usual image controls.',
            },
        },
        workflows: {
            firstLook: {
                title: 'Create a character’s first images',
                summary: 'Start from an idea or from a picture you already have.',
                direction: 'Help me create a portrait of a character I have in mind.',
                step1: 'Open Chara Studio and choose New character, or Create by chat to design the character in conversation.',
                step2: 'Describe the face, clothing or other distinctive features, or upload an image and open it from Gallery.',
                step3: 'Give the character a name to create an image. Check the model and the price, then confirm.',
                step4: 'Compare the proposal and choose Save to sheet. Saving the character also needs a species.',
            },
            expressions: {
                title: 'Make eight expressions from a portrait',
                summary: 'One sheet with eight close-ups of the same face.',
                direction: 'Eight centered close-ups of the same face on pure white. Top row, calm, joy, sadness and anger. Bottom row, surprise, fear, disgust and mischief.',
                step1: 'Open Expressions and select Choose a portrait. You can also pick an image under Cover and move to Expressions.',
                step2: 'Check the portrait, the direction, the model and the price, then generate.',
                step3: 'Review the eight faces. Check that the hair, ears and chin fit inside each frame and adjust the boundaries if they do not.',
                step4: 'Choose Confirm positions and save. Saving positions is free and lets you edit one face at a time.',
            },
            oneExpression: {
                title: 'Change one expression',
                summary: 'Redraw a single face and leave the other seven as they are.',
                direction: 'Give them a confident smile, preserving the eyes and facial markings.',
                step1: 'Open Expressions. If the sheet is not on the card yet, choose Open previous generations.',
                step2: 'Choose Edit one expression and pick a face, for example face 5.',
                step3: 'Pick Smile, write your own direction, or leave the field blank to redraw the same expression.',
                step4: 'Check the price, compare the crop and choose Apply only to expression 5. The sheet is saved as another version.',
            },
            regenerate: {
                title: 'Regenerate the whole sheet',
                summary: 'Change the reference, the order or the direction for all eight faces.',
                direction: 'Make each expression more pronounced.',
                step1: 'Choose Regenerate all 8 above the sheet.',
                step2: 'Check the original portrait, or choose Change reference to use another image.',
                step3: 'Adjust the eight numbered expressions and the direction for the whole set, then generate.',
                step4: 'Compare both sheets. Go back to the previous sheet or confirm the new frames.',
            },
            onePose: {
                title: 'Change one pose',
                summary: 'Edit a single figure on a pose sheet with a direction and markers.',
                direction: 'Show the character standing in profile, preserving the outfit.',
                step1: 'Open Poses. The first time you open a sheet, choose Review positions and confirm them.',
                step2: 'Select the figure with the pointer or type its number, for example 3.',
                step3: 'Press M to add a marker. Choose Keep or Change and save the note with Enter.',
                step4: 'Check the price, compare the figure and open Proposal to see the whole sheet. Choose Apply only to pose 3. Undo brings back the previous version and its notes.',
            },
            outfit: {
                title: 'Change an outfit and keep the original',
                summary: 'Edit an image and save the result as a version with its own name.',
                direction: 'Change only the outfit. Keep the face and distinctive features.',
                step1: 'Open Cover or Full body and choose the image you want to edit.',
                step2: 'Pick a model that can edit from an image and describe the change.',
                step3: 'Compare the result with the original.',
                step4: 'Save it as a new version and name it. The cover and the chat reference stay as they were.',
            },
            chat: {
                title: 'Illustrate a chat reply with your character',
                summary: 'The agent chooses images for the people in the scene while you continue the story.',
                step1: 'Save a cover, portrait or full-body image. Check the thumbnails under Scene references on the card.',
                step2: 'For a custom sheet, open Expressions or Poses and use Scene labels to describe each position. Standard sheets have labels already.',
                step3: 'Open Try in chat and choose a conversation or start a new one. To bring later artwork into an older chat, use Update images in this chat.',
                step4: 'Keep generated images on and use a model that accepts references. Check the maximum cost and send a story message.',
                step5: 'Open Image details under a reply. References used shows the identities and crops the agent chose. You can check the price under About this image.',
            },
            assistant: {
                title: 'Ask an assistant to prepare an image',
                summary: 'Start from General assistant or from the card assistant and come back to the same conversation.',
                direction: 'Change expression 5 on Mara’s sheet to a smile',
                generalAssistant: 'General assistant',
                cardAssistant: 'Card assistant',
                step1: 'In General assistant, open Context and turn on Library, Read and search cards and Create and edit cards. The card assistant uses the card you have open.',
                step2: 'Write the request and choose Chara Studio to prepare the image without sending a message. If you send it, look for Prepare or Use reply as art direction in the conversation.',
                step3: 'Check the character, the template, the position and the action: Create, Edit, Regenerate or Organize.',
                step4: 'Review the direction, the model and the price before you generate. Compare the result and choose what to keep. Back to the assistant returns to the same thread.',
            },
        },
        rules: {
            models: {
                title: 'References need GPT Image 2.5 or 2.6',
                body: 'You can open Chara Studio with any image model. Only GPT Image 2.5 and GPT Image 2.6, in their Flare and Sunburst variants, can use the character’s images as references. With another model you generate from text and keep every image. A notice next to the model says “This model won’t use character references.”',
            },
            rooms: {
                title: 'Each chat keeps its own selection',
                body: 'Each new chat keeps a copy of its reference list. Update images in this chat brings in changes from the cards. Earlier illustrations stay as they were.',
            },
            automatic: {
                title: 'Automatic scenes use references for visible characters',
                body: 'The agent identifies who is visible and matches their expression and pose to the story. If a necessary identity is missing or the model cannot use references, the reply continues without an image charge.',
            },
            sent: {
                title: 'What leaves the app',
                body: 'The image provider receives only the images and crops used for that scene. Each visible character gets an identity first. Expressions and poses use any remaining inputs the model supports.',
            },
            price: {
                title: 'You see the price first',
                body: 'The generation button shows the price in credits. The original and each crop you include count as input images and raise it. Refresh price updates the quote without ordering an image.',
            },
            free: {
                title: 'What is free',
                body: 'Comparing, organizing, saving a version to the sheet, confirming positions, undoing and reloading a preview do not order an image or use credits.',
            },
            billing: {
                title: 'Text and images are billed separately',
                body: 'A message you send to an assistant and the image it prepares each have their own price. Create by chat is billed like the card assistant.',
            },
            ownKey: {
                title: 'Your own fal key',
                body: 'A personal image profile needs HTTPS and keeps the key in this tab’s memory. The provider may charge you for the image even when the app’s price is zero.',
            },
        },
    },
    es: {
        eyebrow: 'Imágenes del personaje',
        title: 'Chara Studio',
        intro: 'Chara Studio reúne la portada, el cuerpo entero, las expresiones y las poses. El agente usa esas referencias para que cada personaje sea reconocible en las ilustraciones del chat.',
        entryTitle: 'Dónde está',
        entryBody: 'Abre Recursos → Chara Studio en la barra lateral, o pulsa Chara Studio en Editar personaje.',
        entryNote: 'Solo tú puedes ver el estudio. Las copias compartidas de un personaje omiten sus versiones privadas y sus notas.',
        jump: 'En esta página',
        openGuide: 'Abrir la guía completa de Chara Studio',
        showMatches: 'Ver coincidencias en Chara Studio',
        emptyTitle: 'Nada en la guía de Chara Studio coincide',
        emptyBody: 'Prueba otro término o limpia la búsqueda para ver toda la guía de Chara Studio.',
        labels: {
            copyDirection: 'Copiar indicación',
            copied: 'Copiado',
            copyFailed: 'Copia manualmente',
            direction: 'Indicación de ejemplo',
            steps: 'Paso a paso',
            where: 'Dónde',
            templatesGroup: 'Plantillas de la ficha visual',
            actionsGroup: 'Qué hace cada acción',
            limitsGroup: 'Qué no hace Chara Studio',
            free: 'Gratis',
            generates: 'Crea una imagen',
        },
        teaser: {
            summary: 'Guarda un retrato y revisa los gestos y las posturas que reconocerá el agente. Puedes cambiar un rostro o una postura sin sustituir los demás.',
            templatesBadge: 'Portada · Cuerpo completo · Expresiones · Posturas',
            editBadge: 'Cambia un gesto o una postura',
            chatBadge: 'Referencias en escenas de chat',
        },
        sections: {
            start: {
                jump: 'Abrir el estudio',
                eyebrow: 'Primeros pasos',
                title: 'Abre un personaje en Chara Studio',
                intro: 'Trabaja en un personaje o una persona que ya tienes, o empieza uno nuevo. Todas las entradas abren la misma ficha visual.',
            },
            sheet: {
                jump: 'La ficha visual',
                eyebrow: 'Plantillas y acciones',
                title: 'Qué contiene la ficha visual',
                intro: 'Cada plantilla es opcional. Una propuesta nunca sustituye la portada ni la referencia para chats: tú eliges qué guardar y para qué se usa cada imagen.',
            },
            workflows: {
                jump: 'Recorridos paso a paso',
                eyebrow: 'En la práctica',
                title: 'Recorridos para probar',
                intro: 'Sigue los pasos en el estudio. Cuando un recorrido trae una indicación de ejemplo, cópiala y adáptala a tu personaje.',
            },
            rules: {
                jump: 'Modelos, chats y créditos',
                eyebrow: 'Conviene saber',
                title: 'Modelos, escenas de chat y créditos',
                intro: 'Qué modelos pueden usar tus imágenes, cómo las toman los chats y qué consume créditos.',
            },
        },
        entries: {
            sidebar: {
                title: 'Desde la barra lateral',
                body: 'Abre Recursos → Chara Studio. Busca entre tus personajes y personas y abre uno para trabajar en sus imágenes.',
            },
            editor: {
                title: 'Desde el editor de personaje',
                body: 'En Editar personaje, pulsa Chara Studio. El texto sin guardar se queda en el editor y Ficha de personaje te devuelve a él.',
            },
            newCharacter: {
                title: 'Empieza un personaje nuevo',
                body: 'Nuevo personaje abre una ficha visual vacía. Tus elecciones se quedan en el borrador hasta que guardes la ficha con un nombre y una especie.',
            },
            guided: {
                title: 'Diséñalo conversando',
                body: 'Crear por chat parte de una idea o de una imagen y construye el personaje contigo. Revisas cada solicitud de imagen antes de generarla.',
            },
        },
        templates: {
            cover: {
                title: 'Portada',
                detail: 'Retrato principal',
                body: 'Un retrato con los rasgos bien definidos. Usar de portada lo pone en la ficha. También sirve como retrato de origen de una lámina de expresiones.',
            },
            body: {
                title: 'Cuerpo completo',
                detail: 'De pies a cabeza',
                body: 'El personaje entero sobre fondo liso. Una buena referencia para la complexión y la ropa.',
            },
            expressions: {
                title: 'Expresiones',
                detail: '8 gestos · 1 lámina',
                body: 'Ocho primeros planos del mismo rostro sobre blanco, creados a partir del retrato que elijas. Después de confirmar los recuadros puedes cambiar un gesto cada vez.',
            },
            poses: {
                title: 'Posturas',
                detail: '3 poses · 1 lámina',
                body: 'Tres poses de cuerpo entero en una lámina. Cambia una sola y deja las demás como están.',
            },
            more: {
                title: 'Ángulos, atuendos y las tuyas',
                detail: 'Añadir plantilla',
                body: 'Añadir plantilla ofrece Ángulos, Atuendos, Escena de prueba e Idea propia. Una plantilla propia guarda su nombre, una instrucción reutilizable y una cuadrícula de columnas y filas.',
            },
        },
        actions: {
            create: {
                title: 'Crear una imagen',
                body: 'Parte de una descripción, de una imagen que subiste o elegiste en Galería, o de referencias. El botón de generación muestra el precio antes de confirmar.',
            },
            edit: {
                title: 'Editar desde una imagen',
                body: 'Describe el cambio y recibe una propuesta junto al original. El original se conserva. El modelo que elijas tiene que admitir edición.',
            },
            compare: {
                title: 'Comparar',
                body: 'Alterna entre Original, Comparar y Propuesta. Arrastra la división o muévela con las flechas. Nada cambia en la ficha hasta que guardas.',
            },
            save: {
                title: 'Guardar en ficha',
                body: 'Enlaza una versión a la ficha visual. Quitar de la ficha retira el vínculo y el archivo sigue en tu galería.',
            },
            reference: {
                title: 'Usar en chats',
                body: 'Puedes fijar una imagen como identidad para los chats nuevos. Si no lo haces, el agente usa una portada, un retrato o una imagen de cuerpo entero guardados.',
            },
            cover: {
                title: 'Usar de portada',
                body: 'Cambia la portada de la ficha. Los chats nuevos pueden usarla automáticamente si no has fijado otra identidad.',
            },
            history: {
                title: 'Historial de imágenes',
                body: 'Muestra los trabajos en curso y las propuestas terminadas. Si se pierde la conexión, Recuperar solicitud trae el resultado sin encargar otra imagen.',
            },
        },
        limits: {
            noAuto: {
                title: 'No guarda nada por ti',
                body: 'Tú decides qué imágenes guardar. Hasta que guardes la ficha, las notas y los ajustes pendientes solo viven en el editor.',
            },
            masks: {
                title: 'Sin máscaras pintadas',
                body: 'Señalas qué conservar o cambiar con marcadores y notas. Pintar sobre una zona no está disponible.',
            },
            markers: {
                title: 'Los marcadores orientan, no aíslan',
                body: 'Todo lo que queda fuera de la figura elegida se conserva intacto. Dentro de ella, un marcador indica al modelo dónde mirar y no garantiza que solo cambie ese punto.',
            },
            cardTypes: {
                title: 'Solo personajes y personas',
                body: 'Las cartas de mundo, objeto y aventura conservan sus controles de imagen habituales.',
            },
        },
        workflows: {
            firstLook: {
                title: 'Crea las primeras imágenes de un personaje',
                summary: 'Parte de una idea o de una imagen que ya tienes.',
                direction: 'Ayúdame a crear un retrato de un personaje que tengo en mente.',
                step1: 'Abre Chara Studio y elige Nuevo personaje, o Crear por chat para diseñarlo conversando.',
                step2: 'Describe el rostro, la ropa u otros rasgos distintivos, o sube una imagen y ábrela desde Galería.',
                step3: 'Dale un nombre al personaje para crear la imagen. Comprueba el modelo y el precio y confirma.',
                step4: 'Compara la propuesta y pulsa Guardar en ficha. Para guardar la ficha también hace falta una especie.',
            },
            expressions: {
                title: 'Crea ocho expresiones a partir de un retrato',
                summary: 'Una lámina con ocho primeros planos del mismo rostro.',
                direction: 'Ocho primeros planos del mismo rostro, centrados sobre blanco puro. Arriba, calma, alegría, tristeza y enojo. Abajo, sorpresa, miedo, asco y picardía.',
                step1: 'Abre Expresiones y pulsa Elegir retrato. También puedes elegir una imagen en Portada y pasar a Expresiones.',
                step2: 'Comprueba el retrato, la indicación, el modelo y el precio y genera.',
                step3: 'Revisa los ocho rostros. Comprueba que el pelo, las orejas y la barbilla caben en cada recuadro y ajústalos si hace falta.',
                step4: 'Pulsa Confirmar posiciones y guardar. Guardar las posiciones es gratis y permite cambiar un gesto cada vez.',
            },
            oneExpression: {
                title: 'Cambia un gesto',
                summary: 'Redibuja un solo rostro y deja los otros siete como están.',
                direction: 'Cambia el gesto por una sonrisa segura. Conserva los ojos y las marcas del rostro.',
                step1: 'Abre Expresiones. Si la lámina todavía no está en la ficha, pulsa Ver generaciones anteriores.',
                step2: 'Pulsa Cambiar un gesto y elige un rostro, por ejemplo el 5.',
                step3: 'Elige Sonrisa, escribe tu propia indicación o deja el campo vacío para redibujar el mismo gesto.',
                step4: 'Comprueba el precio, compara el recorte y pulsa Aplicar solo a la expresión 5. La lámina se guarda como otra versión.',
            },
            regenerate: {
                title: 'Regenera la lámina completa',
                summary: 'Cambia la referencia, el orden o la indicación de los ocho rostros.',
                direction: 'Exagera un poco más cada gesto.',
                step1: 'Pulsa Regenerar los 8 encima de la lámina.',
                step2: 'Comprueba el retrato de origen, o pulsa Cambiar referencia para usar otra imagen.',
                step3: 'Ajusta los ocho gestos numerados y la indicación de todo el conjunto, y genera.',
                step4: 'Compara ambas láminas. Vuelve a la lámina anterior o confirma los nuevos recuadros.',
            },
            onePose: {
                title: 'Cambia una postura',
                summary: 'Edita una sola figura de una lámina de posturas con una indicación y marcadores.',
                direction: 'Muestra al personaje de pie, de perfil. Conserva el atuendo.',
                step1: 'Abre Posturas. La primera vez que abras una lámina, pulsa Revisar posiciones y confírmalas.',
                step2: 'Elige la figura con el puntero o escribe su número, por ejemplo el 3.',
                step3: 'Pulsa M para añadir un marcador. Elige Conservar o Cambiar y guarda la nota con Enter.',
                step4: 'Comprueba el precio, compara la figura y abre Propuesta para ver la lámina entera. Pulsa Aplicar solo a la pose 3. Deshacer recupera la versión anterior y sus notas.',
            },
            outfit: {
                title: 'Cambia un atuendo y conserva el original',
                summary: 'Edita una imagen y guarda el resultado como una versión con su propio nombre.',
                direction: 'Cambia solo el atuendo. Conserva el rostro y los rasgos distintivos.',
                step1: 'Abre Portada o Cuerpo completo y elige la imagen que quieres editar.',
                step2: 'Elige un modelo que pueda editar desde una imagen y describe el cambio.',
                step3: 'Compara el resultado con el original.',
                step4: 'Guárdalo como una versión nueva y ponle nombre. La portada y la referencia para chats siguen como estaban.',
            },
            chat: {
                title: 'Ilustra una respuesta del chat con tu personaje',
                summary: 'El agente elige las referencias de quienes aparecen en la escena mientras tú continúas el relato.',
                step1: 'Guarda una portada, un retrato o una imagen de cuerpo entero. Revisa las miniaturas de Referencias de escena en la ficha.',
                step2: 'En una lámina personalizada, abre Expresiones o Posturas y describe cada posición en Etiquetas de escena. Las láminas estándar ya llevan etiquetas.',
                step3: 'Abre Probar en chat y elige una conversación o inicia otra. Para incorporar cambios posteriores a una sala anterior, usa Actualizar imágenes en esta sala.',
                step4: 'Con las imágenes activadas y un modelo que admita referencias, revisa el coste máximo y envía un mensaje del relato.',
                step5: 'Abre Detalles de la imagen bajo la respuesta. En Referencias usadas verás las identidades y los recortes que eligió el agente. También puedes consultar el importe.',
            },
            assistant: {
                title: 'Pide a un asistente que prepare una imagen',
                summary: 'Empieza desde el Asistente general o desde el asistente de cartas y vuelve a la misma conversación.',
                direction: 'Cambia el gesto 5 de Mara por una sonrisa',
                generalAssistant: 'Asistente general',
                cardAssistant: 'Asistente de cartas',
                step1: 'En el Asistente general, abre Contexto y activa Biblioteca, Leer y buscar tarjetas y Crear y editar tarjetas. El asistente de cartas usa la ficha que tienes abierta.',
                step2: 'Escribe la petición y pulsa Chara Studio para preparar la imagen sin enviar un mensaje. Si lo envías, busca Preparar o Usar respuesta como indicación en la conversación.',
                step3: 'Comprueba el personaje, la plantilla, la posición y la acción: Crear, Editar, Regenerar u Organizar.',
                step4: 'Revisa la indicación, el modelo y el precio antes de generar. Compara el resultado y elige qué conservar. Volver al asistente regresa al mismo hilo.',
            },
        },
        rules: {
            models: {
                title: 'Las referencias necesitan GPT Image 2.5 o 2.6',
                body: 'Puedes abrir Chara Studio con cualquier modelo de imagen. Solo GPT Image 2.5 y GPT Image 2.6, en sus variantes Flare y Sunburst, pueden usar las imágenes del personaje como referencia. Con otro modelo generas a partir de texto y conservas todas las imágenes. Un aviso junto al modelo dice «Este modelo no usará las referencias del personaje.»',
            },
            rooms: {
                title: 'Cada chat conserva su selección',
                body: 'Las salas nuevas conservan una copia de sus referencias. Actualizar imágenes en esta sala incorpora los cambios de las fichas y mantiene las ilustraciones anteriores.',
            },
            automatic: {
                title: 'Las escenas automáticas usan referencias de quienes aparecen',
                body: 'El agente identifica a quién se ve y elige los gestos y las posturas según el relato. Si falta una identidad necesaria o el modelo no admite referencias, la respuesta continúa sin cobrar una imagen.',
            },
            sent: {
                title: 'Qué sale de la app',
                body: 'El proveedor de imagen recibe las referencias y los recortes usados en esa escena. Las identidades tienen prioridad. El agente puede añadir expresiones y posturas si el modelo admite más entradas.',
            },
            price: {
                title: 'Ves el precio antes',
                body: 'El botón de generación muestra el precio en créditos. El original y cada recorte que incluyes cuentan como imágenes de entrada y lo suben. Actualizar precio renueva la cotización sin encargar una imagen.',
            },
            free: {
                title: 'Qué es gratis',
                body: 'Comparar, organizar, guardar una versión en la ficha, confirmar posiciones, deshacer y recargar una vista previa no encargan una imagen ni consumen créditos.',
            },
            billing: {
                title: 'El texto y las imágenes se cobran por separado',
                body: 'Un mensaje que envías a un asistente y la imagen que prepara tienen cada uno su precio. Crear por chat se cobra como el asistente de cartas.',
            },
            ownKey: {
                title: 'Tu propia clave de fal',
                body: 'Un perfil de imagen personal requiere HTTPS y guarda la clave en la memoria de esta pestaña. El proveedor puede cobrarte la imagen aunque el precio de la app sea cero.',
            },
        },
    },
} as const
