'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const {
    Sticker,
    StickerTypes
} = require('wa-sticker-formatter');

const sharp = require('sharp');
const ffmpeg = require('fluent-ffmpeg');
const pino = require('pino');

const {
    downloadMediaMessage
} = require('@whiskeysockets/baileys');

const {
    sendSoundSticker
} = require('../utils/soundSticker');

// Límite de duración del sticker con sonido.
const MAX_SOUND_STICKER_SECONDS = 30;

// Configuración de FFmpeg.
try {
    const ffmpegPath = require('ffmpeg-static');

    if (ffmpegPath && fs.existsSync(ffmpegPath)) {
        ffmpeg.setFfmpegPath(ffmpegPath);
    }
} catch (error) {
    console.log(
        'FFmpeg usará la instalación disponible en el sistema'
    );
}

function getTempPath(extension) {
    return path.join(
        os.tmpdir(),
        `aura_${Date.now()}_${Math.floor(
            Math.random() * 1000000
        )}.${extension}`
    );
}

function checkAnimatedWebpEncoder() {
    return new Promise((resolve, reject) => {
        ffmpeg.getAvailableEncoders(
            (error, encoders) => {
                if (error) {
                    return reject(error);
                }

                if (
                    !encoders ||
                    !encoders.libwebp_anim
                ) {
                    return reject(
                        new Error(
                            'FFmpeg no tiene el codificador libwebp_anim'
                        )
                    );
                }

                resolve(true);
            }
        );
    });
}

function inspectAnimatedWebp(buffer) {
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
        const name = buffer.toString(
            'ascii',
            offset,
            offset + 4
        );

        const size = buffer.readUInt32LE(
            offset + 4
        );

        const end = offset + 8 + size;

        if (end > buffer.length) {
            break;
        }

        if (name === 'ANIM') {
            result.hasAnimation = true;
        }

        if (name === 'ANMF') {
            result.frames++;
        }

        offset = end + (size % 2);
    }

    result.valid =
        result.hasAnimation &&
        result.frames > 1;

    return result;
}

function getMessageVideo(m) {
    if (m.message?.videoMessage) {
        return m.message.videoMessage;
    }

    if (m.quoted?.message?.videoMessage) {
        return m.quoted.message.videoMessage;
    }

    return null;
}

function getMediaDownloader(m, conn) {
    return async function download() {
        const messageToDownload = m.quoted
            ? m.quoted.message
            : m.message;

        const messageKey = m.quoted?.key || m.key;

        if (!messageToDownload || !messageKey) {
            throw new Error(
                'No se encontró el mensaje multimedia'
            );
        }

        return downloadMediaMessage(
            {
                key: messageKey,
                message: messageToDownload
            },
            'buffer',
            {},
            {
                logger: pino({
                    level: 'silent'
                }),
                reuploadRequest: conn.updateMediaMessage
            }
        );
    };
}

function runFfmpeg(command, outputPath, label) {
    return new Promise((resolve, reject) => {
        command
            .on('end', resolve)
            .on('error', error => {
                console.error(
                    `Error FFmpeg (${label}):`,
                    error.message
                );

                reject(error);
            })
            .save(outputPath);
    });
}

function removeTempFiles(files) {
    for (const file of files) {
        try {
            if (fs.existsSync(file)) {
                fs.unlinkSync(file);
            }
        } catch (error) {
            console.error(
                'No se pudo eliminar temporal:',
                error.message
            );
        }
    }
}

let handler = async (
    m,
    {
        conn,
        text,
        command,
        usedPrefix
    }
) => {
    const isImage =
        Boolean(m.message?.imageMessage) ||
        m.quoted?.mtype === 'imageMessage';

    const isVideo =
        Boolean(m.message?.videoMessage) ||
        m.quoted?.mtype === 'videoMessage';

    const isSticker =
        Boolean(m.message?.stickerMessage) ||
        m.quoted?.mtype === 'stickerMessage';

    const downloadMedia = getMediaDownloader(
        m,
        conn
    );

    // -------------------------------------
    // STICKER NORMAL: .s
    // -------------------------------------

    if (command === 's') {
        if (!isImage && !isVideo) {
            return m.reply(
                `Responde a una foto o video con ${usedPrefix}s`
            );
        }

        try {
            const buffer = await downloadMedia();

            if (!buffer?.length) {
                throw new Error(
                    'El archivo multimedia está vacío'
                );
            }

            const sticker = new Sticker(buffer, {
                pack: 'Aura',
                author: 'Bot',
                type: StickerTypes.FULL,
                quality: 70
            });

            await conn.sendMessage(
                m.chat,
                {
                    sticker: await sticker.toBuffer()
                },
                {
                    quoted: m
                }
            );

        } catch (error) {
            console.error(
                'Error creando sticker:',
                error
            );

            return m.reply(
                'No se pudo crear el sticker.'
            );
        }

        return;
    }

    // -------------------------------------
    // STICKER ANIMADO CON AUDIO: .s+a
    // -------------------------------------

    if (command === 's+a') {
        if (!isVideo) {
            return m.reply(
                `Responde a un video con audio usando ${usedPrefix}s+a`
            );
        }

        const videoInfo = getMessageVideo(m);

        const tmpInput = getTempPath('mp4');
        const tmpWebp = getTempPath('webp');
        const tmpOgg = getTempPath('ogg');

        try {
            await checkAnimatedWebpEncoder();

            const inputBuffer = await downloadMedia();

            if (!inputBuffer?.length) {
                throw new Error(
                    'No se pudo descargar el video'
                );
            }

            fs.writeFileSync(
                tmpInput,
                inputBuffer
            );

            // Usa la duración real del mensaje cuando está disponible.
            // Si no viene informada, FFmpeg procesa hasta 30 segundos
            // o hasta que termine el video.
            const reportedSeconds = Number(
                videoInfo?.seconds || 0
            );

            const clipSeconds =
                reportedSeconds > 0
                    ? Math.min(
                        reportedSeconds,
                        MAX_SOUND_STICKER_SECONDS
                    )
                    : MAX_SOUND_STICKER_SECONDS;

            if (clipSeconds <= 0) {
                throw new Error(
                    'La duración del video no es válida'
                );
            }

            console.log(
                `Procesando sticker con audio: ${clipSeconds} segundos`
            );

            // 1. Generar WebP animado.
            await runFfmpeg(
                ffmpeg(tmpInput)
                    .setStartTime(0)
                    .setDuration(clipSeconds)
                    .videoFilters([
                        'fps=8',
                        'scale=512:512:force_original_aspect_ratio=decrease',
                        'pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black',
                        'setsar=1'
                    ])
                    .videoCodec('libwebp_anim')
                    .outputOptions([
                        '-map 0:v:0',
                        '-an',
                        '-lossless 0',
                        '-quality 35',
                        '-compression_level 6',
                        '-preset picture',
                        '-loop 0',
                        '-vsync 0',
                        '-f webp'
                    ]),
                tmpWebp,
                'WebP'
            );

            // 2. Extraer audio en OGG/Opus.
            // Si el video no tiene pista de audio, este paso falla.
            await runFfmpeg(
                ffmpeg(tmpInput)
                    .setStartTime(0)
                    .setDuration(clipSeconds)
                    .noVideo()
                    .outputOptions([
                        '-map 0:a:0',
                        '-vn',
                        '-c:a libopus',
                        '-b:a 32k',
                        '-ac 1',
                        '-ar 48000',
                        '-application audio',
                        '-map_metadata -1',
                        '-f ogg'
                    ]),
                tmpOgg,
                'OGG/Opus'
            );

            // 3. Leer los archivos generados.
            const webpBuffer = fs.readFileSync(
                tmpWebp
            );

            const oggBuffer = fs.readFileSync(
                tmpOgg
            );

            if (
                webpBuffer.length < 100 ||
                oggBuffer.length < 1024
            ) {
                throw new Error(
                    'La conversión generó un archivo incompleto'
                );
            }

            // 4. Validar que el WebP sea animado.
            const animation = inspectAnimatedWebp(
                webpBuffer
            );

            if (!animation.valid) {
                throw new Error(
                    `WebP inválido: ${animation.frames} fotogramas detectados`
                );
            }

            // 5. Validar el contenedor Opus.
            if (
                oggBuffer.indexOf(
                    Buffer.from('OpusHead')
                ) < 0
            ) {
                throw new Error(
                    'El video no contiene audio Opus válido'
                );
            }

            // 6. Enviar con el protocolo de sticker con sonido.
            await sendSoundSticker(
                conn,
                m.chat,
                {
                    sticker: webpBuffer,
                    audio: oggBuffer,
                    seconds: clipSeconds
                },
                {
                    quoted: m
                }
            );

            console.log(
                `Sticker con audio enviado. Duración solicitada: ${clipSeconds}s. Fotogramas: ${animation.frames}`
            );

        } catch (error) {
            console.error(
                'Error en .s+a:',
                error
            );

            return m.reply(
                'No se pudo crear el sticker con audio. Comprueba que el video tenga sonido y revisa los registros del bot.'
            );

        } finally {
            removeTempFiles([
                tmpInput,
                tmpWebp,
                tmpOgg
            ]);
        }

        return;
    }
        // -------------------------------------
    // CONVERTIR STICKER A IMAGEN: .toimg
    // -------------------------------------

    if (command === 'toimg') {
        if (!isSticker) {
            return m.reply(
                'Responde a un sticker con .toimg'
            );
        }

        try {
            const buffer = await downloadMedia();

            const image = await sharp(buffer)
                .png()
                .toBuffer();

            await conn.sendMessage(
                m.chat,
                {
                    image
                },
                {
                    quoted: m
                }
            );

        } catch (error) {
            console.error(
                'Error en .toimg:',
                error
            );

            return m.reply(
                'No se pudo convertir el sticker.'
            );
        }

        return;
    }

    // -------------------------------------
    // CONVERTIR STICKER A VIDEO: .tomp4
    // -------------------------------------

    if (command === 'tomp4') {
        if (!isSticker) {
            return m.reply(
                'Responde a un sticker animado con .tomp4'
            );
        }

        const tmpInput = getTempPath('webp');
        const tmpOutput = getTempPath('mp4');

        try {
            const buffer = await downloadMedia();

            fs.writeFileSync(
                tmpInput,
                buffer
            );

            await runFfmpeg(
                ffmpeg(tmpInput)
                    .outputOptions([
                        '-movflags +faststart'
                    ])
                    .toFormat('mp4'),
                tmpOutput,
                'MP4'
            );

            await conn.sendMessage(
                m.chat,
                {
                    video: fs.readFileSync(tmpOutput)
                },
                {
                    quoted: m
                }
            );

        } catch (error) {
            console.error(
                'Error en .tomp4:',
                error
            );

            return m.reply(
                'No se pudo convertir el sticker a video.'
            );

        } finally {
            removeTempFiles([
                tmpInput,
                tmpOutput
            ]);
        }

        return;
    }

    // -------------------------------------
    // RECORTAR VIDEO: .recortar
    // -------------------------------------

    if (command === 'recortar') {
        if (!isVideo) {
            return m.reply(
                'Responde a un video con .recortar'
            );
        }

        const tmpInput = getTempPath('mp4');
        const tmpOutput = getTempPath('mp4');

        try {
            const buffer = await downloadMedia();

            fs.writeFileSync(
                tmpInput,
                buffer
            );

            await runFfmpeg(
                ffmpeg(tmpInput)
                    .videoFilters(
                        'crop=min(iw\\,ih):min(iw\\,ih)'
                    )
                    .size('512x512')
                    .outputOptions([
                        '-movflags +faststart'
                    ])
                    .toFormat('mp4'),
                tmpOutput,
                'recorte'
            );

            await conn.sendMessage(
                m.chat,
                {
                    video: fs.readFileSync(tmpOutput)
                },
                {
                    quoted: m
                }
            );

        } catch (error) {
            console.error(
                'Error en .recortar:',
                error
            );

            return m.reply(
                'No se pudo recortar el video.'
            );

        } finally {
            removeTempFiles([
                tmpInput,
                tmpOutput
            ]);
        }

        return;
    }
};

handler.command = /^(s|s\+a|toimg|tomp4|recortar)$/i;
handler.tags = ['stickers'];

module.exports = handler;
