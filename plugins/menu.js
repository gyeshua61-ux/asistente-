// plugins/menu.js
'use strict';

const handler = async (m, { conn, usedPrefix = '.' }) => {
    const LINK_CANAL = "https://whatsapp.com/channel/0029Vb9ZV5z9hXEz6RXrmm0U";
    const LINK_GRUPO = "https://chat.whatsapp.com/HKSYrNRs01YEXLDlgkjPTe";
    const LINK_GITHUB = "https://github.com/gyeshua61-ux/asistente-";
    const URL_IMAGEN = "https://i.postimg.cc/hP46PTZK/image-81b8ee6a.jpg";

    const menu = `
*╭━━━━━ 🤖 AURA SYSTEM ━━━━━╮*
*│* Panel de Control Inteligente
*╰━━━━━━━━━━━━━━━━━━━━━━━╯*

*🧠 INTELIGENCIA ARTIFICIAL*
*• Gemini:* IA principal.
*• Groq:* IA de respaldo.
*• Respuestas:* Memoria independiente para Amigos y Empresa.

*💼 GESTIÓN DE CLIENTES Y AMIGOS*

*• Activar Empresa:*
\`${usedPrefix}activar-empresa 58412...\`

*• Desactivar Empresa:*
\`${usedPrefix}desactivar-empresa 58412...\`

*• Activar Amigos:*
\`${usedPrefix}activar-amigo 58412...\`

*• Desactivar Amigos:*
\`${usedPrefix}desactivar-amigo 58412...\`

*👉 También puedes activar mediante:*
1️⃣ Escribir el número de WhatsApp.
2️⃣ Responder a un mensaje de esa persona.
3️⃣ Mencionar al usuario en un grupo.

*🖼️ MULTIMEDIA Y HERRAMIENTAS*
*• Stickers:* \`${usedPrefix}s\` (normal) / \`${usedPrefix}s+a\` (con audio)
*• Conversores:* \`${usedPrefix}toimg\` (a foto) / \`${usedPrefix}tomp4\` (a video)
*• Ajustes:* \`${usedPrefix}recortar\` (formato cuadrado 1:1)

*🛒 CATÁLOGO Y TIENDA ONLINE*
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
        await conn.sendMessage(
            m.chat,
            {
                image: { url: URL_IMAGEN },
                caption: menu
            },
            { quoted: m }
        );
    } catch (error) {
        console.log(
            "⚠️ Error al cargar la imagen del menú:",
            error.message
        );

        await m.reply(menu);
    }
};

handler.command = /^(menu|help|comandos)$/i;
handler.tags = ['main'];
handler.help = ['menu'];

module.exports = handler;
