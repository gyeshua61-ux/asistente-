const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, delay } = require("@whiskeysockets/baileys");
const pino = require("pino");
const fs = require("fs");
const path = require("path");

const PHONE_NUMBER = process.env.PHONE_NUMBER;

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
    // Limpiamos cualquier sesión residual para evitar conflictos
    try { fs.rmSync('./auth_info', { recursive: true, force: true }); } catch (e) {}

    const { state, saveCreds } = await useMultiFileAuthState("auth_info");

    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: "silent" }),
        printQRInTerminal: false,
        browser: Browsers.ubuntu("Chrome"), // Identificador seguro que no activa el bloqueo
        connectTimeoutMs: 60000,
        keepAliveIntervalMs: 10000,
        syncFullHistory: false,
    });

    // Vinculación controlada y con retardo
    if (!sock.authState.creds.registered) {
        console.log("⏳ Esperando a que el WebSocket esté listo...");
        await delay(4000); // Espera clave para que WhatsApp acepte el código
        
        try {
            let cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
            const code = await sock.requestPairingCode(cleanNumber);
            console.log("=========================================");
            console.log("🔑 TU CÓDIGO DE VINCULACIÓN:", code);
            console.log("=========================================");
            console.log("👉 TIENES 60 SEGUNDOS PARA INGRESARLO EN WHATSAPP.");
        } catch (error) {
            console.log("❌ Error pidiendo código:", error.message);
        }
    }

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update;

        if (connection === "open") {
            console.log("✅ ¡BOT CONECTADO A WHATSAPP EXITOSAMENTE!");
            console.log("🎉 Aura está despierta y lista para recibir mensajes.");
        }

        if (connection === "close") {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            
            // Si el código fue aceptado, WhatsApp cierra la conexión para reconectar.
            if (statusCode === DisconnectReason.restartRequired) {
                console.log("🔄 Código aceptado. Reconectando para cargar la sesión completa...");
                startBot();
            } else {
                const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
                if (shouldReconnect) {
                    console.log(`⚠️ Conexión cerrada (Código: ${statusCode}). Reconectando en 5s...`);
                    setTimeout(() => startBot(), 5000);
                } else {
                    console.log("✅ Sesión cerrada o bot ya vinculado.");
                }
            }
        }
    });

    // ... (El resto del código de messages.upsert se mantiene igual) ...
    sock.ev.on("messages.upsert", async (upsert) => {
        const msg = upsert.messages[0];
        if (!msg.message || msg.key.fromMe) return;
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || "";
        const chat = msg.key.remoteJid;
        const isGroup = chat.endsWith("@g.us");
        const sender = isGroup ? msg.key.participant : chat;
        const m = {
            chat, sender, isGroup, text, key: msg.key, fromMe: msg.key.fromMe,
            reply: (t) => sock.sendMessage(chat, { text: t }, { quoted: msg }),
        };
        const prefixMatch = text.match(/^[.#/!](\w+)/i);
        const command = prefixMatch ? prefixMatch[1].toLowerCase() : null;
        for (const [name, plugin] of Object.entries(plugins)) {
            if (typeof plugin.before === "function") {
                try {
                    const detener = await plugin.before(m, { conn: sock });
                    if (detener === true) return;
                } catch (e) { console.log("Error before " + name + ": " + e.message); }
            }
        }
        if (command) {
            for (const [name, plugin] of Object.entries(plugins)) {
                if (plugin.command && plugin.command.test(command)) {
                    try {
                        await plugin(m, { conn: sock, text: text.replace(/^[.#/!]\w+\s*/i, ""), command, usedPrefix: "." });
                    } catch (e) { console.log("Error cmd " + name + ": " + e.message); }
                    return;
                }
            }
        }
    });
}

startBot();
