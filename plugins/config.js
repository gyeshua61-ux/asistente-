const fs = require('fs');
const CONFIG_FILE = './config_bot.json';

// Base de datos de configuración
let config = {
    grupos: true,
    privado: true,
    limite: false,
    permitidos: [] // Lista de grupos permitidos si se activa el filtro
};
if (fs.existsSync(CONFIG_FILE)) {
    try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')); } catch (e) {}
}
function guardarConfig() {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

let handler = async (m, { conn, command, text, usedPrefix }) => {
    
    // Solo el dueño del bot (tu número) puede usar estos comandos.
    // Cambia '584121234567' por TU número real sin el + (el mismo de PHONE_NUMBER).
    const OWNER_NUMBER = process.env.PHONE_NUMBER ? process.env.PHONE_NUMBER.replace(/[^0-9]/g, '') : ''; 
    const isOwner = m.sender.includes(OWNER_NUMBER);

    if (!isOwner) return m.reply('❌ Solo el dueño del bot puede usar este comando.');

    // 1. ENCENDIDO / APAGADO
    if (command === 'grupos') {
        config.grupos = text === 'on';
        guardarConfig();
        return m.reply(`✅ El bot ahora ${config.grupos ? 'FUNCIONA' : 'NO FUNCIONA'} en grupos.`);
    }
    if (command === 'privado') {
        config.privado = text === 'on';
        guardarConfig();
        return m.reply(`✅ El bot ahora ${config.privado ? 'FUNCIONA' : 'NO FUNCIONA'} en chats privados.`);
    }
    if (command === 'limite') {
        config.limite = text === 'on';
        guardarConfig();
        return m.reply(`✅ El límite de comandos está ahora ${config.limite ? 'ACTIVADO' : 'DESACTIVADO'}.`);
    }

    // 2. LISTA DE GRUPOS
    if (command === 'listagrupos') {
        m.reply('⏳ Obteniendo lista de grupos...');
        const groups = await conn.groupFetchAllParticipating();
        let txt = '📋 *MIS GRUPOS:*\n\n';
        for (let id in groups) {
            txt += `🔹 ${groups[id].subject}\n🆔 ${id}\n\n`;
        }
        return m.reply(txt);
    }

    // 3. PERMITIR / QUITAR GRUPOS
    if (command === 'permitir') {
        if (!text) return m.reply(`Uso: ${usedPrefix}permitir ID_GRUPO`);
        if (!config.permitidos.includes(text)) config.permitidos.push(text);
        guardarConfig();
        return m.reply('✅ Grupo añadido a la lista de permitidos.');
    }
    if (command === 'quitar') {
        if (!text) return m.reply(`Uso: ${usedPrefix}quitar ID_GRUPO`);
        config.permitidos = config.permitidos.filter(g => g !== text);
        guardarConfig();
        return m.reply('✅ Grupo quitado de la lista de permitidos.');
    }
};

// Filtro de seguridad que se ejecuta antes de cualquier comando
handler.before = async function (m, { conn }) {
    if (m.fromMe) return false;

    // Validar si está permitido en privado
    if (!m.isGroup && !config.privado) return true;

    // Validar si está permitido en grupos
    if (m.isGroup && !config.grupos) return true;

    // Validar la lista blanca (si hay grupos permitidos)
    if (m.isGroup && config.permitidos.length > 0) {
        if (!config.permitidos.includes(m.chat)) return true; // Ignorar si no está permitido
    }

    return false;
};

handler.command = /^(grupos|privado|limite|listagrupos|permitir|quitar)$/i;
handler.tags = ['owner'];
handler.help = ['grupos on/off', 'privado on/off', 'listagrupos'];

module.exports = handler;
