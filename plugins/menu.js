// plugins/menu.js
let handler = async (m, { conn, usedPrefix }) => {

    const LINK_CANAL = "https://whatsapp.com/channel/0029Vb9ZV5z9hXEz6RXrmm0U";
    const LINK_GRUPO = "https://chat.whatsapp.com/HKSYrNRs01YEXLDlgkjPTe";
    const LINK_GITHUB = "https://github.com/gyeshua61-ux/asistente-";
    
    // 🔥 ENLACE DE LA IMAGEN CONFIGURADO 🔥
    const URL_IMAGEN = "https://i.postimg.cc/hP46PTZK/image-81b8ee6a.jpg"; 

    let menu = `
*🤖 HOLA, SOY AURA 🤖*
_Estas son las funciones que tengo activas:_

*🖼️ CREADOR DE STICKERS*
• ${usedPrefix}s (Responde a foto/video)
• ${usedPrefix}s+a (Sticker de video CON AUDIO REAL)
• ${usedPrefix}toimg (Sticker a imagen)
• ${usedPrefix}tomp4 (Sticker a video)
• ${usedPrefix}recortar (Recorta a 1:1)

*💼 ATENCIÓN AL CLIENTE (EMPRESA)*
• ${usedPrefix}activar 584121234567
• ${usedPrefix}desactivar 584121234567
_(La IA responderá y buscará productos en la tienda web)_

*💬 MODO AMIGOS (IA CASUAL)*
• ${usedPrefix}activar-amigo 584121234567
• ${usedPrefix}desactivar-amigo 584121234567
_(Actívalo respondiendo a un mensaje o pasando el número)_

*🛒 CATÁLOGO Y TIENDA ONLINE*
• ${usedPrefix}catalogo (Ver todo)
• ${usedPrefix}precio [producto] (Ej: zapatos)
• ${usedPrefix}tienda [url] (Configurar tienda web)
• ${usedPrefix}tienda test (Probar conexión)
• ${usedPrefix}agregar / ${usedPrefix}eliminar

*🎮 CLAN DE FREE FIRE*
• ${usedPrefix}menu-clan (Ver todos los comandos del clan)
• ${usedPrefix}registrar TU_ID (Registrarse en el clan)
• ${usedPrefix}agendar DÍA HORA | CUPOS
• ${usedPrefix}anotarme (Para jugar la sala)
• ${usedPrefix}ranking (Top de la semana)
• ${usedPrefix}stats (Estadísticas del clan)
• ${usedPrefix}miperfil / ${usedPrefix}mislogros

*🛡️ MODERACIÓN DE GRUPOS*
• ${usedPrefix}guardian on / off
• ${usedPrefix}ban @usuario
• ${usedPrefix}activar-admin [número]
• ${usedPrefix}desactivar-admin [número]

*⚙️ AJUSTES DEL DUEÑO*
_(La primera vez escribe .grupos on)_
• ${usedPrefix}grupos on/off
• ${usedPrefix}privado on/off
• ${usedPrefix}listagrupos

*👑 COMUNIDAD Y CREADOR*
• Nombre: *MC AURA* 🎤🔥
• Canal de Avisos: ${LINK_CANAL}
• Grupo Oficial: ${LINK_GRUPO}
• Código Fuente: ${LINK_GITHUB}

*Recuerda que puedes usar:* \`.\`, \`#\`, \`/\` o \`!\`
`;

    // 🛡️ ESCUDO PROTECTOR: Envía la imagen con el menú. Si falla, envía solo el texto.
    try {
        await conn.sendMessage(m.chat, { 
            image: { url: URL_IMAGEN }, 
            caption: menu.trim() 
        }, { quoted: m });
    } catch (e) {
        console.log("⚠️ Error al cargar la imagen del menú, enviando solo texto:", e.message);
        await m.reply(menu.trim());
    }
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];
module.exports = handler;
