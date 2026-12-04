// plugins/clanes-salas.js
const { leerMiembros, guardarMiembros, leerConfig, guardarConfig, leerActividad, sumarPuntos, parsearDia, parsearHora, proximaFecha, obtenerSalas, obtenerSalaActiva, guardarSalas } = require('../utils/clanes-utils');

let handler = async (m, { conn, text, command, usedPrefix }) => {
  if (!m.isGroup) return m.reply('⚠️ Solo en grupos.');
  const config = leerConfig(), miembros = leerMiembros();
  let isAdmin = false;
  try { const meta = await conn.groupMetadata(m.chat); const p = meta.participants.find(x => x.id === m.sender); isAdmin = p && (p.admin === 'admin' || p.admin === 'superadmin'); } catch (e) {}

  if (command === 'agendar') {
    if (!isAdmin) return m.reply('❌ Solo admins.');
    if (!text) return m.reply(`📅 *Cómo agendar:*\n👉 *${usedPrefix}agendar DÍA HORA | CUPOS*\n👉 *${usedPrefix}agendar DÍA HORA | CUPOS | ID | PASS*\n\n*Ejemplos:*\n• ${usedPrefix}agendar sábado 8pm | 8\n• ${usedPrefix}agendar viernes 21:00 | 8 | 987654 | pass123`);
    const partes = text.split('|').map(p => p.trim());
    if (partes.length < 2) return m.reply('⚠️ Falta info. Uso: *.agendar lunes 20:00 | 8*');
    const dia = parsearDia(partes[0]), hora = parsearHora(partes[0]);
    if (!dia || !hora) return m.reply('❌ Día u hora no válidos. Usa: lunes... y 20:00 o 8pm.');
    const cupos = parseInt(partes[1].replace(/\D/g, ''));
    if (!cupos || cupos < 2 || cupos > 50) return m.reply('❌ Cupos entre 2 y 50.');
    const nuevaSala = { id: `sala_${Date.now()}`, activa: true, abierta: true, dia: dia.nombre, diaNum: dia.num, hora, fecha: proximaFecha(dia.num, hora).toISOString().split('T')[0], cupos, idSala: partes[2] || '', password: partes[3] || '', jugadores: [], creadaPor: m.sender, fechaCreacion: new Date().toISOString(), avisoPrevio: false, avisoHora: false };
    const salas = obtenerSalas(m.chat); salas.push(nuevaSala); guardarSalas(m.chat, salas);
    return m.reply(`✅ *SALA AGENDADA* ✅\n\n📅 *${dia.nombre}* ${nuevaSala.fecha}\n⏰ ${hora}\n👥 Cupos: *${cupos}*\n\n👉 Anótense: *${usedPrefix}anotarme TU_ID*\n\n_Salas activas: ${salas.length}_`);
  }

  if (command === 'anotarme' || command === 'anotar') {
    const salas = obtenerSalas(m.chat);
    const sala = salas.find(s => s.activa && s.abierta && s.jugadores.length < s.cupos && s.jugadores.every(j => j.jid !== m.sender));
    if (!sala) return m.reply('❌ Sala llena o registro cerrado.');
    let idGarena = text ? text.replace(/\D/g, '') : null;
    if (!idGarena) { if (!miembros[m.sender]?.idGarena) return m.reply(`⚠️ Necesito tu ID.\n👉 *${usedPrefix}anotarme TU_ID*`); idGarena = miembros[m.sender].idGarena; }
    if (!miembros[m.sender]) { miembros[m.sender] = { numero: m.sender.split('@')[0], nombre: m.pushName || 'Jugador', idGarena, rango: 'Sin rango', fechaRegistro: new Date().toISOString() }; guardarMiembros(miembros); }
    sala.jugadores.push({ jid: m.sender, nombre: m.pushName || miembros[m.sender].nombre, idGarena, horaAnotacion: new Date().toISOString() });
    guardarSalas(m.chat, salas); sumarPuntos(m.sender, m.pushName, 5, 'sala');
    const quedan = sala.cupos - sala.jugadores.length;
    return conn.sendMessage(m.chat, { text: `✅ *¡Anotado!*\n\n@${m.sender.split('@')[0]}\n🆔 *${idGarena}*\n\n📊 *${sala.jugadores.length}/${sala.cupos}*\n${quedan === 0 ? '🔥 *¡SALA LLENA!*' : `_${quedan} cupo(s) disponibles_`}\n📅 ${sala.dia} a las ${sala.hora}\n💎 +5 puntos`, mentions: [m.sender] });
  }

  if (command === 'salir' || command === 'salirme') {
    const salas = obtenerSalas(m.chat); let removido = false;
    for (const s of salas) { const idx = s.jugadores.findIndex(j => j.jid === m.sender); if (idx !== -1) { s.jugadores.splice(idx, 1); removido = true; } }
    if (!removido) return m.reply('⚠️ No estás en ninguna sala.');
    guardarSalas(m.chat, salas); return m.reply('✅ Te saliste de la(s) sala(s).');
  }

  if (command === 'sala') {
    const salas = obtenerSalas(m.chat);
    if (!text) {
      if (salas.length === 0) return m.reply(`📭 Sin salas.\nAdmin: *${usedPrefix}agendar lunes 20:00 | 8*`);
      let txt = `🎮 *SALAS AGENDADAS (${salas.length})*\n\n`; const menc = [];
      salas.forEach((s, idx) => { txt += `*[${idx + 1}] ${s.dia} ${s.fecha} · ${s.hora}*\n   👥 ${s.jugadores.length}/${s.cupos} · ${s.abierta ? '✅ Abierta' : '🔒 Cerrada'}\n`; if (s.idSala) txt += `   🆔 ${s.idSala}${s.password ? ` · 🔑 ${s.password}` : ''}\n`; s.jugadores.slice(0, 3).forEach(j => { menc.push(j.jid); txt += `   • @${j.jid.split('@')[0]}\n`; }); txt += `\n`; });
      return conn.sendMessage(m.chat, { text: txt.trim(), mentions: menc });
    }
    if (!isAdmin) return m.reply('❌ Solo admins.');
    const sub = text.toLowerCase().trim().split(/\s+/); const accion = sub[0]; const sala = salas[0];
    if (!sala) return m.reply('❌ No hay sala activa.');
    if (accion === 'id') { const resto = text.slice(accion.length + 1).trim().split('|').map(p => p.trim()); sala.idSala = resto[0]; if (resto[1]) sala.password = resto[1]; guardarSalas(m.chat, salas); return m.reply(`✅ ID/Pass guardados.`); }
    if (accion === 'cerrar') { sala.abierta = false; guardarSalas(m.chat, salas); return m.reply('🔒 Registro cerrado.'); }
    if (accion === 'abrir') { sala.abierta = true; guardarSalas(m.chat, salas); return m.reply('🔓 Registro abierto.'); }
    if (accion === 'cancelar') { guardarSalas(m.chat, salas.filter(s => s.id !== sala.id)); return m.reply('🛑 Sala cancelada.'); }
    if (accion === 'forzar') { const menc = sala.jugadores.map(j => j.jid); return conn.sendMessage(m.chat, { text: `🚨 *AVISO DE SALA* 🚨\n\n📅 ${sala.dia} ${sala.fecha} · ${sala.hora}\n🆔 \`${sala.idSala || 'Sin ID'}\`\n👥 ${sala.jugadores.length}/${sala.cupos}`, mentions: menc }); }
    return m.reply(`📖 *Comandos:*\n• *${usedPrefix}sala*\n• *${usedPrefix}sala id 123 | pass*\n• *${usedPrefix}sala cerrar / abrir / cancelar / forzar*`);
  }

  if (command === 'proximas') {
    const salas = obtenerSalas(m.chat); if (salas.length === 0) return m.reply('📭 Sin salas programadas.');
    const ahora = new Date(); let txt = `📅 *PRÓXIMAS SALAS*\n\n`;
    salas.forEach(s => { const difMin = Math.round((new Date(s.fecha + 'T' + s.hora + ':00') - ahora) / 60000); txt += `🎮 *${s.dia} ${s.hora}*\n   ⏰ Faltan ${difMin > 1440 ? `${Math.floor(difMin / 1440)}d` : difMin > 60 ? `${Math.floor(difMin / 60)}h` : `${Math.max(0, difMin)}m`} · 👥 ${s.jugadores.length}/${s.cupos}\n\n`; });
    return m.reply(txt.trim());
  }

  if (command === 'sorteo') {
    const sala = obtenerSalaActiva(m.chat); if (!sala || sala.jugadores.length === 0) return m.reply('❌ No hay anotados.');
    const ganador = sala.jugadores[Math.floor(Math.random() * sala.jugadores.length)];
    return conn.sendMessage(m.chat, { text: `🎲 *¡SORTEO!* 🎲\n\nEntre *${sala.jugadores.length}* anotados...\n\n🎉 Ganador: @${ganador.jid.split('@')[0]}\n🆔 ${ganador.idGarena}`, mentions: [ganador.jid] });
  }

  if (command === 'sorteo-todos') {
    if (!isAdmin) return m.reply('❌ Solo admins.');
    const jids = Object.keys(miembros); if (jids.length === 0) return m.reply('❌ Sin miembros.');
    const ganador = jids[Math.floor(Math.random() * jids.length)];
    return conn.sendMessage(m.chat, { text: `🎲 *SORTEO GLOBAL* 🎲\n\n🎉 Ganador: @${ganador.split('@')[0]}\n👤 ${miembros[ganador].nombre}`, mentions: [ganador] });
  }

  if (command === 'guerra' || command === 'alerta') return conn.sendMessage(m.chat, { text: `🚨 *¡ATENCIÓN CLAN!* 🚨\n\n@${m.sender.split('@')[0]} convoca a todos.\n\n⚔️ ¡Entren a Garena YA! 🏆🔥`, mentions: [m.sender] });
  if (command === 'dado') return m.reply(`🎲 @${m.sender.split('@')[0]} sacó *${Math.floor(Math.random() * 6) + 1}*.`, { mentions: [m.sender] });
};

handler.command = /^(agendar|anotarme|anotar|salir|salirme|sala|proximas|sorteo|sorteo-todos|guerra|alerta|dado)$/i;
handler.tags = ['clanes'];
module.exports = handler;
