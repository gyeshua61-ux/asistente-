const fs = require('fs');
const path = require('path');

const CONFIG_FILE = path.join(__dirname, '..', 'auth_info', 'config_bot.json');

let config = { grupos: true, privado: true, limite: false, permitidos: [] };

if (fs.existsSync(CONFIG_FILE)) {
    try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')); } catch (e) {}
}
function guardarConfig() { 
    try { fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); } catch (e) { console.log(e); }
}

let handler = async (m, { conn, command, text, usedPrefix }) => {
    
    // --- COMANDOS DE ADMINISTRACIÓN (LIBRES PARA CUALQUIERA) ---
    if (command === 'grupos' || command === 'grupo') {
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

handler.before = async function (m) {
    if (m.fromMe) return false;
    
    // Permitir que los comandos de admin siempre pasen
    if (m.text && /^[.#/!](grupos|grupo|privado|limite|listagrupos|permitir|quitar)/i.test(m.text)) {
        return false; 
    }

    if (!m.isGroup && !config.privado) return true; 
    if (m.isGroup && !config.grupos) return true; 
    if (m.isGroup && config.permitidos.length > 0 && !config.permitidos.includes(m.chat)) return true;
    return false;
};

handler.command = /^(grupos|grupo|privado|limite|listagrupos|permitir|quitar)$/i;
module.exports = handler;
