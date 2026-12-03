let handler = async (m, { conn, usedPrefix }) => {
    
    // 🔥 TUS ENLACES OFICIALES 🔥
    const LINK_CANAL = "https://whatsapp.com/channel/0029Vb9ZV5z9hXEz6RXrmm0U"; 
    const LINK_GRUPO = "https://chat.whatsapp.com/HKSYrNRs01YEXLDlgkjPTe"; 
    const LINK_GITHUB = "https://github.com/gyeshua61-ux/asistente-"; 

    // Verificación de admin (sin tarjeta de contacto para evitar errores de cifrado)
    try {
        if (m.isGroup) {
            const groupMetadata = await conn.groupMetadata(m.chat);
            const participant = groupMetadata.participants.find(p => p.id === m.sender);
            const isAdmin = participant && (participant.admin === 'admin' || participant.admin === 'superadmin');
            
            if (!isAdmin) {
                return m.reply('❌ Solo los administradores del grupo pueden usar este comando.');
            }
        }
    } catch (e) {}

    let menu = `
*🤖 HOLA, SOY AURA 🤖*
_Estas son las funciones que tengo activas:_

*💼 ATENCIÓN AL CLIENTE (EMPRESA)*
• ${usedPrefix}activar [número] 
• ${usedPrefix}desactivar [número]

*💬 MODO AMIGOS (IA CASUAL)*
• ${usedPrefix}activar-amigo [número]
• ${usedPrefix}desactivar-amigo [número]

*🛒 CATÁLOGO DE PRODUCTOS*
• ${usedPrefix}catalogo
• ${usedPrefix}precio [producto]
• ${usedPrefix}agregar [nombre] | [precio] | [link]

*🛡️ MODERACIÓN DE GRUPOS*
• ${usedPrefix}guardian on / off
• ${usedPrefix}ranking
• ${usedPrefix}ban @usuario
• ${usedPrefix}activar-admin [número]

*🎮 CLAN DE GARENA (JUEGOS)*
• ${usedPrefix}menu-clan
• ${usedPrefix}abrir-sala / ${usedPrefix}unirse
• ${usedPrefix}guerra / ${usedPrefix}dado

*🎲 HERRAMIENTAS*
• ${usedPrefix}clima [ciudad]
• ${usedPrefix}meme
• ${usedPrefix}waifu

*👑 COMUNIDAD Y CREADOR*
• Nombre: *MC AURA* 🎤🔥
• Canal de Avisos: ${LINK_CANAL}
• Grupo Oficial: ${LINK_GRUPO}
• Código Fuente (GitHub): ${LINK_GITHUB}

*Recuerda que puedes usar:* \`.\`, \`#\`, \`/\` o \`!\`
`;

    await m.reply(menu.trim());
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];
module.exports = handler;
