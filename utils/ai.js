// utils/ai.js
// Cerebro de Aura: Gemini primero, Groq como respaldo opcional.
'use strict';

const GEMINI_MODEL =
  process.env.GEMINI_MODEL || 'gemini-3.8-flash';

const GROQ_MODEL =
  process.env.GROQ_MODEL || 'openai/gpt-oss-20b';

const MAX_HISTORY_MESSAGES = 12;
const MAX_HISTORY_LENGTH = 2500;
const MAX_USER_LENGTH = 6000;
const DEFAULT_TIMEOUT = 20000;

// Normaliza los mensajes del historial.
function normalizeHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }

  return history
    .filter(item =>
      item &&
      typeof item.texto === 'string' &&
      typeof item.rol === 'string' &&
      item.texto.trim()
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map(item => ({
      role: /^(Aura|assistant|model)$/i.test(
        item.rol.trim()
      )
        ? 'assistant'
        : 'user',

      content: item.texto
        .trim()
        .slice(0, MAX_HISTORY_LENGTH)
    }));
}

// Convierte el historial al formato de Gemini.
function historyToGemini(history) {
  return normalizeHistory(history)
    .map(item => ({
      role: item.role === 'assistant'
        ? 'model'
        : 'user',

      parts: [{
        text: item.content
      }]
    }));
}

// Obtiene una respuesta de Gemini.
async function askGemini({
  key,
  system,
  history,
  user,
  maxTokens,
  temperature,
  timeoutMs
}) {
  const controller = new AbortController();

  const timer = setTimeout(
    () => controller.abort(),
    timeoutMs
  );

  try {
    const url =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(key)}`;

    const contents = historyToGemini(history);

    contents.push({
      role: 'user',
      parts: [{
        text: user
      }]
    });

    const response = await fetch(url, {
      method: 'POST',

      headers: {
        'Content-Type': 'application/json'
      },

      body: JSON.stringify({
        systemInstruction: {
          parts: [{
            text: system
          }]
        },

        contents,

        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens
        }
      }),

      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        `Gemini HTTP ${response.status}: ${
          data.error?.message || response.statusText
        }`
      );
    }

    const answer = (
      data.candidates?.[0]?.content?.parts || []
    )
      .map(part => part.text || '')
      .join('')
      .trim();

    if (!answer) {
      throw new Error(
        data.promptFeedback?.blockReason
          ? `Bloqueado: ${data.promptFeedback.blockReason}`
          : 'Gemini devolvió una respuesta vacía'
      );
    }

    console.log(
      `Aura respondió con Gemini (${GEMINI_MODEL})`
    );

    return answer;

  } finally {
    clearTimeout(timer);
  }
}

// Obtiene una respuesta de Groq.
async function askGroq({
  key,
  system,
  history,
  user,
  maxTokens,
  temperature,
  timeoutMs
}) {
  const controller = new AbortController();

  const timer = setTimeout(
    () => controller.abort(),
    timeoutMs
  );

  try {
    const messages = [
      {
        role: 'system',
        content: system
      },

      ...normalizeHistory(history),

      {
        role: 'user',
        content: user
      }
    ];

    const response = await fetch(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',

        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json'
        },

        body: JSON.stringify({
          model: GROQ_MODEL,
          messages,
          max_tokens: maxTokens,
          temperature
        }),

        signal: controller.signal
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        `Groq HTTP ${response.status}: ${
          data.error?.message || response.statusText
        }`
      );
    }

    const answer =
      data.choices?.[0]?.message?.content?.trim();

    if (!answer || typeof answer !== 'string') {
      throw new Error(
        'Groq devolvió una respuesta vacía'
      );
    }

    console.log(
      `Aura respondió con Groq (${GROQ_MODEL})`
    );

    return answer;

  } finally {
    clearTimeout(timer);
  }
}

// Función principal: Gemini, Groq y respaldo local.
async function askAI({
  system,
  history = [],
  user,
  maxTokens = 400,
  temperature = 0.75,
  timeoutMs = DEFAULT_TIMEOUT
}) {
  const errors = [];

  const prompt = String(user || '')
    .trim()
    .slice(0, MAX_USER_LENGTH);

  if (!prompt) {
    return {
      text: null,
      provider: null,
      errors: ['Mensaje vacío']
    };
  }

  const instrucciones = String(
    system ||
    'Eres Aura, una asistente útil, natural y honesta.'
  ).slice(0, 12000);

  const tokens = Math.max(
    50,
    Math.min(Number(maxTokens) || 400, 4096)
  );

  const temp = Math.max(
    0,
    Math.min(Number(temperature) || 0, 2)
  );

  const timeout = Math.max(
    5000,
    Math.min(Number(timeoutMs) || DEFAULT_TIMEOUT, 60000)
  );

  // 1. GEMINI: proveedor principal.
  const geminiKey = process.env.GEMINI_API_KEY;

  if (geminiKey) {
    try {
      const answer = await askGemini({
        key: geminiKey,
        system: instrucciones,
        history,
        user: prompt,
        maxTokens: tokens,
        temperature: temp,
        timeoutMs: timeout
      });

      return {
        text: answer,
        provider: 'gemini',
        errors
      };

    } catch (error) {
      errors.push(`Gemini: ${error.message}`);

      console.warn(
        `[Aura] Gemini no disponible: ${error.message}`
      );
    }

  } else {
    errors.push('GEMINI_API_KEY no está configurada');
  }

  // 2. GROQ: proveedor secundario.
  const groqKey = process.env.GROQ_API_KEY;

  if (groqKey) {
    try {
      const answer = await askGroq({
        key: groqKey,
        system: instrucciones,
        history,
        user: prompt,
        maxTokens: tokens,
        temperature: temp,
        timeoutMs: timeout
      });

      return {
        text: answer,
        provider: 'groq',
        errors
      };

    } catch (error) {
      errors.push(`Groq: ${error.message}`);

      console.warn(
        `[Aura] Groq tampoco está disponible: ${error.message}`
      );
    }

  } else {
    errors.push('GROQ_API_KEY no está configurada');
  }

  // 3. Si ambas IA fallan, se activa el diccionario local.
  console.error(
    '[Aura] Ningún proveedor de IA respondió. Se usará el diccionario local.'
  );

  return {
    text: null,
    provider: null,
    errors
  };
}

module.exports = {
  askAI,
  historyToGemini
};
    
