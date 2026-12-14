'use strict';

const pino = require('pino');
const fs = require('fs');
const path = require('path');

// CONFIGURACIÓN
const PHONE_NUMBER = (process.env.PHONE_NUMBER || '')
    .replace(/[^0-9]/g, '');

const AUTH_DIR = path.join(__dirname, 'auth_info');

let sock = null;
let intentosFallidos = 0;
let reinicioProgramado = false;

const plugins = {};

// COLA GLOBAL DE CONVERSIONES MULTIMEDIA
// Una conversión activa y hasta tres trabajos esperando.
const MAX_STICKER_QUEUE_WAITING = 3;

let stickerJobRunning = false;
const stickerJobQueue = [];

function ejecutarEnColaStickers(task) {
    return new Promise((resolve, reject) => {
        if (stickerJobQueue.length >= MAX_STICKER_QUEUE_WAITING) {
            const error = new Error(
                'La cola de stickers está llena. Inténtalo de nuevo en unos momentos.'
            );

            error.code = 'STICKER_QUEUE_FULL';
            reject(error);
            return;
        }

        stickerJobQueue.push({
            task,
            resolve,
            reject
        });

        vaciarColaStickers();
    });
}

function vaciarColaStickers() {
    if (stickerJobRunning) {
        return;
    }

    const job = stickerJobQueue.shift();

    if (!job) {
        return;
    }

    stickerJobRunning = true;

    Promise.resolve()
        .then(() => job.task())
        .then(job.resolve)
        .catch(job.reject)
        .finally(() => {
            stickerJobRunning = false;
            vaciarColaStickers();
        });
}

// PROTEGER LOS RECUERDOS AL LIMPIAR LA SESIÓN.
function limpiarSesionWhatsApp() {
    try {
        if (!fs.existsSync(AUTH_DIR)) {
            console.log('No existe la carpeta de sesión.');
            return;
        }

        const archivos = fs.readdirSync(AUTH_DIR);

        for (const archivo of archivos) {
            // NUNCA BORRAR LOS RECUERDOS DE AURA.
            if (archivo === 'aura_memory') {
                console.log('Memoria de Aura protegida.');
                continue;
            }

            const ruta = path.join(AUTH_DIR, archivo);
            const stat = fs.lstatSync(ruta);

            // Solo eliminar archivos de sesión.
            // No borrar carpetas desconocidas.
            if (stat.isFile() || stat.isSymbolicLink()) {
                fs.rmSync(ruta, { force: true });

                console.log(
                    `Archivo de sesión eliminado: ${archivo}`
                );
            } else {
                console.log(
                    `Carpeta conservada: ${archivo}`
                );
            }
        }

        console.log(
            'Limpieza de sesión terminada. Memoria protegida.'
        );

    } catch (error) {
        console.log(
            'Error limpiando sesión:',
            error.message
        );
    }
}

// ESCUDO GLOBAL
process.on('unhandledRejection', (reason) => {
    if (
        reason?.message?.includes('MAC incorrecta') ||
        reason?.message?.includes('Bad MAC') ||
        reason?.message?.includes('No se pudo descifrar')
    ) {
        return;
    }

    console.log('Error no manejado:', reason);
});

process.on('uncaughtException', (err) => {
    if (
        err?.message?.includes('MAC incorrecta') ||
        err?.message?.includes('Bad MAC')
    ) {
        return;
    }

    console.log('Excepción no capturada:', err);
});

// CARGAR PLUGINS
function cargarPlugins() {
    const dir = path.join(__dirname, 'plugins');

    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }

    const files = fs.readdirSync(dir)
        .filter(file => file.endsWith('.js'))
        .sort();

    for (const file of files) {
        try {
            const pluginPath = path.join(dir, file);

            delete require.cache[require.resolve(pluginPath)];

            const plugin = require(pluginPath);

            if (plugin) {
                plugins[file] = plugin;
                console.log('Plugin cargado: ' + file);
            }

        } catch (error) {
            console.log(
                'Error cargando ' + file + ': ' + error.message
            );
        }
    }
}

cargarPlugins();

// PROCESAR MENSAJES
async function procesarMensaje(msg, downloadMediaMessage) {
    if (!msg || !msg.message || !msg.key?.remoteJid) {
        return;
    }

    if (
        msg.message.protocolMessage ||
        msg.message.senderKeyDistributionMessage ||
        msg.message.reactionMessage
    ) {
        return;
    }

    const chat = msg.key.remoteJid;

    if (
        chat === 'status@broadcast' ||
        chat.endsWith('@newsletter')
    ) {
        return;
    }

    const isGroup = chat.endsWith('@g.us');
        const sender = isGroup
        ? msg.key.participant
        : chat;

    if (!sender) {
        return;
    }

    // EXTRAER TEXTO
    const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.imageMessage?.caption ||
        msg.message.videoMessage?.caption ||
        msg.message.documentMessage?.caption ||
        msg.message.buttonsResponseMessage?.selectedButtonId ||
        msg.message.listResponseMessage?.singleSelectReply?.selectedRowId ||
        '';

    if (!text || !text.trim()) {
        return;
    }

    // INFORMACIÓN DEL MENSAJE CITADO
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
    const quotedMsg = contextInfo?.quotedMessage || null;

    const quoted = quotedMsg ? {
        key: {
            remoteJid: chat,
            id: contextInfo.stanzaId,
            participant: contextInfo.participant
        },

        message: quotedMsg,
        msg: quotedMsg,
        mtype: Object.keys(quotedMsg)[0],

        sender: contextInfo.participant || (
            isGroup ? null : chat
        ),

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

    // OBJETO DEL MENSAJE PARA LOS PLUGINS
    const m = {
        chat,
        sender,
        isGroup,
        text,
        key: msg.key,
        fromMe: Boolean(msg.key.fromMe),
        message: msg.message,
        msg: msg.message,
        mtype: Object.keys(msg.message)[0],
        mentionedJid,
        pushName: msg.pushName || '',
        quoted,

        // DESCARGA DEL MENSAJE ACTUAL.
        download: async () => {
            return await downloadMediaMessage(
                msg,
                'buffer',
                {},
                {
                    logger: pino({ level: 'silent' }),
                    reuploadRequest: sock.updateMediaMessage
                }
            );
        },

        reply: (response) => {
            const payload = {
                text: String(response)
            };

            if (chat !== sender) {
                payload.quoted = msg;
            }

            return sock.sendMessage(chat, payload);
        }
    };

    // DETECTAR COMANDO
    const prefixMatch = text.match(
        /^[.#/!]([a-zA-Z0-9_+-]+)/i
    );

    const command = prefixMatch
        ? prefixMatch[1].toLowerCase()
        : null;

    // EJECUTAR PLUGINS BEFORE
    for (const [name, plugin] of Object.entries(plugins)) {
        if (typeof plugin.before !== 'function') {
            continue;
        }

        try {
            const detener = await plugin.before(m, {
                conn: sock,
                text: text.replace(
                    /^[.#/!][a-zA-Z0-9_+-]+\s*/i,
                    ''
                ),
                command,
                usedPrefix: '.'
            });

            if (detener === true) {
                return;
            }

        } catch (error) {
            console.log(
                'Error before ' + name + ': ' + error.message
            );
        }
    }

    // EJECUTAR COMANDOS
    if (command) {
        console.log(
            `Comando: "${text}" de ${sender}`
        );

        const commandText = text.replace(
            /^[.#/!][a-zA-Z0-9_+-]+\s*/i,
            ''
        );

        for (const [name, plugin] of Object.entries(plugins)) {
            if (!plugin.command) {
                continue;
            }

            try {
                if (plugin.command.test(command)) {
                    const ejecutar = () => plugin(m, {
                        conn: sock,
                        text: commandText,
                        command,
                        usedPrefix: '.'
                    });

                    // TODOS LOS COMANDOS DEL PLUGIN DE STICKERS
                    // PASAN POR LA MISMA COLA GLOBAL.
                    if (
                        Array.isArray(plugin.tags) &&
                        plugin.tags.includes('stickers')
                    ) {
                        await ejecutarEnColaStickers(ejecutar);
                    } else {
                        await ejecutar();
                    }

                    return;
                }

            } catch (error) {
                if (error.code === 'STICKER_QUEUE_FULL') {
                    return m.reply(
                        'Hay varias conversiones en proceso. Espera un momento e inténtalo de nuevo.'
                    );
                }

                console.log(
                    'Error cmd ' + name + ':',
                    error
                );

                return;
            }
        }
    }
}

// PROGRAMAR RECONEXIÓN
function programarReconexion(delay) {
    if (reinicioProgramado) {
        return;
    }

    reinicioProgramado = true;

    setTimeout(() => {
        reinicioProgramado = false;

        startBot().catch(error => {
            console.error(
                'Error reiniciando Aura:',
                error
            );
        });
    }, delay);
}

// INICIAR WHATSAPP
async function startBot() {
    if (intentosFallidos >= 5) {
        console.log('BOT DETENIDO POR SEGURIDAD.');
        return;
    }

    if (sock) {
        try {
            sock.ev.removeAllListeners();

            if (sock.ws) {
                sock.ws.close();
            }
        } catch (error) {}

        sock = null;
    }

    await new Promise(resolve => setTimeout(resolve, 2000));

    if (!fs.existsSync(AUTH_DIR)) {
        fs.mkdirSync(AUTH_DIR, { recursive: true });
        }
        const {
        default: makeWASocket,
        useMultiFileAuthState,
        DisconnectReason,
        Browsers,
        fetchLatestWaWebVersion,
        downloadMediaMessage,
        proto
    } = await import('@whiskeysockets/baileys');

    // INSTALAR SOPORTE PARA STICKERS CON AUDIO
    const {
        installSoundStickerSupport
    } = require('./utils/soundSticker');

    installSoundStickerSupport(
        proto,
        pino({ level: 'silent' })
    );

    // SESIÓN
    const {
        state,
        saveCreds
    } = await useMultiFileAuthState(AUTH_DIR);

    // VERSIÓN DE WHATSAPP
    let version;

    try {
        const v = await fetchLatestWaWebVersion();
        version = v.version;

    } catch (error) {
        console.log(
            'No se pudo consultar la versión de WhatsApp.'
        );

        version = [2, 3000, 1056616254];
    }

    // CREAR SOCKET
    const currentSock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: Browsers.ubuntu('Chrome'),
        connectTimeoutMs: 60000,
        keepAliveIntervalMs: 30000,

        // Mantener tiempo suficiente para introducir
        // el código de vinculación en el teléfono.
        qrTimeout: 180000,

        // No descargar el historial completo.
        // Se conserva la función predeterminada de Baileys
        // para permitir los mapeos LID necesarios.
        syncFullHistory: false
    });

    sock = currentSock;
    global.sock = currentSock;

    currentSock.ev.on('creds.update', saveCreds);

    let pairingCodeRequested = false;

    // EVENTOS DE CONEXIÓN
    currentSock.ev.on('connection.update', async (update) => {
        const {
            connection,
            lastDisconnect,
            qr
        } = update;

        if (connection) {
            console.log(`Estado: ${connection}`);
        }

        // CÓDIGO DE VINCULACIÓN
        if (
            qr &&
            !state.creds.registered &&
            !pairingCodeRequested
        ) {
            pairingCodeRequested = true;

            try {
                if (!PHONE_NUMBER) {
                    throw new Error(
                        'Falta configurar PHONE_NUMBER en Railway.'
                    );
                }

                console.log(
                    'Solicitando código de vinculación confirmado...'
                );

                const code = await currentSock.requestPairingCode(
                    PHONE_NUMBER
                );

                console.log(
                    'CÓDIGO DE VINCULACIÓN CONFIRMADO:',
                    code
                );

                console.log(
                    'En WhatsApp abre Dispositivos vinculados y selecciona Vincular con número de teléfono.'
                );

            } catch (error) {
                pairingCodeRequested = false;

                console.log(
                    'Error solicitando código de vinculación:',
                    error.message
                );
            }
        }

        // CONECTADO
        if (connection === 'open') {
            console.log(
                'BOT CONECTADO A WHATSAPP EXITOSAMENTE.'
            );

            pairingCodeRequested = false;
            intentosFallidos = 0;
        }

        // DESCONECTADO
        if (connection === 'close') {
            const statusCode =
                lastDisconnect?.error?.output?.statusCode;

            console.log(
                'Motivo de desconexión:',
                lastDisconnect?.error?.message || 'Desconocido'
            );

            console.log(
                'Código de desconexión:',
                statusCode || 'No disponible'
            );

            pairingCodeRequested = false;

            // 401: SESIÓN RECHAZADA
            if (statusCode === DisconnectReason.loggedOut) {
                intentosFallidos++;

                console.log(
                    'Sesión rechazada. Se necesita una sesión nueva.'
                );

                limpiarSesionWhatsApp();

                if (intentosFallidos >= 5) {
                    console.log(
                        'Demasiados intentos. Revisa la conexión.'
                    );
                    return;
                }

                programarReconexion(5000);
                return;
            }
                       // 515: REINICIO SOLICITADO
            if (statusCode === DisconnectReason.restartRequired) {
                console.log(
                    'WhatsApp solicita reiniciar la conexión.'
                );

                programarReconexion(3000);
                return;
            }

            // OTROS ERRORES
            intentosFallidos++;

            if (intentosFallidos >= 5) {
                console.log(
                    'Se alcanzó el límite de reconexiones.'
                );
                return;
            }

            console.log(
                `Intento de reconexión ${intentosFallidos}/5`
            );

            programarReconexion(15000);
        }
    });

    // BIENVENIDAS A GRUPOS
    currentSock.ev.on(
        'group-participants.update',
        async (update) => {
            try {
                const {
                    id,
                    participants,
                    action
                } = update;

                if (action !== 'add') {
                    return;
                }

                for (const user of participants) {
                    for (const [name, plugin] of Object.entries(plugins)) {
                        if (
                            typeof plugin.bienvenida !== 'function'
                        ) {
                            continue;
                        }

                        try {
                            await plugin.bienvenida(
                                currentSock,
                                id,
                                user
                            );

                        } catch (error) {
                            console.log(
                                'Error bienvenida ' +
                                name + ': ' + error.message
                            );
                        }
                    }
                }

            } catch (error) {
                console.log(
                    'Error group-participants:',
                    error.message
                );
            }
        }
    );

    // RECIBIR MENSAJES
    currentSock.ev.on('messages.upsert', async (upsert) => {
        if (upsert.type !== 'notify') {
            return;
        }

        for (const msg of upsert.messages || []) {
            try {
                await procesarMensaje(
                    msg,
                    downloadMediaMessage
                );

            } catch (error) {
                console.log(
                    'Error procesando mensaje:',
                    error.message
                );
            }
        }
    });
}

// ARRANCAR AURA
startBot().catch(error => {
    console.error(
        'No se pudo iniciar Aura:',
        error
    );
}); 
