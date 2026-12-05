// utils/ai.js
// Cerebro de Aura: Gemini primero, Groq como respaldo opcional.
'use strict';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';

function historyToGemini(history) {
  return (Array.isArray(history) ? history.slice(-12) : [])
    .map(item => ({
      role: /^(Aura|assistant)$/i.test(String(item.rol || ''))
        ? 'model'
        : 'user',
      parts: [{ text: String(item.texto || '').slice(0, 3500) }]
    }))
    .filter(item => item.parts[0].text.trim());
}

async function askAI({
  system,
  history = [],
  user,
  maxTokens = 400,
  temperature = 0.75,
  timeoutMs = 20000
}) {
  const errors = [];
  const prompt = String(user || '').trim().slice(0, 6000);

  if (!prompt) {
    return {
      text: null,
      provider: null,
      errors: ['Mensaje vacío']
    };
  }

  // 1. GEMINI: proveedor principal.
  const geminiKey = process.env.GEMINI_API_KEY;

  if (geminiKey) {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      timeoutMs
    );

    try {
      const url =
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(geminiKey)}`;

      const contents = historyToGemini(history);

      contents.push({
        role: 'user',
        parts: [{ text: prompt }]
      });

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: String(
                system ||
                'Eres Aura, una asistente útil, natural y honesta.'
              )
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

      return {
        text: answer,
        provider: 'gemini',
        errors
      };

    } catch (error) {
      errors.push(`Gemini: ${error.message}`);
      console.warn(
        `Gemini no disponible: ${error.message}`
      );

    } finally {
      clearTimeout(timer);
    }

  } else {
    errors.push('GEMINI_API_KEY no está configurada');
  }

  // 2. GROQ: proveedor secundario.
  const groqKey = process.env.GROQ_API_KEY;

  if (groqKey) {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      timeoutMs
    );

    try {
      const messages = [
        {
          role: 'system',
          content: String(
            system ||
            'Eres Aura, una asistente útil y honesta.'
          )
        },

        ...(Array.isArray(history) ? history.slice(-12) : [])
          .map(item => ({
            role: /^(Aura|assistant)$/i.test(
              String(item.rol || '')
            )
              ? 'assistant'
              : 'user',
            content: String(item.texto || '').slice(0, 3500)
          })),

        {
          role: 'user',
          content: prompt
        }
      ];

      const response = await fetch(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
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

      if (!answer) {
        throw new Error(
          'Groq devolvió una respuesta vacía'
        );
      }

      console.log(
        `Aura respondió con Groq (${GROQ_MODEL})`
      );

      return {
        text: answer,
        provider: 'groq',
        errors
      };

    } catch (error) {
      errors.push(`Groq: ${error.message}`);
      console.warn(
        `Groq tampoco está disponible: ${error.message}`
      );

    } finally {
      clearTimeout(timer);
    }
  }

  // 3. Si ambas IA fallan, se activa el diccionario local.
  console.error(
    'Ningún proveedor de IA respondió. Se usará el diccionario local.'
  );

  return {
    text: null,
    provider: null,
    errors
  };
}

module.exports = { askAI };
