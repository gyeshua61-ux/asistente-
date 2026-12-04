// plugins/bot-empresa.js
const fs = require('fs');
const path = require('path');
const { buscarEnTiendaWeb, detectarConsultaProducto, extraerTerminoBusqueda } = require('../utils/tienda');

let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_EMPRESA = './db_empresa.json';
const MEMORIA_EMPRESA = './memoria_empresa.json';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';

// ✅ Función para comparar IDs sin importar si es número o @lid
function getNumber(jid) {
    if (!jid) return '';
    return jid.split('@')[0].split(':')[0];
}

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

async function llamarIA(promptSistema, promptUsuario, timeoutMs = 10000) {
    if (GROQ_API_KEY) {
        try {
            const ctrl = new AbortController();
            const to = setTimeout(() => ctrl.abort(), timeoutMs);
            const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${GROQ_API_KEY}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: 'llama-3.1-8b-instant',
                    messages: [{ role: 'system', content: promptSistema }, { role: 'user', content: promptUsuario }],
                    max_tokens: 300, temperature: 0.6
                }),
                signal: ctrl.signal
            });
            clearTimeout(to);
            if (res.ok) {
                const json = await res.json();
                if (json.choices?.[0]?.message) return json.choices[0].message.content.trim();
            }
        } catch (e) { console.log('Fallo Groq Empresa:', e.message); }
    }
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

// 1. COMANDOS DE ACTIVACIÓN (Sincronizado con el menú)
let handler = async (m, { conn, text, command }) => {
    let db = leerDB();
    let targetJid = null;
    let nombreMostrar = '';

    // Método 1: Responder a un mensaje
    if (m.quoted) {
        targetJid = m.quoted.sender;
        nombreMostrar = `@${getNumber(targetJid)}`;
    } else {
        // Método 2: Mencionar con @ (Busca en todos los formatos posibles de WhatsApp)
        let mentioned = m.mentionedJid?.[0] || 
                        m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || 
                        m.message?.contextInfo?.mentionedJid?.[0];

        if (mentioned) {
            targetJid = mentioned;
            nombreMostrar = `@${getNumber(targetJid)}`;
        } else if (text && /^\d+$/.test(text.replace(/[\s\+\-\[\]]/g, ''))) {
            // Método 3: Escribir el número en el chat privado
            let numero = text.replace(/\D/g, '');
            targetJid = numero + '@s.whatsapp.net';
            nombreMostrar = `+${numero}`;
        }
    }

    if (!targetJid) {
        return m.reply(`⚠️ *¿A quién quieres ${command === 'activar' ? 'activar' : 'desactivar'}?*\n\n👉 *Opción 1:* Responde a un mensaje suyo con este comando.\n👉 *Opción 2:* Escribe *@* y SELECCIONA el contacto de la lista.\n👉 *Opción 3:* Escribe su número de teléfono (Ej: .activar 58412...).`);
    }

    if (command === 'activar') {
        if (!db.clientes.includes(targetJid)) db.clientes.push(targetJid);
        guardarDB(db);
        return m.reply(`💼 *Modo Empresa Activado* para ${nombreMostrar}. Aura atenderá con IA profesional.`);
    }
    if (command === 'desactivar') {
        db.clientes = db.clientes.filter(c => c !== targetJid);
        guardarDB(db);
        return m.reply(`🛑 *Modo Empresa Desactivado* para ${nombreMostrar}.`);
    }
};

// 2. DETECTOR DE MENSAJES
handler.before = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let db = leerDB();
    let senderNum = getNumber(m.sender);
    
    // Compara limpiamente el número oculto o visible
    let esCliente = db.clientes.some(cliente => getNumber(cliente) === senderNum);
    if (!esCliente) return false;

    const textoCliente = m.text.trim();
    if (textoCliente.length < 2) return false;

    let memoria = leerMemoria();
    if (!memoria[m.chat]) memoria[m.chat] = [];
    const esPrimerMensaje = memoria[m.chat].length === 0;
    const intencion = detectarConsultaProducto(textoCliente);
    let promptSistema = `Eres Aura, la asistente virtual de atención al cliente de una empresa. Tu tono es muy profesional, educado, servicial y persuasivo (como un buen vendedor). Respondes en español neutro, con emojis moderados. Máximo 4 o 5 líneas por respuesta.`;

    if (intencion) {
        const termino = extraerTerminoBusqueda(textoCliente);
        try {
            const resultado = await buscarEnTiendaWeb(termino);
            if (resultado?.ok) {
                let respuesta = `¡Hola! 👋 Con gusto te ayudo.\n\nEsto es lo que tenemos disponible relacionado con *${termino}*:\n\n${resultado.productos}\n\n¿Te interesa alguno en especial? 😊`;
                if (esPrimerMensaje) respuesta = `¡Hola! 👋 Soy *Aura*. 😊\n\n` + respuesta;
                respuesta += `\n\n_🤖 Aura - Asistente Virtual_`;
                memoria[m.chat].push({ rol: 'Cliente', texto: textoCliente });
                memoria[m.chat].push({ rol: 'Aura', texto: `[Productos enviados]` });
                if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
                guardarMemoria(memoria);
                await new Promise(r => setTimeout(r, 1500));
                await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
                return true;
            }
            let promptUsuario = `Un cliente preguntó: "${textoCliente}". No está disponible. Discúlpate y sugiere alternativas.`;
            const respuestaIA = await llamarIA(promptSistema, promptUsuario);
            let respuesta = respuestaIA || `Entiendo que buscas *${termino}*, no lo tengo ahora pero puedo anotarlo.`;
            if (esPrimerMensaje) respuesta = `¡Hola! 👋 Soy *Aura*. 😊\n\n` + respuesta;
            respuesta += `\n\n_🤖 Aura - Asistente Virtual_`;
            memoria[m.chat].push({ rol: 'Cliente', texto: textoCliente });
            memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
            if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
            guardarMemoria(memoria);
            await new Promise(r => setTimeout(r, 1500));
            await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
            return true;
        } catch (e) { console.log('Error producto:', e.message); }
    }

    try {
        let historial = memoria[m.chat].slice(-8).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');
        let promptUsuario = `Historial:\n${historial}\n\nCliente: "${textoCliente}"\nRespuesta de Aura:`;
        const respuestaIA = await llamarIA(promptSistema, promptUsuario);
        let respuesta = respuestaIA || "En un momento te atiendo. 🙏";
        if (esPrimerMensaje) respuesta = `¡Hola! 👋 Soy *Aura*. 😊\n\n` + respuesta;
        respuesta += `\n\n_🤖 Aura - Asistente Virtual_`;
        memoria[m.chat].push({ rol: 'Cliente', texto: textoCliente });
        memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);
        await new Promise(r => setTimeout(r, 1500));
        await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
    } catch (e) { console.log('Error IA Empresa:', e); }
    return true;
};

handler.command = /^(activar|desactivar)$/i;
handler.tags = ['empresa'];
handler.help = ['activar numero', 'desactivar numero'];
module.exports = handler;
