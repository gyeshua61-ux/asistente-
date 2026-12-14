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
const STICKER_AUDIO_FIELD = 26;
const STICKER_PREMIUM_FIELD = 24;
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
            continue;
        }

        if (wire === 5) {
            state.pos += 4;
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

function buildSoundStickerWrapper(proto, sticker, audio) {
    const stickerBytes = Buffer.concat([
        proto.Message.StickerMessage
            .encode(sticker)
            .finish(),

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

function installSoundStickerDecoder(proto, logger) {
    if (decoderInstalled) {
        return;
    }

    const Message = proto.Message;
    const originalDecode = Message.decode;

    Message.decode = function decode(reader, length) {
        let raw;

        if (reader instanceof Uint8Array) {
            raw = reader;

        } else if (reader?.buf) {
            const end = length === undefined
                ? reader.len
                : reader.pos + length;

            raw = reader.buf.subarray(
                reader.pos,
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
    if (!proto?.Message?.decode || !proto?.Message?.encode) {
        throw new Error(
            'No se encontró el protocolo protobuf de Baileys'
        );
    }

    installSoundStickerEncoder(proto);
    installSoundStickerDecoder(proto, logger);
}

async function createStreamingSidecar(
    audio,
    mediaKey,
    fileEncSha256,
    getMediaKeys
) {
    const keys = await getMediaKeys(
        Buffer.from(mediaKey),
        'audio'
    );

    const {
        iv,
        cipherKey,
        macKey
    } = keys;

    if (!iv || !cipherKey || !macKey) {
        throw new Error(
            'No se pudieron derivar las claves del audio'
        );
    }

    const cipher = createCipheriv(
        'aes-256-cbc',
        cipherKey,
        iv
    );

    const encrypted = Buffer.concat([
        cipher.update(audio),
        cipher.final()
    ]);

    const mac = createHmac('sha256', macKey)
        .update(iv)
        .update(encrypted)
        .digest()
        .subarray(0, 10);

    const calculatedHash = createHash('sha256')
        .update(encrypted)
        .update(mac)
        .digest();

    const expectedHash = Buffer.from(fileEncSha256);

    if (
        calculatedHash.length !== expectedHash.length ||
        !timingSafeEqual(calculatedHash, expectedHash)
    ) {
        throw new Error(
            'La comprobación criptográfica del audio no coincide'
        );
    }

    const chunks = [];

    for (
        let start = 0;
        start < encrypted.length;
        start += SIDECAR_CHUNK_SIZE
    ) {
        const previous = start === 0
            ? iv
            : encrypted.subarray(start - 16, start);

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

    if (!sock.user?.id) {
        throw new Error(
            'WhatsApp todavía no está autenticado'
        );
    }

    if (
        !Buffer.isBuffer(sticker) ||
        !Buffer.isBuffer(audio)
    ) {
        throw new Error(
            'El sticker y el audio deben ser buffers válidos'
        );
    }

    if (typeof getMediaKeys !== 'function') {
        throw new Error(
            'Esta versión de Baileys no exporta getMediaKeys'
        );
    }

    const upload = sock.waUploadToServer;

    if (typeof upload !== 'function') {
        throw new Error(
            'Baileys no tiene disponible el servicio de subida'
        );
    }

    const uploadOptions = {
        upload,
        mediaUploadTimeoutMs: 60000
    };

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
                mimetype: 'audio/ogg; codecs=opus'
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

    audioMessage.streamingSidecar =
        await createStreamingSidecar(
            audio,
            audioMessage.mediaKey,
            audioMessage.fileEncSha256,
            getMediaKeys
        );

    audioMessage.seconds = Math.max(
        1,
        Math.min(30, Math.ceil(seconds || 1))
    );

    const generated = generateWAMessageFromContent(
        jid,
        visual,
        {
            userJid: sock.user.id,
            quoted: options.quoted
        }
    );

    const message = generated.message;

    if (!message?.stickerMessage || !generated.key?.id) {
        throw new Error(
            'No se pudo construir el mensaje del sticker'
        );
    }

    const stickerMessage = message.stickerMessage;

    stickerMessage.audioMessage = audioMessage;
    stickerMessage.isAnimated = true;
    stickerMessage.stickerSentTs = Date.now();
    stickerMessage.isAvatar = false;
    stickerMessage.isAiSticker = false;
    stickerMessage.isLottie = false;
    stickerMessage.premium = 0;

    message[SOUND_STICKER_BYTES] =
        buildSoundStickerWrapper(
            proto,
            stickerMessage,
            audioMessage
        );

    installSoundStickerEncoder(proto);

    await sock.relayMessage(
        jid,
        message,
        {
            messageId: generated.key.id
        }
    );

    return generated;
}

module.exports = {
    installSoundStickerSupport,
    sendSoundSticker
};

