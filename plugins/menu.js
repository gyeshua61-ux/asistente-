const fs = require('fs');
const DB_PRIVILEGIADOS = './db_privilegiados.json';

let handler = async (m, { conn, usedPrefix }) => {
    
    // 🔒 CONTROL DE SEGURIDAD PARA GRUPOS
    if (m.isGroup) {
        // 1. Verificamos si es administrador del grupo
        const groupMetadata = await conn.groupMetadata(m.chat);
        const participant = groupMetadata.participants.find(p => p.id === m.sender);
        const isAdmin = participant && (participant.admin === 'admin' || participant.admin === 'superadmin');

        // 2. Verificamos si está en la lista de privilegiados (activados por ti)
        let privilegiados = [];
        if (fs.existsSync(DB_PRIVILEGIADOS)) {
            try { privilegiados = JSON.parse(fs.readFileSync(DB_PRIVILEGIADOS, 'utf-8')).usuarios || []; } catch(e) {}
        }
        const isPrivileged = privilegiados.includes(m.sender);

        // Si no es admin ni privilegiado, ignoramos el comando (o mandamos advertencia)
        if (!isAdmin && !isPrivileged) {
            return m.reply('❌ Solo los administradores del grupo o usuarios autorizados pueden ver el menú.');
        }
    }

    // Si pasa el filtro, muestra el menú
    let menu = `
*🤖 HOLA, SOY AURA 🤖*
_Estas son las funciones que tengo activas:_

*💼 ATENCIÓN AL CLIENTE (EMPRESA)*
• ${usedPrefix}activar [número] 
• ${usedPrefix}desactivar [número]

*💬 MODO AMIGOS (IA CASUAL)*
• ${usedPrefix}activar-amigo [número]
• ${usedPrefix}desactivar-amigo [número]
_(Los números desconocidos reciben respuesta automática)_

*🛒 CATÁLOGO DE PRODUCTOS*
• ${usedPrefix}catalogo
• ${usedPrefix}precio [producto]
• ${usedPrefix}agregar [nombre] | [precio] | [link]

*🛡️ MODERACIÓN DE GRUPOS*
• ${usedPrefix}guardian on / off
• ${usedPrefix}ranking
• ${usedPrefix}ban @usuario
• ${usedPrefix}activar-admin [número]

*Recuerda que puedes usar:* \`.\`, \`#\`, \`/\` o \`!\`
`;

    await m.reply(menu.trim());
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];
module.exports = handler;
