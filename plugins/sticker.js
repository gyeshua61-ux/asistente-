
// plugins/sticker.js
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const sharp = require('sharp');
const ffmpeg = require('fluent-ffmpeg');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const pino = require('pino');
const { sendSoundSticker } = require('../utils/soundSticker');

// Intentar usar ffmpeg-static; si falla, usar FFmpeg del sistema
try {
    const ffmpegPath = require('ffmpeg-static');
    if (ffmpegPath && fs.existsSync(ffmpegPath)) {
        ffmpeg.setFfmpegPath(ffmpegPath);
    }
} catch (e) {
    console.log('⚠️ Usando FFmpeg del sistema');
}

let handler = async (m, { conn, text, command, usedPrefix }) => {
    const isImage = m.message?.imageMessage || m.quoted?.mtype === 'imageMessage';
    const isVideo = m.message?.videoMessage || m.quoted?.mtype === 'videoMessage';
    const isSticker = m.message?.stickerMessage || m.quoted?.mtype === 'stickerMessage';

    // Descargar el mensaje actual o el mensaje citado
    const getBuffer = async () => {
        const messageToDownload = m.quoted ? m.quoted.message : m.message;
        const messageKey = m.quoted?.key || m.key;

        return await downloadMediaMessage(
            {
                key: messageKey,
                message: messageToDownload
            },
            'buffer',
            {},
            {
                logger: pino({ level: 'silent' }),
                reuploadRequest: conn.updateMediaMessage
            }
        );
    };

    const getTempPath = (ext) => {
        return path.join(
            os.tmpdir(),
            `aura_${Date.now()}_${Math.floor(Math.random() * 1000)}.${ext}`
        );
    };

    // ---------- COMANDO .s (Sticker normal) ----------
    if (command === 's') {
        if (!isImage && !isVideo) {
            return m.reply(`⚠️ Responde a una *foto* o *video* con *${usedPrefix}s*`);
        }

        try {
            const buffer = await getBuffer();

            const sticker = new Sticker(buffer, {
                pack: 'Aura',
                author: 'Bot',
                type: StickerTypes.FULL,
                quality: 70
            });

            await conn.sendMessage(
                m.chat,
                { sticker: await sticker.toBuffer() },
                { quoted: m }
            );
        } catch (e) {
            console.error('Error en .s:', e);
            m.reply('❌ Error creando sticker.');
        }
    }

    // ---------- COMANDO .s+a (Sticker con audio) ----------
    if (command === 's+a') {
        if (!isVideo) {
            return m.reply(`⚠️ Responde a un *video con sonido* usando *${usedPrefix}s+a*`);
        }

        const tmpIn = getTempPath('mp4');
        const tmpWebp = getTempPath('webp');
        const tmpOgg = getTempPath('ogg');

        try {
            const buffer = await getBuffer();

            if (!buffer || buffer.length === 0) {
                throw new Error('No se pudo descargar el video');
            }

            fs.writeFileSync(tmpIn, buffer);

            // 1. Crear el sticker WebP animado
            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn)
                    .setStartTime(0)
                    .setDuration(5)
                    .size('512x512')
                    .videoFilters(
                        'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black'
                    )
                    .videoCodec('libwebp')
                    .outputOptions([
                        '-lossless 0',
                        '-qscale 50',
                        '-loop 0',
                        '-an',
                        '-vsync 0'
                    ])
                    .on('end', resolve)
                    .on('error', (err) => {
                        console.error('Error FFmpeg WebP:', err);
                        reject(err);
                    })
                    .save(tmpWebp);
            });

            // 2. Extraer el audio en formato OGG/Opus
            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn)
                    .setStartTime(0)
                    .setDuration(5)
                    .noVideo()
                    .outputOptions([
                        '-map 0:a:0',
                        '-vn',
                        '-c:a libopus',
                        '-b:a 48k',
                        '-ac 1',
                        '-ar 48000',
                        '-application audio',
                        '-map_metadata -1'
                    ])
                    .on('end', resolve)
                    .on('error', (err) => {
                        console.error('Error FFmpeg OGG:', err);
                        reject(err);
                    })
                    .save(tmpOgg);
            });

            const webpBuffer = fs.readFileSync(tmpWebp);
            const oggBuffer = fs.readFileSync(tmpOgg);

            // Comprobar que los archivos se generaron correctamente
            if (webpBuffer.length < 100) {
                throw new Error('El sticker WebP está vacío');
            }

            if (
                oggBuffer.length < 1024 ||
                oggBuffer.indexOf(Buffer.from('OpusHead')) < 0
            ) {
                throw new Error('El video no contiene una pista de audio Opus válida');
            }

            // 3. Enviar el sticker con su audio
            await sendSoundSticker(
                conn,
                m.chat,
                {
                    sticker: webpBuffer,
                    audio: oggBuffer,
                    seconds: 5
                },
                { quoted: m }
            );

            console.log('✅ Sticker con audio enviado');

        } catch (e) {
            console.error('Error en .s+a:', e);
            m.reply('❌ No se pudo procesar el video con sonido.');

        } finally {
            // Borrar archivos temporales incluso si ocurre un error
            [tmpIn, tmpWebp, tmpOgg].forEach(file => {
                try {
                    if (fs.existsSync(file)) fs.unlinkSync(file);
                } catch (e) {
                    console.error('Error borrando temporal:', e.message);
                }
            });
        }
    }

    // ---------- COMANDO .toimg ----------
    if (command === 'toimg') {
        if (!isSticker) {
            return m.reply('⚠️ Responde a un *sticker*.');
        }

        try {
            const buffer = await getBuffer();
            const pngBuffer = await sharp(buffer).png().toBuffer();

            await conn.sendMessage(
                m.chat,
                { image: pngBuffer },
                { quoted: m }
            );
        } catch (e) {
            console.error('Error en .toimg:', e);
            m.reply('❌ Error al convertir.');
        }
    }

    // ---------- COMANDO .tomp4 ----------
    if (command === 'tomp4') {
        if (!isSticker) {
            return m.reply('⚠️ Responde a un *sticker animado*.');
        }

        const tmpIn = getTempPath('webp');
        const tmpOut = getTempPath('mp4');

        try {
            const buffer = await getBuffer();
            fs.writeFileSync(tmpIn, buffer);

            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn)
                    .toFormat('mp4')
                    .on('end', resolve)
                    .on('error', reject)
                    .save(tmpOut);
            });

            await conn.sendMessage(
                m.chat,
                { video: fs.readFileSync(tmpOut) },
                { quoted: m }
            );

        } catch (e) {
            console.error('Error en .tomp4:', e);
            m.reply('❌ Error al convertir.');

        } finally {
            [tmpIn, tmpOut].forEach(file => {
                try {
                    if (fs.existsSync(file)) fs.unlinkSync(file);
                } catch (e) {}
            });
        }
    }

    // ---------- COMANDO .recortar ----------
    if (command === 'recortar') {
        if (!isVideo) {
            return m.reply('⚠️ Responde a un *video*.');
        }

        const tmpIn = getTempPath('mp4');
        const tmpOut = getTempPath('mp4');

        try {
            const buffer = await getBuffer();
            fs.writeFileSync(tmpIn, buffer);

            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn)
                    .videoFilters('crop=min(iw\\,ih):min(iw\\,ih)')
                    .size('512x512')
                    .on('end', resolve)
                    .on('error', reject)
                    .save(tmpOut);
            });

            await conn.sendMessage(
                m.chat,
                { video: fs.readFileSync(tmpOut) },
                { quoted: m }
            );

        } catch (e) {
            console.error('Error en .recortar:', e);
            m.reply('❌ Error al recortar.');

        } finally {
            [tmpIn, tmpOut].forEach(file => {
                try {
                    if (fs.existsSync(file)) fs.unlinkSync(file);
                } catch (e) {}
            });
        }
    }
};

handler.command = /^(s|s\+a|toimg|tomp4|recortar)$/i;
handler.tags = ['stickers'];

module.exports = handler;
        
