const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const sharp = require('sharp');
let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

ffmpeg.setFfmpegPath(ffmpegPath);

let handler = async (m, { conn, command, text, usedPrefix }) => {
    let q = m.quoted ? m.quoted : m;
    let mime = (q.msg || q).mimetype || '';
    let isImage = /image/.test(mime);
    let isVideo = /video/.test(mime);
    let isSticker = /webp/.test(mime);

    // 1. COMANDO: #s (Sticker normal o con texto)
    if (command === 's') {
        if (text && text.startsWith('+a')) {
            // Es un sticker con audio
            if (!isVideo) return m.reply('⚠️ Para hacer un sticker con audio, responde a un video con #s+a');
            let media = await downloadMediaMessage(q, 'buffer', {});
            let sticker = new Sticker(media, { pack: 'Aura Bot', author: 'Asistente', type: StickerTypes.FULL, quality: 70 });
            await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
            return;
        }

        if (text && !text.startsWith('+a')) {
            // Sticker con texto
            if (!isImage && !isVideo) return m.reply('⚠️ Responde a una imagen o video para ponerle texto.');
            m.reply('⏳ Procesando texto...');
            let media = await downloadMediaMessage(q, 'buffer', {});
            
            // Usamos Sharp para dibujar el texto sobre la imagen
            let textoSvg = Buffer.from(`<svg width="512" height="512"><text x="50%" y="90%" font-size="40" fill="white" text-anchor="middle" font-family="sans-serif" font-weight="bold">${text.replace(/"/g, '')}</text></svg>`);
            let imageWithText = await sharp(media).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).composite([{ input: textoSvg, top: 0, left: 0 }]).toFormat('png').toBuffer();
            
            let sticker = new Sticker(imageWithText, { pack: 'Aura Bot', author: 'Asistente', type: StickerTypes.DEFAULT, quality: 70 });
            await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
            return;
        }

        // Sticker normal
        if (!isImage && !isVideo) return m.reply(`⚠️ Responde a una imagen/video con ${usedPrefix}s`);
        let media = await downloadMediaMessage(q, 'buffer', {});
        let sticker = new Sticker(media, { pack: 'Aura Bot', author: 'Asistente', type: isVideo ? StickerTypes.FULL : StickerTypes.DEFAULT, quality: 70 });
        await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
    }

    // 2. COMANDO: #toimg (Sticker a Imagen)
    if (command === 'toimg') {
        if (!isSticker) return m.reply('⚠️ Responde a un sticker con #toimg');
        let media = await downloadMediaMessage(q, 'buffer', {});
        let image = await sharp(media).toFormat('png').toBuffer();
        await conn.sendMessage(m.chat, { image: image, caption: 'Aquí tienes tu imagen 🖼️' }, { quoted: m });
    }

    // 3. COMANDO: #tomp4 (Sticker animado a video)
    if (command === 'tomp4') {
        if (!isSticker) return m.reply('⚠️ Responde a un sticker animado con #tomp4');
        m.reply('⏳ Convirtiendo a video, espera...');
        let media = await downloadMediaMessage(q, 'buffer', {});
        let tempWebp = `./temp_${Date.now()}.webp`;
        let tempMp4 = `./temp_${Date.now()}.mp4`;
        fs.writeFileSync(tempWebp, media);

        ffmpeg(tempWebp)
            .outputOptions(['-pix_fmt yuv420p', '-vf scale=512:512'])
            .toFormat('mp4')
            .save(tempMp4)
            .on('end', async () => {
                let videoBuffer = fs.readFileSync(tempMp4);
                await conn.sendMessage(m.chat, { video: videoBuffer, caption: 'Aquí tienes tu video 🎬' }, { quoted: m });
                fs.unlinkSync(tempWebp); fs.unlinkSync(tempMp4);
            })
            .on('error', (err) => {
                m.reply('❌ Error al convertir a video.');
                if(fs.existsSync(tempWebp)) fs.unlinkSync(tempWebp);
            });
    }

    // 4. COMANDO: #recortar (Recortar a 1:1)
    if (command === 'recortar') {
        if (!isImage && !isVideo) return m.reply('⚠️ Responde a una imagen o video.');
        let media = await downloadMediaMessage(q, 'buffer', {});
        if (isImage) {
            let recortada = await sharp(media).resize(512, 512, { fit: 'cover' }).toBuffer();
            await conn.sendMessage(m.chat, { image: recortada, caption: 'Imagen recortada 1:1' }, { quoted: m });
        } else {
            m.reply('⚠️ El recorte de video está en mantenimiento para no saturar el servidor. Usa #s que ya recorta automático.');
        }
    }

    // 5. COMANDO: #s-name (Cambiar nombre/paquete)
    if (command === 's-name') {
        if (!isSticker) return m.reply('⚠️ Responde a un sticker con #s-name "paquete" "autor"');
        let args = text.match(/"([^"]+)"/g);
        if (!args || args.length < 2) return m.reply('⚠️ Formato incorrecto. Usa: #s-name "Mi Paquete" "Mi Nombre"');
        
        let packName = args[0].replace(/"/g, '');
        let authorName = args[1].replace(/"/g, '');
        
        let media = await downloadMediaMessage(q, 'buffer', {});
        let sticker = new Sticker(media, { pack: packName, author: authorName, type: StickerTypes.DEFAULT });
        await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
    }
};

handler.command = /^(s|toimg|tomp4|recortar|s-name)$/i;
handler.tags = ['stickers'];
handler.help = ['s', 's+a', 'toimg', 'tomp4'];

module.exports = handler;
