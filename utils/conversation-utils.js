// utils/conversation-utils.js
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();

// Configuración de memoria e historial.
const MAX_HISTORY = 20;
const MAX_MESSAGE_LENGTH = 3500;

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

    const data = JSON.parse(raw);

    return data && typeof data === 'object'
      ? data
      : fallback;

  } catch (error) {
    console.warn(
      `[Aura] No se pudo leer ${path.basename(file)}: ${error.message}`
    );

    return fallback;
  }
}

// Guarda los datos de forma segura mediante un archivo temporal.
function writeJSON(file, data) {
  let temporaryFile;

  try {
    const directory = path.dirname(file);

    if (!fs.existsSync(directory)) {
      fs.mkdirSync(directory, { recursive: true });
    }

    temporaryFile = `${file}.${process.pid}.tmp`;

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

    if (temporaryFile && fs.existsSync(temporaryFile)) {
      try {
        fs.unlinkSync(temporaryFile);
      } catch (_) {}
    }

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

// Limpia y limita el historial antes de enviarlo a la IA.
function cleanHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }

  return history
    .filter(item =>
      item &&
      typeof item.texto === 'string' &&
      typeof item.rol === 'string' &&
      item.texto.trim().length > 0
    )
    .map(item => ({
      ...item,
      rol: item.rol.trim().slice(0, 30),
      texto: item.texto.trim().slice(0, MAX_MESSAGE_LENGTH)
    }))
    .filter(item => item.rol.length > 0)
    .slice(-MAX_HISTORY);
}

// Agrega un mensaje al historial conservando el límite establecido.
function appendHistory(history, rol, texto) {
  const historial = cleanHistory(history);

  if (
    typeof rol !== 'string' ||
    typeof texto !== 'string' ||
    !rol.trim() ||
    !texto.trim()
  ) {
    return historial;
  }

  historial.push({
    rol: rol.trim().slice(0, 30),
    texto: texto.trim().slice(0, MAX_MESSAGE_LENGTH)
  });

  return historial.slice(-MAX_HISTORY);
}

module.exports = {
  ROOT,
  MAX_HISTORY,
  MAX_MESSAGE_LENGTH,
  readJSON,
  writeJSON,
  numberOf,
  matchesJid,
  resolveTarget,
  cleanHistory,
  appendHistory
};
