// plugins/catalogo.js
const fs = require('fs');
const path = require('path');

// Busca el catálogo en la raíz del proyecto (funciona sin importar desde dónde se lance el bot)
const CANDIDATOS = [
  path.join(__dirname, '..', 'catalogo.json'),
  path.resolve('./catalogo.json')
];
const CATALOGO_FILE = CANDIDATOS.find(p => fs.existsSync(p)) || CANDIDATOS[0];

// 📦 Catálogo por defecto (se fusiona con el existente sin sobrescribir)
const DEFAULT_CATALOGO = {
  // 👕 Ropa
  "camisa":        { nombre: "Camisa deportiva",     precio: "15$", link: "https://tu-tienda.com/camisa",        descripcion: "Camisa transpirable.",   categoria: "ropa" },
  "camisa formal": { nombre: "Camisa formal",        precio: "20$", link: "https://tu-tienda.com/camisa-formal", descripcion: "Camisa de vestir.",       categoria: "ropa" },
  "franela":       { nombre: "Franela casual",       precio: "12$", link: "https://tu-tienda.com/franela",       descripcion: "Franela cómoda.",         categoria: "ropa" },
  "pantalon":      { nombre: "Pantalón jean",        precio: "25$", link: "https://tu-tienda.com/pantalon",      descripcion: "Pantalón de mezclilla.",  categoria: "ropa" },
  "jean":          { nombre: "Jean clásico",         precio: "25$", link: "https://tu-tienda.com/jean",          descripcion: "Jean azul.",              categoria: "ropa" },
  "short":         { nombre: "Short deportivo",      precio: "10$", link: "https://tu-tienda.com/short",         descripcion: "Short para ejercicio.",   categoria: "ropa" },
  "chaqueta":      { nombre: "Chaqueta",             precio: "30$", link: "https://tu-tienda.com/chaqueta",      descripcion: "Chaqueta abrigada.",      categoria: "ropa" },

  // 👟 Calzado
  "zapatos":       { nombre: "Zapatos casuales",     precio: "35$", link: "https://tu-tienda.com/zapatos",       descripcion: "Zapatos de cuero.",       categoria: "calzado" },
  "zapatillas":    { nombre: "Zapatillas deportivas",precio: "40$", link: "https://tu-tienda.com/zapatillas",    descripcion: "Zapatillas para correr.", categoria: "calzado" },
  "sandalias":     { nombre: "Sandalias",            precio: "8$",  link: "https://tu-tienda.com/sandalias",     descripcion: "Sandalias de playa.",     categoria: "calzado" },
  "botas":         { nombre: "Botas",                precio: "45$", link: "https://tu-tienda.com/botas",         descripcion: "Botas resistentes.",      categoria: "calzado" },

  // 🧢 Accesorios
  "gorra":         { nombre: "Gorra",                precio: "10$", link: "https://tu-tienda.com/gorra",         descripcion: "Gorra ajustable.",        categoria: "accesorios" },
  "medias":        { nombre: "Medias",               precio: "5$",  link: "https://tu-tienda.com/medias",        descripcion: "Par de medias.",          categoria: "accesorios" },
  "cinturon":      { nombre: "Cinturón",             precio: "12$", link: "https://tu-tienda.com/cinturon",      descripcion: "Cinturón de cuero.",      categoria: "accesorios" },
  "mochila":       { nombre: "Mochila",              precio: "22$", link: "https://tu-tienda.com/mochila",       descripcion: "Mochila escolar.",        categoria: "accesorios" },
};

// 🔄 Fusiona defaults con el catálogo del usuario (sin sobrescribir lo que ya existe)
let catalogo = { ...DEFAULT_CATALOGO };
if (fs.existsSync(CATALOGO_FILE)) {
  try {
    const data = JSON.parse(fs.readFileSync(CATALOGO_FILE, 'utf-8'));
    catalogo = { ...DEFAULT_CATALOGO, ...data };
  } catch (e) { console.log('⚠️ catalogo.json corrupto, usando defaults.'); }
}

function guardarCatalogo() {
  try { fs.writeFileSync(CATALOGO_FILE, JSON.stringify(catalogo, null, 2)); } catch (e) { console.log(e); }
}

// 🔤 Normaliza texto: minúsculas, sin acentos, sin espacios extra
function normalizar(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// 🔤 Convierte "zapatos" → "zapato", "camisas" → "camisa"
function singularizar(q) {
  if (q.endsWith('es') && q.length > 4) return q.slice(0, -2);
  if (q.endsWith('s') && q.length > 3) return q.slice(0, -1);
  return q;
}

// 🔍 Búsqueda flexible (exacta → por clave → por nombre → por categoría → por descripción)
function buscarProducto(query) {
  const q = normalizar(query);
  if (!q) return null;
  const sq = singularizar(q);

  if (catalogo[q]) return { key: q, item: catalogo[q] };
  if (catalogo[sq]) return { key: sq, item: catalogo[sq] };

  for (const [key, item] of Object.entries(catalogo)) {
    const nk = normalizar(key);
    const nn = normalizar(item.nombre);
    if (nk.includes(q) || nk.includes(sq) || nn.includes(q) || nn.includes(sq)) {
      return { key, item };
    }
  }

  for (const [key, item] of Object.entries(catalogo)) {
    const nc = normalizar(item.categoria || '');
    if (nc.includes(q) || nc.includes(sq)) return { key, item };
  }

  return null;
}

// 🔍 Devuelve todas las coincidencias
function buscarCoincidencias(query) {
  const q = normalizar(query);
  const sq = singularizar(q);
  if (!q) return [];
  const out = [];
  for (const [key, item] of Object.entries(catalogo)) {
    const nk = normalizar(key);
    const nn = normalizar(item.nombre);
    const nc = normalizar(item.categoria || '');
    const nd = normalizar(item.descripcion || '');
    if (
      nk.includes(q) || nk.includes(sq) ||
      nn.includes(q) || nn.includes(sq) ||
      nc.includes(q) || nc.includes(sq) ||
      nd.includes(q) || nd.includes(sq)
    ) {
      out.push({ key, item });
    }
  }
  return out;
}

function agruparPorCategoria() {
  const grupos = {};
  for (const [key, item] of Object.entries(catalogo)) {
    const cat = normalizar(item.categoria || 'otros');
    if (!grupos[cat]) grupos[cat] = [];
    grupos[cat].push({ key, item });
  }
  return grupos;
}

function formatearLista(items) {
  return items.map(({ item }) => `• *${item.nombre}* → ${item.precio}`).join('\n');
}

function formatearDetalle(item) {
  return `🛍️ *${item.nombre}*\n` +
         `💰 Precio: ${item.precio}\n` +
         (item.categoria ? `📂 Categoría: ${item.categoria}\n` : '') +
         (item.descripcion ? `📝 ${item.descripcion}\n` : '') +
         (item.link ? `🔗 ${item.link}\n` : '');
}

let handler = async (m, { text, command, usedPrefix }) => {

  // ---------- .catalogo ----------
  if (command === 'catalogo') {
    const filtro = normalizar(text || '');
    const grupos = agruparPorCategoria();
    const claves = Object.keys(grupos);

    if (claves.length === 0) return m.reply('🛒 El catálogo está vacío.');

    // Si pidió una categoría concreta
    if (filtro) {
      const fCat = singularizar(filtro);
      const items = grupos[filtro] || grupos[fCat];
      if (!items) {
        const coincidencias = buscarCoincidencias(filtro);
        if (coincidencias.length === 0) {
          return m.reply(`❌ No encontré nada con *${text}*.\nPrueba con: ${claves.join(', ')}`);
        }
        return m.reply(`🛒 *COINCIDENCIAS CON "${text.toUpperCase()}":*\n\n${formatearLista(coincidencias)}`);
      }
      return m.reply(`🛒 *CATEGORÍA: ${filtro.toUpperCase()}*\n\n${formatearLista(items)}\n\nEscribe *.precio nombre* para ver detalles.`);
    }

    // Mostrar todo agrupado
    let txt = `🛒 *CATÁLOGO DISPONIBLE*\n\n`;
    for (const cat of claves) {
      txt += `*${cat.toUpperCase()}*\n`;
      txt += formatearLista(grupos[cat]);
      txt += `\n\n`;
    }
    txt += `💡 Escribe *.precio nombre* para ver un producto.\n`;
    txt += `📂 O *.catalogo categoria* para filtrar.`;
    return m.reply(txt.trim());
  }

  // ---------- .categorias ----------
  if (command === 'categorias') {
    const grupos = agruparPorCategoria();
    const claves = Object.keys(grupos);
    if (claves.length === 0) return m.reply('🛒 El catálogo está vacío.');
    let txt = `📂 *CATEGORÍAS DISPONIBLES*\n\n`;
    claves.forEach(cat => { txt += `• *${cat}* (${grupos[cat].length} productos)\n`; });
    txt += `\nEscribe *.catalogo categoria* para ver los productos.`;
    return m.reply(txt);
  }

  // ---------- .precio ----------
  if (command === 'precio') {
    if (!text) {
      return m.reply(`⚠️ Uso: ${usedPrefix}precio nombre del producto\nEjemplo: ${usedPrefix}precio zapatos`);
    }
    const encontrado = buscarProducto(text);
    if (encontrado) return m.reply(formatearDetalle(encontrado.item));

    const coincidencias = buscarCoincidencias(text);
    if (coincidencias.length > 0) {
      let txt = `🛒 *No encontré exactamente "${text}", pero mira esto:*\n\n`;
      txt += coincidencias.slice(0, 10).map(({ item }) => `• *${item.nombre}* → ${item.precio}`).join('\n');
      txt += `\n\nEscribe *.precio nombre exacto* para ver detalles.`;
      return m.reply(txt);
    }

    return m.reply(`❌ No tengo registrado *${text}*.\nEscribe *.catalogo* para ver lo disponible.`);
  }

  // ---------- .agregar ----------
  if (command === 'agregar') {
    let partes = text ? text.split('|').map(p => p.trim()) : [];
    if (partes.length < 3) {
      return m.reply(`⚠️ Uso:\n${usedPrefix}agregar Nombre | Precio | Link | Descripción | Categoría\n\nEjemplo:\n${usedPrefix}agregar Gorra negra | 12$ | https://tienda.com/gorra | Gorra ajustable | accesorios`);
    }
    let [nombre, precio, link, descripcion = '', categoria = 'otros'] = partes;
    if (!nombre || !precio) return m.reply('⚠️ Faltan nombre o precio.');

    const clave = normalizar(nombre);
    if (catalogo[clave]) {
      return m.reply(`⚠️ Ya existe *${nombre}*. Usa otro nombre o elimínalo primero con *.eliminar ${clave}*`);
    }

    catalogo[clave] = { nombre, precio, link: link || '', descripcion, categoria: normalizar(categoria) };
    guardarCatalogo();
    return m.reply(`✅ Producto *${nombre}* agregado en categoría *${normalizar(categoria)}*.`);
  }

  // ---------- .eliminar ----------
  if (command === 'eliminar') {
    if (!text) return m.reply(`⚠️ Uso: ${usedPrefix}eliminar nombre del producto`);
    const encontrado = buscarProducto(text);
    if (!encontrado) return m.reply(`❌ No encontré *${text}*.`);
    delete catalogo[encontrado.key];
    guardarCatalogo();
    return m.reply(`🗑️ Producto *${encontrado.item.nombre}* eliminado.`);
  }
};

handler.command = /^(catalogo|categorias|precio|agregar|eliminar)$/i;
handler.tags = ['herramientas'];
handler.help = ['catalogo', 'categorias', 'precio', 'agregar', 'eliminar'];

module.exports = handler;
