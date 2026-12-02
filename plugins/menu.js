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
   _Muestra los detalles y link de un producto._
• ${usedPrefix}agregar [nombre] | [precio] | [link] | [desc]
   _Añade un producto nuevo al catálogo._

*🛡️ MODERACIÓN DE GRUPOS*
• ${usedPrefix}guardian on / off
   _Activa o desactiva el filtro de palabras prohibidas._
• ${usedPrefix}ranking
   _Muestra el top 10 de los más activos en el grupo._

*💬 MODO AMIGOS*
• _No necesitas comandos. Solo háblame normal en privado y te responderé como una amiga._

*Recuerda que puedes usar los prefijos:* \`.\`, \`#\`, \`/\` o \`!\`
`;

    // Aquí ya está tu enlace de Postimg integrado
    const enlaceDeLaImagen = 'https://i.postimg.cc/FHLkDKYS/image-16c.jpg'; 

    await conn.sendMessage(m.chat, { 
        image: { url: enlaceDeLaImagen }, 
        caption: menu.trim() 
    }, { quoted: m });
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];
module.exports = handler;
