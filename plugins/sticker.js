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

// Intentar usar ffmpeg-static; si falla, usar FFmpeg del sistema.
try {
    const ffmpegPath = require('ffmpeg-static');

    if (ffmpegPath && fs.existsSync(ffmpegPath)) {
        ffmpeg.setFfmpegPath(ffmpegPath);
    }
} catch (e) {
    console.log('⚠️ Usando FFmpeg del sistema');
}

// Comprobar que FFmpeg tenga el codificador de WebP animado.
const checkAnimatedWebpEncoder = () => {
    return new Promise((resolve, reject) => {
        ffmpeg.getAvailableEncoders((error, encoders) => {
            if (error) {
                return reject(error);
            }

            if (!encoders || !encoders.libwebp_anim) {
                return reject(
                    new Error(
                        'El FFmpeg instalado no incluye el codificador libwebp_anim'
                    )
                );
            }

            resolve(true);
        });
    });
};

// Leer los bloques internos de un archivo WebP y contar sus fotogramas.
const inspectAnimatedWebp = (buffer) => {
    const result = {
        valid: false,
        hasAnimation: false,
        frames: 0
    };

    if (
        !Buffer.isBuffer(buffer) ||
        buffer.length < 30 ||
        buffer.toString('ascii', 0, 4) !== 'RIFF' ||
        buffer.toString('ascii', 8, 12) !== 'WEBP'
    ) {
        return result;
    }

    let offset = 12;

    while (offset + 8 <= buffer.length) {
        const chunkName = buffer.toString(
            'ascii',
            offset,
            offset + 4
        );

        const chunkSize = buffer.readUInt32LE(offset + 4);
        const chunkEnd = offset + 8 + chunkSize;

        if (chunkEnd > buffer.length) {
            break;
        }

        if (chunkName === 'ANIM') {
            result.hasAnimation = true;
        }

        if (chunkName === 'ANMF') {
            result.frames++;
        }

        offset = chunkEnd + (chunkSize % 2);
    }

    result.valid =
        result.hasAnimation &&
        result.frames > 1;

    return result;
};

let handler = async (m, { conn, text, command, usedPrefix }) => {
    const isImage =
        m.message?.imageMessage ||
        m.quoted?.mtype === 'imageMessage';

    const isVideo =
        m.message?.videoMessage ||
        m.quoted?.mtype === 'videoMessage';

    const isSticker =
        m.message?.stickerMessage ||
        m.quoted?.mtype === 'stickerMessage';

    // Descargar el mensaje actual o el mensaje citado.
    const getBuffer = async () => {
        const messageToDownload = m.quoted
            ? m.quoted.message
            : m.message;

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
            `aura_${Date.now()}_${Math.floor(Math.random() * 100000)}.${ext}`
        );
    };

    // ---------- COMANDO .s (Sticker normal) ----------
    if (command === 's') {
        if (!isImage && !isVideo) {
            return m.reply(
                `⚠️ Responde a una *foto* o *video* con *${usedPrefix}s*`
            );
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

    // ---------- COMANDO .s+a (Sticker animado con audio) ----------
    if (command === 's+a') {
        if (!isVideo) {
            return m.reply(
                `⚠️ Responde a un *video con sonido* usando *${usedPrefix}s+a*`
            );
        }

        const MAX_DURATION = 10;

        const tmpIn = getTempPath('mp4');
        const tmpWebp = getTempPath('webp');
        const tmpOgg = getTempPath('ogg');

        try {
            // 1. Comprobar el codificador de WebP animado.
            await checkAnimatedWebpEncoder();

            const buffer = await getBuffer();

            if (!buffer || buffer.length === 0) {
                throw new Error('No se pudo descargar el video');
            }

            fs.writeFileSync(tmpIn, buffer);

            // 2. Crear el WebP animado, con un máximo de 10 segundos.
            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn)
                    .setStartTime(0)
                    .setDuration(MAX_DURATION)
                    .videoFilters(
                        'fps=10,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1'
                    )
                    .videoCodec('libwebp_anim')
                    .outputOptions([
                        '-map 0:v:0',
                        '-lossless 0',
                        '-quality 45',
                        '-compression_level 6',
                        '-preset picture',
                        '-loop 0',
                        '-an',
                        '-vsync 0',
                        '-f webp'
                    ])
                    .on('end', resolve)
                    .on('error', (err) => {
                        console.error('Error FFmpeg WebP:', err);
                        reject(err);
                    })
                    .save(tmpWebp);
            });

            // 3. Extraer el audio original en OGG/Opus.
            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn)
                    .setStartTime(0)
                    .setDuration(MAX_DURATION)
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
                        // 4. Leer los archivos generados.
            const webpBuffer = fs.readFileSync(tmpWebp);
            const oggBuffer = fs.readFileSync(tmpOgg);

            // 5. Comprobar que el WebP realmente tenga animación.
            if (webpBuffer.length < 100) {
                throw new Error('El sticker WebP está vacío');
            }

            const animationInfo = inspectAnimatedWebp(webpBuffer);

            if (!animationInfo.valid) {
                throw new Error(
                    `El WebP no contiene una animación válida. Fotogramas detectados: ${animationInfo.frames}`
                );
            }

            console.log(
                `✅ WebP animado validado: ${animationInfo.frames} fotogramas`
            );

            // 6. Comprobar que el audio sea OGG/Opus válido.
            if (
                oggBuffer.length < 1024 ||
                oggBuffer.indexOf(Buffer.from('OpusHead')) < 0
            ) {
                throw new Error(
                    'El video no contiene una pista de audio Opus válida'
                );
            }

            // 7. Enviar el sticker animado con su audio.
            await sendSoundSticker(
                conn,
                m.chat,
                {
                    sticker: webpBuffer,
                    audio: oggBuffer,
                    seconds: MAX_DURATION
                },
                { quoted: m }
            );

            console.log(
                '✅ Sticker animado con audio enviado correctamente'
            );

        } catch (e) {
            console.error('Error en .s+a:', e);

            m.reply(
                '❌ No se pudo procesar el sticker con audio. Revisa los registros del bot para conocer el error.'
            );

        } finally {
            // Borrar archivos temporales incluso si ocurre un error.
            [tmpIn, tmpWebp, tmpOgg].forEach(file => {
                try {
                    if (fs.existsSync(file)) {
                        fs.unlinkSync(file);
                    }
                } catch (e) {
                    console.error(
                        'Error borrando temporal:',
                        e.message
                    );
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
                    if (fs.existsSync(file)) {
                        fs.unlinkSync(file);
                    }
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
                    if (fs.existsSync(file)) {
                        fs.unlinkSync(file);
                    }
                } catch (e) {}
            });
        }
    }
};

handler.command = /^(s|s\+a|toimg|tomp4|recortar)$/i;
handler.tags = ['stickers'];

module.exports = handler;

    
