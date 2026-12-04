// plugins/catalogo.js
const fs = require('fs');
const path = require('path');
const {
  DEFAULT_TIENDA_URL,
  leerTienda,
  guardarTienda,
  buscarEnTiendaWeb,
  probarTienda,
  normalizar,
  singularizar
} = require('../utils/tienda');

const CANDIDATOS = [
  path.join(__dirname, '..', 'catalogo.json'),
  path.resolve('./catalogo.json')
];
const CATALOGO_FILE = CANDIDATOS.find(p => fs.existsSync(p)) || CANDIDATOS[0];

const DEFAULT_CATALOGO = {
  "camisa":        { nombre: "Camisa deportiva",     precio: "15$", link: "https://tu-tienda.com/camisa",        descripcion: "Camisa transpirable.",   categoria: "ropa" },
  "camisa formal": { nombre: "Camisa formal",        precio: "20$", link: "https://tu-tienda.com/camisa-formal", descripcion: "Camisa de vestir.",       categoria: "ropa" },
  "franela":       { nombre: "Franela casual",       precio: "12$", link: "https://tu-tienda.com/franela",       descripcion: "Franela cómoda.",         categoria: "ropa" },
  "pantalon":      { nombre: "Pantalón jean",        precio: "25$", link: "https://tu-tienda.com/pantalon",      descripcion: "Pantalón de mezclilla.",  categoria: "ropa" },
  "jean":          { nombre: "Jean clásico",         precio: "25$", link: "https://tu-tienda.com/jean",          descripcion: "Jean azul.",              categoria: "ropa" },
  "short":         { nombre: "Short deportivo",      precio: "10$", link: "https://tu-tienda.com/short",         descripcion: "Short para ejercicio.",   categoria: "ropa" },
  "chaqueta":      { nombre: "Chaqueta",             precio: "30$", link: "https://tu-tienda.com/chaqueta",      descripcion: "Chaqueta abrigada.",      categoria: "ropa" },
  "zapatos":       { nombre: "Zapatos casuales",     precio: "35$", link: "https://tu-tienda.com/zapatos",       descripcion: "Zapatos de cuero.",       categoria: "calzado" },
  "zapatillas":    { nombre: "Zapatillas deportivas",precio: "40$", link: "https://tu-tienda.com/zapatillas",    descripcion: "Zapatillas para correr.", categoria: "calzado" },
  "sandalias":     { nombre: "Sandalias",            precio: "8$",  link: "https://tu-tienda.com/sandalias",     descripcion: "Sandalias de playa.",     categoria: "calzado" },
  "botas":         { nombre: "Botas",                precio: "45$", link: "https://tu-tienda.com/botas",         descripcion: "Botas resistentes.",      categoria: "calzado" },
  "gorra":         { nombre: "Gorra",                precio: "10$", link: "https://tu-tienda.com/gorra",         descripcion: "Gorra ajustable.",        categoria: "accesorios" },
  "medias":        { nombre: "Medias",               precio: "5$",  link: "https://tu-tienda.com/medias",        descripcion: "Par de medias.",          categoria: "accesorios" },
  "cinturon":      { nombre: "Cinturón",             precio: "12$", link: "https://tu-tienda.com/cinturon",      descripcion: "Cinturón de cuero.",      categoria: "accesorios" },
  "mochila":       { nombre: "Mochila",              precio: "22$", link: "https://tu-tienda.com/mochila",       descripcion: "Mochila escolar.",        categoria: "accesorios" }
};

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

// ---------- Búsqueda local ----------
function buscarProducto(query) {
  const q = normalizar(query);
  if (!q) return null;
  const sq = singularizar(q);
  if (catalogo[q]) return { key: q, item: catalogo[q] };
  if (catalogo[sq]) return { key: sq, item: catalogo[sq] };
  for (const [key, item] of Object.entries(catalogo)) {
    const nk = normalizar(key), nn = normalizar(item.nombre);
    if (nk.includes(q) || nk.includes(sq) || nn.includes(q) || nn.includes(sq)) return { key, item };
  }
  for (const [key, item] of Object.entries(catalogo)) {
    const nc = normalizar(item.categoria || '');
    if (nc.includes(q) || nc.includes(sq)) return { key, item };
  }
  return null;
}
function buscarCoincidencias(query) {
  const q = normalizar(query), sq = singularizar(q);
  if (!q) return [];
  const out = [];
  for (const [key, item] of Object.entries(catalogo)) {
    const nk = normalizar(key), nn = normalizar(item.nombre);
    const nc = normalizar(item.categoria || ''), nd = normalizar(item.descripcion || '');
    if (nk.includes(q) || nk.includes(sq) || nn.includes(q) || nn.includes(sq) ||
        nc.includes(q) || nc.includes(sq) || nd.includes(q) || nd.includes(sq)) out.push({ key, item });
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
  return `🛍️ *${item.nombre}*\n💰 Precio: ${item.precio}\n` +
         (item.categoria ? `📂 Categoría: ${item.categoria}\n` : '') +
         (item.descripcion ? `📝 ${item.descripcion}\n` : '') +
         (item.link ? `🔗 ${item.link}\n` : '');
}

// ---------- Handler ----------
let handler = async (m, { text, command, usedPrefix }) => {

  if (command === 'catalogo') {
    const filtro = normalizar(text || '');
    const grupos = agruparPorCategoria();
    const claves = Object.keys(grupos);
    if (claves.length === 0) return m.reply('🛒 El catálogo está vacío.');

    if (filtro) {
      const fCat = singularizar(filtro);
      const items = grupos[filtro] || grupos[fCat];
      if (!items) {
        const coincidencias = buscarCoincidencias(filtro);
        if (coincidencias.length === 0) {
          await m.reply('🔍 Buscando en la tienda online...');
          const web = await buscarEnTiendaWeb(filtro);
          if (web.ok) return m.reply(`🌐 *Resultados de la tienda online:*\n\n${web.productos}`);
          return m.reply(`❌ No encontré nada con *${text}*.\nPrueba con: ${claves.join(', ')}`);
        }
        return m.reply(`🛒 *COINCIDENCIAS CON "${text.toUpperCase()}":*\n\n${formatearLista(coincidencias)}`);
      }
      return m.reply(`🛒 *CATEGORÍA: ${filtro.toUpperCase()}*\n\n${formatearLista(items)}\n\nEscribe *.precio nombre* para ver detalles.`);
    }

    let txt = `🛒 *CATÁLOGO DISPONIBLE*\n\n`;
    for (const cat of claves) { txt += `*${cat.toUpperCase()}*\n${formatearLista(grupos[cat])}\n\n`; }
    txt += `💡 Escribe *.precio nombre* para ver un producto.\n📂 O *.catalogo categoria* para filtrar.`;
    return m.reply(txt.trim());
  }

  if (command === 'categorias') {
    const grupos = agruparPorCategoria();
    const claves = Object.keys(grupos);
    if (claves.length === 0) return m.reply('🛒 El catálogo está vacío.');
    let txt = `📂 *CATEGORÍAS DISPONIBLES*\n\n`;
    claves.forEach(cat => { txt += `• *${cat}* (${grupos[cat].length} productos)\n`; });
    txt += `\nEscribe *.catalogo categoria* para ver los productos.`;
    return m.reply(txt);
  }

  if (command === 'precio') {
    if (!text) return m.reply(`⚠️ Uso: ${usedPrefix}precio nombre del producto\nEjemplo: ${usedPrefix}precio zapatos`);

    const encontrado = buscarProducto(text);
    if (encontrado) return m.reply(formatearDetalle(encontrado.item));

    const coincidencias = buscarCoincidencias(text);
    if (coincidencias.length > 0) {
      let txt = `🛒 *No encontré exactamente "${text}", pero mira esto:*\n\n`;
      txt += coincidencias.slice(0, 10).map(({ item }) => `• *${item.nombre}* → ${item.precio}`).join('\n');
      txt += `\n\nEscribe *.precio nombre exacto* para ver detalles.`;
      return m.reply(txt);
    }

    const tienda = leerTienda();
    if (tienda.url) {
      await m.reply('🔍 No está en el catálogo local. Buscando en la tienda online...');
      const web = await buscarEnTiendaWeb(text);
      if (web.ok) {
        const fuente = web.fuente === 'json' ? '🌐 *Tienda online*' : '🌐 *Tienda online (analizada con IA)*';
        return m.reply(`${fuente}\n\n${web.productos}\n\n_Resultados en vivo desde la web._`);
      }
      switch (web.motivo) {
        case 'sin-resultados': return m.reply(`❌ No encontré *${text}* ni en el catálogo ni en la tienda online.`);
        case 'bloqueada':      return m.reply(`⚠️ La tienda online bloquea el acceso automático.`);
        case 'pagina-vacia':   return m.reply(`⚠️ La página no muestra productos en HTML.`);
        case 'ia-fallo':       return m.reply(`⚠️ Encontré la página pero la IA no pudo analizarla ahora.`);
        case 'json-error':     return m.reply(`⚠️ La tienda no responde correctamente. Revisa con *.tienda test*.`);
        default:               return m.reply(`❌ No encontré *${text}*. Intenta más tarde.`);
      }
    }
    return m.reply(`❌ No tengo registrado *${text}*.\nEscribe *.catalogo* para ver lo disponible.`);
  }

  if (command === 'agregar') {
    let partes = text ? text.split('|').map(p => p.trim()) : [];
    if (partes.length < 3) {
      return m.reply(`⚠️ Uso:\n${usedPrefix}agregar Nombre | Precio | Link | Descripción | Categoría`);
    }
    let [nombre, precio, link, descripcion = '', categoria = 'otros'] = partes;
    if (!nombre || !precio) return m.reply('⚠️ Faltan nombre o precio.');
    const clave = normalizar(nombre);
    if (catalogo[clave]) return m.reply(`⚠️ Ya existe *${nombre}*.`);
    catalogo[clave] = { nombre, precio, link: link || '', descripcion, categoria: normalizar(categoria) };
    guardarCatalogo();
    return m.reply(`✅ Producto *${nombre}* agregado en categoría *${normalizar(categoria)}*.`);
  }

  if (command === 'eliminar') {
    if (!text) return m.reply(`⚠️ Uso: ${usedPrefix}eliminar nombre del producto`);
    const encontrado = buscarProducto(text);
    if (!encontrado) return m.reply(`❌ No encontré *${text}*.`);
    delete catalogo[encontrado.key];
    guardarCatalogo();
    return m.reply(`🗑️ Producto *${encontrado.item.nombre}* eliminado.`);
  }

  if (command === 'tienda') {
    const tienda = leerTienda();
    if (!text) {
      let txt = `🏪 *TIENDA ONLINE*\n\n`;
      txt += `🔗 URL actual: ${tienda.url}\n`;
      txt += `📦 Origen: ${tienda.origen === 'json' ? 'JSON Shopify' : 'HTML + IA'}\n\n`;
      txt += `*Comandos:*\n• ${usedPrefix}tienda [url] — Configurar\n• ${usedPrefix}tienda test — Probar conexión\n• ${usedPrefix}tienda off — Quitar URL\n• ${usedPrefix}tienda reset — Volver a Allbirds (default)\n\n`;
      txt += `*Ejemplos:*\n• ${usedPrefix}tienda https://www.allbirds.com/products.json\n• ${usedPrefix}tienda https://fashionnova.com/products.json`;
      return m.reply(txt);
    }
    if (text.toLowerCase() === 'off') {
      tienda.url = ''; tienda.cache = {};
      guardarTienda(tienda);
      return m.reply('🛑 URL de tienda eliminada.');
    }
    if (text.toLowerCase() === 'reset') {
      tienda.url = DEFAULT_TIENDA_URL;
      tienda.cache = {};
      tienda.origen = 'json';
      guardarTienda(tienda);
      return m.reply(`✅ Tienda restaurada a:\n${DEFAULT_TIENDA_URL}`);
    }
    if (text.toLowerCase() === 'test') {
      if (!tienda.url) return m.reply('⚠️ No hay URL configurada.');
      await m.reply('🔍 Probando conexión...');
      const r = await probarTienda(tienda.url);
      if (r.ok) {
        if (r.tipo === 'json-shopify') {
          return m.reply(`✅ *Tienda Shopify detectada* 🛍️\n🔗 ${tienda.url}\n📦 Productos: ${r.productos}\n\n¡Lista para responder consultas!`);
        }
        return m.reply(`✅ La URL responde correctamente (HTML).\n🔗 ${tienda.url}`);
      }
      return m.reply(`❌ No pude acceder.\nCódigo: ${r.status || r.error || 'desconocido'}`);
    }
    if (!/^https?:\/\//i.test(text.trim())) {
      return m.reply('⚠️ La URL debe empezar con *http://* o *https://*');
    }
    const nuevaUrl = text.trim();
    await m.reply('🔍 Verificando la URL...');
    const r = await probarTienda(nuevaUrl);
    tienda.url = nuevaUrl;
    tienda.cache = {};
    tienda.origen = nuevaUrl.toLowerCase().endsWith('.json') ? 'json' : 'html';
    guardarTienda(tienda);
    let msg = `✅ *Tienda configurada:*\n${tienda.url}\n\n`;
    if (r.ok && r.tipo === 'json-shopify') msg += `🛍️ *Shopify:* ${r.productos} productos.\n\n`;
    else if (r.ok) msg += `ℹ️ Página HTML. Se analizará con IA en cada búsqueda.\n\n`;
    else msg += `⚠️ La URL no respondió bien al probarla.\n\n`;
    msg += `Prueba con: *.precio zapatos*`;
    return m.reply(msg);
  }
};

handler.command = /^(catalogo|categorias|precio|agregar|eliminar|tienda)$/i;
handler.tags = ['herramientas'];
handler.help = ['catalogo', 'categorias', 'precio', 'agregar', 'eliminar', 'tienda'];

module.exports = handler;
