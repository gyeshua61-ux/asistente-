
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
    // Si la carpeta de sesión está vacía, usará el código.
    const { state, saveCreds } = await useMultiFileAuthState("auth_info");

    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: "silent" }),
        printQRInTerminal: false,
        // Ubuntu es la plataforma más estable para servidores en la nube
        browser: Browsers.ubuntu("Chrome"), 
    });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update;

        if (connection === "close") {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            if (shouldReconnect) {
                startBot();
            }
        } else if (connection === "open") {
            console.log("✅ Bot conectado a WhatsApp exitosamente.");
        }

        // Si la conexión está en proceso (connecting) y no está registrado, pedimos el código
        if (connection === "connecting" && !sock.authState.creds.registered) {
            if (!PHONE_NUMBER) {
                console.log("❌ ERROR: Falta PHONE_NUMBER en las variables de Railway.");
                return;
            }
            
            // Pequeño delay para no saturar a WhatsApp
            setTimeout(async () => {
                try {
                    let cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
                    const code = await sock.requestPairingCode(cleanNumber);
                    console.log("=========================================");
                    console.log("TU CÓDIGO:", code);
                    console.log("=========================================");
                } catch (error) {
                    console.log("❌ Error pidiendo código:", error.message);
                }
            }, 3000); // 3 segundos de espera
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
