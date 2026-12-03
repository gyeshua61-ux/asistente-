const fs = require('fs');
const path = require('path');

// Guardamos la configuración en el volumen seguro
const CONFIG_FILE = path.join(__dirname, '..', 'auth_info', 'config_bot.json');

let config = { grupos: true, privado: true, limite: false, permitidos: [], owner: null };

if (fs.existsSync(CONFIG_FILE)) {
    try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')); } catch (e) {}
}
function guardarConfig() { 
    try { fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); } catch (e) { console.log(e); }
}

let handler = async (m, { conn, command, text, usedPrefix }) => {
    
    // 🚨 SISTEMA DE AUTO-RECLAMO 🚨
    // La primera vez que se use un comando de admin, el que lo envíe se vuelve el dueño.
    if (!config.owner) {
        config.owner = m.sender; 
        guardarConfig();
        m.reply('👑 *¡Felicidades!* Has sido registrado como el dueño absoluto de este bot.');
    }

    // Verificamos si el que escribe es el dueño
    if (m.sender !== config.owner) {
        return m.reply('❌ Solo el dueño del bot puede usar este comando.');
    }

    // --- COMANDOS DE ADMINISTRACIÓN ---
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

// Escudo de seguridad
handler.before = async function (m) {
    // Permite que el bot ejecute comandos si es su propio número
    if (m.fromMe) return false;
    
    // Si el mensaje es un comando de admin, SIEMPRE pasa (aunque el bot esté apagado)
    if (m.text && /^[.#/!](grupos|privado|limite|listagrupos|permitir|quitar)/i.test(m.text)) {
        return false; 
    }

    // Reglas normales para los demás comandos
    if (!m.isGroup && !config.privado) return true; 
    if (m.isGroup && !config.grupos) return true; 
    if (m.isGroup && config.permitidos.length > 0 && !config.permitidos.includes(m.chat)) return true;
    
    return false;
};

handler.command = /^(grupos|privado|limite|listagrupos|permitir|quitar)$/i;
module.exports = handler;
