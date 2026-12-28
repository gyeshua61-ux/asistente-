'use strict';

const {
    createCipheriv,
    createHash,
    createHmac,
    timingSafeEqual
} = require('crypto');

const SOUND_STICKER_FIELD = 134;
const FUTURE_PROOF_MESSAGE_FIELD = 1;
const STICKER_FIELD = 26;
const STICKER_PREMIUM_FIELD = 24;
const STICKER_EMOJIS_FIELD = 25;
const STICKER_AUDIO_FIELD = 26;

const MAX_SOUND_STICKER_SECONDS = 59;
const SIDECAR_CHUNK_SIZE = 64 * 1024;

const SOUND_STICKER_BYTES = Symbol.for(
    'aura.soundSticker.wrapper'
);

let baileysPromise;
let encoderInstalled = false;
let decoderInstalled = false;

function loadBaileys() {
    if (!baileysPromise) {
        baileysPromise = import('@whiskeysockets/baileys');
    }

    return baileysPromise;
}

// --------------------------------------------------
// CODIFICACIÓN PROTOBUF
// --------------------------------------------------

function encodeVarint(value) {
    const bytes = [];

    do {
        let byte = value % 128;
        value = Math.floor(value / 128);

        if (value > 0) {
            byte |= 0x80;
        }

        bytes.push(byte);
    } while (value > 0);

    return Buffer.from(bytes);
}

function encodeLengthField(field, payload) {
    const data = Buffer.from(payload);

    return Buffer.concat([
        encodeVarint(field * 8 + 2),
        encodeVarint(data.length),
        data
    ]);
}

function encodeVarintField(field, value) {
    return Buffer.concat([
        encodeVarint(field * 8),
        encodeVarint(value)
    ]);
}

function readVarint(buffer, state) {
    let value = 0;
    let multiplier = 1;

    for (let i = 0; i < 10; i++) {
        if (state.pos >= buffer.length) {
            throw new Error('Protobuf truncado');
        }

        const byte = buffer[state.pos++];

        value += (byte & 0x7f) * multiplier;

        if ((byte & 0x80) === 0) {
            return value;
        }

        multiplier *= 128;
    }

    throw new Error('Varint demasiado largo');
}

function findLengthField(buffer, wantedField) {
    const state = { pos: 0 };

    while (state.pos < buffer.length) {
        const tag = readVarint(buffer, state);
        const field = Math.floor(tag / 8);
        const wire = tag & 7;

        if (wire === 0) {
            readVarint(buffer, state);
            continue;
        }

        if (wire === 1) {
            state.pos += 8;

            if (state.pos > buffer.length) {
                throw new Error('Campo protobuf incompleto');
            }

            continue;
        }

        if (wire === 5) {
            state.pos += 4;

            if (state.pos > buffer.length) {
                throw new Error('Campo protobuf incompleto');
            }

            continue;
        }

        if (wire !== 2) {
            throw new Error('Tipo protobuf no compatible');
        }

        const length = readVarint(buffer, state);
        const end = state.pos + length;

        if (end > buffer.length) {
            throw new Error('Campo protobuf incompleto');
        }

        const value = buffer.subarray(state.pos, end);

        if (field === wantedField) {
            return value;
        }

        state.pos = end;
    }

    return null;
}

// --------------------------------------------------
// ENVOLTURA DEL STICKER CON AUDIO
// --------------------------------------------------

function buildSoundStickerWrapper(proto, sticker, audio) {
    const stickerBytes = Buffer.concat([
        proto.Message.StickerMessage
            .encode(sticker)
            .finish(),

        // Campo 24: premium = 0.
        encodeVarintField(
            STICKER_PREMIUM_FIELD,
            0
        ),

        // Campo 25: emoji asociado.
        encodeLengthField(
            STICKER_EMOJIS_FIELD,
            Buffer.from('🔊', 'utf8')
        ),

        // Campo 26: AudioMessage.
        encodeLengthField(
            STICKER_AUDIO_FIELD,
            proto.Message.AudioMessage
                .encode(audio)
                .finish()
        )
    ]);

    const innerMessage = encodeLengthField(
        STICKER_FIELD,
        stickerBytes
    );

    return encodeLengthField(
        FUTURE_PROOF_MESSAGE_FIELD,
        innerMessage
    );
}

function installSoundStickerEncoder(proto) {
    if (encoderInstalled) {
        return;
    }

    const Message = proto.Message;
    const originalEncode = Message.encode;

    Message.encode = function encode(message, writer) {
        const wrapper = message?.[SOUND_STICKER_BYTES];

        if (!wrapper) {
            return originalEncode.call(
                Message,
                message,
                writer
            );
        }

        const {
            stickerMessage,
            ...remainingMessage
        } = message;

        // El objeto conserva stickerMessage para que Baileys
        // identifique el mensaje como un sticker al enviarlo.
        const output = originalEncode.call(
            Message,
            remainingMessage,
            writer
        );

        output
            .uint32(SOUND_STICKER_FIELD * 8 + 2)
            .bytes(wrapper);

        return output;
    };

    encoderInstalled = true;
}

// --------------------------------------------------
// DECODIFICACIÓN DE STICKERS RECIBIDOS
// --------------------------------------------------

function installSoundStickerDecoder(proto, logger) {
    if (decoderInstalled) {
        return;
    }

    const Message = proto.Message;
    const originalDecode = Message.decode;

    Message.decode = function decode(reader, length) {
        let raw = null;

        if (reader instanceof Uint8Array) {
            raw = reader;

        } else if (reader?.buf) {
            const start = reader.pos || 0;

            const end = length === undefined
                ? reader.len
                : start + length;

            raw = reader.buf.subarray(
                start,
                end
            );
        }

        const message = originalDecode.call(
            Message,
            reader,
            length
        );

        if (!raw || message.stickerMessage) {
            return message;
        }

        try {
            const wrapper = findLengthField(
                raw,
                SOUND_STICKER_FIELD
            );

            if (!wrapper) {
                return message;
            }

            const innerBytes = findLengthField(
                wrapper,
                FUTURE_PROOF_MESSAGE_FIELD
            );

            if (!innerBytes) {
                return message;
            }

            const stickerBytes = findLengthField(
                innerBytes,
                STICKER_FIELD
            );

            if (!stickerBytes) {
                return message;
            }

            const audioBytes = findLengthField(
                stickerBytes,
                STICKER_AUDIO_FIELD
            );

            const sticker = proto.Message.StickerMessage
                .decode(stickerBytes);

            if (audioBytes) {
                sticker.audioMessage =
                    proto.Message.AudioMessage.decode(
                        audioBytes
                    );
            }

            sticker.premium = 0;
            sticker.emojis = '🔊';

            message.stickerMessage = sticker;

        } catch (error) {
            logger?.warn?.(
                '[soundSticker] Error leyendo sticker: ' +
                error.message
            );
        }

        return message;
    };

    decoderInstalled = true;
}

function installSoundStickerSupport(proto, logger) {
    if (
        !proto?.Message?.decode ||
        !proto?.Message?.encode ||
        !proto?.Message?.StickerMessage ||
        !proto?.Message?.AudioMessage
    ) {
        throw new Error(
            'No se encontró el protocolo protobuf necesario de Baileys'
        );
    }

    installSoundStickerEncoder(proto);
    installSoundStickerDecoder(proto, logger);
}

// --------------------------------------------------
// METADATOS WEBP PARA STICKERS CON AUDIO
// --------------------------------------------------

function makeWebpChunk(fourcc, data) {
    if (
        typeof fourcc !== 'string' ||
        fourcc.length !== 4
    ) {
        throw new Error('Nombre de bloque WebP inválido');
    }

    const payload = Buffer.isBuffer(data)
        ? data
        : Buffer.from(data);

    const padding = payload.length & 1;

    const output = Buffer.alloc(
        8 + payload.length + padding
    );

    output.write(fourcc, 0, 4, 'ascii');
    output.writeUInt32LE(payload.length, 4);
    payload.copy(output, 8);

    return output;
}

function readWebpChunks(webpBuffer) {
    const buffer = Buffer.from(webpBuffer);

    if (
        buffer.length < 12 ||
        buffer.toString('ascii', 0, 4) !== 'RIFF' ||
        buffer.toString('ascii', 8, 12) !== 'WEBP'
    ) {
        throw new Error('Contenedor WebP inválido');
    }

    const chunks = [];
    let offset = 12;

    while (offset + 8 <= buffer.length) {
        const fourcc = buffer.toString(
            'ascii',
            offset,
            offset + 4
        );

        const size = buffer.readUInt32LE(
            offset + 4
        );

        const end = offset + 8 + size;

        if (end > buffer.length) {
            throw new Error(
                `Bloque WebP incompleto: ${fourcc}`
            );
        }

        chunks.push({
            fourcc,
            data: buffer.subarray(
                offset + 8,
                end
            )
        });

        offset = end + (size & 1);
    }

    if (offset !== buffer.length) {
        throw new Error('Estructura WebP incompleta');
    }

    return chunks;
}

function writeUInt24LE(buffer, offset, value) {
    buffer[offset] = value & 0xff;
    buffer[offset + 1] = (value >> 8) & 0xff;
    buffer[offset + 2] = (value >> 16) & 0xff;
}

function readUInt24LE(buffer, offset) {
    return (
        buffer[offset] |
        (buffer[offset + 1] << 8) |
        (buffer[offset + 2] << 16)
    );
}
function buildWhatsAppExif(audioBuffer) {
    const packHash = createHash('sha256')
        .update('aura-sound-stickers')
        .digest('hex')
        .slice(0, 32);

    const packId = [
        packHash.slice(0, 8),
        packHash.slice(8, 12),
        packHash.slice(12, 16),
        packHash.slice(16, 20),
        packHash.slice(20, 32)
    ].join('-');

    const metadata = {
        'sticker-pack-id': packId,
        'sticker-pack-name': 'Aura',
        'sticker-pack-publisher': 'Bot',
        emojis: ['🔊'],
        'sound-sha256': createHash('sha256')
            .update(audioBuffer)
            .digest('base64')
    };

    const jsonBytes = Buffer.from(
        JSON.stringify(metadata),
        'utf8'
    );

    // TIFF big-endian con tag 0x5741 (WA).
    const header = Buffer.alloc(26);

    header[0] = 0x4d;
    header[1] = 0x4d;
    header[2] = 0x00;
    header[3] = 0x2a;

    header.writeUInt32BE(8, 4);
    header.writeUInt16BE(1, 8);
    header.writeUInt16BE(0x5741, 10);
    header.writeUInt16BE(7, 12);
    header.writeUInt32BE(jsonBytes.length, 14);
    header.writeUInt32BE(26, 18);
    header.writeUInt32BE(0, 22);

    return Buffer.concat([
        header,
        jsonBytes
    ]);
}

function inferImageDimensionsFromChunks(chunks) {
    const vp8x = chunks.find(
        chunk => chunk.fourcc === 'VP8X'
    );

    if (vp8x && vp8x.data.length >= 10) {
        return {
            width: readUInt24LE(vp8x.data, 4) + 1,
            height: readUInt24LE(vp8x.data, 7) + 1
        };
    }

    const vp8l = chunks.find(
        chunk => chunk.fourcc === 'VP8L'
    );

    if (
        vp8l &&
        vp8l.data.length >= 5 &&
        vp8l.data[0] === 0x2f
    ) {
        const bits = vp8l.data.readUInt32LE(1);

        return {
            width: (bits & 0x3fff) + 1,
            height: ((bits >> 14) & 0x3fff) + 1
        };
    }

    const vp8 = chunks.find(
        chunk => chunk.fourcc === 'VP8 '
    );

    if (
        vp8 &&
        vp8.data.length >= 10 &&
        vp8.data[3] === 0x9d &&
        vp8.data[4] === 0x01 &&
        vp8.data[5] === 0x2a
    ) {
        return {
            width: vp8.data.readUInt16LE(6) & 0x3fff,
            height: vp8.data.readUInt16LE(8) & 0x3fff
        };
    }

    throw new Error(
        'No se pudieron identificar las dimensiones del WebP'
    );
}

function injectWhatsAppExif(webpBuffer, audioBuffer) {
    const chunks = readWebpChunks(webpBuffer);

    const hasAnimation =
        chunks.some(chunk => chunk.fourcc === 'ANIM') &&
        chunks.some(chunk => chunk.fourcc === 'ANMF');

    if (!hasAnimation) {
        throw new Error(
            'El WebP no contiene una animación válida'
        );
    }

    const exifBytes = buildWhatsAppExif(
        audioBuffer
    );

    const {
        width,
        height
    } = inferImageDimensionsFromChunks(chunks);

    const vp8xChunk = chunks.find(
        chunk => chunk.fourcc === 'VP8X'
    );

    const vp8lChunk = chunks.find(
        chunk => chunk.fourcc === 'VP8L'
    );

    const hasAlpha = Boolean(
        (vp8xChunk && (vp8xChunk.data[0] & 0x10)) ||
        chunks.some(chunk => chunk.fourcc === 'ALPH') ||
        (
            vp8lChunk &&
            vp8lChunk.data.length >= 5 &&
            Boolean(
                (vp8lChunk.data.readUInt32LE(1) >>> 28) & 1
            )
        )
    );

    // Conservar XMP si el archivo ya lo incluye.
    const xmpChunks = chunks.filter(
        chunk => chunk.fourcc === 'XMP '
    );

    // No duplicar los bloques VP8X, EXIF o XMP.
    const remainingChunks = chunks.filter(
        chunk =>
            chunk.fourcc !== 'VP8X' &&
            chunk.fourcc !== 'EXIF' &&
            chunk.fourcc !== 'XMP '
    );

    const vp8x = Buffer.alloc(10);
    const oldFlags = vp8xChunk
        ? vp8xChunk.data[0]
        : 0;

    // Activar animación y metadatos EXIF.
    vp8x[0] =
        oldFlags |
        0x02 |
        0x08 |
        (hasAlpha ? 0x10 : 0);

    writeUInt24LE(vp8x, 4, width - 1);
    writeUInt24LE(vp8x, 7, height - 1);

    const outputChunks = [
        makeWebpChunk('VP8X', vp8x),

        ...remainingChunks.map(chunk =>
            makeWebpChunk(
                chunk.fourcc,
                chunk.data
            )
        ),

        makeWebpChunk('EXIF', exifBytes),

        ...xmpChunks.map(chunk =>
            makeWebpChunk(
                chunk.fourcc,
                chunk.data
            )
        )
    ];

    const body = Buffer.concat(outputChunks);

    const riff = Buffer.alloc(12);

    riff.write('RIFF', 0, 4, 'ascii');
    riff.writeUInt32LE(4 + body.length, 4);
    riff.write('WEBP', 8, 4, 'ascii');

    return Buffer.concat([
        riff,
        body
    ]);
}

// FUNCIÓN PÚBLICA PARA AÑADIR LOS METADATOS.
function addSoundStickerMetadata(webpBuffer, audioBuffer) {
    if (
        !Buffer.isBuffer(webpBuffer) ||
        !Buffer.isBuffer(audioBuffer) ||
        !audioBuffer.length
    ) {
        throw new Error(
            'No se recibieron buffers válidos para los metadatos'
        );
    }

    return injectWhatsAppExif(
        webpBuffer,
        audioBuffer
    );
}

// --------------------------------------------------
// STREAMING SIDECAR DEL AUDIO
// --------------------------------------------------

async function createStreamingSidecar(
    audio,
    mediaKey,
    fileEncSha256,
    getMediaKeys
) {
    if (typeof getMediaKeys !== 'function') {
        throw new Error(
            'Baileys no expone la función de derivación de claves multimedia'
        );
    }

    const mediaKeyBuffer = Buffer.from(mediaKey);
    if (mediaKeyBuffer.length !== 32) {
        throw new Error(
            'La clave multimedia del audio no tiene 32 bytes'
        );
    }

    const keys = await getMediaKeys(
        mediaKeyBuffer,
        'audio'
    );

    if (!keys || typeof keys !== 'object') {
        throw new Error(
            'Baileys no devolvió el conjunto de claves del audio'
        );
    }

    // Baileys puede entregar Uint8Array en lugar de Buffer.
    // Normalizar antes de validar y usar las claves criptográficas.
    const normalizeKey = (value, name) => {
        if (
            !Buffer.isBuffer(value) &&
            !(value instanceof Uint8Array)
        ) {
            throw new Error(
                `Baileys devolvió una clave de audio inválida: ${name}`
            );
        }

        return Buffer.from(value);
    };

    const iv = normalizeKey(keys.iv, 'iv');
    const cipherKey = normalizeKey(keys.cipherKey, 'cipherKey');
    const macKey = normalizeKey(keys.macKey, 'macKey');

    if (
        iv.length !== 16 ||
        cipherKey.length !== 32 ||
        macKey.length !== 32
    ) {
        throw new Error(
            'Baileys devolvió claves de audio con longitudes inválidas ' +
            `(iv=${iv.length}, cipherKey=${cipherKey.length}, macKey=${macKey.length})`
        );
    }

    const audioBuffer = Buffer.isBuffer(audio)
        ? audio
        : Buffer.from(audio);

    const expectedHash = Buffer.from(fileEncSha256);

    if (!audioBuffer.length || expectedHash.length !== 32) {
        throw new Error(
            'El audio o su hash cifrado no tienen un formato válido'
        );
    }

    const cipher = createCipheriv(
        'aes-256-cbc',
        cipherKey,
        iv
    );

    const encrypted = Buffer.concat([
        cipher.update(audioBuffer),
        cipher.final()
    ]);

    // MAC del archivo cifrado.
    const mac = createHmac(
        'sha256',
        macKey
    )
        .update(iv)
        .update(encrypted)
        .digest()
        .subarray(0, 10);

    // Verificar que la cifrada coincide con la subida por Baileys.
    const calculatedHash = createHash('sha256')
        .update(encrypted)
        .update(mac)
        .digest();

    if (
        calculatedHash.length !== expectedHash.length ||
        !timingSafeEqual(
            calculatedHash,
            expectedHash
        )
    ) {
        throw new Error(
            'La comprobación criptográfica del audio no coincide'
        );
    }

    // HMAC de cada bloque de 64 KiB.
    const chunks = [];

    for (
        let start = 0;
        start < encrypted.length;
        start += SIDECAR_CHUNK_SIZE
    ) {
        const previous = start === 0
            ? iv
            : encrypted.subarray(
                start - 16,
                start
            );
                const chunk = encrypted.subarray(
            start,
            start + SIDECAR_CHUNK_SIZE
        );

        const signature = createHmac(
            'sha256',
            macKey
        )
            .update(previous)
            .update(chunk)
            .digest()
            .subarray(0, 10);

        chunks.push(signature);
    }

    return Buffer.concat(chunks);
}

// --------------------------------------------------
// ENVÍO DEL STICKER CON AUDIO
// --------------------------------------------------

async function sendSoundSticker(
    sock,
    jid,
    {
        sticker,
        audio,
        seconds
    },
    options = {}
) {
    const baileys = await loadBaileys();

    const {
        getMediaKeys,
        prepareWAMessageMedia,
        generateWAMessageFromContent,
        proto
    } = baileys;

    if (!sock?.user?.id) {
        throw new Error(
            'WhatsApp todavía no está autenticado'
        );
    }

    if (
        typeof jid !== 'string' ||
        !jid.trim()
    ) {
        throw new Error(
            'El destinatario del sticker no es válido'
        );
    }

    if (
        !Buffer.isBuffer(sticker) ||
        !Buffer.isBuffer(audio) ||
        !sticker.length ||
        !audio.length
    ) {
        throw new Error(
            'El sticker y el audio deben ser buffers válidos'
        );
    }

    const requestedSeconds = Number(seconds);

    if (
        !Number.isFinite(requestedSeconds) ||
        requestedSeconds <= 0
    ) {
        throw new Error(
            'La duración del audio no es válida'
        );
    }

    if (requestedSeconds > MAX_SOUND_STICKER_SECONDS) {
        throw new Error(
            `El audio no puede superar ${MAX_SOUND_STICKER_SECONDS} segundos`
        );
    }

    if (
        typeof getMediaKeys !== 'function' ||
        typeof prepareWAMessageMedia !== 'function' ||
        typeof generateWAMessageFromContent !== 'function'
    ) {
        throw new Error(
            'La versión instalada de Baileys no ofrece las funciones necesarias'
        );
    }

    if (
        !proto?.Message?.encode ||
        !proto?.Message?.StickerMessage ||
        !proto?.Message?.AudioMessage
    ) {
        throw new Error(
            'No está disponible el protocolo protobuf de Baileys'
        );
    }

    if (typeof sock.waUploadToServer !== 'function') {
        throw new Error(
            'Baileys no tiene disponible el servicio de subida'
        );
    }

    if (typeof sock.relayMessage !== 'function') {
        throw new Error(
            'Baileys no tiene disponible el envío de mensajes'
        );
    }

    installSoundStickerEncoder(proto);

        const uploadOptions = {
        upload: sock.waUploadToServer,
        mediaUploadTimeoutMs: 180000
    };
    // Subir las dos partes por separado.
    const [
        visual,
        sound
    ] = await Promise.all([
        prepareWAMessageMedia(
            {
                sticker,
                isAnimated: true,
                width: 512,
                height: 512
            },
            uploadOptions
        ),

        prepareWAMessageMedia(
            {
                audio,
                mimetype: 'audio/ogg; codecs=opus',
                ptt: false
            },
            uploadOptions
        )
    ]);

    if (!visual?.stickerMessage) {
        throw new Error(
            'No se pudo preparar la imagen WebP'
        );
    }

    const audioMessage = sound?.audioMessage;

    if (
        !audioMessage?.mediaKey ||
        !audioMessage?.fileEncSha256
    ) {
        throw new Error(
            'Baileys no devolvió las claves del audio'
        );
    }

    // Generar el streamingSidecar usando las mismas
    // claves del audio que Baileys subió.
    audioMessage.streamingSidecar =
        await createStreamingSidecar(
            audio,
            audioMessage.mediaKey,
            audioMessage.fileEncSha256,
            getMediaKeys
        );

    audioMessage.mimetype =
        'audio/ogg; codecs=opus';

    audioMessage.ptt = false;

    audioMessage.seconds = Math.max(
        1,
        Math.min(
            MAX_SOUND_STICKER_SECONDS,
            Math.ceil(requestedSeconds)
        )
    );

    const generated = generateWAMessageFromContent(
        jid,
        visual,
        {
            userJid: sock.user.id,
            quoted: options.quoted
        }
    );

    const message = generated?.message;

    if (
        !message?.stickerMessage ||
        !generated?.key?.id
    ) {
        throw new Error(
            'No se pudo construir el mensaje del sticker'
        );
    }

    const stickerMessage = message.stickerMessage;

    // Propiedades que Baileys mantiene en el objeto.
    stickerMessage.audioMessage = audioMessage;
    stickerMessage.isAnimated = true;
    stickerMessage.stickerSentTs = Date.now();
    stickerMessage.isAvatar = false;
    stickerMessage.isAiSticker = false;
    stickerMessage.isLottie = false;
    stickerMessage.premium = 0;
    stickerMessage.emojis = '🔊';

    // Los campos 134 → 1 → 26 → 26 se agregan
    // únicamente al codificar este mensaje.
    message[SOUND_STICKER_BYTES] =
        buildSoundStickerWrapper(
            proto,
            stickerMessage,
            audioMessage
        );

    await sock.relayMessage(
        jid,
        message,
        {
            messageId: generated.key.id
        }
    );

    return generated;
}

// --------------------------------------------------
// EXPORTACIONES
// --------------------------------------------------

module.exports = {
    installSoundStickerSupport,
    sendSoundSticker,
    addSoundStickerMetadata
};
