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
  cleanHistory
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
    db.desactivados = [...new Set([...db.desactivados, jid])];
    db.activados = db.activados.filter(
      x => x !== jid &&
      x.split('@')[0].split(':')[0] !== numero.split(':')[0]
    );

    writeJSON(DB_AMIGOS, db);
    return m.reply(`🛑 Conversación de Amigos desactivada para @${numero}.`);
  }

  db.activados = [...new Set([...db.activados, jid])];
  db.desactivados = db.desactivados.filter(
    x => x !== jid &&
    x.split('@')[0].split(':')[0] !== numero.split(':')[0]
  );

  writeJSON(DB_AMIGOS, db);
  return m.reply(`🧠 Aura Amigos está activada para @${numero}.`);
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

  if (!matchesJid(db.activados, candidates)) return false;
  if (matchesJid(db.desactivados, candidates)) return false;

  // Evita que Amigos responda a clientes registrados en Empresa.
  const empresa = readJSON(DB_EMPRESA, { clientes: [] });

  if (matchesJid(empresa.clientes, candidates)) return false;

  const memoria = leerMemoria();
  const historial = cleanHistory(memoria[m.chat]);
  const texto = m.text.trim();

  const system = `Eres Aura, una amiga virtual conversacional, cálida, espontánea y respetuosa.
Hablas en español natural y adaptas el tono a la persona.
No repitas saludos ni frases; responde al mensaje concreto y recuerda el contexto del historial.
Si la persona está triste, escucha con empatía sin juzgar.
No inventes hechos, promesas ni recuerdos.
Responde normalmente en 1 a 4 frases, sin decir que eres una IA salvo que te pregunten.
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
  } catch (e) {
    console.error('[AMIGOS] Error al consultar IA:', e.message);
    result = { text: null };
  }

  let respuesta =
    result?.text?.trim() ||
    respuestaRespaldo({
      texto,
      tipo: 'amigos',
      historial
    });

  if (
    historial.length &&
    historial.at(-1)?.texto &&
    respuesta.toLowerCase() ===
    String(historial.at(-1).texto).toLowerCase()
  ) {
    respuesta = respuestaRespaldo({
      texto,
      tipo: 'amigos',
      historial
    });
  }

  historial.push({ rol: 'Persona', texto });
  historial.push({ rol: 'Aura', texto: respuesta });

  memoria[m.chat] = historial.slice(-20);
  writeJSON(MEMORIA, memoria);

  try {
    await m.reply(respuesta);
  } catch (e) {
    console.error('[AMIGOS] No se pudo enviar respuesta:', e.message);
  }

  return true;
};

handler.command = /^(activar-amigos?|desactivar-amigos?)$/i;

module.exports = handler;

        
