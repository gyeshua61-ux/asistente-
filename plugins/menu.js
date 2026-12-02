let handler = async (m, { conn, usedPrefix }) => {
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

*Recuerda que puedes usar:* \`.\`, \`#\`, \`/\` o \`!\`
`;

    await m.reply(menu.trim());
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];
module.exports = handler;
