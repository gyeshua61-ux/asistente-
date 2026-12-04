// plugins/bot-empresa.js
const fs = require('fs');
const path = require('path');
const {
  buscarEnTiendaWeb,
  detectarConsultaProducto,
  extraerTerminoBusqueda
} = require('../utils/tienda');

let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_EMPRESA      = './db_empresa.json';
const MEMORIA_EMPRESA = './memoria_empresa.json';

// ============================================================
// 💾 Persistencia
// ============================================================
function leerDB() {
  if (fs.existsSync(DB_EMPRESA)) {
    try { return JSON.parse(fs.readFileSync(DB_EMPRESA, 'utf-8')); } catch (e) { return { clientes: [] }; }
  }
  return { clientes: [] };
}
function guardarDB(db) {
  try { fs.writeFileSync(DB_EMPRESA, JSON.stringify(db, null, 2)); } catch (e) {}
}
function leerMemoria() {
  if (fs.existsSync(MEMORIA_EMPRESA)) {
    try { return JSON.parse(fs.readFileSync(MEMORIA_EMPRESA, 'utf-8')); } catch (e) { return {}; }
  }
  return {};
}
function guardarMemoria(memoria) {
  try { fs.writeFileSync(MEMORIA_EMPRESA, JSON.stringify(memoria, null, 2)); } catch (e) {}
}

// ============================================================
// 🤖 Llamar a la IA (con fallback a 2 APIs)
// ============================================================
async function llamarIA(prompt, timeoutMs = 8000) {
  const apiUrls = [
    `https://api.delirius.store/ai/gpt?text=${encodeURIComponent(prompt)}`,
    `https://api.betabotz.eu.org/api/search/openai?text=${encodeURIComponent(prompt)}`
  ];
  for (const url of apiUrls) {
    try {
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(to);
      if (res.ok) {
        const json = await res.json();
        const txt = (json.data || json.result || json.message || '').toString().trim();
        if (txt.length > 2) return txt;
      }
    } catch (e) {}
  }
  return null;
}

// ============================================================
// 🎭 Handler — comandos de activación
// ============================================================
let handler = async (m, { conn, text, command }) => {
  let db = leerDB();
  let args = text ? text.trim().split(' ') : [];
  let numero = args[0] ? args[0].replace(/\D/g, '') : null;

  if (!numero) return m.reply('⚠️ Debes especificar un número. Ejemplo: *#activar 584121234567*');
  let jid = numero + '@s.whatsapp.net';

  if (command === 'activar') {
    if (!db.clientes.includes(jid)) {
      db.clientes.push(jid);
      guardarDB(db);
    }
    return m.reply(`💼 *Modo Empresa Activado.* Aura atenderá al cliente +${numero} con protocolo profesional y consultará la tienda online en tiempo real.`);
  }

  if (command === 'desactivar') {
    db.clientes = db.clientes.filter(c => c !== jid);
    guardarDB(db);
    return m.reply(`🛑 *Modo Empresa Desactivado* para el número +${numero}.`);
  }
};

// ============================================================
// 🧠 before — el corazón del superbot
// ============================================================
handler.before = async function (m, { conn }) {
  if (m.isGroup || m.fromMe || !m.text) return false;
  if (/^[.#/!]/.test(m.text)) return false;

  let db = leerDB();
  if (!db.clientes.includes(m.chat)) return false;

  const textoCliente = m.text.trim();
  if (textoCliente.length < 2) return false;

  // ---------- 1. Memoria ----------
  let memoria = leerMemoria();
  if (!memoria[m.chat]) memoria[m.chat] = [];
  const esPrimerMensaje = memoria[m.chat].length === 0;

  // ---------- 2. Detección de intención ----------
  const intencion = detectarConsultaProducto(textoCliente);

  // ============================================================
  // 🛍️ CASO A: El cliente pregunta por un producto
  // ============================================================
  if (intencion) {
    const termino = extraerTerminoBusqueda(textoCliente);
    try {
      const resultado = await buscarEnTiendaWeb(termino);

      if (resultado?.ok) {
        // ✅ ENCONTRADO → respuesta directa y profesional
        let respuesta = `¡Hola! 👋 Con gusto te ayudo.\n\nEsto es lo que tenemos disponible relacionado con *${termino}*:\n\n${resultado.productos}\n\n`;
        respuesta += `¿Te interesa alguno en especial? Puedo darte más detalles, ayudarte a elegir una talla o coordinar la compra. 😊`;

        if (esPrimerMensaje) {
          respuesta = `¡Hola! 👋 Soy *Aura*, tu asistente virtual. Te estaré atendiendo en nombre de nuestro equipo. 😊\n\n` + respuesta;
        }
        respuesta += `\n\n_🤖 Aura - Asistente Virtual_`;

        // Guardar en memoria
        memoria[m.chat].push({ rol: 'Cliente', texto: textoCliente });
        memoria[m.chat].push({ rol: 'Aura', texto: `[Productos enviados sobre ${termino}]` });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);

        await new Promise(r => setTimeout(r, 1200 + Math.random() * 1200));
        await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
        return true;
      }

      // ❌ NO ENCONTRADO → respuesta amable con IA + ofrecimiento
      const prompt = `Eres Aura, asistente virtual de una empresa. Un cliente te acaba de preguntar: "${textoCliente}".
El sistema buscó "${termino}" en nuestra tienda online pero NO lo encontró disponible en este momento.
Responde con mucha amabilidad y profesionalismo. Sugiere 2-3 alternativas que podríamos tener (ej: otros modelos, colores, productos parecidos) y ofrece tomar nota del pedido para conseguir el producto. Máximo 4 líneas. No inventes precios.`;

      const respuestaIA = await llamarIA(prompt);
      let respuesta = respuestaIA || `¡Hola! 🙏 Entiendo que buscas *${termino}*. En este momento no lo tengo disponible en el catálogo en línea, pero puedo anotar tu solicitud y nuestros asesores te confirmarán disponibilidad muy pronto. ¿Te gustaría que lo anote? 😊`;

      if (esPrimerMensaje) respuesta = `¡Hola! 👋 Soy *Aura*, tu asistente virtual. 😊\n\n` + respuesta;
      respuesta += `\n\n_🤖 Aura - Asistente Virtual_`;

      memoria[m.chat].push({ rol: 'Cliente', texto: textoCliente });
      memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
      if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
      guardarMemoria(memoria);

      await new Promise(r => setTimeout(r, 1200 + Math.random() * 1200));
      await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
      return true;
    } catch (e) {
      console.log('Error buscando producto:', e.message);
      // cae al flujo normal
    }
  }

  // ============================================================
  // 💬 CASO B: Conversación normal (IA profesional)
  // ============================================================
  try {
    let historial = memoria[m.chat].slice(-8).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');

    let instruccion = `Eres Aura, la asistente virtual de atención al cliente de una empresa. Tu tono es profesional, educado, cercano y servicial. Respondes en español neutro, con emojis moderados.

REGLAS:
- Máximo 5 líneas por respuesta.
- Si el cliente pregunta por productos, dile que puede escribir *catalogo* para ver la lista.
- Si el cliente agradece, responde con amabilidad.
- Si el cliente pide hablar con un humano, dile que un asesor se pondrá en contacto muy pronto.
- No inventes precios, productos ni promociones.

Historial reciente:
${historial || '(sin historial previo)'}

Cliente: "${textoCliente}"
Respuesta de Aura:`;

    const respuestaIA = await llamarIA(instruccion);
    let respuesta = respuestaIA || "En este momento estoy procesando tu mensaje. En breve un asesor estará disponible para atenderte. 🙏";

    if (esPrimerMensaje) respuesta = `¡Hola! 👋 Soy *Aura*, tu asistente virtual. 😊\n\n` + respuesta;
    respuesta += `\n\n_🤖 Aura - Asistente Virtual_`;

    memoria[m.chat].push({ rol: 'Cliente', texto: textoCliente });
    memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
    if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
    guardarMemoria(memoria);

    await new Promise(r => setTimeout(r, 1000 + Math.random() * 1500));
    await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
  } catch (e) {
    console.log('Error bot-empresa (IA):', e);
  }

  return true;
};

handler.command = /^(activar|desactivar)$/i;
handler.tags = ['empresa'];
handler.help = ['activar numero', 'desactivar numero'];
module.exports = handler;
