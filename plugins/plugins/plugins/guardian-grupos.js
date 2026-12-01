const fs = require('fs');
const DB_FILE = './database_grupos.json';

let db = { gruposActivos: [], actividadSemanal: {}, ultimaConexion: {}, warns: {} };
if (fs.existsSync(DB_FILE)) {
    try { let data = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')); db = { ...db, ...data }; } catch (e) {}
}
function guardarDB() {
    try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); } catch (e) {}
}

// Palabras prohibidas (Puedes agregar más)
const palabrasProhibidas = ['porno', 'xxx', 'desnudo', 'degollamiento', 'sangre', 'muerte', 'violacion', 'cp'];

let handler = async (m, { conn, text, command, usedPrefix }) => {
    let opcion = text ? text.trim().toLowerCase() : '';

    if (command === 'guardian') {
        if (!m.isGroup) return m.reply('Este comando solo funciona en grupos.');
        if (opcion === 'on') {
            if (!db.gruposActivos.includes(m.chat)) db.gruposActivos.push(m.chat);
            guardarDB();
            m.reply('🛡️ *Modo Guardián Activado.* El bot vigilará el contenido sensible y el spam.');
        } else if (opcion === 'off') {
            db.gruposActivos = db.gruposActivos.filter(c => c !== m.chat);
            guardarDB();
            m.reply('🛑 *Modo Guardián Desactivado.*');
        } else {
            m.reply(`Usa ${usedPrefix}guardian on/off`);
        }
    }

    if (command === 'ranking') {
        if (!m.isGroup) return m.reply('Solo en grupos.');
        let datos = db.actividadSemanal[m.chat] || {};
        let lista = Object.entries(datos).sort((a, b) => b[1] - a[1]).slice(0, 10);
        if (lista.length === 0) return m.reply('📊 Aún no hay actividad esta semana.');
        let textoRanking = '🏆 *RANKING SEMANAL*\n\n';
        lista.forEach(([user, puntos], i) => {
            let medalla = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
            textoRanking += `${medalla} @${user.split('@')[0]} — *${puntos}* msjs\n`;
        });
        conn.sendMessage(m.chat, { text: textoRanking, mentions: lista.map(l => l[0]) });
    }
};

handler.before = async function (m, { conn }) {
    if (!m.isGroup) return false;
    
    // Si el guardián no está activo en este grupo, no hace nada
    if (!db.gruposActivos.includes(m.chat)) return false;

    let sender = m.sender;
    let textoMensaje = (m.text || '').toLowerCase();

    // --- 1. FILTRO DE PALABRAS PROHIBIDAS ---
    let tienePalabraProhibida = palabrasProhibidas.some(p => textoMensaje.includes(p));
    
    if (tienePalabraProhibida) {
        // Borrar el mensaje
        await conn.sendMessage(m.chat, { delete: m.key });
        
        // Sumar Warning
        if (!db.warns[m.chat]) db.warns[m.chat] = {};
        db.warns[m.chat][sender] = (db.warns[m.chat][sender] || 0) + 1;
        let warnsActuales = db.warns[m.chat][sender];
        guardarDB();

        // Avisar
        let msj = `⚠️ @${sender.split('@')[0]}, no se permite ese tipo de lenguaje o contenido. (Advertencia ${warnsActuales}/3)`;
        await conn.sendMessage(m.chat, { text: msj, mentions: [sender] });

        // Expulsar si llega a 3
        if (warnsActuales >= 3) {
            await conn.groupParticipantsUpdate(m.chat, [sender], 'remove');
            await conn.sendMessage(m.chat, { text: `🚫 @${sender.split('@')[0]} fue expulsado por contenido prohibido.`, mentions: [sender] });
            db.warns[m.chat][sender] = 0; // Reiniciar
            guardarDB();
        }
        return true; // Detener el flujo aquí
    }

    // --- 2. FILTRO DE SPAM (Si manda muchos mensajes seguidos) ---
    if (m.text || m.message?.video || m.message?.image) {
        if (!db.actividadSemanal[m.chat]) db.actividadSemanal[m.chat] = {};
        db.actividadSemanal[m.chat][sender] = (db.actividadSemanal[m.chat][sender] || 0) + 1;
        db.ultimaConexion[sender] = Date.now();
        
        if (!global.timerGuardadoGrupo) {
            global.timerGuardadoGrupo = setTimeout(() => { guardarDB(); global.timerGuardadoGrupo = null; }, 30000);
        }
    }

    return false;
};

handler.command = /^(guardian|ranking)$/i;
handler.tags = ['grupos'];
handler.help = ['guardian on/off', 'ranking'];

module.exports = handler;
