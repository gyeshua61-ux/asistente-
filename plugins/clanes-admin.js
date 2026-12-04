// plugins/clanes-admin.js
const fs = require('fs'); const path = require('path');
const { leerMiembros, guardarMiembros, leerConfig, guardarConfig, leerActividad, guardarActividad, leerLogros, leerBotin, guardarBotin, getLunesActual, fechaHoy, fechaHoraStr, verificarResetSemanal, backupDiario, sumarPuntos } = require('../utils/clanes-utils');

let handler = async (m, { conn, text, command, usedPrefix }) => {
  if (!m.isGroup) return m.reply('⚠️ Solo en grupos.');
  const config = leerConfig(), miembros = leerMiembros();
  let isAdmin = false;
  try { const meta = await conn.groupMetadata(m.chat); const p = meta.participants.find(x => x.id === m.sender); isAdmin = p && (p.admin === 'admin' || p.admin === 'superadmin'); } catch (e) {}
  if (!isAdmin) return m.reply('❌ Solo admins.');

  if (command === 'activar-clan') { if (!config.grupos.includes(m.chat)) { config.grupos.push(m.chat); guardarConfig(config); } return m.reply('🛡️ *Modo Clan Activado.*'); }
  if (command === 'desactivar-clan') { config.grupos = config.grupos.filter(g => g !== m.chat); guardarConfig(config); return m.reply('🛑 *Modo Clan Desactivado.*'); }
  if (command === 'setmeta') { const n = parseInt(text); if (!n || n < 100) return m.reply(`⚠️ Uso: ${usedPrefix}setmeta 7000`); config.metas.lunes = n; guardarConfig(config); return m.reply(`✅ Meta: *${n.toLocaleString()} medallas*.`); }
  if (command === 'reset-semana') { const act = leerActividad(); for (const jid of Object.keys(act.usuarios || {})) act.usuarios[jid].puntosSemana = 0; act.semanaActual = getLunesActual(); guardarActividad(act); return m.reply('✅ Puntos reseteados.'); }
  if (command === 'exportar') { const lista = Object.values(miembros); if (lista.length === 0) return m.reply('📋 Sin miembros.'); let txt = `📋 *CLAN — ${lista.length} MIEMBROS*\n\n`; lista.forEach((p, i) => { txt += `${i + 1}. ${p.nombre} | ${p.numero} | ID: ${p.idGarena}\n`; }); return m.reply(txt); }
  if (command === 'limpiar-inactivos') {
    const act = leerActividad(), ahora = Date.now(), inactivos = [];
    for (const [jid, mInfo] of Object.entries(miembros)) { const u = act.usuarios[jid]; const ultimaAct = u?.ultimaFechaRacha ? new Date(u.ultimaFechaRacha).getTime() : new Date(mInfo.fechaRegistro).getTime(); const dias = Math.floor((ahora - ultimaAct) / 86400000); if (dias > 30) inactivos.push({ jid, nombre: mInfo.nombre, dias }); }
    if (inactivos.length === 0) return m.reply('✅ No hay inactivos >30 días.');
    inactivos.forEach(x => { delete miembros[x.jid]; }); guardarMiembros(miembros); return m.reply(`🧹 *LIMPIEZA EJECUTADA*\n\nEliminados: ${inactivos.length}`);
  }
  if (command === 'diagnostico') {
    const stats = { miembros: Object.keys(miembros).length, grupos: config.grupos.length, salas: Object.values(config.salas).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0), backups: fs.existsSync(path.join(__dirname, '..', 'database', 'clanes', 'backups')) ? fs.readdirSync(path.join(__dirname, '..', 'database', 'clanes', 'backups')).filter(f => f.startsWith('backup_')).length : 0 };
    return m.reply(`🩺 *DIAGNÓSTICO*\n\n👥 Miembros: ${stats.miembros}\n📁 Grupos activos: ${stats.grupos}\n🎮 Salas totales: ${stats.salas}\n💾 Backups guardados: ${stats.backups}\n⏰ Hora servidor: ${fechaHoraStr()}\n✅ Sistema operativo`);
  }
  if (command === 'botin') {
    const botin = leerBotin();
    if (!text) { let txt = `🎁 *BOTÍN — ÚLTIMAS ENTREGAS*\n\n`; if (botin.entregas.length === 0) return m.reply(txt + '_Sin entregas aún._'); botin.entregas.slice(-10).reverse().forEach(e => { txt += `• ${e.premio} → ${e.nombre}\n`; }); return m.reply(txt); }
    const partes = text.split(/\s+/);
    if (partes[0] === 'otorgar') {
      const target = m.mentionedJid?.[0] || (partes[1] ? partes[1].replace(/\D/g, '') + '@s.whatsapp.net' : null); const premio = partes.slice(2).join(' ');
      if (!target || !premio) return m.reply(`⚠️ Uso: ${usedPrefix}botin otorgar @user premio`);
      botin.entregas.push({ jid: target, nombre: miembros[target]?.nombre || 'Jugador', premio, fecha: new Date().toISOString(), otorgadoPor: m.sender }); guardarBotin(botin);
      return conn.sendMessage(m.chat, { text: `🎁 *PREMIO OTORGADO*\n\n@${target.split('@')[0]}\n🏆 ${premio}`, mentions: [target] });
    }
  }
};

// --- EVENTOS (Mensajes, Reloj, Bienvenida) ---
handler.before = async function (m) {
  if (!m.isGroup || m.fromMe || !m.text) return false;
  if (/^[.#/!]/.test(m.text)) return false;
  if (!leerConfig().grupos.includes(m.chat)) return false;
  if (!leerMiembros()[m.sender]) return false;
  sumarPuntos(m.sender, m.pushName, 1, 'mensaje');
  return false;
};

if (global.__clanTimer) clearInterval(global.__clanTimer);
global.__clanTimer = setInterval(async () => {
  verificarResetSemanal(); backupDiario();
  const config = leerConfig(); if (config.grupos.length === 0) return;
  const ahora = new Date(), dia = ahora.getDay(), hora = ahora.getHours(), hoyStr = fechaHoy();
  
  if (hora >= 9 && config.ultimoEnvio?.[dia] !== hoyStr) {
    let mensaje = null;
    if (dia === 1) mensaje = `🎯 *¡INICIO DE SEMANA!* 🎯\n\nObjetivo: *${(config.metas?.lunes || 7000).toLocaleString()} MEDALLAS*. 🏆\n\n👉 Regístrate: *.registrar TU_ID*`;
    else if (dia === 4) mensaje = `⚔️ *¡BATALLA DE CLANES!* ⚔️\n\n👉 Conéctense a Free Fire YA\n👉 Entren a la sala\n👉 ¡A por la victoria! 🛡️`;
    else if (dia === 6) mensaje = `⚔️ *¡SEGUNDA BATALLA!* ⚔️\n\n👉 Conéctense a Free Fire YA\n👉 Coordinen la sala\n👉 ¡A darlo todo! 💪`;
    if (mensaje) {
      for (const grupo of config.grupos) { try { if (global.sock) await global.sock.sendMessage(grupo, { text: mensaje }); } catch (e) {} }
      config.ultimoEnvio = config.ultimoEnvio || {}; config.ultimoEnvio[dia] = hoyStr; guardarConfig(config);
    }
  }
  let cambios = false;
  for (const [grupoId, salasArr] of Object.entries(config.salas || {})) {
    if (!Array.isArray(salasArr)) continue;
    for (let i = salasArr.length - 1; i >= 0; i--) {
      const sala = salasArr[i]; if (!sala.activa) continue;
      const difMin = (new Date(sala.fecha + 'T' + sala.hora + ':00') - ahora) / 60000;
      if (difMin > 25 && difMin <= 30 && !sala.avisoPrevio) { sala.avisoPrevio = true; cambios = true; let aviso = `⏰ *¡FALTAN 30 MINUTOS!* ⏰\n\nLa sala empieza a las *${sala.hora}*.\n\n🆔 \`${sala.idSala || 'Sin ID'}\`\n📊 ${sala.jugadores.length}/${sala.cupos}`; try { if (global.sock) await global.sock.sendMessage(grupoId, { text: aviso }); } catch (e) {} }
      if (difMin >= -5 && difMin <= 5 && !sala.avisoHora) { sala.avisoHora = true; cambios = true; let aviso = `🚨 *¡ES LA HORA!* 🚨\n\n🆔 \`${sala.idSala || 'Sin ID'}\`\n\n¡Entren a Free Fire! 🔥🎮`; try { if (global.sock) await global.sock.sendMessage(grupoId, { text: aviso, mentions: sala.jugadores.map(j => j.jid) }); } catch (e) {} }
      if (difMin < -180) { salasArr.splice(i, 1); cambios = true; }
    }
  }
  if (cambios) guardarConfig(config);
}, 60000);

handler.bienvenida = async function (conn, groupId, usuarioNuevo) {
  const config = leerConfig(); if (!config.grupos.includes(groupId)) return;
  const numero = usuarioNuevo.split('@')[0], ya = leerMiembros()[usuarioNuevo];
  if (ya) return conn.sendMessage(groupId, { text: `👋 *¡Bienvenido de vuelta, ${ya.nombre}!*\n\n@${numero}\n🆔 ${ya.idGarena}\n\n👉 Anótate con *.anotarme*`, mentions: [usuarioNuevo] }).catch(()=>{});
  const texto = `🎉 *¡BIENVENIDO AL CLAN, @${numero}!* 🎉\n\n*REGÍSTRATE:*\n👉 *.registrar TU_ID_GARENA*\n\n📅 *DÍAS:* Lunes (Meta), Jueves y Sábado (Guerra)\n💎 +1 pt/mensaje · +5 registro · +5 anotarse`;
  try { await conn.sendMessage(groupId, { text: texto, mentions: [usuarioNuevo] }); } catch (e) {}
};

handler.command = /^(activar-clan|desactivar-clan|setmeta|reset-semana|exportar|limpiar-inactivos|diagnostico|botin)$/i;
handler.tags = ['clanes'];
module.exports = handler;
