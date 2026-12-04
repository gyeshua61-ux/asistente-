// plugins/clanes-usuarios.js
const { leerMiembros, guardarMiembros, leerConfig, leerActividad, leerLogros, obtenerRango, LOGROS_DEF, desbloquearLogro, sumarPuntos, obtenerRanking, obtenerSalaActiva, generarMenuText, generarPerfilText, generarAjenoText, generarRankingText, generarPremiosText, generarStatsText } = require('../utils/clanes-utils');

let handler = async (m, { conn, text, command, usedPrefix }) => {
  const config = leerConfig(), miembros = leerMiembros();
  
  if (command === 'menu-clan' || command === 'menuclan' || command === 'ayuda-clan') return m.reply(generarMenuText(miembros, leerActividad(), obtenerSalaActiva(m.chat), usedPrefix));

  if (command === 'registrar') {
    if (!m.isGroup) return m.reply('⚠️ Solo en grupos.');
    let numero = m.sender.split('@')[0], idGarena = '';
    if (text && text.includes('|')) { const [n, id] = text.split('|').map(s => (s || '').replace(/\D/g, '')); numero = n || numero; idGarena = id || ''; } else if (text) idGarena = text.replace(/\D/g, '');
    if (!idGarena) return m.reply(`⚠️ *Formato:*\n👉 *${usedPrefix}registrar TU_ID_GARENA*`);
    const jid = numero + '@s.whatsapp.net', esNuevo = !miembros[jid];
    miembros[jid] = { numero, nombre: m.pushName || miembros[jid]?.nombre || 'Jugador', idGarena, rango: miembros[jid]?.rango || 'Sin rango', fechaRegistro: miembros[jid]?.fechaRegistro || new Date().toISOString() };
    guardarMiembros(miembros);
    if (esNuevo) { sumarPuntos(m.sender, m.pushName, 5, 'registro'); desbloquearLogro(m.sender, 'primer_registro'); }
    const rango = obtenerRango((leerActividad().usuarios[m.sender]?.puntosTotal) || 0);
    return conn.sendMessage(m.chat, { text: `${esNuevo ? '🎉 *¡REGISTRO EXITOSO!*' : '✅ *Perfil actualizado.*'}\n\n@${numero}\n👤 ${miembros[jid].nombre}\n🆔 ID: *${idGarena}*\n${rango.emoji} Rango: *${rango.nombre}*\n${esNuevo ? '\n💎 +5 puntos' : ''}`, mentions: [jid] });
  }

  if (command === 'miperfil') {
    if (!miembros[m.sender]) return m.reply(`❌ No estás registrado.\nUsa *${usedPrefix}registrar TU_ID*`);
    const act = leerActividad(), u = act.usuarios[m.sender] || {}, logros = leerLogros()[m.sender] || [];
    return m.reply(generarPerfilText(miembros[m.sender], u, obtenerRango(u.puntosTotal || 0), logros));
  }

  if (command === 'perfil') {
    const target = m.mentionedJid?.[0] || (text ? text.replace(/\D/g, '') + '@s.whatsapp.net' : null);
    if (!target || !miembros[target]) return m.reply('❌ Usuario no válido o no registrado.');
    const u = leerActividad().usuarios[target] || {}, logros = leerLogros()[target] || [];
    return m.reply(generarAjenoText(miembros[target], u, obtenerRango(u.puntosTotal || 0), logros));
  }

  if (command === 'miembros') {
    const lista = Object.entries(miembros);
    if (lista.length === 0) return m.reply('📋 Sin miembros aún.');
    const act = leerActividad(); let txt = `📋 *CATÁLOGO (${lista.length})*\n\n`;
    lista.slice(0, 30).forEach(([jid, p], i) => { txt += `${i + 1}. *${p.nombre}* ${obtenerRango((act.usuarios[jid]?.puntosTotal) || 0).emoji}\n   📱 ${p.numero} · 🆔 ${p.idGarena}\n`; });
    if (lista.length > 30) txt += `\n_...y ${lista.length - 30} más._`;
    return m.reply(txt.trim());
  }

  if (command === 'desregistrar') {
    if (!miembros[m.sender]) return m.reply('❌ No estás registrado.');
    delete miembros[m.sender]; guardarMiembros(miembros);
    return m.reply('✅ Te has desregistrado del clan. Puedes volver con *.registrar TU_ID*');
  }

  if (command === 'ranking' || command === 'top10') {
    const top = obtenerRanking(10);
    if (top.length === 0) return m.reply('📊 Sin actividad esta semana aún.');
    return conn.sendMessage(m.chat, { text: generarRankingText(top), mentions: top.map(u => u.jid) });
  }

  if (command === 'premios') {
    const top = obtenerRanking(3);
    if (top.length === 0) return m.reply('📊 Sin actividad esta semana aún.');
    return conn.sendMessage(m.chat, { text: generarPremiosText(top), mentions: top.map(u => u.jid) });
  }

  if (command === 'racha') {
    const u = leerActividad().usuarios[m.sender];
    if (!u || !u.racha) return m.reply('🔥 Sin racha aún.');
    const emoji = u.racha >= 30 ? '🔥🔥🔥' : u.racha >= 7 ? '🔥🔥' : u.racha >= 3 ? '🔥' : '✨';
    return m.reply(`${emoji} *Racha: ${u.racha} día(s)*\n⭐ Pts semana: ${u.puntosSemana || 0}\n🏅 Total: ${u.puntosTotal || 0}`);
  }

  if (command === 'mislogros') {
    const logros = leerLogros()[m.sender] || [];
    let txt = `🎖️ *TUS LOGROS* (${logros.length}/${Object.keys(LOGROS_DEF).length})\n\n`;
    if (logros.length === 0) return m.reply(txt + '_Sin logros aún._');
    logros.forEach(l => { const L = LOGROS_DEF[l]; if (L) txt += `${L.emoji} *${L.nombre}*\n`; });
    return m.reply(txt.trim());
  }

  if (command === 'historial') {
    const act = leerActividad();
    if (!act.historico || act.historico.length === 0) return m.reply('📜 Sin histórico aún.');
    let txt = `📜 *HISTORIAL*\n\n`;
    act.historico.slice(-5).reverse().forEach(h => { txt += `📅 *Semana ${h.semana}*\n`; h.ranking.slice(0, 3).forEach((r, i) => { txt += `   ${['🥇', '🥈', '🥉'][i]} ${r.nombre} — ${r.puntos} pts\n`; }); txt += `\n`; });
    return m.reply(txt.trim());
  }

  if (command === 'stats') return m.reply(generarStatsText(miembros, leerActividad(), leerLogros(), config));
};

handler.command = /^(menu-clan|menuclan|ayuda-clan|registrar|miperfil|perfil|miembros|desregistrar|ranking|top10|premios|racha|mislogros|historial|stats)$/i;
handler.tags = ['clanes'];
module.exports = handler;
