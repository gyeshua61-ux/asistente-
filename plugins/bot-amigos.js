// plugins/bot-amigos.js
const fs = require('fs');
let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_AMIGOS = './db_amigos.json';
const DB_EMPRESA = './db_empresa.json'; 
const MEMORIA_AMIGOS = './memoria_amigos.json';

// 🔑 Leemos la clave de los entornos de Railway o del sistema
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

// 1. COMANDOS DE ACTIVACIÓN
let handler = async (m, { text, command, usedPrefix }) => {
    let dbAmigos = leerDBAmigos();
    let targetJid = null;
    let nombreMostrar = '';

    if (m.quoted) {
        targetJid = m.quoted.sender;
        nombreMostrar = `@${targetJid.split('@')[0]}`;
    } else if (m.mentionedJid && m.mentionedJid.length > 0) {
        targetJid = m.mentionedJid[0];
        nombreMostrar = `@${targetJid.split('@')[0]}`;
    } else if (text && /^\d+$/.test(text.replace(/[\s\+\-]/g, ''))) {
        let numero = text.replace(/\D/g, '');
        targetJid = numero + '@s.whatsapp.net';
        nombreMostrar = `+${numero}`;
    } else if (text && text.startsWith('@')) {
        targetJid = text.trim(); 
        nombreMostrar = targetJid;
    }

    if (!targetJid) {
        return m.reply(`⚠️ *¿A quién quieres ${command === 'activar-amigo' ? 'activar' : 'desactivar'}?*\n\n1. Responde a un mensaje suyo.\n2. Menciónalo con *@usuario*.\n3. Escribe su *número*.\n4. Escribe su *@nombredeusuario*.`);
    }

    let memoria = leerMemoria();

    if (command === 'activar-amigo') {
        if (!dbAmigos.activados.includes(targetJid)) dbAmigos.activados.push(targetJid);
        dbAmigos.desactivados = dbAmigos.desactivados.filter(c => c !== targetJid);
        guardarDBAmigos(dbAmigos);
        
        if (memoria[targetJid]) {
            delete memoria[targetJid]; 
            guardarMemoria(memoria);
        }
        return m.reply(`💬 *Modo Amigos Activado* para ${nombreMostrar}. El bot le responderá con IA natural.`);
    }

    if (command === 'desactivar-amigo') {
        if (!dbAmigos.desactivados.includes(targetJid)) dbAmigos.desactivados.push(targetJid);
        dbAmigos.activados = dbAmigos.activados.filter(c => c !== targetJid);
        guardarDBAmigos(dbAmigos);
        return m.reply(`🛑 *Modo Amigos Desactivado* para ${nombreMostrar}. El bot lo ignorará.`);
    }
};

// 2. DETECTOR DE MENSAJES CON IA DE VERDAD
handler.before = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let dbAmigos = leerDBAmigos();
    
    const isActivated = dbAmigos.activados.includes(m.chat) || dbAmigos.activados.includes(m.sender);
    const isDeactivated = dbAmigos.desactivados.includes(m.chat) || dbAmigos.desactivados.includes(m.sender);

    if (!isActivated || isDeactivated) return false;

    let dbEmpresa = { clientes: [] };
    if (fs.existsSync(DB_EMPRESA)) {
        try { dbEmpresa = JSON.parse(fs.readFileSync(DB_EMPRESA, 'utf-8')); } catch (e) {}
    }
    if (dbEmpresa.clientes.includes(m.chat) || dbEmpresa.clientes.includes(m.sender)) return false; 

    try {
        let memoria = leerMemoria();
        if (!memoria[m.chat]) memoria[m.chat] = [];
        
        let esPrimerMensaje = memoria[m.chat].length === 0;
        let historial = memoria[m.chat].slice(-10).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');

        // 🧠 PROMPT DEL SISTEMA: Personalidad libre y amplia
        let promptSistema = `Eres Aura, una asistente virtual amigable, relajada y con mucha personalidad. Estás chateando con un amigo o familiar de tu dueño. No uses lenguaje corporativo, no vendas nada, no ofrezcas catálogos. Sé natural, usa emojis, responde de forma corta, casual y con humor si la situación lo amerita. Tienes libertad de hablar de cualquier tema.`;
        let promptUsuario = `Historial de la charla:\n${historial}\n\nLa persona dice: "${m.text}"\nTu respuesta casual:`;

        let respuesta = null;

        // =========================================================
        // OPCIÓN 1: GROQ API (Llama 3.1) - ¡La mejor IA gratuita!
        // =========================================================
        if (GROQ_API_KEY) {
            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 10000); 
                let res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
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
                        max_tokens: 250,
                        temperature: 0.8
                    }),
                    signal: controller.signal
                });
                clearTimeout(timeoutId);
                
                if (res.ok) {
                    let json = await res.json();
                    if (json.choices && json.choices[0] && json.choices[0].message) {
                        respuesta = json.choices[0].message.content.trim();
                    }
                }
            } catch (e) { console.log('Fallo Groq IA, usando respaldo...'); }
        }

        // =========================================================
        // OPCIÓN 2: APIS GRATUITAS (Si no hay Groq o falló)
        // =========================================================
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
                        if (textoIA && typeof textoIA === 'string' && textoIA.length > 2) {
                            respuesta = textoIA; break; 
                        }
                    }
                } catch (e) {}
            }
        }

        // =========================================================
        // OPCIÓN 3: DICCIONARIO DE RESPALDO (Si todo falla)
        // =========================================================
        if (!respuesta) {
            let textoUsuario = m.text.toLowerCase();
            const respuestasComunes = ["¡Uy! Ahorita ando un poco desconectada. 🙏", "Se me cruzaron los cables, ¿qué me decías? 😅", "Mi cerebro artificial está tomando un respiro. 🤖💤"];
            if (textoUsuario.includes('hola') || textoUsuario.includes('buenas')) respuesta = "¡Hola! ¿Cómo estás? 😊";
            else if (textoUsuario.includes('bien')) respuesta = "¡Me alegro mucho! ✨";
            else if (textoUsuario.includes('mal')) respuesta = "Lo siento mucho. ¿Qué pasó? 🙏";
            else respuesta = respuestasComunes[Math.floor(Math.random() * respuestasComunes.length)];
        }

        respuesta += "\n\n_🤖 Aura - Asistente Virtual_";

        if (esPrimerMensaje) {
            respuesta = "¡Hola! 👋 Soy Aura, el asistente virtual de mi dueño. Me activó para responderte por aquí. 😊\n\n" + respuesta;
        }

        memoria[m.chat].push({ rol: 'Persona', texto: m.text });
        memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);

        await new Promise(r => setTimeout(r, Math.floor(Math.random() * 1000) + 1500));
        await m.reply(respuesta); 
    } catch (e) { console.log('Error bot-amigos:', e); }

    return true; 
};

handler.command = /^(activar-amigo|desactivar-amigo)$/i;
module.exports = handler;
