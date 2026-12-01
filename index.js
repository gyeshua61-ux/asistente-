
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers } = require("@whiskeysockets/baileys");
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
            console.log(`✅ Plugin cargado: ${file}`);
        } catch (e) {
            console.log(`❌ Error cargando ${file}:`, e.message);
        }
    }
}
cargarPlugins();

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState("auth_info");

    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: "silent" }),
        printQRInTerminal: false,
        browser: Browsers.macOS("Chrome") // Evita bloqueos de WhatsApp
    });

    // 🚨 AQUÍ ESTÁ LA SOLUCIÓN AL ERROR 428 🚨
    // Esperamos 5 segundos para que el WebSocket se estabilice antes de pedir el código
    if (!sock.authState.creds.registered) {
        if (!PHONE_NUMBER) {
            console.log("❌ ERROR: Falta la variable PHONE_NUMBER en Railway.");
            process.exit(1);
        }
        
        setTimeout(async () => {
            try {
                // Limpiamos el número por si tiene espacios o el símbolo +
                let cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
                const code = await sock.requestPairingCode(cleanNumber);
                console.log("=========================================");
                console.log("TU CÓDIGO:", code);
                console.log("=========================================");
            } catch (error) {
                console.log("Error al solicitar código:", error.message);
            }
        }, 5000); 
    }

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === "close") {
            const reconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            if (reconnect) startBot();
        } else if (connection === "open") {
            console.log("✅ Bot conectado a WhatsApp");
        }
    });

    sock.ev.on("messages.upsert", async (upsert) => {
        const msg = upsert.messages[0];
        if (!msg.message || msg.key.fromMe) return;

        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || "";
        const chat = msg.key.remoteJid;
        const isGroup = chat.endsWith("@g.us");
        const sender = isGroup ? msg.key.participant : chat;

        const m = {
            chat, sender, isGroup,
            text,
            key: msg.key,
            fromMe: msg.key.fromMe,
            reply: (t) => sock.sendMessage(chat, { text: t }, { quoted: msg }),
        };

        const prefixMatch = text.match(/^[.#/!](\w+)/i);
        const command = prefixMatch ? prefixMatch[1].toLowerCase() : null;

        for (const [name, plugin] of Object.entries(plugins)) {
            if (typeof plugin.before === "function") {
                try {
                    const detener = await plugin.before(m, { conn: sock });
                    if (detener === true) return; 
                } catch (e) { console.log(`Error before ${name}:`, e.message); }
            }
        }

        if (command) {
            for (const [name, plugin] of Object.entries(plugins)) {
                if (plugin.command && plugin.command.test(command)) {
                    try {
                        await plugin(m, { conn: sock, text: text.replace(/^[.#/!]\w+\s*/i, ""), command, usedPrefix: "." });
                    } catch (e) { console.log(`Error cmd ${name}:`, e.message); }
                    return;
                }
            }
        }
    });
}

startBot();
