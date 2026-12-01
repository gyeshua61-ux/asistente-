const fs = require('fs');
let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_FILE = './database.json';
const MEMORIA_FILE = './memoria_maestra.json';
let asistenteEnLinea = true; // La IA arranca encendida

function leerMemoria() {
    if (fs.existsSync(MEMORIA_FILE)) {
        try { return JSON.parse(fs.readFileSync(MEMORIA_FILE, 'utf-8')); } catch (e) { return {}; }
    }
    return {};
}
function guardarMemoria(memoria) {
    try { fs.writeFileSync(MEMORIA_FILE, JSON.stringify(memoria, null, 2)); } catch (e) {}
}

let handler = async (m, { conn, text, command }) => {
    let opcion = text ? text.trim().toLowerCase() : '';

    if (command === 'activar') {
        let db = { chatsActivos: [] };
        if (fs.existsSync(DB_FILE)) {
            try { let data = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')); if(data.chatsActivos) db.chatsActivos = data.chatsActivos; } catch (e) {}
        }
        if (!db.chatsActivos.includes(m.chat)) db.chatsActivos.push(m.chat);
        fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
        return m.reply('🤖 *Atención al cliente ACTIVADA.* Ya puedes hablar conmigo.');
    }

    if (command === 'asistente') {
        if (opcion === 'on') { asistenteEnLinea = true; m.reply('✅ *Asistente en línea.* IA encendida.'); }
        else if (opcion === 'off') { asistenteEnLinea = false; m.reply('🛑 *Asistente desconectado.* Modo respuestas cortas.'); }
    }
};

handler.before = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let chatId = m.chat.split('@')[0];
    let numBot = conn.user.id.split(':')[0].split('@')[0];
    if (chatId === numBot) return false;

    let db = { chatsActivos: [] };
    if (fs.existsSync(DB_FILE)) {
        try { let data = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')); if(data.chatsActivos) db.chatsActivos = data.chatsActivos; } catch (e) {}
    }

    let contacto = conn.contacts[m.chat];
    let esContactoGuardado = Boolean(contacto && contacto.name && contacto.name !== chatId);
    let estaActivo = db.chatsActivos.includes(m.chat);

    if (esContactoGuardado && !estaActivo) return false;

    try {
        let respuesta = '';
        let memoria = leerMemoria();
        if (!memoria[m.chat]) memoria[m.chat] = [];
        
        let historialTexto = memoria[m.chat].slice(-4).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');

        if (asistenteEnLinea) {
            let instruccion = `Eres el Asistente virtual. Conversa de forma natural, breve y amable. Historial:\n${historialTexto}\nCliente dice: "${m.text}"\nResponde con una frase nueva, no repitas guiones.`;

            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 6000); 
                
                let res = await fetch(`https://api.delirius.store/ai/gpt?text=${encodeURIComponent(instruccion)}`, { signal: controller.signal });
                clearTimeout(timeoutId);
                
                let json = await res.json();
                respuesta = json.data || json.result || json.message || "Anotado. El equipo leerá tu mensaje.";
            } catch (e) {
                respuesta = "Entendido, ya le avisé al equipo que me escribiste. 🙏";
            }
        } else {
            respuesta = "Anotado. El equipo leerá tu mensaje pronto. 📝";
        }

        memoria[m.chat].push({ rol: 'Cliente', texto: m.text });
        memoria[m.chat].push({ rol: 'Asistente', texto: respuesta });
        if (memoria[m.chat].length > 10) memoria[m.chat] = memoria[m.chat].slice(-10);
        guardarMemoria(memoria);

        await conn.sendMessage(m.chat, { text: respuesta }, { quoted: m });
    } catch (e) {
        console.log('Error en chat-privado:', e);
    }
    return false;
};

handler.command = /^(activar|asistente)$/i;
handler.tags = ['herramientas'];
handler.help = ['activar', 'asistente on/off'];

module.exports = handler;
