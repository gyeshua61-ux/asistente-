'use strict';

const fs = require('fs');
const path = require('path');

// RUTA DEL VOLUME DE RAILWAY
const MEMORY_DIR = process.env.AURA_MEMORY_DIR ||
  '/app/auth_info/aura_memory';

const MEMORY_FILE = path.join(MEMORY_DIR, 'recuerdos.json');

const MAX_MEMORIES = 30;
const MAX_LENGTH = 250;

const SENSITIVE = /\b(salud|enfermedad|diagn[oó]stico|medicaci[oó]n|contrase[nñ]a|tarjeta bancaria|n[uú]mero de cuenta|orientaci[oó]n sexual|vida sexual|partido pol[ií]tico|religi[oó]n)\b/i;

function readMemories() {
  try {
    if (!fs.existsSync(MEMORY_FILE)) {
      console.log('[Aura Memory] Archivo todavía no creado.');
      return {};
    }

    const data = JSON.parse(
      fs.readFileSync(MEMORY_FILE, 'utf8')
    );

    return data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : {};

  } catch (error) {
    console.error('[Aura Memory] Error leyendo:', error.message);
    return {};
  }
}

function saveMemories(data) {
  let tempFile;

  try {
    fs.mkdirSync(MEMORY_DIR, { recursive: true });

    tempFile = `${MEMORY_FILE}.${process.pid}.tmp`;

    fs.writeFileSync(
      tempFile,
      JSON.stringify(data, null, 2),
      'utf8'
    );

    fs.renameSync(tempFile, MEMORY_FILE);

    console.log('[Aura Memory] Guardado correctamente:', MEMORY_FILE);

    return true;

  } catch (error) {
    console.error('[Aura Memory] ERROR AL GUARDAR:', error.message);

    if (tempFile && fs.existsSync(tempFile)) {
      try {
        fs.unlinkSync(tempFile);
      } catch (_) {}
    }

    return false;
  }
}

function extractMemory(text) {
  const message = String(text || '').trim();

  if (!message || SENSITIVE.test(message)) {
    return [];
  }

  const patterns = [
    /\b(?:me llamo|mi nombre es|puedes llamarme)\s+([^.!?,\n]{2,60}?)(?=\s+y\s+|\s+pero\s+|[.!?,\n]|$)/i,
    /\b(?:me gusta|me gustan|me encanta|me encantan|prefiero)\s+([^.!?\n]{2,120})/i,
    /\b(?:no me gusta|no me gustan|odio|no soporto)\s+([^.!?\n]{2,120})/i,
    /\b(?:mi pasatiempo es|mi hobby es|disfruto)\s+([^.!?\n]{2,120})/i,
    /\b(?:trabajo como|mi trabajo es|me dedico a)\s+([^.!?\n]{2,120})/i,
    /\b(?:mi mascota se llama|mi perro se llama|mi gato se llama)\s+([^.!?\n]{2,80})/i,
    /\b(?:mi objetivo es|mi meta es|estoy aprendiendo)\s+([^.!?\n]{2,120})/i
  ];

  const memories = [];

  for (const pattern of patterns) {
    const match = message.match(pattern);

    if (match && match[1]) {
      const fact = match[0]
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, MAX_LENGTH);

      if (!SENSITIVE.test(fact)) {
        memories.push(fact);
      }
    }
  }

  return [...new Set(memories)];
}

function getMemories(mode, chat) {
  const data = readMemories();
  const key = `${mode}:${chat}`;

  return Array.isArray(data[key])
    ? data[key].filter(x => typeof x === 'string').slice(-MAX_MEMORIES)
    : [];
}

function rememberFacts(mode, chat, facts) {
  if (!['amigos', 'empresa'].includes(mode) || !chat) {
    console.error('[Aura Memory] Modo o chat inválido.');
    return false;
  }

  const data = readMemories();
  const key = `${mode}:${chat}`;

  const current = Array.isArray(data[key]) ? data[key] : [];

  const incoming = (Array.isArray(facts) ? facts : [])
    .filter(x => typeof x === 'string')
    .map(x => x.trim().slice(0, MAX_LENGTH))
    .filter(x => x && !SENSITIVE.test(x));

  if (!incoming.length) {
    console.log('[Aura Memory] No hay datos válidos para guardar.');
    return false;
  }

  data[key] = [...new Set([...current, ...incoming])]
    .slice(-MAX_MEMORIES);

  const saved = saveMemories(data);

  if (saved) {
    console.log(
      `[Aura Memory] ${incoming.length} recuerdo(s) procesado(s) para ${mode}.`
    );
  }

  return saved;
}

function rememberFromMessage(mode, chat, text) {
  console.log(`[Aura Memory] Mensaje recibido en modo ${mode}.`);

  const facts = extractMemory(text);

  console.log(`[Aura Memory] Datos detectados: ${facts.length}.`);

  if (!facts.length) {
    return false;
  }

  return rememberFacts(mode, chat, facts);
}

function formatMemories(mode, chat) {
  const memories = getMemories(mode, chat);

  console.log(
    `[Aura Memory] Recuerdos recuperados para ${mode}: ${memories.length}.`
  );

  if (!memories.length) return '';

  return [
    'RECUERDOS CONFIRMADOS DE ESTA PERSONA:',
    ...memories.map(memory => `- ${memory}`),
    'Utiliza estos datos solo cuando sean relevantes. No inventes recuerdos.'
  ].join('\n');
}

module.exports = {
  getMemories,
  rememberFacts,
  rememberFromMessage,
  formatMemories
};
