// plugins/bot-amigos.js
const fs = require('fs');
let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_AMIGOS = './db_amigos.json';
const DB_EMPRESA = './db_empresa.json'; 
const MEMORIA_AMIGOS = './memoria_amigos.json';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';

function leerDBAmigos() {
    if (fs.existsSync(DB_AMIGOS)) {
        try { 
            let data = JSON.parse(fs.readFileSync(DB_AMIGOS, 'utf-8')); 
            return { activados: data.activados || [], desactivados: data.desactivados || [] };
        } catch (e) { return { activados: [], desactivados: [] }; }
    }
    return { activados: [], desactivados: [] };
}
function guardarDBAmigos(db) {
    try { fs.writeFileSync(DB_AMIGOS, JSON.stringify(db, null, 2)); } catch (e) {}
}
function leerMemoria() {
    if (fs.existsSync(MEMORIA_AMIGOS)) {
        try { return JSON.parse(fs.readFileSync(MEMORIA_AMIGOS, 'utf-8')); } catch (e) { return {}; }
    }
    return {};
}
function guardarMemoria(memoria) {
    try { fs.writeFileSync(MEMORIA_AMIGOS, JSON.stringify(memoria, null, 2)); } catch (e) {}
}

// 1. COMANDOS DE ACTIVACIÓN (Simplificado: Número o Responder)
let handler = async (m, { text, command, usedPrefix }) => {
    let dbAmigos = leerDBAmigos();
    let targetJid = null;
    let nombreMostrar = '';

    if (m.quoted) {
        // Opción 1: Responder a un mensaje
        targetJid = m.quoted.sender;
        nombreMostrar = `@${targetJid.split('@')[0]}`;
    } else if (text && /^\d+$/.test(text.replace(/[\s\+\-\[\]]/g, ''))) {
        // Opción 2: Escribir el número desde tu chat privado
        let numero = text.replace(/\D/g, '');
        targetJid = numero + '@s.whatsapp.net';
        nombreMostrar = `+${numero}`;
    }

    if (!targetJid) {
        return m.reply(`⚠️ *¿A quién quieres activar?*\n\n👉 Escribe el comando junto al número (Ej: .activar-amigo 58412...)\n👉 O responde a un mensaje de esa persona con el comando.`);
    }

    let memoria = leerMemoria();

    if (command.includes('activar')) {
        if (!dbAmigos.activados.includes(targetJid)) dbAmigos.activados.push(targetJid);
        dbAmigos.desactivados = dbAmigos.desactivados.filter(c => c !== targetJid);
        guardarDBAmigos(dbAmigos);
        if (memoria[targetJid]) {
            delete memoria[targetJid]; 
            guardarMemoria(memoria);
        }
        return m.reply(`🧠 *Módulo de Conversación Activado* para ${nombreMostrar}. La IA Groq chateará de forma natural.`);
    }

    if (command.includes('desactivar')) {
        if (!dbAmigos.desactivados.includes(targetJid)) dbAmigos.desactivados.push(targetJid);
        dbAmigos.activados = dbAmigos.activados.filter(c => c !== targetJid);
        guardarDBAmigos(dbAmigos);
        return m.reply(`🛑 *Módulo de Conversación Desactivado* para ${nombreMostrar}. El bot lo ignorará.`);
    }
};

// 2. DETECTOR DE MENSAJES CON IA
handler.before = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let dbAmigos = leerDBAmigos();
    
    // Verifica si el ID exacto del mensaje está en la lista
    const isActivated = dbAmigos.activados.includes(m.sender) || dbAmigos.activados.includes(m.chat);
    const isDeactivated = dbAmigos.desactivados.includes(m.sender) || dbAmigos.desactivados.includes(m.chat);

    if (!isActivated || isDeactivated) return false;

    // Evitar choque con el bot de empresa
    let dbEmpresa = { clientes: [] };
    if (fs.existsSync(DB_EMPRESA)) {
        try { dbEmpresa = JSON.parse(fs.readFileSync(DB_EMPRESA, 'utf-8')); } catch (e) {}
    }
    let esClienteEmpresa = dbEmpresa.clientes.includes(m.sender) || dbEmpresa.clientes.includes(m.chat);
    if (esClienteEmpresa) return false; 

    console.log(`[AMIGOS] Mensaje de amigo: ${m.text}`);

    try {
        let memoria = leerMemoria();
        if (!memoria[m.chat]) memoria[m.chat] = [];
        let esPrimerMensaje = memoria[m.chat].length === 0;
        let historial = memoria[m.chat].slice(-10).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');

        let promptSistema = `Eres Aura, una asistente virtual amigable, relajada y con mucha personalidad. Estás chateando con un amigo o familiar de tu dueño. No uses lenguaje corporativo. Sé natural, usa emojis, responde de forma corta y casual.`;
        let promptUsuario = `Historial de la charla:\n${historial}\n\nLa persona dice: "${m.text}"\nTu respuesta casual:`;

        let respuesta = null;

        if (GROQ_API_KEY) {
            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 10000); 
                let res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${GROQ_API_KEY}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        model: 'llama-3.1-8b-instant',
                        messages: [{ role: 'system', content: promptSistema }, { role: 'user', content: promptUsuario }],
                        max_tokens: 250, temperature: 0.8
                    }),
                    signal: controller.signal
                });
                clearTimeout(timeoutId);
                if (res.ok) {
                    let json = await res.json();
                    if (json.choices?.[0]?.message) respuesta = json.choices[0].message.content.trim();
                }
            } catch (e) { console.log('Fallo Groq IA Amigos...'); }
        }

        if (!respuesta) {
            const apiUrls = [
                `https://api.delirius.store/ai/gpt?text=${encodeURIComponent(promptSistema + '\n' + promptUsuario)}`,
                `https://api.betabotz.eu.org/api/search/openai?text=${encodeURIComponent(promptSistema + '\n' + promptUsuario)}`
            ];
            for (let url of apiUrls) {
                try {
                    const controller = new AbortController();
                    const timeoutId = setTimeout(() => controller.abort(), 6000); 
                    let res = await fetch(url, { signal: controller.signal });
                    clearTimeout(timeoutId);
                    if (res.ok) {
                        let json = await res.json();
                        let textoIA = json.data || json.result || json.message;
                        if (textoIA && typeof textoIA === 'string' && textoIA.length > 2) { respuesta = textoIA; break; }
                    }
                } catch (e) {}
            }
        }

        if (!respuesta) respuesta = "¡Uy! Ahorita ando un poco desconectada. 🙏";

        respuesta += "\n\n_🤖 Aura - Asistente Virtual_";
        if (esPrimerMensaje) respuesta = "¡Hola! 👋 Soy Aura, el asistente virtual de mi dueño. Me activó para responderte por aquí. 😊\n\n" + respuesta;

        memoria[m.chat].push({ rol: 'Persona', texto: m.text });
        memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);

        await new Promise(r => setTimeout(r, Math.floor(Math.random() * 1000) + 1500));
        await m.reply(respuesta); 
    } catch (e) { console.log('Error bot-amigos:', e); }
    return true; 
};

// Acepta singular y plural
handler.command = /^(activar-amigos?|desactivar-amigos?)$/i;
module.exports = handler;
      
