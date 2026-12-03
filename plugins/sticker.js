const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const sharp = require('sharp');
const fetch = require('node-fetch');

ffmpeg.setFfmpegPath(ffmpegPath);

let handler = async (m, { conn, command, text, usedPrefix }) => {
    let q = m.quoted ? m.quoted : m;
    let mime = (q.mtype === 'imageMessage' || q.mtype === 'videoMessage' || q.mtype === 'stickerMessage') ? (q.msg[q.mtype].mimetype || '') : '';
    let isImage = /image/.test(mime) || q.mtype === 'imageMessage';
    let isVideo = /video/.test(mime) || q.mtype === 'videoMessage';
    let isSticker = /webp/.test(mime) || q.mtype === 'stickerMessage';
    
    // Función para descargar el link
    const descargarLink = async (url) => {
        try {
            m.reply('⏳ Descargando desde el enlace...');
            // Usamos una API pública para descargar de TikTok/FB/X
            const res = await fetch(`https://api.ryzendesu.vip/api/downloader/social?url=${encodeURIComponent(url)}`);
            const json = await res.json();
            if (json && json.url) {
                const videoRes = await fetch(json.url);
                return await videoRes.buffer();
            }
            return null;
        } catch (e) { return null; }
    };

    if (command === 's') {
        if (text && text.includes('http')) {
            // #s <link> o #s <link> completo
            let url = text.split(' ')[0];
            let completo = text.includes('completo');
            let media = await descargarLink(url);
            if (!media) return m.reply('❌ No pude descargar el video del link. Intenta con otro.');
            
            let sticker = new Sticker(media, { pack: 'Aura Bot', author: 'Asistente', type: completo ? StickerTypes.FULL : StickerTypes.CROPPED, quality: 70 });
            await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
            return;
        }

        if (text && text.startsWith('+a')) {
            if (!isVideo) return m.reply('⚠️ Responde a un video con #s+a');
            let media = await q.download();
            let sticker = new Sticker(media, { pack: 'Aura Bot', author: 'Asistente', type: StickerTypes.FULL, quality: 70 });
            await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
            return;
        }

        if (text && !text.startsWith('+a') && !text.includes('http')) {
            // Sticker con texto
            if (!isImage && !isVideo) return m.reply('⚠️ Responde a una imagen o video para ponerle texto.');
            let media = await q.download();
            let textoSvg = Buffer.from(`<svg width="512" height="512"><text x="50%" y="90%" font-size="40" fill="white" text-anchor="middle" font-family="sans-serif" font-weight="bold">${text.replace(/"/g, '')}</text></svg>`);
            let imageWithText = await sharp(media).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).composite([{ input: textoSvg, top: 0, left: 0 }]).toFormat('png').toBuffer();
            let sticker = new Sticker(imageWithText, { pack: 'Aura Bot', author: 'Asistente', type: StickerTypes.DEFAULT, quality: 70 });
            await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
            return;
        }

        // Sticker normal
        if (!isImage && !isVideo) return m.reply(`⚠️ Responde a una imagen/video o envía un link.`);
        let media = await q.download();
        let sticker = new Sticker(media, { pack: 'Aura Bot', author: 'Asistente', type: isVideo ? StickerTypes.FULL : StickerTypes.DEFAULT, quality: 70 });
        await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
    }

    if (command === 's+a' && text && text.includes('http')) {
        // Sticker con audio desde link
        let url = text.split(' ')[0];
        let media = await descargarLink(url);
        if (!media) return m.reply('❌ No pude descargar el video del link.');
        let sticker = new Sticker(media, { pack: 'Aura Bot', author: 'Asistente', type: StickerTypes.FULL, quality: 70 });
        await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
    }

    if (command === 'toimg') {
        if (!isSticker) return m.reply('⚠️ Responde a un sticker con #toimg');
        let media = await q.download();
        let image = await sharp(media).toFormat('png').toBuffer();
        await conn.sendMessage(m.chat, { image: image, caption: 'Aquí tienes tu imagen 🖼️' }, { quoted: m });
    }

    if (command === 'tomp4') {
        if (!isSticker) return m.reply('⚠️ Responde a un sticker animado con #tomp4');
        m.reply('⏳ Convirtiendo a video...');
        let media = await q.download();
        let tempWebp = `./temp_${Date.now()}.webp`;
        let tempMp4 = `./temp_${Date.now()}.mp4`;
        fs.writeFileSync(tempWebp, media);
        ffmpeg(tempWebp).outputOptions(['-pix_fmt yuv420p', '-vf scale=512:512']).toFormat('mp4').save(tempMp4)
            .on('end', async () => {
                let videoBuffer = fs.readFileSync(tempMp4);
                await conn.sendMessage(m.chat, { video: videoBuffer, caption: 'Aquí tienes tu video 🎬' }, { quoted: m });
                fs.unlinkSync(tempWebp); fs.unlinkSync(tempMp4);
            }).on('error', () => { m.reply('❌ Error al convertir.'); if(fs.existsSync(tempWebp)) fs.unlinkSync(tempWebp); });
    }

    if (command === 'recortar') {
        if (!isImage && !isVideo) return m.reply('⚠️ Responde a una imagen o video.');
        let media = await q.download();
        if (isImage) {
            let recortada = await sharp(media).resize(512, 512, { fit: 'cover' }).toBuffer();
            await conn.sendMessage(m.chat, { image: recortada, caption: 'Imagen recortada 1:1' }, { quoted: m });
        } else {
            m.reply('⏳ Recortando video a 1:1...');
            let tempVid = `./temp_${Date.now()}.mp4`;
            let tempOut = `./temp_out_${Date.now()}.mp4`;
            fs.writeFileSync(tempVid, media);
            // Recorte central usando ffmpeg
            ffmpeg(tempVid).videoFilters('crop=min(iw\\,ih):min(iw\\,ih)').save(tempOut)
                .on('end', async () => {
                    let buf = fs.readFileSync(tempOut);
                    await conn.sendMessage(m.chat, { video: buf, caption: 'Video recortado 1:1 🎬' }, { quoted: m });
                    fs.unlinkSync(tempVid); fs.unlinkSync(tempOut);
                }).on('error', () => { m.reply('❌ Error al recortar video.'); if(fs.existsSync(tempVid)) fs.unlinkSync(tempVid); });
        }
    }

    if (command === 's-name') {
        if (!isSticker) return m.reply('⚠️ Responde a un sticker con #s-name "paquete" "autor"');
        let args = text.match(/"([^"]+)"/g);
        if (!args || args.length < 2) return m.reply('⚠️ Formato: #s-name "Mi Paquete" "Mi Nombre"');
        let media = await q.download();
        let sticker = new Sticker(media, { pack: args[0].replace(/"/g, ''), author: args[1].replace(/"/g, ''), type: StickerTypes.DEFAULT });
        await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m });
    }
};

handler.command = /^(s|s\+a|toimg|tomp4|recortar|s-name)$/i;
handler.tags = ['stickers'];
module.exports = handler;
