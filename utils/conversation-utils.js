// utils/conversation-utils.js
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();

// Lee archivos JSON sin detener el bot si todavía no existen.
function readJSON(file, fallback = {}) {
  try {
    if (!fs.existsSync(file)) {
      return fallback;
    }

    const raw = fs.readFileSync(file, 'utf8');

    if (!raw.trim()) {
      return fallback;
    }

    return JSON.parse(raw);

  } catch (error) {
    console.warn(
      `[Aura] No se pudo leer ${path.basename(file)}: ${error.message}`
    );

    return fallback;
  }
}

// Guarda los datos de forma segura mediante un archivo temporal.
function writeJSON(file, data) {
  try {
    const directory = path.dirname(file);

    if (!fs.existsSync(directory)) {
      fs.mkdirSync(directory, { recursive: true });
    }

    const temporaryFile = `${file}.tmp`;

    fs.writeFileSync(
      temporaryFile,
      JSON.stringify(data, null, 2),
      'utf8'
    );

    fs.renameSync(temporaryFile, file);

    return true;

  } catch (error) {
    console.error(
      `[Aura] No se pudo guardar ${path.basename(file)}: ${error.message}`
    );

    return false;
  }
}

// Extrae solamente los números de un identificador de WhatsApp.
function numberOf(jid) {
  return String(jid || '')
    .split('@')[0]
    .split(':')[0]
    .replace(/\D/g, '');
}

// Comprueba si un usuario aparece en una lista de JID.
function matchesJid(list, candidates) {
  const numeros = new Set(
    (Array.isArray(candidates) ? candidates : [])
      .map(numberOf)
      .filter(Boolean)
  );

  return (Array.isArray(list) ? list : []).some(jid => {
    const numero = numberOf(jid);
    return numero && numeros.has(numero);
  });
}

// Identifica al usuario mencionado, citado o escrito por número.
async function resolveTarget(m, text, conn) {
  let jid =
    m.mentionedJid?.[0] ||
    m.quoted?.sender ||
    null;

  if (jid) {
    return jid;
  }

  const numero = String(text || '').replace(/\D/g, '');

  if (!numero || numero.length < 5) {
    return null;
  }

  try {
    if (typeof conn?.onWhatsApp === 'function') {
      const resultados = await conn.onWhatsApp(numero);

      if (resultados?.[0]?.jid) {
        return resultados[0].jid;
      }
    }
  } catch (error) {
    console.warn(
      '[Aura] No se pudo verificar el número en WhatsApp:',
      error.message
    );
  }

  return `${numero}@s.whatsapp.net`;
}

// Conserva los últimos mensajes para no enviar historiales enormes.
function cleanHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }

  return history
    .filter(item =>
      item &&
      typeof item.texto === 'string' &&
      typeof item.rol === 'string'
    )
    .slice(-20);
}

module.exports = {
  ROOT,
  readJSON,
  writeJSON,
  numberOf,
  matchesJid,
  resolveTarget,
  cleanHistory
};
