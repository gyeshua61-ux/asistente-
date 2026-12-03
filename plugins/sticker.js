// plugins/sticker.js
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const sharp = require('sharp');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const pino = require('pino');

// Configuramos FFmpeg para que use el binario estático (Vital para Railway)
ffmpeg.setFfmpegPath(ffmpegPath);

let handler = async (m, { conn, text, command, usedPrefix }) => {
    // Detectamos el tipo de archivo (del mensaje actual o del citado)
    const isImage = m.message?.imageMessage || m.quoted?.mtype === 'imageMessage';
    const isVideo = m.message?.videoMessage || m.quoted?.mtype === 'videoMessage';
    const isSticker = m.message?.stickerMessage || m.quoted?.mtype === 'stickerMessage';

    // Función para descargar el archivo multimedia
    const getBuffer = async () => {
        let messageToDownload = m.quoted ? m.quoted.message : m.message;
        return await downloadMediaMessage(
            { key: m.key, message: messageToDownload },
            'buffer',
            {},
            { logger: pino({ level: 'silent' }), reuploadRequest: conn.updateMediaMessage }
        );
    };

    // Función para generar rutas temporales seguras en Railway
    const getTempPath = (ext) => {
        return path.join(os.tmpdir(), `aura_${Date.now()}_${Math.floor(Math.random() * 1000)}.${ext}`);
    };

    // ---------- COMANDO .s (Sticker simple o con texto) ----------
    if (command === 's') {
        if (!isImage && !isVideo) {
            return m.reply(`⚠️ Debes responder a una *foto* o *video* con el comando *${usedPrefix}s*`);
        }

        try {
            let buffer = await getBuffer();
            let stickerBuffer;

            if (text && text.trim()) {
                const svgText = `
                    <svg width="512" height="512">
                        <text x="50%" y="90%" font-family="Arial" font-size="40" fill="white" text-anchor="middle" stroke="black" stroke-width="2">${text}</text>
                    </svg>
                `;
                const textBuffer = Buffer.from(svgText);
                let imageBuffer = buffer;
                
                if (isVideo) {
                    const tempImg = getTempPath('png');
                    await new Promise((resolve, reject) => {
                        ffmpeg(buffer)
                            .frames(1)
                            .toFormat('png')
                            .on('end', resolve)
                            .on('error', reject)
                            .save(tempImg);
                    });
                    imageBuffer = fs.readFileSync(tempImg);
                    fs.unlinkSync(tempImg); // Borramos el temporal
                }
                
                buffer = await sharp(imageBuffer)
                    .composite([{ input: textBuffer, gravity: 'south' }])
                    .toBuffer();
            }

            const sticker = new Sticker(buffer, {
                pack: 'Aura Stickers',
                author: 'Aura Bot',
                type: StickerTypes.FULL,
                quality: 70,
            });
            stickerBuffer = await sticker.toBuffer();

            await conn.sendMessage(m.chat, { sticker: stickerBuffer }, { quoted: m });
        } catch (e) {
            console.error('Error en #s:', e);
            m.reply('❌ Ocurrió un error al crear el sticker.');
        }
    }

    // ---------- COMANDO .s+a (Sticker de video con sonido) ----------
    if (command === 's+a') {
        if (!isVideo) {
            return m.reply(`⚠️ Debes responder a un *video* con el comando *${usedPrefix}s+a*`);
        }

        try {
            let buffer = await getBuffer();

            // Enviamos el video configurado como sticker.
            // WhatsApp lo reproducirá en bucle con su audio original.
            await conn.sendMessage(m.chat, {
                video: buffer,
                sticker: true, 
                mimetype: 'video/mp4'
            }, { quoted: m });

        } catch (e) {
            console.error('Error en #s+a:', e);
            m.reply('❌ No se pudo procesar el video con sonido.');
        }
    }

    // ---------- COMANDO .toimg (Sticker a imagen) ----------
    if (command === 'toimg') {
        if (!isSticker) {
            return m.reply('⚠️ Debes responder a un *sticker* para convertirlo en imagen.');
        }
        try {
            let buffer = await getBuffer();
            let pngBuffer = await sharp(buffer).png().toBuffer();
            await conn.sendMessage(m.chat, { image: pngBuffer }, { quoted: m });
        } catch (e) {
            m.reply('❌ No pude convertir el sticker a imagen.');
        }
    }

    // ---------- COMANDO .tomp4 (Sticker animado a video) ----------
    if (command === 'tomp4') {
        if (!isSticker) {
            return m.reply('⚠️ Debes responder a un *sticker animado* para convertirlo en video.');
        }
        try {
            let buffer = await getBuffer();
            const tmpInput = getTempPath('webp');
            const tmpOutput = getTempPath('mp4');
            
            fs.writeFileSync(tmpInput, buffer);

            await new Promise((resolve, reject) => {
                ffmpeg(tmpInput)
                    .toFormat('mp4')
                    .on('end', resolve)
                    .on('error', reject)
                    .save(tmpOutput);
            });

            let videoBuffer = fs.readFileSync(tmpOutput);
            await conn.sendMessage(m.chat, { video: videoBuffer }, { quoted: m });

            // Limpieza
            if (fs.existsSync(tmpInput)) fs.unlinkSync(tmpInput);
            if (fs.existsSync(tmpOutput)) fs.unlinkSync(tmpOutput);
        } catch (e) {
            m.reply('❌ No pude convertir el sticker a video.');
        }
    }

    // ---------- COMANDO .recortar (Recortar video a 1:1) ----------
    if (command === 'recortar') {
        if (!isVideo) {
            return m.reply('⚠️ Debes responder a un *video* para recortarlo a 1:1.');
        }
        try {
            let buffer = await getBuffer();
            const tmpInput = getTempPath('mp4');
            const tmpOutput = getTempPath('mp4');
            
            fs.writeFileSync(tmpInput, buffer);

            await new Promise((resolve, reject) => {
                ffmpeg(tmpInput)
                    .videoFilters('crop=min(iw\\,ih):min(iw\\,ih)')
                    .size('512x512')
                    .on('end', resolve)
                    .on('error', reject)
                    .save(tmpOutput);
            });

            let videoBuffer = fs.readFileSync(tmpOutput);
            await conn.sendMessage(m.chat, { video: videoBuffer }, { quoted: m });

            // Limpieza
            if (fs.existsSync(tmpInput)) fs.unlinkSync(tmpInput);
            if (fs.existsSync(tmpOutput)) fs.unlinkSync(tmpOutput);
        } catch (e) {
            m.reply('❌ No pude recortar el video.');
        }
    }

    // ---------- COMANDO .s-name (Cambiar nombre y autor del sticker) ----------
    if (command === 's-name') {
        if (!isSticker) {
            return m.reply('⚠️ Debes responder a un *sticker* para cambiarle el nombre y autor.');
        }
        const match = text.match(/"([^"]+)"\s+"([^"]+)"/);
        if (!match) {
            return m.reply(`⚠️ Formato incorrecto. Usa: *${usedPrefix}s-name "Mi Paquete" "Mi Autor"*`);
        }
        const [_, packName, authorName] = match;
        try {
            let buffer = await getBuffer();
            const sticker = new Sticker(buffer, {
                pack: packName,
                author: authorName,
                type: StickerTypes.FULL,
                quality: 70,
            });
            let newStickerBuffer = await sticker.toBuffer();
            await conn.sendMessage(m.chat, { sticker: newStickerBuffer }, { quoted: m });
        } catch (e) {
            m.reply('❌ No pude cambiar el nombre del sticker.');
        }
    }
};

// Definimos los comandos
handler.command = /^(s|s\+a|toimg|tomp4|recortar|s-name)$/i;
handler.tags = ['stickers'];
handler.help = ['s', 's+a', 'toimg', 'tomp4', 'recortar', 's-name'];

module.exports = handler;

