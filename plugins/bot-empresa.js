// plugins/bot-empresa.js
const fs = require('fs');
const path = require('path');
const { buscarEnTiendaWeb, detectarConsultaProducto, extraerTerminoBusqueda } = require('../utils/tienda');

let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_EMPRESA = './db_empresa.json';
const MEMORIA_EMPRESA = './memoria_empresa.json';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';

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

// 🧠 LLAMADA A LA INTELIGENCIA ARTIFICIAL
async function llamarIA(promptSistema, promptUsuario, timeoutMs = 10000) {
    // 1. Intentar con Groq (Llama 3)
    if (GROQ_API_KEY) {
        try {
            const ctrl = new AbortController();
            const to = setTimeout(() => ctrl.abort(), timeoutMs);
            const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${GROQ_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: 'llama-3.1-8b-instant',
                    messages: [
                        { role: 'system', content: promptSistema },
                        { role: 'user', content: promptUsuario }
                    ],
                    max_tokens: 300,
                    temperature: 0.6
                }),
                signal: ctrl.signal
            });
            clearTimeout(to);
            if (res.ok) {
                const json = await res.json();
                if (json.choices && json.choices[0] && json.choices[0].message) {
                    return json.choices[0].message.content.trim();
                }
            }
        } catch (e) { console.log('Fallo Groq Empresa:', e.message); }
    }

    // 2. Fallback a APIs gratuitas
    const apiUrls = [
        `https://api.delirius.store/ai/gpt?text=${encodeURIComponent(promptSistema + '\n\n' + promptUsuario)}`,
        `https://api.betabotz.eu.org/api/search/openai?text=${encodeURIComponent(promptSistema + '\n\n' + promptUsuario)}`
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

// 1. COMANDOS DE ACTIVACIÓN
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
        return m.reply(`💼 *Modo Empresa Activado.* Aura atenderá al cliente +${numero} con IA profesional.`);
    }

    if (command === 'desactivar') {
        db.clientes = db.clientes.filter(c => c !== jid);
        guardarDB(db);
        return m.reply(`🛑 *Modo Empresa Desactivado* para el número +${numero}.`);
    }
};

// 2. DETECTOR DE MENSAJES (CEREBRO DE VENTAS)
handler.before = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let db = leerDB();
    if (!db.clientes.includes(m.chat)) return false;

    const textoCliente = m.text.trim();
    if (textoCliente.length < 2) return false;

    let memoria = leerMemoria();
    if (!memoria[m.chat]) memoria[m.chat] = [];
    const esPrimerMensaje = memoria[m.chat].length === 0;
    const intencion = detectarConsultaProducto(textoCliente);
    
    let promptSistema = `Eres Aura, la asistente virtual de atención al cliente de una empresa. Tu tono es muy profesional, educado, servicial y persuasivo (como un buen vendedor). Respondes en español neutro, con emojis moderados. Máximo 4 o 5 líneas por respuesta.`;

    // ============================================================
    // 🛍️ CASO A: El cliente pregunta por un producto (Catálogo)
    // ============================================================
    if (intencion) {
        const termino = extraerTerminoBusqueda(textoCliente);
        try {
            const resultado = await buscarEnTiendaWeb(termino);

            if (resultado?.ok) {
                let respuesta = `¡Hola! 👋 Con gusto te ayudo.\n\nEsto es lo que tenemos disponible relacionado con *${termino}*:\n\n${resultado.productos}\n\n¿Te interesa alguno en especial? Puedo darte más detalles o ayudarte a coordinar la compra. 😊`;
                if (esPrimerMensaje) respuesta = `¡Hola! 👋 Soy *Aura*, tu asistente virtual. 😊\n\n` + respuesta;
                respuesta += `\n\n_🤖 Aura - Asistente Virtual_`;

                memoria[m.chat].push({ rol: 'Cliente', texto: textoCliente });
                memoria[m.chat].push({ rol: 'Aura', texto: `[Productos enviados sobre ${termino}]` });
                if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
                guardarMemoria(memoria);

                await new Promise(r => setTimeout(r, 1500));
                await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
                return true;
            }

            // ❌ NO ENCONTRADO en la tienda -> Usar IA para disculparse
            let promptUsuario = `Un cliente preguntó: "${textoCliente}". Busqué "${termino}" en la tienda online pero no está disponible. Discúlpate amablemente, sugiere alternativas parecidas y ofrece tomar nota del pedido.`;
            const respuestaIA = await llamarIA(promptSistema, promptUsuario);
            
            let respuesta = respuestaIA || `¡Hola! 🙏 Entiendo que buscas *${termino}*. En este momento no lo tengo en el catálogo en línea, pero puedo anotar tu solicitud para confirmarte disponibilidad. 😊`;
            if (esPrimerMensaje) respuesta = `¡Hola! 👋 Soy *Aura*, tu asistente virtual. 😊\n\n` + respuesta;
            respuesta += `\n\n_🤖 Aura - Asistente Virtual_`;

            memoria[m.chat].push({ rol: 'Cliente', texto: textoCliente });
            memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
            if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
            guardarMemoria(memoria);

            await new Promise(r => setTimeout(r, 1500));
            await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
            return true;
        } catch (e) { console.log('Error buscando producto:', e.message); }
    }

    // ============================================================
    // 💬 CASO B: Conversación normal (IA Profesional)
    // ============================================================
    try {
        let historial = memoria[m.chat].slice(-8).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');
        let promptUsuario = `Historial:\n${historial}\n\nCliente dice: "${textoCliente}"\nRespuesta profesional de Aura:`;
        
        const respuestaIA = await llamarIA(promptSistema, promptUsuario);
        let respuesta = respuestaIA || "En este momento estoy procesando tu mensaje. En breve un asesor te atenderá. 🙏";

        if (esPrimerMensaje) respuesta = `¡Hola! 👋 Soy *Aura*, tu asistente virtual. 😊\n\n` + respuesta;
        respuesta += `\n\n_🤖 Aura - Asistente Virtual_`;

        memoria[m.chat].push({ rol: 'Cliente', texto: textoCliente });
        memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);

        await new Promise(r => setTimeout(r, 1500));
        await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
    } catch (e) { console.log('Error bot-empresa (IA):', e); }

    return true;
};

handler.command = /^(activar|desactivar)$/i;
handler.tags = ['empresa'];
handler.help = ['activar numero', 'desactivar numero'];
module.exports = handler;
