const localized = {
  es: { connect: 'Conectando con tu tienda…', start: '¿Qué te gustaría encontrar?', placeholder: 'Contame qué estás buscando…', send: 'Enviar', stop: 'Detener', searching: 'Buscando en el catálogo…', responding: 'Preparando tu respuesta…', product: 'Ver producto', newChat: 'Nueva conversación', recover: 'Recuperar conversación', error: 'No pudimos completar la consulta. Recuperá la conversación para continuar.', interrupted: 'Respuesta interrumpida', waiting: 'Esperando la conexión con la tienda.', busy: 'Hay una respuesta en curso. Recuperá la conversación en unos segundos.', unavailable: 'No pudimos conectar. Probá nuevamente desde la tienda.', unknownPrice: 'Consultar precio' },
  en: { connect: 'Connecting to your store…', start: 'What would you like to find?', placeholder: 'Tell me what you are looking for…', send: 'Send', stop: 'Stop', searching: 'Searching the catalog…', responding: 'Preparing your answer…', product: 'View product', newChat: 'New conversation', recover: 'Restore conversation', error: 'We could not finish your request. Restore the conversation to continue.', interrupted: 'Interrupted response', waiting: 'Waiting for the store connection.', busy: 'An answer is in progress. Restore the conversation in a few seconds.', unavailable: 'Unable to connect. Please try again from the store.', unknownPrice: 'Ask for price' },
  pt: { connect: 'Conectando com sua loja…', start: 'O que você gostaria de encontrar?', placeholder: 'Conte o que está procurando…', send: 'Enviar', stop: 'Parar', searching: 'Buscando no catálogo…', responding: 'Preparando sua resposta…', product: 'Ver produto', newChat: 'Nova conversa', recover: 'Recuperar conversa', error: 'Não conseguimos concluir. Recupere a conversa para continuar.', interrupted: 'Resposta interrompida', waiting: 'Aguardando conexão com a loja.', busy: 'Uma resposta está em andamento. Recupere a conversa em alguns segundos.', unavailable: 'Não foi possível conectar. Tente novamente pela loja.', unknownPrice: 'Consultar preço' },
};
// Textos de las acciones en la tienda: agregar al carrito y abrir productos o páginas.
const actions = {
  es: { addToCart: 'Agregar al carrito', adding: 'Agregando…', added: 'Agregado al carrito', confirmAdd: '¿Lo agregamos al carrito?', cancel: 'No, gracias', notAdded: 'No se agregó al carrito', opening: 'Abriendo', openFailed: 'No pudimos abrir la página.', addFailed: 'No pudimos agregarlo. Probá de nuevo.', variantRequired: 'Elige la talla o el color en la página del producto.', outOfStock: 'No hay stock de este producto.', notFound: 'No encontramos el producto en la tienda.', soldOut: 'Sin stock', chooseVariant: 'Elige la variante para agregarla.', variantNotChosen: 'No se eligió la variante', expand: 'Agrandar', showMore: 'Mostrar más', shrink: 'Achicar', voiceStart: 'Preguntar por voz', voiceStop: 'Dejar de escuchar', listening: 'Te escucho…', voiceDenied: 'No pudimos usar el micrófono. Revisá el permiso del navegador.', voiceFailed: 'No pudimos entender el audio. Probá de nuevo.', voiceEmpty: 'No escuchamos nada. Probá de nuevo.' },
  en: { addToCart: 'Add to cart', adding: 'Adding…', added: 'Added to cart', confirmAdd: 'Add it to your cart?', cancel: 'No, thanks', notAdded: 'Not added to the cart', opening: 'Opening', openFailed: 'We could not open the page.', addFailed: 'We could not add it. Please try again.', variantRequired: 'Choose a size or color on the product page.', outOfStock: 'This product is out of stock.', notFound: 'We could not find the product in the store.', soldOut: 'Out of stock', chooseVariant: 'Choose the variant to add it.', variantNotChosen: 'No variant was chosen', expand: 'Enlarge', showMore: 'Show more', shrink: 'Shrink', voiceStart: 'Ask by voice', voiceStop: 'Stop listening', listening: 'Listening…', voiceDenied: 'We could not use the microphone. Check the browser permission.', voiceFailed: 'We could not understand the audio. Please try again.', voiceEmpty: 'We did not hear anything. Please try again.' },
  pt: { addToCart: 'Adicionar ao carrinho', adding: 'Adicionando…', added: 'Adicionado ao carrinho', confirmAdd: 'Adicionamos ao carrinho?', cancel: 'Não, obrigado', notAdded: 'Não foi adicionado ao carrinho', opening: 'Abrindo', openFailed: 'Não conseguimos abrir a página.', addFailed: 'Não conseguimos adicionar. Tente novamente.', variantRequired: 'Escolha tamanho ou cor na página do produto.', outOfStock: 'Este produto está sem estoque.', notFound: 'Não encontramos o produto na loja.', soldOut: 'Sem estoque', chooseVariant: 'Escolha a variante para adicionar.', variantNotChosen: 'Nenhuma variante escolhida', expand: 'Aumentar', showMore: 'Mostrar mais', shrink: 'Diminuir', voiceStart: 'Perguntar por voz', voiceStop: 'Parar de ouvir', listening: 'Estou ouvindo…', voiceDenied: 'Não conseguimos usar o microfone. Verifique a permissão do navegador.', voiceFailed: 'Não conseguimos entender o áudio. Tente novamente.', voiceEmpty: 'Não ouvimos nada. Tente novamente.' },
};
export const copy = {
  es: {
    ...localized.es,
    ...actions.es,
    variantLabels: {
      color: 'Elige color',
      size: 'Elige talla',
      talla: 'Elige talla',
      talle: 'Elige talla',
    },
    close: 'Cerrar',
    failed: 'No se pudo completar esta respuesta',
    retry: 'Reintentar consulta',
    error: 'No pudimos completar la consulta. Podés reintentar sin volver a escribirla.',
  },
  en: {
    ...localized.en,
    ...actions.en,
    variantLabels: {},
    close: 'Close',
    failed: 'This answer could not be completed',
    retry: 'Retry request',
    error: 'We could not finish the request. You can retry without typing it again.',
  },
  pt: {
    ...localized.pt,
    ...actions.pt,
    variantLabels: {},
    close: 'Fechar',
    failed: 'Não foi possível concluir esta resposta',
    retry: 'Tentar novamente',
    error: 'Não conseguimos concluir. Você pode tentar novamente sem digitar de novo.',
  },
};
