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

const {
  rememberFromMessage,
  formatMemories
} = require('../utils/ai-memory');

const DB = path.join(ROOT, 'db_empresa.json');
const MEMORIA = path.join(ROOT, 'memoria_empresa.json');

const leerDB = () => {
  const d = readJSON(DB, {});

  return {
    clientes: Array.isArray(d.clientes) ? d.clientes : []
  };
};

const leerMemoria = () => readJSON(MEMORIA, {});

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
      x => x !== jid &&
      x.split('@')[0].split(':')[0] !== numero.split(':')[0]
    );

    writeJSON(DB, db);

    return m.reply(`🛑 Atención de Aura desactivada para @${numero}.`);
  }

  db.clientes = [...new Set([...db.clientes, jid])];

  writeJSON(DB, db);

  return m.reply(`💼 Atención de Aura activada para @${numero}.`);
}

handler.before = async function (m) {
  if (
    m.isGroup ||
    m.fromMe ||
    !m.text ||
    /^[.#/!]/.test(m.text)
  ) return false;

  const db = leerDB();

  const candidates = [
    m.sender,
    m.chat,
    m.key?.remoteJidAlt
  ].filter(Boolean);

  if (!matchesJid(db.clientes, candidates)) return false;

  const memoria = leerMemoria();
  const historial = cleanHistory(memoria[m.chat]);
  const texto = m.text.trim();

  // Guardar información relevante del cliente.
  rememberFromMessage('empresa', m.chat, texto);

  // Recuperar los recuerdos de este cliente.
  const recuerdos = formatMemories('empresa', m.chat);

  const system = `Eres Aura, un asistente virtual de atención al cliente.

Tu comunicación debe ser profesional, amable, clara y neutral.
Utiliza español correcto y natural.
Responde directamente a las preguntas del cliente.
Ofrece información útil sobre productos y servicios sin inventar precios, características ni disponibilidad.
Si no conoces una información, indícalo con honestidad.
No presiones al cliente para comprar.
Evita exceso de emojis, bromas y expresiones demasiado informales.
Responde de manera breve y organizada.
No digas que eres una IA salvo que te pregunten.
No agregues firmas ni etiquetas al final.

${recuerdos}`;

  let result;

  try {
    result = await askAI({
      system,
      history: historial,
      user: texto,
      maxTokens: 400,
      temperature: 0.55
    });
  } catch (e) {
    console.error('[EMPRESA] Error al consultar IA:', e.message);
    result = { text: null };
  }

  let respuesta = result?.text?.trim();

  // Respaldo local si las dos IA fallan.
  if (!respuesta) {
    respuesta = respuestaRespaldo({
      texto,
      tipo: 'empresa',
      historial,
      recuerdos
    });
  }

  const actualizado = appendHistory(
    historial,
    'Cliente',
    texto
  );

  const finalHistory = appendHistory(
    actualizado,
    'Aura',
    respuesta
  );

  memoria[m.chat] = finalHistory;
  writeJSON(MEMORIA, memoria);

  try {
    await m.reply(`🤖 Aura:\n${respuesta}`);
  } catch (e) {
    console.error('[EMPRESA] No se pudo enviar respuesta:', e.message);
  }

  return true;
};

handler.command = /^(activar-empresa|desactivar-empresa)$/i;

module.exports = handler;
