// utils/tienda.js
const fs = require('fs');
const path = require('path');

let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DEFAULT_TIENDA_URL = 'https://www.allbirds.com/products.json';
const TIENDA_FILE = path.join(__dirname, '..', 'database', 'tienda.json');
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_RESULTADOS = 8;

// 🌍 Diccionario ES → EN (para tiendas en inglés como Allbirds)
const TRADUCCION = {
  'zapato': 'shoe', 'zapatos': 'shoes',
  'zapatilla': 'sneaker', 'zapatillas': 'sneakers',
  'tenis': 'sneaker',
  'camisa': 'shirt', 'camisas': 'shirts',
  'camiseta': 'tee', 'camisetas': 'tees',
  'playera': 'tee', 'playeras': 'tees',
  'pantalon': 'pant', 'pantalones': 'pants',
  'short': 'short', 'shorts': 'shorts',
  'gorra': 'cap', 'gorras': 'caps',
  'media': 'sock', 'medias': 'socks',
  'calcetin': 'sock', 'calcetines': 'socks',
  'chaqueta': 'jacket', 'chaquetas': 'jackets',
  'abrigo': 'coat', 'abrigos': 'coats',
  'sudadera': 'hoodie', 'sudaderas': 'hoodies',
  'vestido': 'dress', 'vestidos': 'dresses',
  'falda': 'skirt', 'faldas': 'skirts',
  'bota': 'boot', 'botas': 'boots',
  'sandalia': 'sandal', 'sandalias': 'sandals',
  'mochila': 'backpack', 'mochilas': 'backpacks',
  'bolso': 'bag', 'bolsos': 'bags',
  'cinturon': 'belt', 'cinturones': 'belts',
  'ropa': 'apparel',
  'traje': 'suit', 'trajes': 'suits',
  'sueter': 'sweater', 'sueteres': 'sweaters',
  'blusa': 'blouse', 'blusas': 'blouses',
  'leggings': 'leggings',
  'bufanda': 'scarf', 'bufandas': 'scarves'
};

function traducir(texto) {
  const palabras = String(texto || '').toLowerCase().trim().split(/\s+/);
  return palabras.map(p => TRADUCCION[p] || p).join(' ');
}

function leerTienda() {
  if (fs.existsSync(TIENDA_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(TIENDA_FILE, 'utf-8'));
      return {
        url: data.url || DEFAULT_TIENDA_URL,
        cache: data.cache || {},
        origen: data.origen || 'json'
      };
    } catch (e) {}
  }
  return { url: DEFAULT_TIENDA_URL, cache: {}, origen: 'json' };
}
function guardarTienda(data) {
  try {
    const dir = path.dirname(TIENDA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(TIENDA_FILE, JSON.stringify(data, null, 2));
  } catch (e) { console.log('Error guardando tienda:', e.message); }
}
function cacheGet(query) {
  const t = leerTienda();
  const entry = t.cache?.[query.toLowerCase()];
  if (entry && Date.now() - entry.ts < CACHE_TTL_MS) return entry.result;
  return undefined;
}
function cacheSet(query, result) {
  const t = leerTienda();
  t.cache = t.cache || {};
  t.cache[query.toLowerCase()] = { result, ts: Date.now() };
  const ahora = Date.now();
  for (const k of Object.keys(t.cache)) {
    if (ahora - t.cache[k].ts > CACHE_TTL_MS * 2) delete t.cache[k];
  }
  guardarTienda(t);
}

function normalizar(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .trim();
}
function singularizar(q) {
  if (q.endsWith('es') && q.length > 4) return q.slice(0, -2);
  if (q.endsWith('s') && q.length > 3) return q.slice(0, -1);
  return q;
}

async function buscarEnJSON(url, query) {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 12000);
    const urlFinal = url.includes('?') ? url : `${url}?limit=250`;
    const res = await fetch(urlFinal, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BotAura/1.0)' }
    });
    clearTimeout(to);
    if (!res.ok) return { ok: false, motivo: `http-${res.status}` };

    const data = await res.json();
    if (!data.products || !Array.isArray(data.products)) {
      return { ok: false, motivo: 'json-invalido' };
    }

    const q = normalizar(query);
    const sq = singularizar(q);

    const matches = data.products.filter(p => {
      const t   = normalizar(p.title || '');
      const b   = normalizar((p.body_html || '').replace(/<[^>]+>/g, ' '));
      const tags = (p.tags || []).map(tag => normalizar(tag)).join(' ');
      const tipo = normalizar(p.product_type || '');
      return t.includes(q) || t.includes(sq) ||
             b.includes(q) || b.includes(sq) ||
             tags.includes(q) || tipo.includes(q) || tipo.includes(sq);
    }).slice(0, MAX_RESULTADOS);

    if (matches.length === 0) return { ok: false, motivo: 'sin-resultados' };

    const lineas = matches.map(p => {
      const variantes = p.variants || [];
      let precio = 'N/A';
      if (variantes.length > 0) {
        const precios = variantes.map(v => parseFloat(v.price)).filter(n => !isNaN(n));
        if (precios.length > 0) {
          const min = Math.min(...precios);
          const max = Math.max(...precios);
          precio = min === max ? `$${min.toFixed(2)}` : `$${min.toFixed(2)} – $${max.toFixed(2)}`;
        }
      }
      const tipo = p.product_type ? ` · ${p.product_type}` : '';
      return `• *${p.title}* — ${precio}${tipo}`;
    });

    return { ok: true, productos: lineas.join('\n'), fuente: 'json' };
  } catch (e) {
    return { ok: false, motivo: 'json-error', detalle: e.message };
  }
}

async function buscarEnHTML(url, query) {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml'
      }
    });
    clearTimeout(to);
    if (!res.ok) return { ok: false, motivo: `http-${res.status}` };

    const html = await res.text();
    const texto = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();

    if (texto.length < 80) return { ok: false, motivo: 'pagina-vacia' };
    if (/cloudflare|captcha|access denied|attention required|forbidden/i.test(texto.slice(0, 800))) {
      return { ok: false, motivo: 'bloqueada' };
    }

    const recorte = texto.slice(0, 10000);
    const prompt = `Eres un asistente de tienda online. Analiza el siguiente contenido de una página web y busca productos que coincidan con la consulta del cliente.

CONSULTA DEL CLIENTE: "${query}"

INSTRUCCIONES:
1. Si encuentras productos que coincidan, devuelve SOLO los 5 primeros en este formato exacto (uno por línea):
   • Nombre — Precio — Descripción breve
2. Si NO hay productos que coincidan, responde exactamente: NO_ENCONTRADO
3. Si la página claramente no es de una tienda online, responde exactamente: NO_ES_TIENDA
4. NO inventes productos. Solo devuelve lo que aparezca textualmente en el contenido.

CONTENIDO DE LA PÁGINA:
${recorte}`;

    let respuesta = null;
    const apiUrls = [
      `https://api.delirius.store/ai/gpt?text=${encodeURIComponent(prompt)}`,
      `https://api.betabotz.eu.org/api/search/openai?text=${encodeURIComponent(prompt)}`
    ];
    for (const apiUrl of apiUrls) {
      try {
        const ctrl2 = new AbortController();
        const to2 = setTimeout(() => ctrl2.abort(), 12000);
        const aiRes = await fetch(apiUrl, { signal: ctrl2.signal });
        clearTimeout(to2);
        if (aiRes.ok) {
          const json = await aiRes.json();
          const txt = (json.data || json.result || json.message || '').trim();
          if (txt.length > 5) { respuesta = txt; break; }
        }
      } catch (e) {}
    }

    if (!respuesta) return { ok: false, motivo: 'ia-fallo' };
    if (respuesta.includes('NO_ENCONTRADO')) return { ok: false, motivo: 'sin-resultados' };
    if (respuesta.includes('NO_ES_TIENDA')) return { ok: false, motivo: 'no-es-tienda' };

    return { ok: true, productos: respuesta, fuente: 'html-ia' };
  } catch (e) {
    return { ok: false, motivo: 'error', detalle: e.message };
  }
}

async function buscarEnTiendaWeb(query) {
  const tienda = leerTienda();
  if (!tienda.url) return { ok: false, motivo: 'sin-url' };

  const cached = cacheGet(query);
  if (cached !== undefined) return cached;

  const url = tienda.url.trim();
  const esJSON = url.toLowerCase().endsWith('.json');
  const queryTraducida = traducir(query);
  const queries = queryTraducida !== query.toLowerCase() ? [queryTraducida, query] : [query];

  let resultado = null;

  for (const q of queries) {
    if (esJSON) {
      resultado = await buscarEnJSON(url, q);
      if (!resultado.ok && ['json-error', 'json-invalido'].includes(resultado.motivo)) {
        const baseUrl = url.replace(/\/products\.json(\?.*)?$/i, '');
        if (baseUrl && baseUrl !== url) {
          const htmlR = await buscarEnHTML(baseUrl, q);
          if (htmlR.ok) { resultado = htmlR; }
        }
      }
    } else {
      resultado = await buscarEnHTML(url, q);
      if (!resultado.ok && ['bloqueada', 'pagina-vacia', 'ia-fallo', 'http-403', 'http-401', 'http-503'].includes(resultado.motivo)) {
        const base = url.replace(/\/+$/, '').replace(/(\/products\.json).*$/, '');
        const shopifyUrl = base + '/products.json';
        const jsonR = await buscarEnJSON(shopifyUrl, q);
        if (jsonR.ok) {
          resultado = jsonR;
          const t = leerTienda();
          t.url = shopifyUrl;
          t.origen = 'json';
          guardarTienda(t);
        }
      }
    }
    if (resultado?.ok) break;
  }

  cacheSet(query, resultado);
  return resultado;
}

async function probarTienda(url) {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BotAura/1.0)' }
    });
    clearTimeout(to);
    if (!res.ok) return { ok: false, status: res.status };

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('json')) {
      const data = await res.json();
      const count = Array.isArray(data.products) ? data.products.length : 0;
      return { ok: true, tipo: 'json-shopify', productos: count };
    }
    return { ok: true, tipo: 'html' };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

const KEYWORDS_COMPRA = [
  'tienen', 'venden', 'hay', 'busco', 'quiero', 'necesito',
  'precio', 'cuanto cuesta', 'cuánto cuesta', 'cuesta', 'vale',
  'disponible', 'disponibles', 'manejan', 'comprar', 'compra',
  'talla', 'tallas', 'color', 'colores', 'modelo', 'modelos',
  'catalogo', 'catálogo', 'producto', 'productos', 'oferta', 'ofertas',
  'stock', 'existencia', 'me interesa', 'me gustaria', 'me gustaría',
  'quisiera', 'queria', 'quería'
];
const KEYWORDS_PRODUCTOS = [
  'zapato', 'zapatos', 'zapatilla', 'zapatillas', 'tenis',
  'camisa', 'camisas', 'camiseta', 'camisetas', 'playera', 'playeras',
  'pantalon', 'pantalón', 'pantalones', 'short', 'shorts',
  'gorra', 'gorras', 'media', 'medias', 'calcetin', 'calcetines',
  'chaqueta', 'chaquetas', 'abrigo', 'abrigos', 'sudadera', 'sudaderas',
  'vestido', 'vestidos', 'falda', 'faldas', 'bota', 'botas',
  'sandalia', 'sandalias', 'mochila', 'mochilas', 'bolso', 'bolsos',
  'cinturon', 'cinturón', 'cinturones', 'ropa', 'traje', 'trajes',
  'sueter', 'suéter', 'blusa', 'blusas', 'leggings', 'bufanda', 'bufandas'
];

function detectarConsultaProducto(texto) {
  const t = String(texto || '').toLowerCase();
  const tieneCompra   = KEYWORDS_COMPRA.some(k => t.includes(k));
  const tieneProducto = KEYWORDS_PRODUCTOS.some(k => t.includes(k));
  if (tieneCompra && tieneProducto) return 'fuerte';
  if (tieneProducto) return 'producto';
  if (tieneCompra) return 'compra';
  return false;
}

function extraerTerminoBusqueda(texto) {
  const t = String(texto || '').toLowerCase();
  let termino = '';
  for (const prod of KEYWORDS_PRODUCTOS) {
    if (t.includes(prod) && prod.length > termino.length) termino = prod;
  }
  const singular = termino.replace(/s$/, '');
  return singular || termino || texto;
}

module.exports = {
  DEFAULT_TIENDA_URL,
  leerTienda,
  guardarTienda,
  buscarEnTiendaWeb,
  probarTienda,
  traducir,
  detectarConsultaProducto,
  extraerTerminoBusqueda,
  normalizar,
  singularizar
};
