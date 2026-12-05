'use strict';

const fs = require('fs');
const path = require('path');

// VOLUMEN DE RAILWAY: NO CAMBIAR ESTA RUTA.
const MEMORY_DIR = process.env.AURA_MEMORY_DIR ||
  '/app/auth_info/aura_memory';

const MEMORY_FILE = path.join(MEMORY_DIR, 'recuerdos.json');

const MAX_MEMORIES = 30;
const MAX_LENGTH = 250;

const SENSITIVE =
  /\b(salud|enfermedad|diagn[oó]stico|medicaci[oó]n|contrase[nñ]a|tarjeta bancaria|n[uú]mero de cuenta|orientaci[oó]n sexual|vida sexual|partido pol[ií]tico|religi[oó]n)\b/i;

// Lee los recuerdos.
function readMemories() {
  try {
    if (!fs.existsSync(MEMORY_FILE)) {
      return {};
    }

    const data = JSON.parse(
      fs.readFileSync(MEMORY_FILE, 'utf8')
    );

    return data &&
      typeof data === 'object' &&
      !Array.isArray(data)
        ? data
        : {};

  } catch (error) {
    console.error(
      '[Aura Memory] Error leyendo recuerdos:',
      error.message
    );

    return {};
  }
}

// Guarda los recuerdos de forma segura.
function saveMemories(data) {
  let tempFile;

  try {
    fs.mkdirSync(MEMORY_DIR, {
      recursive: true
    });

    tempFile = `${MEMORY_FILE}.${process.pid}.tmp`;

    fs.writeFileSync(
      tempFile,
      JSON.stringify(data, null, 2),
      'utf8'
    );

    fs.renameSync(tempFile, MEMORY_FILE);

    console.log(
      '[Aura Memory] Recuerdos guardados correctamente.'
    );

    return true;

  } catch (error) {
    console.error(
      '[Aura Memory] Error guardando recuerdos:',
      error.message
    );

    if (tempFile && fs.existsSync(tempFile)) {
      try {
        fs.unlinkSync(tempFile);
      } catch (_) {}
    }

    return false;
  }
}

// Limpia el texto detectado.
function cleanFact(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^[,;:\s]+|[,;:\s]+$/g, '')
    .slice(0, MAX_LENGTH);
}

// Detecta información que puede recordarse.
function extractMemory(text) {
  const message = String(text || '').trim();

  if (!message || SENSITIVE.test(message)) {
    return [];
  }

  const patterns = [
    {
      type: 'nombre',
      regex: /\b(?:me llamo|mi nombre es|puedes llamarme|llámame|llamame)\s+([^.!?,\n]{2,60}?)(?=\s+y\s+|\s+pero\s+|[.!?,\n]|$)/i
    },
    {
      type: 'gusto',
      regex: /\b(?:me gusta|me gustan|me encanta|me encantan|prefiero)\s+([^.!?\n]{2,120})/i
    },
    {
      type: 'preferencia_negativa',
      regex: /\b(?:no me gusta|no me gustan|odio|no soporto)\s+([^.!?\n]{2,120})/i
    },
    {
      type: 'pasatiempo',
      regex: /\b(?:mi pasatiempo es|mi hobby es|disfruto)\s+([^.!?\n]{2,120})/i
    },
    {
      type: 'trabajo',
      regex: /\b(?:trabajo como|mi trabajo es|me dedico a)\s+([^.!?\n]{2,120})/i
    },
    {
      type: 'mascota',
      regex: /\b(?:mi mascota se llama|mi perro se llama|mi gato se llama)\s+([^.!?,\n]{2,80}?)(?=\s+y\s+|\s+pero\s+|[.!?,\n]|$)/i
    },
    {
      type: 'objetivo',
      regex: /\b(?:mi objetivo es|mi meta es|estoy aprendiendo)\s+([^.!?\n]{2,120})/i
    }
  ];

  const found = [];

  for (const item of patterns) {
    const match = message.match(item.regex);

    if (!match || !match[1]) {
      continue;
    }

    const value = cleanFact(match[1]);

    if (!value || SENSITIVE.test(value)) {
      continue;
    }

    found.push({
      type: item.type,
      text: cleanFact(match[0])
    });
  }

  return found;
}

// Obtiene los recuerdos de una persona.
function getMemories(mode, chat) {
  if (!['amigos', 'empresa'].includes(mode) || !chat) {
    return [];
  }

  const data = readMemories();
  const key = `${mode}:${chat}`;

  return Array.isArray(data[key])
    ? data[key]
        .filter(item =>
          item &&
          typeof item.text === 'string' &&
          typeof item.type === 'string'
        )
        .slice(-MAX_MEMORIES)
    : [];
}

// Guarda datos nuevos y actualiza los que corresponden.
function rememberFacts(mode, chat, facts) {
  if (!['amigos', 'empresa'].includes(mode) || !chat) {
    console.error('[Aura Memory] Modo o chat inválido.');
    return false;
  }

  const data = readMemories();
  const key = `${mode}:${chat}`;

  const current = Array.isArray(data[key])
    ? data[key].filter(item =>
        item &&
        typeof item.text === 'string' &&
        typeof item.type === 'string'
      )
    : [];

  const incoming = (Array.isArray(facts) ? facts : [])
    .filter(item =>
      item &&
      typeof item.text === 'string' &&
      typeof item.type === 'string'
    )
    .map(item => ({
      type: item.type,
      text: cleanFact(item.text)
    }))
    .filter(item =>
      item.text &&
      !SENSITIVE.test(item.text)
    );

  if (!incoming.length) {
    console.log('[Aura Memory] No se detectaron datos válidos.');
    return false;
  }

  let updated = [...current];

  for (const fact of incoming) {
    // El nombre nuevo reemplaza el nombre anterior.
    if (fact.type === 'nombre') {
      updated = updated.filter(
        old => old.type !== 'nombre'
      );
    }

    // Evita guardar exactamente el mismo recuerdo.
    const duplicate = updated.some(old =>
      old.type === fact.type &&
      old.text.toLowerCase() === fact.text.toLowerCase()
    );

    if (!duplicate) {
      updated.push(fact);
    }
  }

  data[key] = updated.slice(-MAX_MEMORIES);

  const saved = saveMemories(data);

  if (saved) {
    console.log(
      `[Aura Memory] ${incoming.length} dato(s) procesado(s) en ${mode}.`
    );
  }

  return saved;
}

// Aprende directamente de un mensaje.
function rememberFromMessage(mode, chat, text) {
  console.log(
    `[Aura Memory] Mensaje recibido en modo ${mode}.`
  );

  const facts = extractMemory(text);

  console.log(
    `[Aura Memory] Datos detectados: ${facts.length}.`
  );

  if (!facts.length) {
    return false;
  }

  return rememberFacts(mode, chat, facts);
}

// Convierte los recuerdos en instrucciones para Aura.
function formatMemories(mode, chat) {
  const memories = getMemories(mode, chat);

  console.log(
    `[Aura Memory] Recuerdos recuperados en ${mode}: ${memories.length}.`
  );

  if (!memories.length) {
    return '';
  }

  return [
    'RECUERDOS CONFIRMADOS DE ESTA PERSONA:',
    ...memories.map(item => `- ${item.text}`),
    'Utiliza estos datos cuando sean relevantes.',
    'Si la persona corrige un dato, respeta la información nueva.',
    'No inventes recuerdos ni afirmes conocer datos que no estén guardados.'
  ].join('\n');
}

module.exports = {
  getMemories,
  rememberFacts,
  rememberFromMessage,
  formatMemories
};
