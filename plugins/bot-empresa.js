// plugins/bot-empresa.js
'use strict';

const path = require('path');

const { askAI } = require('../utils/ai');
const { respuestaRespaldo } = require('../utils/fallback-dictionary');

const {
  ROOT,
  readJSON,
  writeJSON,
  matchesJid,
  resolveTarget,
  cleanHistory,
  appendHistory
} = require('../utils/conversation-utils');

const DB = path.join(ROOT, 'db_empresa.json');
const MEMORIA = path.join(ROOT, 'memoria_empresa.json');

const leerDB = () => {
  const d = readJSON(DB, {});

  return {
    clientes: Array.isArray(d.clientes) ? d.clientes : []
  };
};

const leerMemoria = () => readJSON(MEMORIA, {});

// Activar o desactivar atención de Aura Empresa.
async function handler(m, { text, command, conn }) {
  const db = leerDB();
  const jid = await resolveTarget(m, text, conn);

  if (!jid) {
    return m.reply(
      '⚠️ ¿A qué cliente quieres activar o desactivar? Escribe su número, responde a su mensaje o menciónalo.'
    );
  }

  const numero = jid.split('@')[0];

  if (command === 'desactivar-empresa') {
    db.clientes = db.clientes.filter(
      x =>
        x !== jid &&
        x.split('@')[0].split(':')[0] !== numero.split(':')[0]
    );

    writeJSON(DB, db);

    return m.reply(
      `🛑 Atención de Aura desactivada para @${numero}.`
    );
  }

  db.clientes = [
    ...new Set([...db.clientes, jid])
  ];

  writeJSON(DB, db);

  return m.reply(
    `💼 Atención de Aura activada para @${numero}.`
  );
}

// Responder automáticamente a clientes en privado.
handler.before = async function (m) {
  if (
    m.isGroup ||
    m.fromMe ||
    !m.text ||
    /^[.#/!]/.test(m.text)
  ) {
    return false;
  }

  const texto = m.text.trim();

  if (!texto) return false;

  const db = leerDB();

  const candidates = [
    m.sender,
    m.chat,
    m.key?.remoteJidAlt
  ].filter(Boolean);

  if (!matchesJid(db.clientes, candidates)) {
    return false;
  }

  const memoria = leerMemoria();
  const historial = cleanHistory(memoria[m.chat]);

  const system = `Eres Aura, un asistente virtual de atención al cliente.

Tu comunicación debe ser profesional, amable, clara y neutral.
Utiliza español correcto y natural.
Comprende el contexto de la conversación y utiliza el historial para mantener la continuidad.
Responde directamente a las preguntas del cliente.
Ofrece información útil sobre productos y servicios sin inventar precios, características, condiciones ni disponibilidad.
Si no conoces una información, indícalo con honestidad y ofrece orientación.
No presiones al cliente para comprar.
Evita repetir preguntas cuando el cliente ya proporcionó esa información.
Evita exceso de emojis, bromas y expresiones demasiado informales.
Responde de manera breve y organizada.
No digas que eres una IA salvo que te pregunten.
No agregues firmas ni etiquetas al final.`;

  let result;

  try {
    result = await askAI({
      system,
      history: historial,
      user: texto,
      maxTokens: 400,
      temperature: 0.55
    });
  } catch (error) {
    console.error(
      '[EMPRESA] Error al consultar IA:',
      error.message
    );

    result = { text: null };
  }

  let respuesta =
    result?.text?.trim() ||
    respuestaRespaldo({
      texto,
      tipo: 'empresa',
      historial
    });

  // Evita repetir exactamente la respuesta anterior.
  const ultimaRespuesta = [...historial]
    .reverse()
    .find(item =>
      /^(Aura|assistant)$/i.test(String(item.rol || ''))
    );

  if (
    ultimaRespuesta &&
    respuesta.toLowerCase() ===
    String(ultimaRespuesta.texto || '').toLowerCase()
  ) {
    respuesta = respuestaRespaldo({
      texto,
      tipo: 'empresa',
      historial
    });
  }

  // Guarda el mensaje del cliente y la respuesta de Aura.
  let nuevoHistorial = appendHistory(
    historial,
    'Cliente',
    texto
  );

  nuevoHistorial = appendHistory(
    nuevoHistorial,
    'Aura',
    respuesta
  );

  memoria[m.chat] = nuevoHistorial;

  writeJSON(MEMORIA, memoria);

  try {
    await m.reply(`🤖 Aura:\n${respuesta}`);
  } catch (error) {
    console.error(
      '[EMPRESA] No se pudo enviar respuesta:',
      error.message
    );
  }

  return true;
};

handler.command = /^(activar-empresa|desactivar-empresa)$/i;

module.exports = handler;
