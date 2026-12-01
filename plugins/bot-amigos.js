const fs = require('fs');
let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_EMPRESA = './db_empresa.json'; 
const MEMORIA_AMIGOS = './memoria_amigos.json';

function leerMemoria() {
    if (fs.existsSync(MEMORIA_AMIGOS)) {
        try { return JSON.parse(fs.readFileSync(MEMORIA_AMIGOS, 'utf-8')); } catch (e) { return {}; }
    }
    return {};
}
function guardarMemoria(memoria) {
    try { fs.writeFileSync(MEMORIA_AMIGOS, JSON.stringify(memoria, null, 2)); } catch (e) {}
}

let handler = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let dbEmpresa = { clientes: [] };
    if (fs.existsSync(DB_EMPRESA)) {
        try { dbEmpresa = JSON.parse(fs.readFileSync(DB_EMPRESA, 'utf-8')); } catch (e) {}
    }
    if (dbEmpresa.clientes.includes(m.chat)) return false; 

    try {
        let memoria = leerMemoria();
        if (!memoria[m.chat]) memoria[m.chat] = [];
        let historial = memoria[m.chat].slice(-8).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');

        let instruccion = `Eres Aura, pero en un modo muy relajado y amigable. Estás hablando con un amigo o familiar. No uses lenguaje corporativo, no ofrezcas catálogos, no vendas nada. Sé natural, usa emojis si quieres, responde de forma corta y casual. 
Historial:\n${historial}\nAmigo dice: "${m.text}"\nRespuesta casual:`;

        let respuesta = "¡Uy! Ahorita ando un poco desconectada, pero en cuanto pueda te leo. 🙏";
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 6000);
            let res = await fetch(`https://api.delirius.store/ai/gpt?text=${encodeURIComponent(instruccion)}`, { signal: controller.signal });
            clearTimeout(timeoutId);
            let json = await res.json();
            respuesta = json.data || json.result || json.message || respuesta;
        } catch (e) {}

        memoria[m.chat].push({ rol: 'Amigo', texto: m.text });
        memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);

        await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
    } catch (e) { console.log('Error bot-amigos:', e); }

    return true;
};

handler.command = false; 
module.exports = handler;
