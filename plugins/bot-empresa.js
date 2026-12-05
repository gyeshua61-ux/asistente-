'use strict';

// plugins/bot-empresa.js

const path = require('path');

const { askAI } = require('../utils/ai');
const { respuestaRespaldo } = require('../utils/fallback-dictionary');

const {
  ROOT,
  readJSON,
  writeJSON,
  matchesJid,
  resolveTarget,
  cleanHistory
} = require('../utils/conversation-utils');

const DB = path.join(ROOT, 'db_empresa.json');
const MEMORIA = path.join(ROOT, 'memoria_empresa.json');

function leerDB() {
  const db = readJSON(DB, {});

  return {
    ...db,
    clientes: Array.isArray(db.clientes)
      ? db.clientes
      : []
  };
}

function leerMemoria() {
  return readJSON(MEMORIA, {});
}

// Activar o desactivar la atención empresarial.
async function handler(m, { conn, text, command }) {
  const db = leerDB();
  const jid = await resolveTarget(m, text, conn);

  if (!jid) {
    return m.reply(
      '⚠️ ¿A qué cliente quieres activar o desactivar? Escribe su número, responde a su mensaje o menciónalo.'
    );
  }

  const numero = jid.split('@')[0];

  if (command.startsWith('desactivar')) {
    db.clientes = db.clientes.filter(
      x =>
        x !== jid &&
        x.split('@')[0].split(':')[0] !==
        numero.split(':')[0]
    );

    writeJSON(DB, db);

    return m.reply(
      `🛑 Atención Empresa desactivada para @${numero}.`
    );
  }

  db.clientes = [
    ...new Set([...db.clientes, jid])
  ];

  writeJSON(DB, db);

  return m.reply(
    `💼 Atención Empresa activada para @${numero}. Aura atenderá con tono profesional.`
  );
}

// Sistema de respuestas de Empresa.
handler.before = async function (m) {
  if (
    m.isGroup ||
    m.fromMe ||
    !m.text ||
    /^[.#/!]/.test(m.text)
  ) {
    return false;
  }

  const candidates = [
    m.sender,
    m.chat,
    m.key?.remoteJidAlt
  ].filter(Boolean);

  const db = leerDB();

  if (!matchesJid(db.clientes, candidates)) {
    return false;
  }

  const memoria = leerMemoria();
  const historial = cleanHistory(memoria[m.chat]);
  const texto = m.text.trim();

  const system = `Eres Aura, una asistente virtual profesional de atención al cliente.

Tu trabajo es atender clientes de manera cordial, inteligente, clara y resolutiva.

REGLAS:
- Responde siempre en español natural.
- Mantén un tono profesional y amable.
- Comprende primero lo que el cliente necesita.
- No repitas saludos en cada mensaje.
- Recuerda el contexto de la conversación.
- Si faltan datos, haz una sola pregunta concreta.
- Atiende quejas con empatía y busca una solución.
- Nunca inventes precios, inventario, horarios, políticas o tiempos de entrega.
- Si no conoces un dato de la empresa, explica que debe confirmarse.
- No respondas con frases genéricas si puedes contestar directamente.
- No agregues firmas ni etiquetas al final.

Responde de forma breve, útil y natural.`;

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

  const respuesta =
    result?.text?.trim() ||
    respuestaRespaldo({
      texto,
      tipo: 'empresa',
      historial
    });

  historial.push({
    rol: 'Cliente',
    texto
  });

  historial.push({
    rol: 'Aura',
    texto: respuesta
  });

  memoria[m.chat] = historial.slice(-20);

  writeJSON(MEMORIA, memoria);

  try {
    await m.reply(respuesta);
  } catch (error) {
    console.error(
      '[EMPRESA] No se pudo enviar respuesta:',
      error.message
    );
  }

  return true;
};

// Comandos exclusivos para evitar conflictos con otros plugins.
handler.command =
  /^(activar-empresa|desactivar-empresa)$/i;

module.exports = handler;
