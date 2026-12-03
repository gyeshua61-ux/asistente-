// utils/audioSticker.js
const JSZip = require('jszip');
const { generateWAMessageContent, generateMessageID } = require('@whiskeysockets/baileys');

async function sendSoundSticker(conn, jid, { sticker, audio }, quoted) {
    try {
        // 1. Empaquetamos el WebP (video) y el OGG (audio) en un ZIP
        const zip = new JSZip();
        zip.file('sticker.webp', sticker);
        zip.file('audio.ogg', audio);
        const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });

        // 2. Creamos el contenido con el mimetype especial 'application/was'
        const messageContent = await generateWAMessageContent({
            sticker: zipBuffer,
            mimetype: 'application/was',
            isAnimated: true
        }, { upload: conn.waUploadToServer });

        // 3. Preparamos el mensaje
        const message = {
            key: {
                remoteJid: jid,
                fromMe: true,
                id: generateMessageID()
            },
            message: messageContent
        };

        // 4. Si el usuario respondió a un video, citamos su mensaje
        if (quoted) {
            message.message.stickerMessage.contextInfo = {
                stanzaId: quoted.key.id,
                participant: quoted.key.participant || quoted.key.remoteJid,
                quotedMessage: quoted.message
            };
        }

        // 5. Lo enviamos usando relayMessage
        await conn.relayMessage(jid, message.message, { messageId: message.key.id });
        return true;
    } catch (error) {
        console.error('❌ Error enviando audio sticker:', error);
        throw error;
    }
}

module.exports = { sendSoundSticker };
