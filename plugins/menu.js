// plugins/menu.js
let handler = async (m, { conn, usedPrefix }) => {

    const LINK_CANAL = "https://whatsapp.com/channel/0029Vb9ZV5z9hXEz6RXrmm0U";
    const LINK_GRUPO = "https://chat.whatsapp.com/HKSYrNRs01YEXLDlgkjPTe";
    const LINK_GITHUB = "https://github.com/gyeshua61-ux/asistente-";
    const URL_IMAGEN = "https://i.postimg.cc/hP46PTZK/image-81b8ee6a.jpg"; 

    let menu = `
*🤖 AURA - SISTEMA DE GESTIÓN 🤖*
_Panel de control y automatización._

*🖼️ MULTIMEDIA Y HERRAMIENTAS*
• ${usedPrefix}s / ${usedPrefix}s+a (Crear stickers con o sin audio)
• ${usedPrefix}toimg (Sticker a imagen)
• ${usedPrefix}tomp4 (Sticker a video)
• ${usedPrefix}recortar (Ajuste cuadrado 1:1)

*💼 ATENCIÓN AL CLIENTE (IA GROQ)*
• ${usedPrefix}activar [número o @]
• ${usedPrefix}desactivar [número o @]
_👉 Cómo activar:_
_1. En tu chat privado: Usa el número (Ej: .activar 58412...)._
_2. En grupos: Usa @ y selecciona al cliente._
_3. Para clientes sin número visible: Responde a su mensaje con el comando._

*🧠 MÓDULO DE CONVERSACIÓN (IA GROQ)*
• ${usedPrefix}activar-amigo [número o @]
• ${usedPrefix}desactivar-amigo [número o @]
_👉 Activa la IA para chatear de forma natural, rápida y fluida. Usa el número, @ o responde a un mensaje._

*🛒 CATÁLOGO Y TIENDA ONLINE*
• ${usedPrefix}catalogo (Ver todos los productos)
• ${usedPrefix}precio [producto] (Consultar precio)
• ${usedPrefix}tienda [url] (Vincular tienda web)
• ${usedPrefix}agregar / ${usedPrefix}eliminar

*🎮 SISTEMA DE CLANES (FREE FIRE)*
• ${usedPrefix}menu-clan (Ver sub-comandos)
• ${usedPrefix}registrar [ID] (Crear perfil)
• ${usedPrefix}agendar [Día Hora] | [Cupos]
• ${usedPrefix}anotarme (Entrar a la sala)
• ${usedPrefix}ranking (Top semanal)
• ${usedPrefix}stats / ${usedPrefix}miperfil

*🛡️ MODERACIÓN Y SEGURIDAD*
• ${usedPrefix}guardian on / off (Anti-spam)
• ${usedPrefix}ban @usuario
• ${usedPrefix}activar-admin / ${usedPrefix}desactivar-admin

*⚙️ AJUSTES DEL SISTEMA*
• ${usedPrefix}grupos on/off (Permitir en grupos)
• ${usedPrefix}privado on/off (Permitir en privado)
• ${usedPrefix}listagrupos

*👑 CREADOR Y COMUNIDAD*
• Desarrollador: *MC AURA* 🎤🔥
• Canal Oficial: ${LINK_CANAL}
• Grupo Soporte: ${LINK_GRUPO}
• Código Fuente: ${LINK_GITHUB}

_Prefijos permitidos: . # / !_
`;

    try {
        await conn.sendMessage(m.chat, { image: { url: URL_IMAGEN }, caption: menu.trim() }, { quoted: m });
    } catch (e) {
        console.log("⚠️ Error al cargar la imagen, enviando texto:", e.message);
        await m.reply(menu.trim());
    }
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];
module.exports = handler;
