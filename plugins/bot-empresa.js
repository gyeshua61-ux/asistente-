const fs = require('fs');
let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_EMPRESA = './db_empresa.json';
const MEMORIA_EMPRESA = './memoria_empresa.json';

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
        return m.reply(`💼 *Modo Empresa Activado.* Aura atenderá al cliente +${numero} con protocolo profesional, catálogo y encuestas.`);
    }

    if (command === 'desactivar') {
        db.clientes = db.clientes.filter(c => c !== jid);
        guardarDB(db);
        return m.reply(`🛑 *Modo Empresa Desactivado* para el número +${numero}.`);
    }
};

handler.before = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let db = leerDB();
    
    if (!db.clientes.includes(m.chat)) return false;

    try {
        let memoria = leerMemoria();
        if (!memoria[m.chat]) memoria[m.chat] = [];
        let historial = memoria[m.chat].slice(-8).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');

        let instruccion = `Eres Aura, la asistente virtual de atención al cliente de la empresa. Tu tono es muy profesional, educado y servicial. Estás hablando con un cliente verificado.
Si el cliente pregunta por productos, dile amablemente que escriba *#catalogo* para ver la lista.
Si la conversación llega a su fin o notas que el cliente está satisfecho, pídele amablemente que responda a una pequeña encuesta de satisfacción del 1 al 5.
Historial:\n${historial}\nCliente dice: "${m.text}"\nRespuesta profesional de Aura:`;

        let respuesta = "En este momento no encuentro a nadie en línea. En cuanto un asesor esté disponible, te atenderá. 🙏";
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 6000);
            let res = await fetch(`https://api.delirius.store/ai/gpt?text=${encodeURIComponent(instruccion)}`, { signal: controller.signal });
            clearTimeout(timeoutId);
            let json = await res.json();
            respuesta = json.data || json.result || json.message || respuesta;
        } catch (e) {}

        memoria[m.chat].push({ rol: 'Cliente', texto: m.text });
        memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);

        await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
    } catch (e) { console.log('Error bot-empresa:', e); }
    
    return true;
};

handler.command = /^(activar|desactivar)$/i;
handler.tags = ['empresa'];
handler.help = ['activar numero', 'desactivar numero'];
module.exports = handler;
