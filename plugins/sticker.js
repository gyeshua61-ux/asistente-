'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');

const {
    Sticker,
    StickerTypes
} = require('wa-sticker-formatter');

const sharp = require('sharp');
const ffmpeg = require('fluent-ffmpeg');

const execFileAsync = promisify(execFile);

const {
    sendSoundSticker,
    addSoundStickerMetadata
} = require('../utils/soundSticker');

// LÍMITES
const MAX_SOUND_STICKER_SECONDS = 59;
const MAX_SOUND_MEDIA_BYTES = 950000;
const MAX_INPUT_BYTES = 50 * 1024 * 1024;

const FFPROBE_PATH =
    process.env.FFPROBE_PATH || 'ffprobe';

let selectedFfmpegPath = null;

// --------------------------------------------------
// CONFIGURACIÓN DE FFMPEG
// --------------------------------------------------

try {
    const ffmpegPath = require('ffmpeg-static');

    if (
        ffmpegPath &&
        fs.existsSync(ffmpegPath)
    ) {
        ffmpeg.setFfmpegPath(ffmpegPath);
        selectedFfmpegPath = ffmpegPath;
    }

} catch (error) {
    console.log(
        'FFmpeg utilizará la instalación del sistema'
    );
}

function getAvailableEncoders() {
    return new Promise((resolve, reject) => {
        ffmpeg.getAvailableEncoders(
            (error, encoders) => {
                if (error) {
                    return reject(error);
                }

                resolve(encoders || {});
            }
        );
    });
}

async function checkAnimatedWebpEncoder() {
    let encoders = {};

    try {
        encoders = await getAvailableEncoders();

        if (encoders.libwebp_anim) {
            return true;
        }

    } catch (error) {
        console.log(
            'No se pudo comprobar el FFmpeg inicial:',
            error.message
        );
    }

    // Si ffmpeg-static no trae libwebp_anim,
    // probar el FFmpeg del sistema instalado por Railway.
    const fallbackPath =
        process.env.FFMPEG_PATH || 'ffmpeg';

    if (fallbackPath !== selectedFfmpegPath) {
        ffmpeg.setFfmpegPath(fallbackPath);
        selectedFfmpegPath = fallbackPath;
    }

    encoders = await getAvailableEncoders();

    if (!encoders.libwebp_anim) {
        throw new Error(
            'FFmpeg no dispone del codificador libwebp_anim'
        );
    }

    return true;
}

// --------------------------------------------------
// ARCHIVOS TEMPORALES
// --------------------------------------------------

function getTempPath(extension) {
    return path.join(
        os.tmpdir(),
        `aura_${Date.now()}_${Math.floor(
            Math.random() * 1000000
        )}.${extension}`
    );
}

function removeTempFiles(files) {
    for (const file of files) {
        try {
            if (file && fs.existsSync(file)) {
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

// --------------------------------------------------
// VALIDAR WEBP ANIMADO
// --------------------------------------------------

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

// --------------------------------------------------
// DESCARGAR MULTIMEDIA
// --------------------------------------------------

function getMediaDownloader(m) {
    return async function download() {
        // El mensaje citado ya tiene un descargador
        // construido con la clave correcta en index.js.
        if (
            m.quoted &&
            typeof m.quoted.download === 'function'
        ) {
            return await m.quoted.download();
        }

        // Para multimedia adjunta al mensaje actual.
        if (typeof m.download === 'function') {
            return await m.download();
        }

        throw new Error(
            'No existe un descargador multimedia disponible'
        );
    };
}

// --------------------------------------------------
// EJECUTAR FFMPEG CON TIEMPO LÍMITE
// --------------------------------------------------

function runFfmpeg(
    command,
    outputPath,
    label,
    timeoutMs = 180000
) {
    return new Promise((resolve, reject) => {
        let settled = false;

        const timer = setTimeout(() => {
            if (settled) {
                return;
            }

            settled = true;

            try {
                command.kill('SIGKILL');
            } catch (error) {}

            reject(
                new Error(
                    `FFmpeg superó el tiempo límite en ${label}`
                )
            );

        }, timeoutMs);

        function finish(callback, value) {
            if (settled) {
                return;
            }

            settled = true;
            clearTimeout(timer);
            callback(value);
        }

        command
            .on('end', () => {
                finish(resolve, true);
            })
            .on('error', error => {
                console.error(
                    `Error FFmpeg (${label}):`,
                    error.message
                );

                finish(reject, error);
            });

        try {
            command.save(outputPath);

        } catch (error) {
            finish(reject, error);
        }
    });
}

// --------------------------------------------------
// INSPECCIÓN REAL DE VIDEO Y AUDIO
// --------------------------------------------------

async function probeMedia(filePath) {
    const { stdout } = await execFileAsync(
        FFPROBE_PATH,
        [
            '-v', 'error',
            '-show_entries',
            'format=duration:stream=codec_type,codec_name,sample_rate,channels,duration',
            '-of', 'json',
            filePath
        ],
        {
            timeout: 20000,
            maxBuffer: 1024 * 1024
        }
    );

    const result = JSON.parse(stdout);

    return {
        format: result.format || {},
        streams: Array.isArray(result.streams)
            ? result.streams
            : []
    };
}

function getDuration(stream, format) {
    const streamDuration = Number(
        stream?.duration || 0
    );

    if (
        Number.isFinite(streamDuration) &&
        streamDuration > 0
    ) {
        return streamDuration;
    }

    const formatDuration = Number(
        format?.duration || 0
    );

    return (
        Number.isFinite(formatDuration) &&
        formatDuration > 0
    )
        ? formatDuration
        : 0;
}

// --------------------------------------------------
// COMPROBAR ENCODERS NECESARIOS
// --------------------------------------------------

async function checkSoundEncoders() {
    let encoders = {};

    try {
        encoders = await getAvailableEncoders();

        if (
            encoders.libwebp_anim &&
            encoders.libopus
        ) {
            return true;
        }

    } catch (error) {
        console.log(
            'No se pudieron comprobar los encoders:',
            error.message
        );
    }

    const fallbackPath =
        process.env.FFMPEG_PATH || 'ffmpeg';

    if (fallbackPath !== selectedFfmpegPath) {
        ffmpeg.setFfmpegPath(fallbackPath);
        selectedFfmpegPath = fallbackPath;
    }

    encoders = await getAvailableEncoders();

    if (!encoders.libwebp_anim) {
        throw new Error(
            'El FFmpeg disponible no tiene libwebp_anim'
        );
    }

    if (!encoders.libopus) {
        throw new Error(
            'El FFmpeg disponible no tiene libopus'
        );
    }

    return true;
}

// --------------------------------------------------
// CONVERTIR AUDIO A OGG/OPUS
// --------------------------------------------------

async function createOpusAudio(
    inputPath,
    outputPath,
    clipSeconds
) {
    const bitrates = [
        '32k',
        '24k',
        '16k',
        '12k'
    ];

    for (const bitrate of bitrates) {
        removeTempFiles([outputPath]);

        await runFfmpeg(
            ffmpeg(inputPath)
                .setStartTime(0)
                .setDuration(clipSeconds)
                .noVideo()
                .outputOptions([
                    '-y',
                    '-map 0:a:0',
                    '-vn',
                    '-map_metadata -1',
                    '-c:a libopus',
                    `-b:a ${bitrate}`,
                    '-vbr on',
                    '-ac 1',
                    '-ar 48000',
                    '-application audio',
                    '-f ogg'
                ]),
            outputPath,
                        'OGG/Opus',
            180000
        );

        if (!fs.existsSync(outputPath)) {
            throw new Error(
                'FFmpeg no generó el archivo de audio'
            );
        }

        const audioBuffer = fs.readFileSync(
            outputPath
        );

        if (
            audioBuffer.length < 1024 ||
            audioBuffer.indexOf(
                Buffer.from('OggS')
            ) !== 0 ||
            audioBuffer.indexOf(
                Buffer.from('OpusHead')
            ) < 0
        ) {
            throw new Error(
                'El archivo generado no es OGG/Opus válido'
            );
        }

        const audioInfo = await probeMedia(
            outputPath
        );

        const audioStream = audioInfo.streams.find(
            stream => stream.codec_type === 'audio'
        );

        if (
            !audioStream ||
            audioStream.codec_name !== 'opus' ||
            Number(audioStream.sample_rate) !== 48000 ||
            Number(audioStream.channels) !== 1
        ) {
            throw new Error(
                'El audio no cumple el formato Opus mono de 48 kHz'
            );
        }

        const actualDuration = getDuration(
            audioStream,
            audioInfo.format
        );

        if (actualDuration <= 0) {
            throw new Error(
                'No se pudo verificar la duración del audio'
            );
        }

        if (audioBuffer.length <= MAX_SOUND_MEDIA_BYTES) {
            return {
                buffer: audioBuffer,
                duration: actualDuration,
                seconds: Math.max(
                    1,
                    Math.min(
                        MAX_SOUND_STICKER_SECONDS,
                        Math.ceil(actualDuration)
                    )
                )
            };
        }
    }

    throw new Error(
        'El audio supera el límite de tamaño permitido'
    );
}
// --------------------------------------------------
// GENERAR WEBP ANIMADO CON LÍMITE DE TAMAÑO
// --------------------------------------------------

async function createAnimatedWebp(
    inputPath,
    outputPath,
    clipSeconds,
    audioBuffer
) {
    const profiles = [
        { fps: 8, scale: 512, quality: 35 },
        { fps: 7, scale: 512, quality: 28 },
        { fps: 6, scale: 512, quality: 23 },
        { fps: 5, scale: 448, quality: 20 },
        { fps: 4, scale: 384, quality: 18 },
        { fps: 3, scale: 320, quality: 16 }
    ];

    let lastSize = 0;

    for (const profile of profiles) {
        removeTempFiles([outputPath]);

        const filters = [
            `fps=${profile.fps}`,
            `scale=${profile.scale}:${profile.scale}:force_original_aspect_ratio=decrease`,
            'pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
            'setsar=1'
        ];

        await runFfmpeg(
            ffmpeg(inputPath)
                .setStartTime(0)
                .setDuration(clipSeconds)
                .videoFilters(filters)
                .videoCodec('libwebp_anim')
                .outputOptions([
                    '-y',
                    '-map 0:v:0',
                    '-an',
                    '-lossless 0',
                    `-quality ${profile.quality}`,
                    '-compression_level 6',
                    '-preset picture',
                    // Reproducir una sola vez para que la
                    // animación no continúe tras terminar el audio.
                    '-loop 1',
                    '-vsync 0',
                    '-f webp'
                ]),
            outputPath,
                        'WebP animado',
            300000
        );

        if (!fs.existsSync(outputPath)) {
            throw new Error(
                'FFmpeg no generó el WebP animado'
            );
        }

        const rawWebp = fs.readFileSync(
            outputPath
        );

        // Vincular el audio mediante los metadatos EXIF.
        const webpBuffer = addSoundStickerMetadata(
            rawWebp,
            audioBuffer
        );

        lastSize = webpBuffer.length;

        const animation = inspectAnimatedWebp(
            webpBuffer
        );

        if (!animation.valid) {
            throw new Error(
                'El WebP generado no contiene suficientes fotogramas'
            );
        }

        if (
            webpBuffer.length <= MAX_SOUND_MEDIA_BYTES
        ) {
            return {
                buffer: webpBuffer,
                frames: animation.frames,
                size: webpBuffer.length,
                profile
            };
        }

        console.log(
            `WebP de ${lastSize} bytes. Probando un perfil más ligero.`
        );
    }

    throw new Error(
        `No se pudo reducir el WebP por debajo de ${MAX_SOUND_MEDIA_BYTES} bytes. Tamaño final: ${lastSize}.`
    );
}

// --------------------------------------------------
// IDENTIFICAR MULTIMEDIA DEL MENSAJE
// --------------------------------------------------

function getMessageVideo(m) {
    if (m.message?.videoMessage) {
        return m.message.videoMessage;
    }

    if (m.quoted?.message?.videoMessage) {
        return m.quoted.message.videoMessage;
    }

    return null;
}

function validateInputBuffer(buffer) {
    if (
        !Buffer.isBuffer(buffer) ||
        buffer.length === 0
    ) {
        throw new Error(
            'El archivo multimedia está vacío'
        );
    }

    if (buffer.length > MAX_INPUT_BYTES) {
        throw new Error(
            'El video supera el límite de procesamiento del bot'
        );
    }

    return buffer;
}

// --------------------------------------------------
// COMANDOS DE STICKERS
// --------------------------------------------------

const handler = async (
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

    const downloadMedia = getMediaDownloader(m);

    // ----------------------------------------------
    // STICKER NORMAL: .s
    // ----------------------------------------------

    if (command === 's') {
        if (!isImage && !isVideo) {
            return m.reply(
                `Responde a una foto o video con ${usedPrefix}s`
            );
        }

        try {
            const buffer = validateInputBuffer(
                await downloadMedia()
            );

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

    // ----------------------------------------------
    // STICKER ANIMADO CON AUDIO: .s+a
    // ----------------------------------------------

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
            // Confirmar que el FFmpeg elegido puede
            // codificar WebP animado y Opus.
            await checkSoundEncoders();

            const inputBuffer = validateInputBuffer(
                await downloadMedia()
            );

            fs.writeFileSync(
                tmpInput,
                inputBuffer
            );

            // Inspeccionar la duración y las pistas reales.
            const sourceInfo = await probeMedia(
                tmpInput
            );

            const videoStream = sourceInfo.streams.find(
                stream => stream.codec_type === 'video'
            );

            const audioStream = sourceInfo.streams.find(
                stream => stream.codec_type === 'audio'
            );

            if (!videoStream) {
                throw new Error(
                    'El archivo no contiene una pista de video'
                );
            }

            if (!audioStream) {
                return m.reply(
                    'Ese video no contiene una pista de audio. No se puede crear un sticker con sonido.'
                );
            }

            const videoDuration = getDuration(
                videoStream,
                sourceInfo.format
            );

            const audioDuration = getDuration(
                audioStream,
                sourceInfo.format
            );

            const validDurations = [
                videoDuration,
                audioDuration
            ].filter(
                duration =>
                    Number.isFinite(duration) &&
                    duration > 0
            );

            if (validDurations.length === 0) {
                throw new Error(
                    'No se pudo determinar la duración real del video'
                );
            }

            // El límite se calcula con las pistas reales,
            // no solamente con los metadatos de WhatsApp.
            const sourceDuration = Math.min(
                ...validDurations
            );

            const clipSeconds = Math.min(
                sourceDuration,
                MAX_SOUND_STICKER_SECONDS
            );

            if (clipSeconds < 0.25) {
                throw new Error(
                    'El video es demasiado corto para crear el sticker'
                );
            }

            console.log(
                `Procesando sticker con audio: ${clipSeconds.toFixed(2)} segundos`
            );

            // 1. Crear audio OGG/Opus y validar su formato.
            const audioResult = await createOpusAudio(
                tmpInput,
                tmpOgg,
                clipSeconds
            );

            // 2. Ajustar la duración visual al audio real.
            const finalDuration = Math.min(
                clipSeconds,
                audioResult.duration
            );

            // 3. Generar WebP y reducir su peso si hace falta.
            const webpResult = await createAnimatedWebp(
                tmpInput,
                tmpWebp,
                finalDuration,
                audioResult.buffer
            );

            // 4. Enviar el sticker mediante el protocolo
            // de audioStickerMessage.
            await sendSoundSticker(
                conn,
                m.chat,
                {
                    sticker: webpResult.buffer,
                    audio: audioResult.buffer,
                    seconds: audioResult.seconds
                },
                {
                    quoted: m
                }
            );

            console.log(
                `Sticker con audio enviado. Duración: ${audioResult.seconds}s. WebP: ${webpResult.size} bytes. Audio: ${audioResult.buffer.length} bytes. Fotogramas: ${webpResult.frames}.`
            );

        } catch (error) {
            console.error(
                'Error en .s+a:',
                error
            );

            return m.reply(
                'No se pudo crear el sticker con audio. Comprueba que el video tenga sonido y que no supere los límites de procesamiento.'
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
        // ----------------------------------------------
    // CONVERTIR STICKER A IMAGEN: .toimg
    // ----------------------------------------------

    if (command === 'toimg') {
        if (!isSticker) {
            return m.reply(
                'Responde a un sticker con .toimg'
            );
        }

        try {
            const buffer = validateInputBuffer(
                await downloadMedia()
            );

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

    // ----------------------------------------------
    // CONVERTIR STICKER A VIDEO: .tomp4
    // ----------------------------------------------

    if (command === 'tomp4') {
        if (!isSticker) {
            return m.reply(
                'Responde a un sticker animado con .tomp4'
            );
        }

        const tmpInput = getTempPath('webp');
        const tmpOutput = getTempPath('mp4');

        try {
            const buffer = validateInputBuffer(
                await downloadMedia()
            );

            fs.writeFileSync(
                tmpInput,
                buffer
            );

            await runFfmpeg(
                ffmpeg(tmpInput)
                    .videoCodec('libx264')
                    .outputOptions([
                        '-y',
                        '-movflags +faststart',
                        '-pix_fmt yuv420p'
                    ])
                    .toFormat('mp4'),
                tmpOutput,
                'MP4',
                60000
            );

            if (!fs.existsSync(tmpOutput)) {
                throw new Error(
                    'FFmpeg no generó el archivo MP4'
                );
            }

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

    // ----------------------------------------------
    // RECORTAR VIDEO: .recortar
    // ----------------------------------------------

    if (command === 'recortar') {
        if (!isVideo) {
            return m.reply(
                'Responde a un video con .recortar'
            );
        }

        const tmpInput = getTempPath('mp4');
        const tmpOutput = getTempPath('mp4');

        try {
            const buffer = validateInputBuffer(
                await downloadMedia()
            );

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
                        '-y',
                        '-movflags +faststart'
                    ])
                    .toFormat('mp4'),
                tmpOutput,
                'recorte',
                60000
            );

            if (!fs.existsSync(tmpOutput)) {
                throw new Error(
                    'FFmpeg no generó el video recortado'
                );
            }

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

// --------------------------------------------------
// COMANDOS
// --------------------------------------------------

handler.command = /^(s|s\+a|toimg|tomp4|recortar)$/i;

handler.tags = ['stickers'];

module.exports = handler;
