const fs = require('fs');
const CONFIG_FILE = './config_bot.json';

let config = { grupos: true, privado: true, limite: false, permitidos: [] };
if (fs.existsSync(CONFIG_FILE)) {
    try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')); } catch (e) {}
}
function guardarConfig() { fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); }

let handler = async (m, { conn, command, text, usedPrefix }) => {
    const OWNER_NUMBER = process.env.PHONE_NUMBER ? process.env.PHONE_NUMBER.replace(/[^0-9]/g, '') : ''; 
    const isOwner = m.sender.includes(OWNER_NUMBER);

    if (!isOwner) return m.reply('❌ Solo el dueño del bot puede usar este comando.');

    if (command === 'grupos') {
        config.grupos = text === 'on';
        guardarConfig();
        return m.reply(`✅ El bot ahora ${config.grupos ? 'FUNCIONA' : 'NO FUNCIONA'} en grupos.`);
    }
    if (command === 'privado') {
        config.privado = text === 'on';
        guardarConfig();
        return m.reply(`✅ El bot ahora ${config.privado ? 'FUNCIONA' : 'NO FUNCIONA'} en privados.`);
    }
    if (command === 'limite') {
        config.limite = text === 'on';
        guardarConfig();
        return m.reply(`✅ El límite de comandos está ${config.limite ? 'ACTIVADO' : 'DESACTIVADO'}.`);
    }
    if (command === 'listagrupos') {
        m.reply('⏳ Obteniendo lista...');
        const groups = await conn.groupFetchAllParticipating();
        let txt = '📋 *MIS GRUPOS:*\n\n';
        for (let id in groups) { txt += `🔹 ${groups[id].subject}\n🆔 ${id}\n\n`; }
        return m.reply(txt);
    }
    if (command === 'permitir') {
        if (!text) return m.reply(`Uso: ${usedPrefix}permitir ID_GRUPO`);
        if (!config.permitidos.includes(text)) config.permitidos.push(text);
        guardarConfig();
        return m.reply('✅ Grupo añadido a permitidos.');
    }
    if (command === 'quitar') {
        if (!text) return m.reply(`Uso: ${usedPrefix}quitar ID_GRUPO`);
        config.permitidos = config.permitidos.filter(g => g !== text);
        guardarConfig();
        return m.reply('✅ Grupo quitado de permitidos.');
    }
};

// Escudo de seguridad que filtra mensajes
handler.before = async function (m) {
    if (m.fromMe) return false;
    if (!m.isGroup && !config.privado) return true; // Ignora privados si está off
    if (m.isGroup && !config.grupos) return true; // Ignora grupos si está off
    if (m.isGroup && config.permitidos.length > 0 && !config.permitidos.includes(m.chat)) return true; // Filtro de lista blanca
    return false;
};

handler.command = /^(grupos|privado|limite|listagrupos|permitir|quitar)$/i;
module.exports = handler;
