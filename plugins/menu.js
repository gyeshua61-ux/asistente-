// plugins/menu.js
let handler = async (m, { conn, usedPrefix }) => {
    
    const LINK_CANAL = "https://whatsapp.com/channel/0029Vb9ZV5z9hXEz6RXrmm0U"; 
    const LINK_GRUPO = "https://chat.whatsapp.com/HKSYrNRs01YEXLDlgkjPTe"; 
    const LINK_GITHUB = "https://github.com/gyeshua61-ux/asistente-"; 

    let menu = `
*🤖 HOLA, SOY AURA 🤖*
_Estas son las funciones que tengo activas:_

*🖼️ CREADOR DE STICKERS (LIBRE PARA TODOS)*
• ${usedPrefix}s (Responde a foto/video)
• ${usedPrefix}s "texto" (Sticker con texto)
• ${usedPrefix}s+a (Sticker de video CON AUDIO REAL)
• ${usedPrefix}toimg (Sticker a imagen)
• ${usedPrefix}tomp4 (Sticker a video)
• ${usedPrefix}recortar (Recorta a 1:1)
• ${usedPrefix}s-name "paquete" "autor"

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

*⚙️ AJUSTES DEL DUEÑO*
_(La primera vez escribe .grupos on para reclamar el bot)_
• ${usedPrefix}grupos on/off 
• ${usedPrefix}privado on/off 
• ${usedPrefix}limite on/off 
• ${usedPrefix}listagrupos 
• ${usedPrefix}permitir / ${usedPrefix}quitar [ID]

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
