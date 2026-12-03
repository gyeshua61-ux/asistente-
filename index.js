const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestWaWebVersion } = require("@whiskeysockets/baileys");
const pino = require("pino");
const fs = require("fs");
const path = require("path");

const PHONE_NUMBER = process.env.PHONE_NUMBER;
let sock = null; 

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
    if (sock) { try { sock.ev.removeAllListeners(); if (sock.ws) sock.ws.close(); } catch (e) {} sock = null; }
    await new Promise(resolve => setTimeout(resolve, 2000));

    const { state, saveCreds } = await useMultiFileAuthState("auth_info");
    
    let version;
    try { const v = await fetchLatestWaWebVersion(); version = v.version; } catch (e) { version = [2, 3000, 1056616254]; }

    sock = makeWASocket({
        version, auth: state, logger: pino({ level: "silent" }),
        printQRInTerminal: false, browser: Browsers.macOS("Chrome"),
        connectTimeoutMs: 60000, keepAliveIntervalMs: 30000,
        syncFullHistory: false, 
        shouldSyncHistoryMessage: () => false, 
    });

    global.sock = sock; // 🔥 IMPORTANTE: Para que los recordatorios del clan funcionen

    sock.ev.on("creds.update", saveCreds);
    let pairingRequested = false;

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update;
        if (connection) console.log(`🔌 Estado: ${connection}`);

        if (connection === "connecting" && !sock.authState.creds.registered && !pairingRequested) {
            pairingRequested = true;
            try {
                let cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
                await new Promise(r => setTimeout(r, 2000)); 
                const code = await sock.requestPairingCode(cleanNumber);
                console.log("🔑 CÓDIGO GENERADO:", code);
            } catch (error) { 
                pairingRequested = false; 
                console.log("Error pidiendo código:", error.message);
            }
        }

        if (connection === "open") {
            console.log("✅ ¡BOT CONECTADO A WHATSAPP EXITOSAMENTE!");
            pairingRequested = false; 
        }

        if (connection === "close") {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            
            if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                console.log("⚠️ Sesión cerrada o inválida. Borrando auth_info...");
                try { fs.rmSync('./auth_info', { recursive: true, force: true }); } catch (e) {}
                setTimeout(() => startBot(), 3000);
            } else if (statusCode === DisconnectReason.restartRequired) {
                console.log("🔄 Reinicio requerido. Reconectando...");
                setTimeout(() => startBot(), 2000); 
            } else {
                console.log("📡 Conexión perdida. Reconectando en 5s...");
                setTimeout(() => startBot(), 5000); 
            }
        }
    });

    // 🔥 ESCUCHA DE MENSAJES 🔥
    sock.ev.on("messages.upsert", async (upsert) => {
        if (upsert.type !== "notify") return; 
        const msg = upsert.messages[0];
        if (!msg.message) return;

        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || "";
        if (!text) return; 

        const chat = msg.key.remoteJid;
        const isGroup = chat.endsWith("@g.us");
        const sender = isGroup ? msg.key.participant : chat;
        
        const m = {
            chat, sender, isGroup, text, key: msg.key, fromMe: msg.key.fromMe,
            reply: (t) => {
                let payload = { text: t };
                // Arreglo para no citar en el chat propio
                if (chat !== sender) { payload.quoted = msg; }
                return sock.sendMessage(chat, payload);
            },
        };
        
        // Arreglo para aceptar guiones
        const prefixMatch = text.match(/^[.#/!]([a-zA-Z0-9_-]+)/i);
        const command = prefixMatch ? prefixMatch[1].toLowerCase() : null;

        for (const [name, plugin] of Object.entries(plugins)) {
            if (typeof plugin.before === "function") {
                try {
                    if (m.fromMe) continue; 
                    const detener = await plugin.before(m, { conn: sock });
                    if (detener === true) return; 
                } catch (e) { console.log("Error before " + name + ": " + e.message); }
            }
        }
        
        if (command) {
            console.log(`📩 Comando recibido: "${text}"`);
            for (const [name, plugin] of Object.entries(plugins)) {
                if (plugin.command && plugin.command.test(command)) {
                    try {
                        await plugin(m, { conn: sock, text: text.replace(/^[.#/!][a-zA-Z0-9_-]+\s*/i, ""), command, usedPrefix: "." });
                    } catch (e) { console.log("Error cmd " + name + ": " + e.message); }
                    return;
                }
            }
        }
    });

    // 🔥 ESCUCHA DE NUEVOS MIEMBROS (PARA LA BIENVENIDA) 🔥
    sock.ev.on('group-participants.update', async (update) => {
        try {
            const { id, participants, action } = update;
            if (action === 'add') {
                for (const user of participants) {
                    if (plugins['bot-clanes.js'] && typeof plugins['bot-clanes.js'].bienvenida === 'function') {
                        await plugins['bot-clanes.js'].bienvenida(sock, id, user);
                    }
                }
            }
        } catch (e) { console.log('Error en evento de grupo:', e.message); }
    });
}
startBot();
