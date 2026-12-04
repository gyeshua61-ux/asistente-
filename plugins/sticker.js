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

// Intentar usar ffmpeg-static, si falla, usar el del sistema (Railway)
try {
    const ffmpegPath = require('ffmpeg-static');
    if (ffmpegPath && fs.existsSync(ffmpegPath)) ffmpeg.setFfmpegPath(ffmpegPath);
} catch (e) {
    console.log('⚠️ Usando FFmpeg del sistema');
}

let handler = async (m, { conn, text, command, usedPrefix }) => {
    const isImage = m.message?.imageMessage || m.quoted?.mtype === 'imageMessage';
    const isVideo = m.message?.videoMessage || m.quoted?.mtype === 'videoMessage';
    const isSticker = m.message?.stickerMessage || m.quoted?.mtype === 'stickerMessage';

    const getBuffer = async () => {
        let messageToDownload = m.quoted ? m.quoted.message : m.message;
        return await downloadMediaMessage(
            { key: m.key, message: messageToDownload },
            'buffer',
            {},
            { logger: pino({ level: 'silent' }), reuploadRequest: conn.updateMediaMessage }
        );
    };

    const getTempPath = (ext) => path.join(os.tmpdir(), `aura_${Date.now()}_${Math.floor(Math.random() * 1000)}.${ext}`);

    // ---------- COMANDO .s (Sticker normal) ----------
    if (command === 's') {
        if (!isImage && !isVideo) return m.reply(`⚠️ Responde a una *foto* o *video* con *${usedPrefix}s*`);
        try {
            let buffer = await getBuffer();
            const sticker = new Sticker(buffer, { pack: 'Aura', author: 'Bot', type: StickerTypes.FULL, quality: 70 });
            await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
        } catch (e) { m.reply('❌ Error creando sticker.'); }
    }

    // ---------- COMANDO .s+a (Sticker con audio REAL) ----------
    if (command === 's+a') {
        if (!isVideo) return m.reply(`⚠️ Responde a un *video* con *${usedPrefix}s+a*`);

        const tmpIn = getTempPath('mp4');
        const tmpWebp = getTempPath('webp');
        const tmpOgg = getTempPath('ogg');

        try {
            let buffer = await getBuffer();
            fs.writeFileSync(tmpIn, buffer);

            // 1. Extraer WebP animado (máximo 5 segundos y recortado al centro)
            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn)
                    .setStartTime(0)
                    .setDuration(5)
                    .size('512x512')
                    .videoFilters('scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black') // Filtro más seguro
                    .videoCodec('libwebp')
                    .outputOptions(['-lossless 0', '-qscale 50', '-loop 0', '-an', '-vsync 0'])
                    .on('end', resolve)
                    .on('error', (err) => { console.error('Error FFmpeg WebP:', err); reject(err); })
                    .save(tmpWebp);
            });

            // 2. Extraer Audio a OGG Opus
            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn)
                    .setStartTime(0)
                    .setDuration(5)
                    .noVideo()
                    .audioCodec('libopus')
                    .outputOptions(['-b:a 48k', '-ac 1', '-ar 48000'])
                    .on('end', resolve)
                    .on('error', (err) => { console.error('Error FFmpeg Ogg:', err); reject(err); })
                    .save(tmpOgg);
            });

            const webpBuffer = fs.readFileSync(tmpWebp);
            const oggBuffer = fs.readFileSync(tmpOgg);

            // Validar que los archivos no estén vacíos
            if (webpBuffer.length < 100) throw new Error('El sticker salió vacío');

            // 3. Enviar usando la función nativa de audio-sticker
            await sendSoundSticker(conn, m.chat, {
                sticker: webpBuffer,
                audio: oggBuffer,
                seconds: 5
            }, { quoted: m });

            // Limpieza
            [tmpIn, tmpWebp, tmpOgg].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });

        } catch (e) {
            console.error('Error en .s+a:', e);
            m.reply('❌ No se pudo procesar el video con sonido.');
            [tmpIn, tmpWebp, tmpOgg].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
        }
    }

    // ---------- COMANDO .toimg ----------
    if (command === 'toimg') {
        if (!isSticker) return m.reply('⚠️ Responde a un *sticker*.');
        try {
            let buffer = await getBuffer();
            let pngBuffer = await sharp(buffer).png().toBuffer();
            await conn.sendMessage(m.chat, { image: pngBuffer }, { quoted: m });
        } catch (e) { m.reply('❌ Error al convertir.'); }
    }

    // ---------- COMANDO .tomp4 ----------
    if (command === 'tomp4') {
        if (!isSticker) return m.reply('⚠️ Responde a un *sticker animado*.');
        const tmpIn = getTempPath('webp');
        const tmpOut = getTempPath('mp4');
        try {
            let buffer = await getBuffer();
            fs.writeFileSync(tmpIn, buffer);
            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn).toFormat('mp4').on('end', resolve).on('error', reject).save(tmpOut);
            });
            await conn.sendMessage(m.chat, { video: fs.readFileSync(tmpOut) }, { quoted: m });
            fs.unlinkSync(tmpIn); fs.unlinkSync(tmpOut);
        } catch (e) { m.reply('❌ Error al convertir.'); }
    }

    // ---------- COMANDO .recortar ----------
    if (command === 'recortar') {
        if (!isVideo) return m.reply('⚠️ Responde a un *video*.');
        const tmpIn = getTempPath('mp4');
        const tmpOut = getTempPath('mp4');
        try {
            let buffer = await getBuffer();
            fs.writeFileSync(tmpIn, buffer);
            await new Promise((resolve, reject) => {
                ffmpeg(tmpIn).videoFilters('crop=min(iw\\,ih):min(iw\\,ih)').size('512x512').on('end', resolve).on('error', reject).save(tmpOut);
            });
            await conn.sendMessage(m.chat, { video: fs.readFileSync(tmpOut) }, { quoted: m });
            fs.unlinkSync(tmpIn); fs.unlinkSync(tmpOut);
        } catch (e) { m.reply('❌ Error al recortar.'); }
    }
};

handler.command = /^(s|s\+a|toimg|tomp4|recortar)$/i;
handler.tags = ['stickers'];
module.exports = handler;
