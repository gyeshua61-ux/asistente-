const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestWaWebVersion } = require("@whiskeysockets/baileys");
const pino = require("pino");
const fs = require("fs");
const path = require("path");

const PHONE_NUMBER = process.env.PHONE_NUMBER;
let sock = null; 
let intentosFallidos = 0; // 🛡️ ESCUDO ANTI-BLOQUEO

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
        console.log("🛑 BOT DETENIDO POR SEGURIDAD: Demasiados intentos fallidos. WhatsApp podría bloquear el número.");
        console.log("👉 Espera 15 minutos y reinicia el Deploy en Railway.");
        return; // Se detiene para no saturar WhatsApp
    }

    if (sock) { try { sock.ev.removeAllListeners(); if (sock.ws) sock.ws.close(); } catch (e) {} sock = null; }
    await new Promise(resolve => setTimeout(resolve, 2000));

    if (!fs.existsSync('./auth_info')) fs.mkdirSync('./auth_info', { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState("auth_info");
    
    let version;
    try { const v = await fetchLatestWaWebVersion(); version = v.version; } catch (e) { version = [2, 3000, 1056616254]; }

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

        // Pide el código solo una vez que WhatsApp esté listo
        if ((qr || connection === "connecting") && !sock.authState.creds.registered && !pairingCodeRequested) {
            pairingCodeRequested = true;
            try {
                let cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
                console.log("⏳ Conectando con los servidores de WhatsApp...");
                
                // 🔥 ESPERA DE 6 SEGUNDOS: Esto evita el Error 428 🔥
                await new Promise(r => setTimeout(r, 6000)); 
                
                const code = await sock.requestPairingCode(cleanNumber);
                console.log("==================================================");
                console.log("🔑 TU CÓDIGO ES:", code);
                console.log("==================================================");
                console.log("👉 VE A WHATSAPP > DISPOSITIVOS VINCULADOS > VINCULAR CON NÚMERO DE TELÉFONO.");
            } catch (error) { 
                pairingCodeRequested = false; 
                intentosFallidos++; // Sumamos un intento fallido
                console.log(`❌ Error pidiendo código (Intento ${intentosFallidos}/3):`, error.message);
            }
        }

        if (connection === "open") {
            console.log("✅ ¡BOT CONECTADO A WHATSAPP EXITOSAMENTE!");
            pairingCodeRequested = false; 
            intentosFallidos = 0; // Reseteamos el escudo
        }

        if (connection === "close") {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            console.log(`📡 Conexión cerrada. Código de error: ${statusCode}`);
            
            // Si el código fue aceptado, WhatsApp manda un 515 (Restart Required)
            if (statusCode === 515) {
                console.log("🔄 Código 515: ¡El código fue aceptado! Reconectando...");
                intentosFallidos = 0; // El código sirvió, reseteamos
                setTimeout(() => startBot(), 3000);
            } 
            // Si la sesión es inválida (401)
            else if (statusCode === DisconnectReason.loggedOut) {
                console.log("⚠️ Sesión inválida. Borrando auth_info.");
                try { fs.rmSync('./auth_info', { recursive: true, force: true }); } catch (e) {}
                setTimeout(() => startBot(), 15000);
            } 
            // Cualquier otro error (como el 428 o caídas de red)
            else {
                intentosFallidos++;
                if (intentosFallidos >= 3) {
                    console.log("🛑 BOT DETENIDO POR SEGURIDAD. WhatsApp rechazó la conexión varias veces.");
                    console.log("👉 Ve a Railway, espera 15 minutos y dale a 'Redeploy'.");
                } else {
                    console.log(`📡 Reintentando en 15 segundos... (Intento ${intentosFallidos}/3)`);
                    setTimeout(() => startBot(), 15000); 
                }
            }
        }
    });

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
                if (chat !== sender) { payload.quoted = msg; }
                return sock.sendMessage(chat, payload);
            },
        };
        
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

// Arrancamos el bot
startBot();
