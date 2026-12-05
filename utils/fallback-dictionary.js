'use strict';

// Normaliza el texto para reconocer mensajes.
function normalizar(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!.,;:()[\]{}"'`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Detecta la intención principal.
function detectarIntencion(texto) {
  const t = normalizar(texto);

  if (!t) return 'vacio';

  if (/^(hola|holaa+|buenas|buenos dias|buenas tardes|buenas noches|hey|ey|que tal|saludos)(\s|$)/.test(t)) {
    return 'saludo';
  }

  if (/^(ok|okay|okey|a okey|ah ok|ah okey|vale|esta bien|de acuerdo|entiendo|ya veo|claro|perfecto|bueno|sip|si|ajam|mmm)(\s|$)/.test(t)) {
    return 'confirmacion';
  }

  if (/\b(gracias|muchas gracias|te agradezco|agradecido|agradecida)\b/.test(t)) {
    return 'agradecimiento';
  }

  if (/\b(adios|hasta luego|nos vemos|chao|bye|hasta pronto|me voy)\b/.test(t)) {
    return 'despedida';
  }

  if (/\b(jajaja|jejeje|jijiji|lol|xd|😂|🤣)\b/.test(t)) {
    return 'risa';
  }

  if (/\b(precio|cuanto cuesta|cuanto vale|cuanto cobran|tarifa|costo|presupuesto)\b/.test(t)) {
    return 'precio';
  }

  if (/\b(horario|horarios|abren|abierto|abren hoy|cierran|a que hora|que hora trabajan)\b/.test(t)) {
    return 'horario';
  }

  if (/\b(comprar|compra|pedido|pedir|quiero uno|quiero una|contratar|reservar|reservacion)\b/.test(t)) {
    return 'compra';
  }

  if (/\b(problema|queja|reclamo|molesto|molesta|enojado|enojada|mal servicio|no funciona|fallo|error)\b/.test(t)) {
    return 'queja';
  }

  if (/\b(ayuda|ayudame|necesito ayuda|como funciona|como hago|puedes ayudarme)\b/.test(t)) {
    return 'ayuda';
  }

  if (/\b(triste|solo|sola|me siento mal|estoy mal|preocupado|preocupada|ansioso|ansiosa|no tengo ganas)\b/.test(t)) {
    return 'emocion';
  }

  if (/\b(quien eres|que eres|eres una ia|eres un bot|eres real)\b/.test(t)) {
    return 'identidad';
  }

  if (/\?$/.test(String(texto || '').trim()) ||
      /^(que|como|cuando|donde|por que|porque|quien|cual|cuanto|puedes|tienes|sabes|es posible)\b/.test(t)) {
    return 'pregunta';
  }

  return 'conversacion';
}

const RESPUESTAS = {
  amigos: {
    saludo: [
      '¡Holaaa! 😊 ¿Cómo va todo?',
      '¡Hey! Qué bueno leerte. ¿Cómo estás?',
      '¡Hola! Cuéntame, ¿qué tal tu día?',
      '¡Buenas! ¿Qué me cuentas hoy?'
    ],

    confirmacion: [
      '¡Claro! 😊',
      '¡Perfecto! Te sigo.',
      'Vale, aquí seguimos. 😄',
      'Entendido. ¿Qué más me cuentas?',
      'Jajaja, sí, te entiendo.'
    ],

    agradecimiento: [
      '¡De nada! 😊 Aquí estoy.',
      'No tienes que agradecerme. Me alegra ayudarte.',
      '¡Con gusto! ¿Qué más necesitas?',
      'Para eso estamos. 😄'
    ],

    despedida: [
      '¡Cuídate mucho! Hablamos luego. 😊',
      '¡Hasta pronto! Que tengas un buen día.',
      'Nos leemos después. ¡Cuídate!',
      '¡Chao! Aquí estaré cuando quieras conversar.'
    ],

    risa: [
      'Jajajaja 😂',
      '¡Me sacaste una sonrisa! 😄',
      'Jajaja, qué bueno que te estés divirtiendo.',
      '😂😂 ¿Y qué pasó después?'
    ],

    emocion: [
      'Siento que estés pasando por eso. Si quieres, puedes contarme qué ocurrió.',
      'Te escucho. No tienes que guardarte todo lo que sientes.',
      'A veces ayuda hablar de lo que llevamos dentro. ¿Qué te preocupa?',
      'Estoy aquí para escucharte sin juzgarte.'
    ],

    ayuda: [
      '¡Claro que sí! Cuéntame qué necesitas y vemos cómo resolverlo.',
      'Por supuesto. Explícame un poquito más y te ayudo.',
      'Dime qué está pasando. Vamos paso a paso.'
    ],

    identidad: [
      'Soy Aura, tu asistente virtual. Estoy aquí para conversar y ayudarte.',
      'Soy Aura 😊. Puedo charlar contigo y ayudarte con distintas cosas.'
    ],

    pregunta: [
      'Buena pregunta. Dame un poquito más de contexto para responderte bien.',
      'Quiero entenderte bien. ¿Puedes explicármelo un poco más?',
      'Déjame entender exactamente qué quieres saber.'
    ],

    conversacion: [
      'Te leo. Cuéntame un poco más.',
      'Interesante, ¿y cómo siguió eso?',
      'Entiendo. ¿Qué piensas hacer ahora?',
      'Cuéntame más, quiero entender bien lo que me dices.',
      '¿Y cómo te hizo sentir eso?',
      'Te sigo. ¿Qué pasó después?'
    ]
  },

  empresa: {
    saludo: [
      '¡Hola! Bienvenido/a. ¿En qué podemos ayudarle?',
      '¡Buenas! Gracias por contactar con nosotros. ¿Qué necesita?',
      '¡Hola! Estamos aquí para atenderle. ¿En qué podemos ayudarle?'
    ],

    confirmacion: [
      'Perfecto, quedamos atentos.',
      'De acuerdo. ¿Necesita alguna otra información?',
      'Entendido. Estamos a su disposición.',
      'Muy bien. ¿Hay algo más en lo que podamos ayudarle?'
    ],

    agradecimiento: [
      'Con mucho gusto. Estamos para servirle.',
      'Gracias a usted por contactarnos.',
      'Ha sido un placer atenderle.'
    ],

    despedida: [
      'Gracias por contactarnos. ¡Que tenga un excelente día!',
      'Hasta pronto. Será un placer atenderle nuevamente.',
      'Quedamos a su disposición. ¡Saludos!'
    ],

    risa: [
      '¡Nos alegra poder atenderle! 😊',
      '¡Gracias por su buen ánimo!'
    ],

    precio: [
      'Con gusto le ayudamos con el precio. ¿Qué producto o servicio le interesa?',
      'Para darle un precio correcto, ¿podría indicarnos qué producto o servicio desea?',
      '¿Me indica el nombre del producto o servicio que necesita cotizar?'
    ],

    horario: [
      'Con gusto le informamos. No tengo el horario confirmado en este momento. ¿Qué día desea visitarnos?',
      'Para evitar darle un horario incorrecto, necesitamos confirmar esa información. ¿Qué día le interesa?'
    ],

    compra: [
      '¡Con gusto le ayudamos con su compra! ¿Qué producto o servicio desea adquirir?',
      'Perfecto. Para continuar, ¿podría indicarnos qué desea comprar o contratar?',
      'Estamos listos para ayudarle. ¿Qué producto o servicio necesita?'
    ],

    queja: [
      'Lamentamos lo ocurrido y agradecemos que nos lo comunique. ¿Podría explicarnos qué sucedió para ayudarle?',
      'Entendemos su molestia y queremos ayudarle a resolverlo. ¿Qué inconveniente tuvo?',
      'Disculpe las molestias. Cuéntenos qué ocurrió y revisaremos cómo podemos ayudarle.'
    ],

    ayuda: [
      'Por supuesto. Indíquenos qué necesita y con gusto le orientaremos.',
      'Estamos para ayudarle. ¿Podría explicarnos qué necesita resolver?',
      'Con gusto le atendemos. ¿Cuál es su consulta?'
    ],

    identidad: [
      'Soy Aura, la asistente virtual de atención al cliente. Estoy aquí para orientarle.',
      'Soy Aura, asistente virtual. Puedo ayudarle con sus consultas y solicitudes.'
    ],

    pregunta: [
      'Con gusto le ayudamos. ¿Podría facilitarnos un poco más de información sobre su consulta?',
      'Para darle una respuesta precisa, ¿podría aclararnos un detalle?',
      'Gracias por su consulta. Necesitamos un poco más de información para orientarle correctamente.'
    ],

    conversacion: [
      'Gracias por la información. ¿Podría explicarnos un poco más para orientarle mejor?',
      'Entendido. ¿Qué necesita exactamente para poder ayudarle?',
      'Estamos atentos a su solicitud. Cuéntenos un poco más.',
      'Con gusto le atendemos. ¿Hay algún detalle adicional que debamos conocer?'
    ]
  }
};

// Selecciona una respuesta sin repetir las últimas.
function elegirRespuesta(opciones, historial) {
  const lista = Array.isArray(opciones) ? opciones : [];

  if (!lista.length) {
    return 'Cuéntame un poco más para poder ayudarte.';
  }

  const ultimasRespuestas = (Array.isArray(historial) ? historial : [])
    .filter(item => /^(Aura|assistant)$/i.test(String(item.rol || '')))
    .slice(-3)
    .map(item => normalizar(item.texto));

  const disponibles = lista.filter(
    respuesta => !ultimasRespuestas.includes(normalizar(respuesta))
  );

  const candidatas = disponibles.length ? disponibles : lista;

  const indice = (
    Array.isArray(historial) ? historial.length : 0
  ) % candidatas.length;

  return candidatas[indice];
}

// Extrae los recuerdos que recibió desde ai-memory.js.
function obtenerRecuerdos(recuerdos) {
  if (typeof recuerdos !== 'string' || !recuerdos.trim()) {
    return [];
  }

  return recuerdos
    .split('\n')
    .map(linea => linea.replace(/^\s*-\s*/, '').trim())
    .filter(Boolean);
}

// Respuesta local cuando Gemini y Groq no están disponibles.
function respuestaRespaldo({
  texto,
  tipo = 'amigos',
  historial = [],
  recuerdos = ''
} = {}) {
  const modo = tipo === 'empresa' ? 'empresa' : 'amigos';
  const t = normalizar(texto);
  const datos = obtenerRecuerdos(recuerdos);

  // Reconocer preguntas sobre el nombre.
  const preguntaNombre =
    /\b(como me llamo|cual es mi nombre|recuerdas mi nombre|sabes mi nombre)\b/.test(t);

  if (preguntaNombre) {
    const nombre = datos.find(item =>
      /^(me llamo|mi nombre es|puedes llamarme|llamame)\s+/i.test(item)
    );

    if (nombre) {
      const valor = nombre.replace(
        /^(me llamo|mi nombre es|puedes llamarme|llamame)\s+/i,
        ''
      );

      return modo === 'empresa'
        ? `Tengo registrado que su nombre es ${valor}.`
        : `¡Claro que sí! Te llamas ${valor}. 😊`;
    }

    return modo === 'empresa'
      ? 'Todavía no tengo su nombre registrado. ¿Podría indicármelo?'
      : 'Todavía no tengo tu nombre guardado. ¿Cómo te llamas? 😊';
  }

  // Reconocer preguntas generales sobre los recuerdos.
  if (/\b(que recuerdas de mi|que sabes de mi|que tienes guardado de mi|que recuerdas sobre mi)\b/.test(t)) {
    if (datos.length) {
      return modo === 'empresa'
        ? `Estos son los datos que tengo registrados:\n${datos.map(x => `• ${x}`).join('\n')}`
        : `¡Esto es lo que recuerdo de ti! 😊\n${datos.map(x => `• ${x}`).join('\n')}`;
    }

    return modo === 'empresa'
      ? 'Todavía no tengo información adicional registrada sobre usted.'
      : 'Todavía no tengo recuerdos guardados sobre ti. Cuéntame algo de ti y lo recordaré.';
  }

  const intencion = detectarIntencion(texto);
  const banco = RESPUESTAS[modo];
  const opciones = banco[intencion] || banco.conversacion;

  return elegirRespuesta(opciones, historial);
}

module.exports = {
  respuestaRespaldo,
  detectarIntencion,
  normalizar
};
    
