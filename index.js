const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestWaWebVersion } = require("@whiskeysockets/baileys");
const pino = require("pino");
const fs = require("fs");
const path = require("path");

const PHONE_NUMBER = process.env.PHONE_NUMBER;
let sock = null; // 👈 Declaramos el socket de forma global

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
    // 🚨 1. MATAR EL SOCKET ANTERIOR (Evita el error EBUSY y la acumulación)
    if (sock) {
        try {
            sock.ev.removeAllListeners();
            if (sock.ws) sock.ws.close();
            console.log("🔌 Socket anterior cerrado correctamente.");
        } catch (e) {
            console.log("⚠️ Error cerrando socket anterior:", e.message);
        }
        sock = null;
    }

    // Esperamos 2 segundos para que el sistema operativo libere los archivos
    await new Promise(resolve => setTimeout(resolve, 2000));

    const { state, saveCreds } = await useMultiFileAuthState("auth_info");
    
    let version;
    try {
        const v = await fetchLatestWaWebVersion();
        version = v.version;
        console.log("🌐 Usando versión de WhatsApp Web:", version.join("."));
    } catch (e) {
        version = [2, 3000, 1056616254]; 
        console.log("⚠️ Usando versión de respaldo:", version.join("."));
    }

    sock = makeWASocket({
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
            
            // 🚨 2. MANEJO DEL ERROR 401 CON REINTENTOS DE BORRADO
            if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                console.log("🚨 Error 401: Sesión inválida. Iniciando limpieza...");
                
                // Cerramos el socket actual para liberar los archivos
                if (sock) {
                    try { sock.ev.removeAllListeners(); if(sock.ws) sock.ws.close(); } catch(e){}
                    sock = null;
                }

                let borradoExitoso = false;
                // Intentamos borrar la carpeta hasta 5 veces
                for (let i = 1; i <= 5; i++) {
                    try {
                        fs.rmSync('./auth_info', { recursive: true, force: true });
                        borradoExitoso = true;
                        break; // Si borra bien, salimos del bucle
                    } catch (e) {
                        console.log(`⏳ Intento ${i}/5 de borrar auth_info falló (${e.code || e.message}). Esperando 1s...`);
                        await new Promise(r => setTimeout(r, 1000));
                    }
                }

                if (borradoExitoso) {
                    console.log("🧹 Carpeta auth_info borrada exitosamente.");
                } else {
                    console.log("⚠️ No se pudo borrar auth_info automáticamente.");
                }
                
                console.log("🔄 Reiniciando en 3 segundos para generar un NUEVO código...");
                setTimeout(() => startBot(), 3000);
                return;
                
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
