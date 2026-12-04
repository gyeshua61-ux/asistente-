// utils/clanes-utils.js
const fs = require('fs');
const path = require('path');

const DB_DIR         = path.join(__dirname, '..', 'database', 'clanes');
const BACKUP_DIR     = path.join(DB_DIR, 'backups');
const MIEMBROS_FILE  = path.join(DB_DIR, 'miembros.json');
const CONFIG_FILE    = path.join(DB_DIR, 'config.json');
const ACTIVIDAD_FILE = path.join(DB_DIR, 'actividad.json');
const LOGROS_FILE    = path.join(DB_DIR, 'logros.json');
const BOTIN_FILE     = path.join(DB_DIR, 'botin.json');
const LEGACY_FILE    = path.join(__dirname, '..', 'db_clanes.json');

[DB_DIR, BACKUP_DIR].forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });

function leerJSON(file, def) {
  try {
    if (!fs.existsSync(file)) return def;
    const raw = fs.readFileSync(file, 'utf-8').trim();
    if (!raw) return def;
    return JSON.parse(raw);
  } catch (e) {
    console.log(`⚠️ ${path.basename(file)} corrupto, reparando...`);
    try { fs.writeFileSync(file + '.corrupto_' + Date.now(), fs.readFileSync(file, 'utf-8')); } catch (_) {}
    return def;
  }
}
function guardarJSON(file, data) {
  try {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  } catch (e) { console.log('Error guardando:', e.message); }
}

const leerMiembros    = () => leerJSON(MIEMBROS_FILE, {});
const guardarMiembros = (d) => guardarJSON(MIEMBROS_FILE, d);

const configDefault = () => ({ grupos: [], ultimoEnvio: {}, salas: {}, metas: { lunes: 7000 } });
const leerConfig    = () => leerJSON(CONFIG_FILE, configDefault());
const guardarConfig = (d) => guardarJSON(CONFIG_FILE, d);

const actividadDefault = () => ({ semanaActual: getLunesActual(), usuarios: {}, historico: [] });
const leerActividad    = () => leerJSON(ACTIVIDAD_FILE, actividadDefault());
const guardarActividad = (d) => guardarJSON(ACTIVIDAD_FILE, d);

const leerLogros    = () => leerJSON(LOGROS_FILE, {});
const guardarLogros = (d) => guardarJSON(LOGROS_FILE, d);

const leerBotin    = () => leerJSON(BOTIN_FILE, { entregas: [] });
const guardarBotin = (d) => guardarJSON(BOTIN_FILE, d);

function getLunesActual() {
  const hoy = new Date();
  const dia = hoy.getDay();
  const diff = dia === 0 ? -6 : 1 - dia;
  const lunes = new Date(hoy);
  lunes.setDate(hoy.getDate() + diff);
  lunes.setHours(0, 0, 0, 0);
  return lunes.toISOString().split('T')[0];
}
function fechaHoy() { return new Date().toISOString().split('T')[0]; }
function fechaHoraStr(d = new Date()) { return d.toLocaleString('es-VE', { timeZone: 'America/Caracas' }); }

const DIAS_MAP = {
  'lunes': { num: 1, nombre: 'Lunes' }, 'lun': { num: 1, nombre: 'Lunes' },
  'martes': { num: 2, nombre: 'Martes' }, 'mar': { num: 2, nombre: 'Martes' },
  'miercoles': { num: 3, nombre: 'Miércoles' }, 'mie': { num: 3, nombre: 'Miércoles' },
  'jueves': { num: 4, nombre: 'Jueves' }, 'jue': { num: 4, nombre: 'Jueves' },
  'viernes': { num: 5, nombre: 'Viernes' }, 'vie': { num: 5, nombre: 'Viernes' },
  'sabado': { num: 6, nombre: 'Sábado' }, 'sab': { num: 6, nombre: 'Sábado' },
  'domingo': { num: 0, nombre: 'Domingo' }, 'dom': { num: 0, nombre: 'Domingo' }
};
function parsearDia(texto) {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [k, v] of Object.entries(DIAS_MAP)) if (t.includes(k)) return v;
  return null;
}
function parsearHora(texto) {
  const t = String(texto || '').toLowerCase().trim();
  let m = t.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/);
  if (m) {
    let h = parseInt(m[1]);
    const min = m[2] ? parseInt(m[2]) : 0;
    if (m[3] === 'pm' && h < 12) h += 12;
    if (m[3] === 'am' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  m = t.match(/(\d{1,2}):(\d{2})/);
  if (m) return `${String(parseInt(m[1])).padStart(2, '0')}:${String(parseInt(m[2])).padStart(2, '0')}`;
  m = t.match(/(\d{1,2})/);
  if (m) return `${String(parseInt(m[1])).padStart(2, '0')}:00`;
  return null;
}
function proximaFecha(diaSemana, hora) {
  const ahora = new Date();
  const [h, mi] = hora.split(':').map(Number);
  const hoy = ahora.getDay();
  let dif = diaSemana - hoy;
  if (dif < 0) dif += 7;
  const fecha = new Date(ahora);
  fecha.setDate(fecha.getDate() + dif);
  fecha.setHours(h, mi, 0, 0);
  if (dif === 0 && fecha <= ahora) fecha.setDate(fecha.getDate() + 7);
  return fecha;
}

const RANGOS = [
  { min: 0,    nombre: 'Aprendiz',  emoji: '🌱' },
  { min: 50,   nombre: 'Guerrero',  emoji: '🗡️' },
  { min: 200,  nombre: 'Élite',     emoji: '⚔️' },
  { min: 500,  nombre: 'Veterano',  emoji: '🛡️' },
  { min: 1000, nombre: 'Leyenda',   emoji: '👑' },
  { min: 2500, nombre: 'MVP',       emoji: '💎' }
];
function obtenerRango(puntosTotales) {
  let r = RANGOS[0];
  for (const rg of RANGOS) if (puntosTotales >= rg.min) r = rg;
  return r;
}

const LOGROS_DEF = {
  primer_registro: { emoji: '🎯', nombre: 'Primer registro', desc: 'Te registraste en el clan' },
  racha_3:         { emoji: '🔥', nombre: 'Racha x3', desc: '3 días consecutivos activo' },
  racha_7:         { emoji: '🔥🔥', nombre: 'Racha x7', desc: '7 días consecutivos activo' },
  racha_30:        { emoji: '🔥🔥🔥', nombre: 'Racha x30', desc: '30 días consecutivos activo' },
  semana_100:      { emoji: '⭐', nombre: '100 en semana', desc: '100 puntos en una semana' },
  total_500:       { emoji: '🏅', nombre: '500 totales', desc: '500 puntos acumulados' },
  total_1000:      { emoji: '👑', nombre: '1000 totales', desc: '1000 puntos acumulados' },
  top1:            { emoji: '🥇', nombre: 'Top 1', desc: 'Primer lugar en ranking semanal' },
  veterano_30:     { emoji: '📅', nombre: '30 días en el clan', desc: 'Miembro por 30+ días' },
  sala_completa:   { emoji: '🎮', nombre: 'Sala x10', desc: 'Anotado en 10 salas' }
};
function desbloquearLogro(jid, logroId) {
  const logros = leerLogros();
  if (!logros[jid]) logros[jid] = [];
  if (logros[jid].includes(logroId)) return false;
  logros[jid].push(logroId);
  guardarLogros(logros);
  return true;
}
function verificarLogros(jid) {
  const act = leerActividad();
  const miembros = leerMiembros();
  const u = act.usuarios[jid];
  const m = miembros[jid];
  if (!u || !m) return [];
  const nuevos = [];
  if (desbloquearLogro(jid, 'primer_registro')) nuevos.push('primer_registro');
  if (u.racha >= 3 && desbloquearLogro(jid, 'racha_3')) nuevos.push('racha_3');
  if (u.racha >= 7 && desbloquearLogro(jid, 'racha_7')) nuevos.push('racha_7');
  if (u.racha >= 30 && desbloquearLogro(jid, 'racha_30')) nuevos.push('racha_30');
  if (u.puntosSemana >= 100 && desbloquearLogro(jid, 'semana_100')) nuevos.push('semana_100');
  if (u.puntosTotal >= 500 && desbloquearLogro(jid, 'total_500')) nuevos.push('total_500');
  if (u.puntosTotal >= 1000 && desbloquearLogro(jid, 'total_1000')) nuevos.push('total_1000');
  const diasMiembro = (Date.now() - new Date(m.fechaRegistro).getTime()) / 86400000;
  if (diasMiembro >= 30 && desbloquearLogro(jid, 'veterano_30')) nuevos.push('veterano_30');
  return nuevos;
}

function migrarLegacy() {
  if (!fs.existsSync(LEGACY_FILE)) return;
  try {
    const viejo = JSON.parse(fs.readFileSync(LEGACY_FILE, 'utf-8'));
    const config = leerConfig();
    const miembros = leerMiembros();
    if (Array.isArray(viejo.grupos)) for (const g of viejo.grupos) if (!config.grupos.includes(g)) config.grupos.push(g);
    if (viejo.perfiles && typeof viejo.perfiles === 'object') {
      for (const [jid, p] of Object.entries(viejo.perfiles)) {
        if (!miembros[jid]) miembros[jid] = {
          numero: jid.split('@')[0], nombre: p.nombre || 'Jugador',
          idGarena: p.idGarena || '', rango: p.rango || 'Sin rango',
          fechaRegistro: new Date().toISOString()
        };
      }
    }
    guardarConfig(config); guardarMiembros(miembros);
    fs.renameSync(LEGACY_FILE, LEGACY_FILE + '.migrado');
  } catch (e) {}
}
migrarLegacy();

function migrarSalasAArray() {
  const config = leerConfig();
  let cambios = false;
  for (const [gId, sala] of Object.entries(config.salas || {})) {
    if (sala && !Array.isArray(sala)) {
      config.salas[gId] = sala.activa ? [sala] : [];
      cambios = true;
    }
  }
  if (cambios) guardarConfig(config);
}
migrarSalasAArray();

function verificarResetSemanal() {
  const act = leerActividad();
  const lunes = getLunesActual();
  if (act.semanaActual !== lunes) {
    const ranking = Object.entries(act.usuarios || {})
      .map(([jid, u]) => ({ jid, nombre: u.nombre, puntos: u.puntosSemana || 0 }))
      .filter(x => x.puntos > 0).sort((a, b) => b.puntos - a.puntos);
    if (ranking.length > 0) {
      act.historico = act.historico || [];
      act.historico.push({ semana: act.semanaActual, ranking: ranking.slice(0, 10) });
      if (act.historico.length > 12) act.historico = act.historico.slice(-12);
      if (ranking[0] && ranking[0].puntos >= 50) desbloquearLogro(ranking[0].jid, 'top1');
    }
    for (const jid of Object.keys(act.usuarios || {})) act.usuarios[jid].puntosSemana = 0;
    act.semanaActual = lunes;
    guardarActividad(act);
  }
}

function backupDiario() {
  try {
    const hoy = fechaHoy();
    const archivo = path.join(BACKUP_DIR, `backup_${hoy}.json`);
    if (fs.existsSync(archivo)) return;
    const snapshot = { fecha: new Date().toISOString(), miembros: leerMiembros(), config: leerConfig(), actividad: leerActividad(), logros: leerLogros() };
    fs.writeFileSync(archivo, JSON.stringify(snapshot, null, 2));
    const archivos = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('backup_'));
    if (archivos.length > 30) archivos.sort().slice(0, archivos.length - 30).forEach(f => { try { fs.unlinkSync(path.join(BACKUP_DIR, f)); } catch (_) {} });
  } catch (e) {}
}

function sumarPuntos(jid, nombre, puntos, motivo = 'mensaje') {
  const act = leerActividad();
  if (!act.usuarios[jid]) {
    act.usuarios[jid] = { nombre: nombre || 'Jugador', puntosSemana: 0, puntosTotal: 0, mensajesSemana: 0, racha: 0, ultimaFechaRacha: null, ultimoPuntoMsg: 0, salasAnotadas: 0 };
  }
  const u = act.usuarios[jid];
  u.nombre = nombre || u.nombre;
  if (motivo === 'mensaje') {
    const ahora = Date.now();
    if (u.ultimoPuntoMsg && ahora - u.ultimoPuntoMsg < 30000) return false;
    u.ultimoPuntoMsg = ahora;
    u.mensajesSemana = (u.mensajesSemana || 0) + 1;
  }
  u.puntosSemana += puntos;
  u.puntosTotal  += puntos;
  const hoy = fechaHoy();
  if (u.ultimaFechaRacha !== hoy) {
    const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
    const ayerStr = ayer.toISOString().split('T')[0];
    u.racha = u.ultimaFechaRacha === ayerStr ? (u.racha || 0) + 1 : 1;
    u.ultimaFechaRacha = hoy;
  }
  guardarActividad(act);
  verificarLogros(jid);
  return true;
}

function obtenerRanking(limite = 10) {
  const act = leerActividad();
  return Object.entries(act.usuarios || {})
    .map(([jid, u]) => ({ jid, nombre: u.nombre, puntos: u.puntosSemana || 0, total: u.puntosTotal || 0, racha: u.racha || 0, mensajes: u.mensajesSemana || 0 }))
    .filter(x => x.puntos > 0).sort((a, b) => b.puntos - a.puntos).slice(0, limite);
}

function obtenerSalas(grupo) {
  const config = leerConfig();
  return (config.salas[grupo] || []).filter(s => s.activa);
}
function obtenerSalaActiva(grupo) {
  const salas = obtenerSalas(grupo);
  const ahora = new Date();
  return salas.find(s => {
    const fechaSala = new Date(s.fecha + 'T' + s.hora + ':00');
    return (fechaSala - ahora) / (1000 * 60) > -180;
  }) || null;
}
function guardarSalas(grupo, salas) {
  const config = leerConfig();
  config.salas[grupo] = salas;
  guardarConfig(config);
}

module.exports = {
  leerMiembros, guardarMiembros, leerConfig, guardarConfig, leerActividad, guardarActividad,
  leerLogros, guardarLogros, leerBotin, guardarBotin, getLunesActual, fechaHoy, fechaHoraStr,
  parsearDia, parsearHora, proximaFecha, RANGOS, obtenerRango, LOGROS_DEF, desbloquearLogro,
  verificarLogros, verificarResetSemanal, backupDiario, sumarPuntos, obtenerRanking,
  obtenerSalas, obtenerSalaActiva, guardarSalas
};
