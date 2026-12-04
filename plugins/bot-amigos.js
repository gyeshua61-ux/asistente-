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

let handler = async (m, { text, command, usedPrefix }) => {
    let dbAmigos = leerDBAmigos();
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

handler.before = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let dbAmigos = leerDBAmigos();
    
    let senderNum = m.sender.split('@')[0].split(':')[0];
    let chatNum = m.chat.split('@')[0].split(':')[0];

    const isActivated = dbAmigos.activados.some(jid => {
        let num = jid.split('@')[0].split(':')[0];
        return num === senderNum || num === chatNum;
    });
    
    const isDeactivated = dbAmigos.desactivados.some(jid => {
        let num = jid.split('@')[0].split(':')[0];
        return num === senderNum || num === chatNum;
    });

    if (!isActivated || isDeactivated) return false;

    let dbEmpresa = { clientes: [] };
    if (fs.existsSync(DB_EMPRESA)) {
        try { dbEmpresa = JSON.parse(fs.readFileSync(DB_EMPRESA, 'utf-8')); } catch (e) {}
    }
    
    let esClienteEmpresa = dbEmpresa.clientes.some(jid => {
        let num = jid.split('@')[0].split(':')[0];
        return num === senderNum || num === chatNum;
    });
    if (esClienteEmpresa) return false; 

    console.log(`🚨 [AMIGOS] ¡AMIGO DETECTADO! El número ${senderNum} ha escrito.`);

    try {
        let memoria = leerMemoria();
        if (!memoria[m.chat]) memoria[m.chat] = [];
        let esPrimerMensaje = memoria[m.chat].length === 0;
        let historial = memoria[m.chat].slice(-10).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');

        let promptSistema = `Eres Aura, una asistente virtual amigable y relajada. Chateas con un amigo de tu dueño. Sé natural y casual.`;
        let promptUsuario = `Historial:\n${historial}\n\nPersona: "${m.text}"\nTu respuesta casual:`;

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

        if (!respuesta) respuesta = "¡Uy! Ahorita ando un poco desconectada. 🙏";

        respuesta += "\n\n_🤖 Aura - Asistente Virtual_";
        if (esPrimerMensaje) respuesta = "¡Hola! 👋 Soy Aura, el asistente virtual de mi dueño. 😊\n\n" + respuesta;

        memoria[m.chat].push({ rol: 'Persona', texto: m.text });
        memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);

        await new Promise(r => setTimeout(r, 1000));
        await m.reply(respuesta); 
    } catch (e) { console.log('Error bot-amigos:', e); }
    return true; 
};

handler.command = /^(activar-amigos?|desactivar-amigos?)$/i;
module.exports = handler;
