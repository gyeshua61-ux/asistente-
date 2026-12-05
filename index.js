
// index.js
const pino = require("pino");
const fs = require("fs");
const path = require("path");

// ESCUDO GLOBAL
process.on('unhandledRejection', (reason, promise) => {
    if (reason?.message?.includes('MAC incorrecta') || reason?.message?.includes('Bad MAC') || reason?.message?.includes('No se pudo descifrar')) return;
    console.log('⚠️ Error no manejado:', reason);
});

process.on('uncaughtException', (err) => {
    if (err?.message?.includes('MAC incorrecta') || err?.message?.includes('Bad MAC')) return;
    console.log('⚠️ Excepción no capturada:', err);
});

const PHONE_NUMBER = process.env.PHONE_NUMBER;
let sock = null;
let intentosFallidos = 0;

const plugins = {};

function cargarPlugins() {
    const dir = path.join(__dirname, "plugins");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);

    const files = fs.readdirSync(dir).filter(f => f.endsWith(".js"));

    for (const file of files) {
        try {
            delete require.cache[require.resolve(path.join(dir, file))];
            const plugin = require(path.join(dir, file));
            if (plugin) plugins[file] = plugin;
            console.log("✅ Plugin cargado: " + file);
        } catch (e) {
            console.log("❌ Error cargando " + file + ": " + e.message);
        }
    }
}

cargarPlugins();

async function startBot() {
    if (intentosFallidos >= 3) {
        console.log("🛑 BOT DETENIDO POR SEGURIDAD.");
        return;
    }

    if (sock) {
        try {
            sock.ev.removeAllListeners();
            if (sock.ws) sock.ws.close();
        } catch (e) {}
        sock = null;
    }

    await new Promise(resolve => setTimeout(resolve, 2000));

    if (!fs.existsSync('./auth_info')) {
        fs.mkdirSync('./auth_info', { recursive: true });
    }

    const {
        default: makeWASocket,
        useMultiFileAuthState,
        DisconnectReason,
        Browsers,
        fetchLatestWaWebVersion,
        downloadMediaMessage,
        proto
    } = await import("@whiskeysockets/baileys");

    // Instalar compatibilidad con stickers que contienen audio
    const { installSoundStickerSupport } = require('./utils/soundSticker');
    installSoundStickerSupport(proto, pino({ level: 'silent' }));

    const { state, saveCreds } = await useMultiFileAuthState("auth_info");

    let version;
    try {
        const v = await fetchLatestWaWebVersion();
        version = v.version;
    } catch (e) {
        version = [2, 3000, 1056616254];
    }

    sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: "silent" }),
        printQRInTerminal: false,
        browser: Browsers.ubuntu("Chrome"),
        connectTimeoutMs: 60000,
        keepAliveIntervalMs: 30000,
        syncFullHistory: false,
        shouldSyncHistoryMessage: () => false,
    });

    global.sock = sock;
    sock.ev.on("creds.update", saveCreds);

    let pairingCodeRequested = false;

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (connection) console.log(`🔌 Estado: ${connection}`);

        if (qr && !sock.authState.creds.registered && !pairingCodeRequested) {
            pairingCodeRequested = true;

            try {
                let cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
                console.log("⏳ Generando código de vinculación...");
                const code = await sock.requestPairingCode(cleanNumber);
                console.log("🔑 TU CÓDIGO ES:", code);
            } catch (error) {
                pairingCodeRequested = false;
                intentosFallidos++;
                console.log(`❌ Error pidiendo código:`, error.message);
            }
        }

        if (connection === "open") {
            console.log("✅ ¡BOT CONECTADO A WHATSAPP EXITOSAMENTE!");
            pairingCodeRequested = false;
            intentosFallidos = 0;
        }

        if (connection === "close") {
            const statusCode = lastDisconnect?.error?.output?.statusCode;

            if (statusCode === DisconnectReason.loggedOut) {
                try {
                    fs.rmSync('./auth_info', { recursive: true, force: true });
                } catch (e) {}

                setTimeout(() => startBot(), 20000);
            } else if (statusCode === 515) {
                setTimeout(() => startBot(), 3000);
            } else {
                intentosFallidos++;
                if (intentosFallidos >= 3) return;
                setTimeout(() => startBot(), 15000);
            }
        }
    });

    sock.ev.on("group-participants.update", async (update) => {
        try {
            const { id, participants, action } = update;
            if (action !== "add") return;

            for (const user of participants) {
                for (const [name, plugin] of Object.entries(plugins)) {
                    if (typeof plugin.bienvenida === "function") {
                        try {
                            await plugin.bienvenida(sock, id, user);
                        } catch (e) {
                            console.log("Error bienvenida " + name + ": " + e.message);
                        }
                    }
                }
            }
        } catch (e) {
            console.log("Error group-participants:", e.message);
        }
    });

    sock.ev.on("messages.upsert", async (upsert) => {
        if (upsert.type !== "notify") return;

        const msg = upsert.messages[0];
        if (!msg.message) return;

        if (
            msg.message.protocolMessage ||
            msg.message.senderKeyDistributionMessage ||
            msg.message.reactionMessage
        ) return;

        // Leer texto normal y captions de imágenes, videos y documentos
        const text =
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            msg.message.imageMessage?.caption ||
            msg.message.videoMessage?.caption ||
            msg.message.documentMessage?.caption ||
            "";

        if (!text) return;

        const chat = msg.key.remoteJid;
        const isGroup = chat.endsWith("@g.us");
        const sender = isGroup ? msg.key.participant : chat;

        const contextInfo =
            msg.message.extendedTextMessage?.contextInfo ||
            msg.message.imageMessage?.contextInfo ||
            msg.message.videoMessage?.contextInfo ||
            msg.message.stickerMessage?.contextInfo ||
            msg.message.documentMessage?.contextInfo ||
            msg.message.audioMessage?.contextInfo ||
            msg.message.buttonsResponseMessage?.contextInfo ||
            msg.message.listResponseMessage?.contextInfo ||
            null;

        const mentionedJid = contextInfo?.mentionedJid || [];
        const pushName = msg.pushName || "";
        const quotedMsg = contextInfo?.quotedMessage || null;

        // Preparar el mensaje citado para que los plugins puedan descargar multimedia
        const quoted = quotedMsg ? {
            key: {
                remoteJid: chat,
                id: contextInfo.stanzaId,
                participant: contextInfo.participant
            },
            message: quotedMsg,
            msg: quotedMsg,
            mtype: Object.keys(quotedMsg)[0],
            sender: contextInfo.participant || chat,

            download: async () => {
                return await downloadMediaMessage(
                    {
                        key: {
                            remoteJid: chat,
                            id: contextInfo.stanzaId,
                            participant: contextInfo.participant
                        },
                        message: quotedMsg
                    },
                    'buffer',
                    {},
                    {
                        logger: pino({ level: 'silent' }),
                        reuploadRequest: sock.updateMediaMessage
                    }
                );
            }
        } : null;

        const m = {
            chat,
            sender,
            isGroup,
            text,
            key: msg.key,
            fromMe: msg.key.fromMe,
            message: msg.message,
            msg: msg.message,
            mtype: Object.keys(msg.message)[0],
            mentionedJid,
            pushName,

            reply: (t) => {
                let payload = { text: t };
                if (chat !== sender) {
                    payload.quoted = msg;
                }
                return sock.sendMessage(chat, payload);
            },

            quoted
        };

        // Aceptar + en comandos como .s+a
        const prefixMatch = text.match(/^[.#/!]([a-zA-Z0-9_+-]+)/i);
        const command = prefixMatch ? prefixMatch[1].toLowerCase() : null;

        // Plugins .before
        for (const [name, plugin] of Object.entries(plugins)) {
            if (typeof plugin.before === "function") {
                try {
                    const detener = await plugin.before(m, { conn: sock });
                    if (detener === true) return;
                } catch (e) {
                    console.log("Error before " + name + ": " + e.message);
                }
            }
        }

        // Ejecutar comandos
        if (command) {
            console.log(`📩 Comando: "${text}" de ${sender}`);

            for (const [name, plugin] of Object.entries(plugins)) {
                if (plugin.command && plugin.command.test(command)) {
                    try {
                        await plugin(m, {
                            conn: sock,
                            text: text.replace(/^[.#/!][a-zA-Z0-9_+-]+\s*/i, ""),
                            command,
                            usedPrefix: "."
                        });
                    } catch (e) {
                        console.log("Error cmd " + name + ": " + e.message);
                    }
                    return;
                }
            }
        }
    });
}

startBot();
            
