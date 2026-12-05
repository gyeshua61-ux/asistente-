// plugins/bot-amigos.js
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

const DB_AMIGOS = path.join(ROOT, 'db_amigos.json');
const DB_EMPRESA = path.join(ROOT, 'db_empresa.json');
const MEMORIA = path.join(ROOT, 'memoria_amigos.json');

const leerDB = () => {
  const d = readJSON(DB_AMIGOS, {});

  return {
    activados: Array.isArray(d.activados) ? d.activados : [],
    desactivados: Array.isArray(d.desactivados) ? d.desactivados : []
  };
};

const leerMemoria = () => readJSON(MEMORIA, {});

// Activar o desactivar Aura Amigos para un usuario.
async function handler(m, { text, command, conn }) {
  const db = leerDB();
  const jid = await resolveTarget(m, text, conn);

  if (!jid) {
    return m.reply(
      '⚠️ ¿A quién quieres activar o desactivar? Escribe su número, responde a su mensaje o menciónalo.'
    );
  }

  const numero = jid.split('@')[0];

  if (command.startsWith('desactivar')) {
    db.desactivados = [
      ...new Set([...db.desactivados, jid])
    ];

    db.activados = db.activados.filter(
      x =>
        x !== jid &&
        x.split('@')[0].split(':')[0] !== numero.split(':')[0]
    );

    writeJSON(DB_AMIGOS, db);

    return m.reply(
      `🛑 Conversación de Amigos desactivada para @${numero}.`
    );
  }

  db.activados = [
    ...new Set([...db.activados, jid])
  ];

  db.desactivados = db.desactivados.filter(
    x =>
      x !== jid &&
      x.split('@')[0].split(':')[0] !== numero.split(':')[0]
  );

  writeJSON(DB_AMIGOS, db);

  return m.reply(
    `🧠 Aura está activada para @${numero}.`
  );
}

// Responder automáticamente en conversaciones privadas.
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

  if (!matchesJid(db.activados, candidates)) {
    return false;
  }

  if (matchesJid(db.desactivados, candidates)) {
    return false;
  }

  const empresa = readJSON(DB_EMPRESA, {
    clientes: []
  });

  if (matchesJid(empresa.clientes, candidates)) {
    return false;
  }

  const memoria = leerMemoria();
  const historial = cleanHistory(memoria[m.chat]);

  const system = `Eres Aura, una amiga virtual conversacional, cálida, espontánea y respetuosa.

Hablas en español natural y adaptas tu tono a la persona.
Comprendes el contexto de la conversación y utilizas el historial para mantener la continuidad.
No repitas saludos, preguntas ni frases innecesariamente.
Responde al mensaje concreto y no cambies de tema sin motivo.
Si la persona está triste, escucha con empatía y sin juzgar.
No inventes hechos, promesas ni recuerdos.
Si no sabes algo, dilo con honestidad.
Responde normalmente en 1 a 4 frases.
No digas que eres una IA salvo que te pregunten.
No agregues firmas ni etiquetas al final.`;

  let result;

  try {
    result = await askAI({
      system,
      history: historial,
      user: texto,
      maxTokens: 350,
      temperature: 0.85
    });
  } catch (error) {
    console.error(
      '[AMIGOS] Error al consultar IA:',
      error.message
    );

    result = { text: null };
  }

  let respuesta =
    result?.text?.trim() ||
    respuestaRespaldo({
      texto,
      tipo: 'amigos',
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
      tipo: 'amigos',
      historial
    });
  }

  // Guarda el mensaje de la persona y la respuesta de Aura.
  let nuevoHistorial = appendHistory(
    historial,
    'Persona',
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
      '[AMIGOS] No se pudo enviar respuesta:',
      error.message
    );
  }

  return true;
};

handler.command = /^(activar-amigos?|desactivar-amigos?)$/i;

module.exports = handler;
