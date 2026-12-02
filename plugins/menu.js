let handler = async (m, { conn, usedPrefix }) => {
    let menu = `
*🤖 HOLA, SOY AURA 🤖*
_Estas son las funciones que tengo activas:_

*💼 ATENCIÓN AL CLIENTE (EMPRESA)*
• ${usedPrefix}activar [número] 
   _Activa mi modo profesional para ese cliente._
• ${usedPrefix}desactivar [número]
   _Desactiva el modo profesional._

*🛒 CATÁLOGO DE PRODUCTOS*
• ${usedPrefix}catalogo
   _Muestra la lista de productos._
• ${usedPrefix}precio [producto]
   _Muestra los detalles de un producto._
• ${usedPrefix}agregar [nombre] | [precio] | [link]
   _Añade un producto nuevo._

*🛡️ MODERACIÓN DE GRUPOS*
• ${usedPrefix}guardian on / off
   _Activa o desactiva el filtro de palabras prohibidas._
• ${usedPrefix}ranking
   _Muestra el top 10 de los más activos en el grupo._

*💬 MODO AMIGOS*
• _No necesitas comandos. Solo háblame normal en privado._

*Recuerda que puedes usar:* \`.\`, \`#\`, \`/\` o \`!\`
`;

    // Usamos m.reply en lugar de conn.sendMessage para evitar el error de "quoted"
    await m.reply(menu.trim());
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];
module.exports = handler;
