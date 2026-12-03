async function startBot() {
    if (sock) { try { sock.ev.removeAllListeners(); if (sock.ws) sock.ws.close(); } catch (e) {} sock = null; }
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Aseguramos que la carpeta auth_info exista
    if (!fs.existsSync('./auth_info')) fs.mkdirSync('./auth_info', { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState("auth_info");
    
    let version;
    try { const v = await fetchLatestWaWebVersion(); version = v.version; } catch (e) { version = [2, 3000, 1056616254]; }

    sock = makeWASocket({
        version, 
        auth: state, 
        logger: pino({ level: "silent" }),
        printQRInTerminal: false,
        // 🔥 CAMBIO 1: Usar Ubuntu en lugar de macOS para evitar rechazos
        browser: Browsers.ubuntu("Chrome"), 
        connectTimeoutMs: 60000, 
        keepAliveIntervalMs: 30000,
        syncFullHistory: false, 
        shouldSyncHistoryMessage: () => false, 
    });

    global.sock = sock; 
    sock.ev.on("creds.update", saveCreds);
    let pairingRequested = false;

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update;
        if (connection) console.log(`🔌 Estado: ${connection}`);

        if (connection === "connecting" && !sock.authState.creds.registered && !pairingRequested) {
            pairingRequested = true;
            try {
                let cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
                // 🔥 CAMBIO 2: Aumentar el tiempo a 6 segundos para que el socket esté 100% listo
                console.log("⏳ Preparando socket para emparejamiento...");
                await new Promise(r => setTimeout(r, 6000)); 
                
                const code = await sock.requestPairingCode(cleanNumber);
                console.log("🔑 CÓDIGO GENERADO:", code);
            } catch (error) { 
                pairingRequested = false; 
                console.log("❌ Error pidiendo código:", error.message);
            }
        }

        if (connection === "open") {
            console.log("✅ ¡BOT CONECTADO A WHATSAPP EXITOSAMENTE!");
            pairingRequested = false; 
        }

        if (connection === "close") {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            
            if (statusCode === DisconnectReason.loggedOut) {
                console.log("⚠️ Sesión inválida o expirada. Borrando auth_info.");
                try { fs.rmSync('./auth_info', { recursive: true, force: true }); } catch (e) {}
                
                // 🔥 CAMBIO 3: En lugar de apagar el bot por completo, intentamos reiniciar de nuevo
                // Esto evita que tengas que hacer un redeploy manual si el código falla.
                console.log("🔄 Reiniciando el proceso de emparejamiento en 10 segundos...");
                setTimeout(() => startBot(), 10000);
            } else {
                console.log(`📡 Conexión perdida (Código: ${statusCode}). Reconectando en 5 segundos...`);
                // Bajé el tiempo a 5 segundos para que no pierdas el código si hay un micro-corte
                setTimeout(() => startBot(), 5000); 
            }
        }
    });
    
    // ... (El resto de tu código de mensajes y grupos se queda igual) ...

