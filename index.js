const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestWaWebVersion } = require("@whiskeysockets/baileys");
const pino = require("pino");
const fs = require("fs");
const path = require("path");

const PHONE_NUMBER = process.env.PHONE_NUMBER;
let sock = null; 
let intentosFallidos = 0; // Escudo anti-bloqueo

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
        console.log("👉 Espera 15-30 minutos y reinicia el Deploy en Railway.");
        return;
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
        // Usamos Ubuntu/Chrome, que es un fingerprint de navegador válido y común
        browser: Browsers.ubuntu("Chrome"), 
        connectTimeoutMs: 60000, 
        keepAliveIntervalMs: 30000,
        syncFullHistory: false, 
        shouldSyncHistoryMessage: () => false, 
    });

    global.sock = sock; 
    sock.ev.on("creds.update", saveCreds);
    
    let pairingCodeRequested = false;
    let pairingReady = false; // Bandera que indica que WhatsApp está listo

    // 🔥 LA SOLUCIÓN CLAVE: Escuchar la señal de "pair-device" de WhatsApp 🔥
    sock.ev.on("CB:pair-device", () => {
        console.log("📡 Señal 'pair-device' recibida. WhatsApp está listo para el código.");
        pairingReady = true;
    });

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (connection) console.log(`🔌 Estado: ${connection}`);

        // Solo intentamos pedir el código si la conexión está 'connecting' Y la bandera está activa
        if (connection === "connecting" && !sock.authState.creds.registered && !pairingCodeRequested) {
            pairingCodeRequested = true;
            
            // Esperamos un máximo de 15 segundos a que la bandera se active
            let waited = 0;
            while (!pairingReady && waited < 15000) {
                await new Promise(r => setTimeout(r, 500));
                waited += 500;
            }

            if (!pairingReady) {
                console.log("❌ WhatsApp no envió la señal de listo a tiempo. Abortando este intento.");
                pairingCodeRequested = false; // Permitir reintento en la próxima conexión
                intentosFallidos++;
                sock.end(new Error("Pairing device signal timeout"));
                return;
            }

            try {
                let cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
                console.log("⏳ Solicitando código de emparejamiento...");
                // Pequeña espera extra de seguridad
                await new Promise(r => setTimeout(r, 1000)); 
                
                const code = await sock.requestPairingCode(cleanNumber);
                console.log("==================================================");
                console.log("🔑 TU CÓDIGO ES:", code);
                console.log("==================================================");
                console.log("👉 VE A WHATSAPP > DISPOSITIVOS VINCULADOS > VINCULAR CON NÚMERO.");
            } catch (error) { 
                pairingCodeRequested = false; 
                pairingReady = false; // Reiniciar bandera
                intentosFallidos++;
                console.log(`❌ Error pidiendo código (Intento ${intentosFallidos}/3):`, error.message);
            }
        }

        if (connection === "open") {
            console.log("✅ ¡BOT CONECTADO A WHATSAPP EXITOSAMENTE!");
            pairingCodeRequested = false; 
            pairingReady = false;
            intentosFallidos = 0; // Reseteamos el escudo
        }

        if (connection === "close") {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            console.log(`📡 Conexión cerrada. Código de error: ${statusCode}`);
            
            if (statusCode === DisconnectReason.loggedOut) {
                console.log("⚠️ Sesión inválida (401). Borrando auth_info.");
                try { fs.rmSync('./auth_info', { recursive: true, force: true }); } catch (e) {}
                // No reintentar inmediatamente para no empeorar el bloqueo
                console.log("🛑 Esperando 20 segundos antes de reintentar...");
                setTimeout(() => startBot(), 20000);
            } 
            else if (statusCode === 515) {
                console.log("🔄 Código 515: Emparejamiento aceptado. Reconectando...");
                intentosFallidos = 0; 
                setTimeout(() => startBot(), 3000);
            } 
            else {
                intentosFallidos++;
                if (intentosFallidos >= 3) {
                    console.log("🛑 BOT DETENIDO POR SEGURIDAD. WhatsApp rechazó la conexión varias veces.");
                    console.log("👉 Ve a Railway, espera 15-30 minutos y dale a 'Redeploy'.");
                } else {
                    console.log(`📡 Reintentando en 15 segundos... (Intento ${intentosFallidos}/3)`);
                    setTimeout(() => startBot(), 15000); 
                }
            }
        }
    });

    // --- LÓGICA DE MENSAJES Y PLUGINS (sin cambios) ---
    sock.ev.on("messages.upsert", async (upsert) => {
        if (upsert.type !== "notify") return; 
        const msg = upsert.messages[0];
        if (!msg.message) return;

        const text = msg.message.conversation || msg.message.extendedMessage?.text || "";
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
