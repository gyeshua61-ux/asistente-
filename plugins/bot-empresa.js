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
    return null;
}

// 1. COMANDOS DE ACTIVACIÓN
let handler = async (m, { conn, text, command }) => {
    let db = leerDB();
    let targetJid = null;
    let nombreMostrar = '';

    if (m.quoted && m.quoted.sender) {
        targetJid = m.quoted.sender;
        nombreMostrar = `@${targetJid.split('@')[0]}`;
    } else if (text && /^\d+$/.test(text.replace(/[\s\+\-\[\]]/g, ''))) {
        let numero = text.replace(/\D/g, '');
        targetJid = numero + '@s.whatsapp.net';
        nombreMostrar = `+${numero}`;
    }

    if (!targetJid) {
        return m.reply(`⚠️ *¿A quién quieres activar?*\n\n👉 Escribe el comando junto al número (Ej: .activar 58412...)\n👉 O responde a un mensaje de esa persona con el comando.`);
    }

    if (command.includes('activar')) {
        if (!db.clientes.includes(targetJid)) db.clientes.push(targetJid);
        guardarDB(db);
        return m.reply(`💼 *Modo Empresa Activado* para ${nombreMostrar}. Aura atenderá con IA profesional.`);
    }
    if (command.includes('desactivar')) {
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
    
    // 🔎 Limpiamos el número para que coincida sin importar el @s.whatsapp.net o @lid
    let senderNum = m.sender.split('@')[0].split(':')[0];
    let chatNum = m.chat.split('@')[0].split(':')[0];

    let esCliente = db.clientes.some(cliente => {
        let numGuardado = cliente.split('@')[0].split(':')[0];
        return numGuardado === senderNum || numGuardado === chatNum;
    });

    if (!esCliente) return false; 

    console.log(`🚨 [EMPRESA] ¡CLIENTE DETECTADO! El número ${senderNum} ha escrito.`);
    console.log(`[EMPRESA] El bot va a responder a: ${m.text}`);

    const textoCliente = m.text.trim();
    let memoria = leerMemoria();
    if (!memoria[m.chat]) memoria[m.chat] = [];
    const esPrimerMensaje = memoria[m.chat].length === 0;
    
    let promptSistema = `Eres Aura, la asistente virtual de atención al cliente. Tono profesional y persuasivo.`;
    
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
        
        await new Promise(r => setTimeout(r, 1000));
        await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
        console.log(`✅ [EMPRESA] Respuesta enviada con éxito.`);
    } catch (e) { console.log('❌ Error IA Empresa:', e); }
    return true;
};

handler.command = /^(activar|activar-empresa|desactivar|desactivar-empresa)$/i;
module.exports = handler;
