const fs = require('fs');
const DB_FILE = './database_grupos.json';
const DB_PRIVILEGIADOS = './db_privilegiados.json'; // Nueva base de datos para autorizados

let db = { gruposActivos: [], actividadSemanal: {}, ultimaConexion: {}, warns: {} };
if (fs.existsSync(DB_FILE)) {
    try { let data = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')); db = { ...db, ...data }; } catch (e) {}
}
function guardarDB() {
    try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); } catch (e) {}
}

// Funciones para los privilegiados
function leerPrivilegiados() {
    if (fs.existsSync(DB_PRIVILEGIADOS)) {
        try { return JSON.parse(fs.readFileSync(DB_PRIVILEGIADOS, 'utf-8')); } catch (e) { return { usuarios: [] }; }
    }
    return { usuarios: [] };
}
function guardarPrivilegiados(data) {
    try { fs.writeFileSync(DB_PRIVILEGIADOS, JSON.stringify(data, null, 2)); } catch (e) {}
}

const palabrasProhibidas = ['porno', 'xxx', 'desnudo', 'degollamiento', 'sangre', 'muerte', 'violacion', 'cp'];

let handler = async (m, { conn, text, command, usedPrefix }) => {
    let opcion = text ? text.trim().toLowerCase() : '';

    // --- COMANDOS DE GUARDIÁN ---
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

    // --- COMANDOS DE AUTORIZACIÓN ---
    if (command === 'activar-admin' || command === 'desactivar-admin') {
        let args = text ? text.trim().split(' ') : [];
        let numero = args[0] ? args[0].replace(/\D/g, '') : null;
        if (!numero) return m.reply(`⚠️ Debes especificar un número. Ejemplo: ${usedPrefix}${command} 584121234567`);
        
        let jid = numero + '@s.whatsapp.net';
        let dbPriv = leerPrivilegiados();

        if (command === 'activar-admin') {
            if (!dbPriv.usuarios.includes(jid)) dbPriv.usuarios.push(jid);
            guardarPrivilegiados(dbPriv);
            return m.reply(`✅ *Usuario Autorizado.* El número +${numero} ahora puede usar el menú y comandos en grupos.`);
        }
        if (command === 'desactivar-admin') {
            dbPriv.usuarios = dbPriv.usuarios.filter(u => u !== jid);
            guardarPrivilegiados(dbPriv);
            return m.reply(`🛑 *Autorización Removida* para el número +${numero}.`);
        }
    }

    // --- COMANDO DE BANEO (KICK) ---
    if (command === 'ban' || command === 'banear' || command === 'kick') {
        if (!m.isGroup) return m.reply('Este comando solo funciona en grupos.');
        
        // Verificar si el que manda el comando es admin del grupo o está en la lista de privilegiados
        const groupMetadata = await conn.groupMetadata(m.chat);
        const participant = groupMetadata.participants.find(p => p.id === m.sender);
        const isAdmin = participant && (participant.admin === 'admin' || participant.admin === 'superadmin');
        const dbPriv = leerPrivilegiados();
        const isPrivileged = dbPriv.usuarios.includes(m.sender);

        if (!isAdmin && !isPrivileged) {
            return m.reply('❌ Solo los administradores del grupo o usuarios autorizados pueden usar este comando.');
        }

        // Detectar a quién van a banear (por mención o por número)
        let target = m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : (text ? text.replace(/\D/g, '') + '@s.whatsapp.net' : null);
        
        if (!target) return m.reply(`⚠️ Uso: ${usedPrefix}ban @usuario o ${usedPrefix}ban 584121234567`);

        try {
            await conn.groupParticipantsUpdate(m.chat, [target], 'remove');
            m.reply(`🚫 El usuario @${target.split('@')[0]} ha sido expulsado del grupo.`, { mentions: [target] });
        } catch (e) {
            m.reply('❌ No pude expulsar al usuario. Asegúrate de que yo (el bot) sea administrador del grupo.');
        }
    }
};

handler.before = async function (m, { conn }) {
    if (!m.isGroup) return false;
    if (!db.gruposActivos.includes(m.chat)) return false;

    let sender = m.sender;
    let textoMensaje = (m.text || '').toLowerCase();

    let tienePalabraProhibida = palabrasProhibidas.some(p => textoMensaje.includes(p));
    
    if (tienePalabraProhibida) {
        await conn.sendMessage(m.chat, { delete: m.key });
        
        if (!db.warns[m.chat]) db.warns[m.chat] = {};
        db.warns[m.chat][sender] = (db.warns[m.chat][sender] || 0) + 1;
        let warnsActuales = db.warns[m.chat][sender];
        guardarDB();

        let msj = `⚠️ @${sender.split('@')[0]}, no se permite ese tipo de lenguaje o contenido. (Advertencia ${warnsActuales}/3)`;
        await conn.sendMessage(m.chat, { text: msj, mentions: [sender] });

        if (warnsActuales >= 3) {
            await conn.groupParticipantsUpdate(m.chat, [sender], 'remove');
            await conn.sendMessage(m.chat, { text: `🚫 @${sender.split('@')[0]} fue expulsado por contenido prohibido.`, mentions: [sender] });
            db.warns[m.chat][sender] = 0; 
            guardarDB();
        }
        return true; 
    }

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

handler.command = /^(guardian|ranking|activar-admin|desactivar-admin|ban|banear|kick)$/i;
handler.tags = ['grupos'];
handler.help = ['guardian on/off', 'ranking', 'activar-admin', 'ban'];

module.exports = handler;
