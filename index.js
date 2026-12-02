const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestWaWebVersion } = require("@whiskeysockets/baileys");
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
    const { state, saveCreds } = await useMultiFileAuthState("auth_info");
    
    let version;
    try {
        const v = await fetchLatestWaWebVersion();
        version = v.version;
        console.log("🌐 Usando versión de WhatsApp Web:", version.join("."));
    } catch (e) {
        version = [2, 3000, 1056616254]; 
        console.log("⚠️ No se pudo obtener la versión, usando respaldo:", version.join("."));
    }

    const sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: "silent" }),
        printQRInTerminal: false,
        browser: Browsers.macOS("Chrome"),
        connectTimeoutMs: 60000,
        keepAliveIntervalMs: 30000,
        syncFullHistory: false,
    });

    sock.ev.on("creds.update", saveCreds);
    let pairingRequested = false;

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) console.log("📸 QR recibido (generando código...)");
        if (connection) console.log(`🔌 Estado de conexión: ${connection}`);

        if (qr && !pairingRequested && !sock.authState.creds.registered) {
            pairingRequested = true;
            try {
                let cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
                const code = await sock.requestPairingCode(cleanNumber);
                console.log("=========================================");
                console.log("🔑 TU CÓDIGO DE VINCULACIÓN:", code);
                console.log("=========================================");
            } catch (error) {
                console.log("❌ Error pidiendo código:", error.message);
                pairingRequested = false;
            }
        }

        if (connection === "open") {
            console.log("✅ ¡BOT CONECTADO A WHATSAPP EXITOSAMENTE!");
        }

        if (connection === "close") {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            console.log(`⚠️ Conexión cerrada. Código: ${statusCode}`);
            
            // 🚨 CORRECCIÓN CRÍTICA: Manejo del Error 401 (Sesión Inválida)
            if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                console.log("🚨 Error 401: La sesión es inválida. Borrando credenciales viejas...");
                try {
                    fs.rmSync('./auth_info', { recursive: true, force: true });
                    console.log("🧹 Carpeta auth_info borrada exitosamente.");
                } catch (e) {
                    console.log("No se pudo borrar auth_info:", e.message);
                }
                console.log("🔄 Reiniciando en 3 segundos para generar un NUEVO código...");
                setTimeout(() => startBot(), 3000);
                
            } else if (statusCode === DisconnectReason.restartRequired) {
                console.log("🔄 Código aceptado. Reconectando para cargar sesión...");
                setTimeout(() => startBot(), 2000); 
                
            } else if (statusCode === 405) {
                console.log("❌ Error 405: WhatsApp rechazó la conexión. Esperando 1 minuto...");
                setTimeout(() => startBot(), 60000);
                
            } else {
                console.log("🔄 Reintentando en 10s...");
                setTimeout(() => startBot(), 10000);
            }
        }
    });

    sock.ev.on("messages.upsert", async (upsert) => {
        const msg = upsert.messages[0];
        if (!msg.message) return;

        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || "";
        console.log(`📩 Mensaje recibido: "${text}"`);

        const prefixMatch = text.match(/^[.#/!](\w+)/i);
        const command = prefixMatch ? prefixMatch[1].toLowerCase() : null;

        // Solo responde a comandos de menú si el mensaje es tuyo (fromMe)
        if (msg.key.fromMe) {
            const isMenuCommand = command && /^(menu|help|comandos)$/i.test(command);
            if (!isMenuCommand) return; 
        }

        const chat = msg.key.remoteJid;
        const isGroup = chat.endsWith("@g.us");
        const sender = isGroup ? msg.key.participant : chat;
        
        const m = {
            chat, sender, isGroup, text, key: msg.key, fromMe: msg.key.fromMe,
            reply: (t) => sock.sendMessage(chat, { text: t }, { quoted: msg }),
        };
        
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
