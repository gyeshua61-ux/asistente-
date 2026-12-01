const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers } = require("@whiskeysockets/baileys");
const pino = require("pino");
const fs = require("fs");
const path = require("path");

// ⚠️ ESTA LÍNEA BORRA LA SESIÓN DAÑADA CADA VEZ QUE EL BOT INICIA ⚠️
// (Recuerda quitarla cuando el bot ya esté vinculado y funcionando)
try { fs.rmSync('./auth_info', { recursive: true, force: true }); } catch (e) {}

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

// BANDERA DE SEGURIDAD: Para no saturar a WhatsApp con códigos
let yaPidioCodigo = false;

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState("auth_info");

    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: "silent" }),
        printQRInTerminal: false,
        browser: Browsers.ubuntu("Chrome"),
    });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update;

        if (connection === "close") {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            
            if (shouldReconnect) {
                console.log("⚠️ Conexión cerrada. Si el código falla, vuelve a desplegar el bot desde Railway.");
            }
        } else if (connection === "open") {
            console.log("✅ Bot conectado a WhatsApp exitosamente.");
            yaPidioCodigo = true;
        }

        // SOLO pedimos el código UNA VEZ y si no está registrado
        if (connection === "connecting" && !sock.authState.creds.registered && !yaPidioCodigo) {
            yaPidioCodigo = true; 
            
            if (!PHONE_NUMBER) {
                console.log("❌ ERROR: Falta PHONE_NUMBER.");
                return;
            }
            
            // Medio segundo de espera para que el código salga rápido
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
            }, 500); 
        }
    });

    sock.ev.on("messages.upsert", async (upsert) => {
        const msg = upsert.messages[0];
        if (!msg.message || msg.key.fromMe) return;

        const text = msg.message.conversation || msg.message.extendedMessage?.text || "";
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
