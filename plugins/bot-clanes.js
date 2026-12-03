const fs = require('fs');
const DB_CLANES = './db_clanes.json';

function leerDB() {
    if (fs.existsSync(DB_CLANES)) {
        try { 
            let data = JSON.parse(fs.readFileSync(DB_CLANES, 'utf-8')); 
            return { 
                grupos: data.grupos || [], 
                ultimoEnvio: data.ultimoEnvio || "", 
                perfiles: data.perfiles || {},
                salas: data.salas || {} 
            };
        } catch (e) { return { grupos: [], ultimoEnvio: "", perfiles: {}, salas: {} }; }
    }
    return { grupos: [], ultimoEnvio: "", perfiles: {}, salas: {} };
}
function guardarDB(db) {
    try { fs.writeFileSync(DB_CLANES, JSON.stringify(db, null, 2)); } catch (e) {}
}

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (!m.isGroup) return m.reply('⚠️ Este comando solo se usa en grupos.');
    let db = leerDB();

    // --- MENÚ EXCLUSIVO DEL CLAN ---
    if (command === 'menu-clan' || command === 'menuclan') {
        let menuClan = `🎮 *MENÚ DEL CLAN DE GARENA* 🎮\n\n`;
        menuClan += `*📊 ORGANIZACIÓN DE SALAS*\n`;
        menuClan += `• ${usedPrefix}abrir-sala (Inicia encuesta)\n`;
        menuClan += `• ${usedPrefix}unirse [ID] (Anotarse)\n`;
        menuClan += `• ${usedPrefix}cerrar-sala (Ver confirmados)\n`;
        menuClan += `• ${usedPrefix}sala [ID] | [Pass] (Mandar datos)\n\n`;
        
        menuClan += `*👤 PERFILES DE JUGADOR*\n`;
        menuClan += `• ${usedPrefix}setperfil [Nombre] | [ID] | [Rango]\n`;
        menuClan += `• ${usedPrefix}perfil (@usuario)\n\n`;
        
        menuClan += `*⚔️ EXTRAS*\n`;
        menuClan += `• ${usedPrefix}guerra (Aviso de batalla)\n`;
        menuClan += `• ${usedPrefix}dado (Tirar dado)\n`;
        
        return m.reply(menuClan);
    }

    // --- ACTIVAR / DESACTIVAR ---
    if (command === 'activar-clan') {
        if (!db.grupos.includes(m.chat)) {
            db.grupos.push(m.chat);
            guardarDB(db);
        }
        return m.reply('🛡️ *Modo Clan Activado.* A partir de ahora enviaré los recordatorios aquí.');
    }

    if (command === 'desactivar-clan') {
        db.grupos = db.grupos.filter(g => g !== m.chat);
        guardarDB(db);
        return m.reply('🛑 *Modo Clan Desactivado* en este grupo.');
    }

    // --- SISTEMA DE PERFILES ---
    if (command === 'setperfil') {
        if (!text) return m.reply(`⚠️ Formato incorrecto. Usa:\n*${usedPrefix}setperfil Nombre | ID Garena | Rango*`);
        let partes = text.split('|').map(p => p.trim());
        if (partes.length < 3) return m.reply('⚠️ Faltan datos. Usa el formato: Nombre | ID | Rango');

        db.perfiles[m.sender] = { nombre: partes[0], idGarena: partes[1], rango: partes[2] };
        guardarDB(db);
        return m.reply(`✅ *Perfil guardado con éxito.*\n👤 Nombre: ${partes[0]}\n🆔 ID: ${partes[1]}\n🏆 Rango: ${partes[2]}`);
    }

    if (command === 'perfil') {
        let user = m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : m.sender;
        let perfil = db.perfiles[user];
        if (!perfil) return m.reply('❌ Ese usuario aún no ha registrado su perfil. Dile que use `.setperfil`.');
        return m.reply(`🪪 *PERFIL DE JUGADOR*\n\n👤 *Nombre:* ${perfil.nombre}\n🆔 *ID Garena:* ${perfil.idGarena}\n🏆 *Rango:* ${perfil.rango}`);
    }

    // --- SISTEMA DE SALAS (ENCUESTA) ---
    if (command === 'abrir-sala' || command === 'abrirsala') {
        if (db.salas[m.chat]) return m.reply('⚠️ Ya hay una encuesta activa en este grupo.');
        
        db.salas[m.chat] = { host: m.sender, jugadores: [] };
        guardarDB(db);

        return conn.sendMessage(m.chat, { 
            text: `📊 *¡ENCUESTA DE REGISTRO ABIERTA!* 📊\n\n@${m.sender.split('@')[0]} ha iniciado el registro para la próxima partida.\n\nPara anotarte, "vota" escribiendo tu ID de Garena así:\n👉 *.unirse TU_ID*\n\n_Ejemplo: .unirse 123456789_\n\n¡La encuesta se cerrará cuando el anfitrión lo decida! ⏳`,
            mentions: [m.sender]
        });
    }

    if (command === 'unirse' || command === 'entrar') {
        if (!db.salas[m.chat]) return m.reply('❌ No hay ninguna encuesta abierta.');
        
        let sala = db.salas[m.chat];
        if (sala.jugadores.includes(m.sender)) return m.reply('⚠️ Ya estás anotado, no puedes votar dos veces.');

        let idGarena = text ? text.replace(/[^0-9]/g, '') : null; // Limpia cualquier espacio o símbolo

        if (!idGarena) {
            if (db.perfiles[m.sender] && db.perfiles[m.sender].idGarena) {
                idGarena = db.perfiles[m.sender].idGarena;
            } else {
                return m.reply(`⚠️ Necesito tu ID. Escribe:\n*${usedPrefix}unirse TU_ID*`);
            }
        } else {
            if (!db.perfiles[m.sender]) {
                db.perfiles[m.sender] = { nombre: m.pushName || "Jugador", idGarena: idGarena, rango: "Sin rango" };
            } else {
                db.perfiles[m.sender].idGarena = idGarena;
            }
        }

        sala.jugadores.push(m.sender);
        guardarDB(db);

        return conn.sendMessage(m.chat, { 
            text: `🗳️ *Voto registrado.*\n@${m.sender.split('@')[0]} se ha unido.\n🆔 ID: *${idGarena}*\n(${sala.jugadores.length} personas anotadas)`,
            mentions: [m.sender]
        });
    }

    if (command === 'cerrar-sala' || command === 'cerrarsala' || command === 'iniciar-sala') {
        if (!db.salas[m.chat]) return m.reply('❌ No hay ninguna encuesta activa.');

        let sala = db.salas[m.chat];
        if (sala.jugadores.length === 0) {
            delete db.salas[m.chat];
            guardarDB(db);
            return m.reply('❌ Nadie se anotó. La encuesta ha sido cancelada.');
        }

        let listaTexto = `🏁 *¡ENCUESTA CERRADA!* 🏁\n\nEstos son los jugadores confirmados para la partida:\n\n`;
        let menciones = [];

        sala.jugadores.forEach((user, index) => {
            menciones.push(user);
            let perfil = db.perfiles[user];
            listaTexto += `${index + 1}. @${user.split('@')[0]} (${perfil ? perfil.nombre : 'Jugador'})\n   🆔 ID: *${perfil ? perfil.idGarena : 'No registrado'}*\n`;
        });

        listaTexto += `\n👑 *Anfitrión:* @${sala.host.split('@')[0]}\n\n👉 *Esperen a que el anfitrión mande el ID y la contraseña de la sala.* 🔥🎮`;
        menciones.push(sala.host);

        delete db.salas[m.chat];
        guardarDB(db);

        return conn.sendMessage(m.chat, { text: listaTexto, mentions: menciones });
    }

    if (command === 'sala' || command === 'lobby') {
        if (!text || !text.includes('|')) {
            return m.reply(`⚠️ Formato incorrecto. Escribe el ID y la contraseña separados por un "|".\nEjemplo:\n*${usedPrefix}sala 987654321 | 123*`);
        }

        let partes = text.split('|').map(p => p.trim());
        let idGarena = partes[0];
        let password = partes[1];

        let textoAlerta = `🚨 *¡LA SALA DE GARENA ESTÁ LISTA!* 🚨\n\n` +
            `Aquí están los datos para entrar:\n\n` +
            `🆔 *ID de la Sala:* \`${idGarena}\`\n` +
            `🔑 *Contraseña:* \`${password}\`\n\n` +
            `👉 *Instrucciones:* Abran Free Fire > Sala Personalizada > Ingresen el ID y la Contraseña.\n\n` +
            `¡El anfitrión los está esperando! Entren ya. 🔥🎮`;

        return conn.sendMessage(m.chat, { text: textoAlerta });
    }

    if (command === 'cancelar-sala') {
        if (!db.salas[m.chat]) return m.reply('❌ No hay sala abierta.');
        delete db.salas[m.chat];
        guardarDB(db);
        return m.reply('🛑 La encuesta ha sido cancelada por el anfitrión.');
    }

    // --- EXTRAS ---
    if (command === 'guerra' || command === 'alerta') {
        let mensajeGuerra = `🚨 *¡ATENCIÓN CLAN!* 🚨\n\n@${m.sender.split('@')[0]} ha convocado a todos a la batalla.\n\n⚔️ ¡Entren a Garena YA! 🏆🔥`;
        return conn.sendMessage(m.chat, { text: mensajeGuerra, mentions: [m.sender] });
    }

    if (command === 'dado') {
        let numero = Math.floor(Math.random() * 6) + 1;
        return m.reply(`🎲 @${m.sender.split('@')[0]} ha lanzado el dado y sacó un *${numero}*.`);
    }
};

// LÓGICA DE RECORDATORIOS AUTOMÁTICOS (Lunes, Jueves, Sábado a las 9:00 AM)
setInterval(async () => {
    let db = leerDB();
    if (db.grupos.length === 0) return;
    const ahora = new Date();
    const dia = ahora.getDay(); 
    const hora = ahora.getHours();
    const minutos = ahora.getMinutes();
    const fechaHoy = ahora.toDateString(); 

    if (db.ultimoEnvio === fechaHoy) return;

    if (hora === 9 && minutos === 0) { 
        let mensaje = null;
        if (dia === 1) mensaje = "🎯 *¡INICIO DE SEMANA, EQUIPO!* 🎯\n\nRecuerden que la meta mínima es llegar a las *7000 medallas*. ¡A darle! 🔥🎮";
        else if (dia === 4) mensaje = "⚔️ *¡ALERTA DE BATALLA DE CLANES!* ⚔️\n\nHoy es Jueves de batalla. ¡Conéctense! 🏆🔥";
        else if (dia === 6) mensaje = "⚔️ *¡SEGUNDA BATALLA DE LA SEMANA!* ⚔️\n\nEs Sábado, toca darlo todo por el clan. ¡Entren a la sala! 🛡️🎮";

        if (mensaje) {
            for (let grupo of db.grupos) {
                try { 
                    if (global.sock) await global.sock.sendMessage(grupo, { text: mensaje }); 
                } catch (e) {}
            }
            db.ultimoEnvio = fechaHoy;
            guardarDB(db);
        }
    }
}, 60000);

// FUNCIÓN DE BIENVENIDA (Llamada desde index.js)
handler.bienvenida = async function (conn, groupId, usuarioNuevo) {
    let db = leerDB();
    if (!db.grupos.includes(groupId)) return; 
    const textoBienvenida = `👋 *¡Bienvenido al Clan, @${usuarioNuevo.split('@')[0]}!* 👋\n\n` +
        `Registra tu ID con:\n👉 *.setperfil TuNombre | TuID | TuRango*\n\n¡Prepárate para las batallas! 🎮🏆`;
    await conn.sendMessage(groupId, { text: textoBienvenida, mentions: [usuarioNuevo] });
};

handler.command = /^(activar-clan|desactivar-clan|setperfil|perfil|abrir-sala|abrirsala|unirse|entrar|cerrar-sala|cerrarsala|iniciar-sala|iniciarsala|cancelar-sala|sala|lobby|guerra|alerta|dado|menu-clan|menuclan)$/i;
module.exports = handler;
