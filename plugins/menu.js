const fs = require('fs');
const DB_PRIVILEGIADOS = './db_privilegiados.json';

// 🔥 TUS DATOS 🔥
const NUMERO_CREADOR = "584262248675"; 
const NOMBRE_CREADOR = "MC AURA"; 
const LINK_WA = `https://wa.me/${NUMERO_CREADOR}`; 
const USER_IG = "yeshua_229"; 
const LINK_IG = `https://instagram.com/${USER_IG}`; 
const LINK_GITHUB = "https://github.com/gyeshua61-ux/asistente-";

let handler = async (m, { conn, usedPrefix }) => {
    
    // --- FILTRO DE SEGURIDAD PARA GRUPOS ---
    if (m.isGroup) {
        const groupMetadata = await conn.groupMetadata(m.chat);
        const participant = groupMetadata.participants.find(p => p.id === m.sender);
        const isAdmin = participant && (participant.admin === 'admin' || participant.admin === 'superadmin');

        let privilegiados = [];
        if (fs.existsSync(DB_PRIVILEGIADOS)) {
            try { privilegiados = JSON.parse(fs.readFileSync(DB_PRIVILEGIADOS, 'utf-8')).usuarios || []; } catch(e) {}
        }
        const isPrivileged = privilegiados.includes(m.sender);

        // Solo los admins del grupo o los autorizados pueden ver el menú en grupos
        if (!isAdmin && !isPrivileged) {
            return m.reply('❌ Solo los administradores del grupo o usuarios autorizados pueden ver el menú.');
        }
    }

    // --- TEXTO DEL MENÚ ---
    let menu = `
*🤖 HOLA, SOY AURA 🤖*
_Estas son las funciones que tengo activas:_

*💼 ATENCIÓN AL CLIENTE (EMPRESA)*
• ${usedPrefix}activar [número] 
• ${usedPrefix}desactivar [número]

*💬 MODO AMIGOS (IA CASUAL)*
• ${usedPrefix}activar-amigo [número]
• ${usedPrefix}desactivar-amigo [número]
_(Respuesta automática a desconocidos)_

*🛒 CATÁLOGO DE PRODUCTOS*
• ${usedPrefix}catalogo
• ${usedPrefix}precio [producto]
• ${usedPrefix}agregar [nombre] | [precio] | [link]

*🛡️ MODERACIÓN DE GRUPOS*
• ${usedPrefix}guardian on / off
• ${usedPrefix}ranking
• ${usedPrefix}ban @usuario (Solo Admins)
• ${usedPrefix}activar-admin [número]

*🎮 CLAN DE GARENA (JUEGOS)*
• ${usedPrefix}menu-clan (Ver menú del clan)
• ${usedPrefix}abrir-sala / ${usedPrefix}unirse
• ${usedPrefix}guerra / ${usedPrefix}dado

*🎲 HERRAMIENTAS Y DIVERSIÓN*
• ${usedPrefix}clima [ciudad]
• ${usedPrefix}meme
• ${usedPrefix}waifu (Imagen anime)

*👑 CREADOR DEL BOT*
• Nombre: *${NOMBRE_CREADOR}* 🎤🔥
• WhatsApp: ${LINK_WA}
• Instagram: ${LINK_IG}
• GitHub: ${LINK_GITHUB}

*Recuerda que puedes usar:* \`.\`, \`#\`, \`/\` o \`!\`
`;

    // --- TARJETA DE CONTACTO (vCard) ---
    const vcard = 'BEGIN:VCARD\n' 
                + 'VERSION:3.0\n' 
                + `FN:${NOMBRE_CREADOR}\n` 
                + `TEL;type=CELL;type=VOICE;waid=${NUMERO_CREADOR}:+${NUMERO_CREADOR}\n` 
                + 'END:VCARD';

    // Enviamos el menú de texto
    await conn.sendMessage(m.chat, { 
        text: menu.trim(), 
        mentions: [`${NUMERO_CREADOR}@s.whatsapp.net`] 
    }, { quoted: m });

    // Enviamos la tarjeta de contacto
    await conn.sendMessage(m.chat, { 
        contacts: { 
            displayName: NOMBRE_CREADOR, 
            contacts: [{ vcard }] 
        } 
    }, { quoted: m });
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];
module.exports = handler;
