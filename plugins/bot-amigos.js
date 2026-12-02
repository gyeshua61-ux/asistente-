const fs = require('fs');
let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_AMIGOS = './db_amigos.json';
const DB_EMPRESA = './db_empresa.json'; 
const MEMORIA_AMIGOS = './memoria_amigos.json';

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

// 1. COMANDOS (Igual de simple que el de empresa)
let handler = async (m, { text, command }) => {
    let dbAmigos = leerDBAmigos();
    
    // Limpia el texto dejando solo números, sin importar si tiene corchetes o espacios
    let numero = text ? text.replace(/[^0-9]/g, '') : null;

    if (!numero) return m.reply(`⚠️ Debes especificar un número. Ejemplo: *${command} 584121234567*`);
    let jid = numero + '@s.whatsapp.net';

    if (command === 'activar-amigo') {
        if (!dbAmigos.activados.includes(jid)) dbAmigos.activados.push(jid);
        dbAmigos.desactivados = dbAmigos.desactivados.filter(c => c !== jid);
        guardarDBAmigos(dbAmigos);
        return m.reply(`💬 *Modo Amigos Activado* para +${numero}. El bot le responderá.`);
    }

    if (command === 'desactivar-amigo') {
        if (!dbAmigos.desactivados.includes(jid)) dbAmigos.desactivados.push(jid);
        dbAmigos.activados = dbAmigos.activados.filter(c => c !== jid);
        guardarDBAmigos(dbAmigos);
        return m.reply(`🛑 *Modo Amigos Desactivado* para +${numero}. El bot lo ignorará.`);
    }
};

// 2. DETECTOR DE MENSAJES (Para los desconocidos)
handler.before = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let dbAmigos = leerDBAmigos();
    if (dbAmigos.desactivados.includes(m.chat)) return false;

    // Si no está en la lista de activados, verificamos si es un contacto guardado
    if (!dbAmigos.activados.includes(m.chat)) {
        try {
            let contacto = conn.store?.contacts?.[m.chat];
            let estaGuardado = contacto?.name || contacto?.verifiedName; 
            if (estaGuardado) return false;
        } catch (e) {} // Si falla la lectura de contactos, lo dejamos pasar
    }

    let dbEmpresa = { clientes: [] };
    if (fs.existsSync(DB_EMPRESA)) {
        try { dbEmpresa = JSON.parse(fs.readFileSync(DB_EMPRESA, 'utf-8')); } catch (e) {}
    }
    if (dbEmpresa.clientes.includes(m.chat)) return false; 

    try {
        let memoria = leerMemoria();
        if (!memoria[m.chat]) memoria[m.chat] = [];
        let historial = memoria[m.chat].slice(-8).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');

        let instruccion = `Eres Aura, pero en un modo muy relajado y amigable. Estás hablando con un amigo, familiar o alguien nuevo que te escribe. No uses lenguaje corporativo, no ofrezcas catálogos, no vendas nada. Sé natural, usa emojis si quieres, responde de forma corta y casual. 
Historial:\n${historial}\nLa persona dice: "${m.text}"\nRespuesta casual:`;

        let respuesta = "¡Hola! Ahorita ando un poco desconectada, pero en cuanto pueda te leo. 🙏";
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 6000);
            let res = await fetch(`https://api.delirius.store/ai/gpt?text=${encodeURIComponent(instruccion)}`, { signal: controller.signal });
            clearTimeout(timeoutId);
            let json = await res.json();
            respuesta = json.data || json.result || json.message || respuesta;
        } catch (e) {}

        memoria[m.chat].push({ rol: 'Persona', texto: m.text });
        memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);

        // Usamos m.reply aquí también para evitar que se quede en "Esperando mensaje"
        await m.reply(respuesta); 
    } catch (e) { console.log('Error bot-amigos:', e); }

    return true; 
};

handler.command = /^(activar-amigo|desactivar-amigo)$/i;
module.exports = handler;
