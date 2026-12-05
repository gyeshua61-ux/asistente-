// plugins/menu.js
let handler = async (m, { conn, usedPrefix }) => {
    const LINK_CANAL = "https://whatsapp.com/channel/0029Vb9ZV5z9hXEz6RXrmm0U";
    const LINK_GRUPO = "https://chat.whatsapp.com/HKSYrNRs01YEXLDlgkjPTe";
    const LINK_GITHUB = "https://github.com/gyeshua61-ux/asistente-";
    const URL_IMAGEN = "https://i.postimg.cc/hP46PTZK/image-81b8ee6a.jpg"; 

    let menu = `
*╭━━━━━ 🤖 AURA SYSTEM ━━━━━╮*
*│* Panel de Control Profesional
*╰━━━━━━━━━━━━━━━━━━━━━━━╯*

*💼 GESTIÓN DE CLIENTES & AMIGOS*
_La IA de Groq responderá automáticamente._
*• Empresa:* \`${usedPrefix}activar\` / \`${usedPrefix}desactivar\`
*• Amigos:* \`${usedPrefix}activar-amigo\` / \`${usedPrefix}desactivar-amigo\`
*👉 Cómo activar (3 métodos):*
 1️⃣ *Con número:* \`${usedPrefix}activar 58412...\`
 2️⃣ *Sin número (@usuario):* Responde/Cita un mensaje suyo y envía el comando.
 3️⃣ *En grupos:* Etiqueta al usuario \`${usedPrefix}activar @usuario\`.

*🖼️ MULTIMEDIA Y HERRAMIENTAS*
*• Stickers:* \`${usedPrefix}s\` (normal) / \`${usedPrefix}s+a\` (con audio)
*• Conversores:* \`${usedPrefix}toimg\` (a foto) / \`${usedPrefix}tomp4\` (a video)
*• Ajustes:* \`${usedPrefix}recortar\` (formato cuadrado 1:1)

*🛒 CATÁLOGO & TIENDA ONLINE*
*• Ver productos:* \`${usedPrefix}catalogo\`
*• Consultar precio:* \`${usedPrefix}precio [producto]\`
*• Vincular tienda web:* \`${usedPrefix}tienda [url]\`
*• Gestión:* \`${usedPrefix}agregar\` / \`${usedPrefix}eliminar\`

*🎮 SISTEMA DE CLANES (FREE FIRE)*
*• Panel Clan:* \`${usedPrefix}menu-clan\`
*• Registro:* \`${usedPrefix}registrar [ID Garena]\`
*• Salas:* \`${usedPrefix}agendar [Día Hora] | [Cupos]\`
*• Anotarse:* \`${usedPrefix}anotarme\`
*• Ránking:* \`${usedPrefix}ranking\` / \`${usedPrefix}stats\`

*🛡️ MODERACIÓN Y SEGURIDAD*
*• Anti-spam:* \`${usedPrefix}guardian on/off\`
*• Expulsar:* \`${usedPrefix}ban @usuario\`
*• Dar poder:* \`${usedPrefix}activar-admin 58412...\`

*⚙️ AJUSTES DEL SISTEMA*
*• Grupos:* \`${usedPrefix}grupos on/off\`
*• Privados:* \`${usedPrefix}privado on/off\`
*• Ver grupos:* \`${usedPrefix}listagrupos\`

*╭━━━━━ 👑 COMUNIDAD ━━━━━╮*
*│* 👨‍💻 Dev: *MC AURA* 🎤🔥
*│* 📢 Canal: ${LINK_CANAL}
*│* 💬 Soporte: ${LINK_GRUPO}
*│* 💻 GitHub: ${LINK_GITHUB}
*╰━━━━━━━━━━━━━━━━━━━━━━━╯*

_⚡ Prefijos válidos: . # / !_
`.trim();

    try {
        await conn.sendMessage(m.chat, { image: { url: URL_IMAGEN }, caption: menu }, { quoted: m });
    } catch (e) {
        console.log("⚠️ Error al cargar la imagen, enviando texto:", e.message);
        await m.reply(menu);
    }
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];
module.exports = handler;
