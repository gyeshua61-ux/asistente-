const fs = require('fs');
let fetch;
try { fetch = require('node-fetch'); } catch (e) { fetch = global.fetch; }

const DB_AMIGOS = './db_amigos.json';
const DB_EMPRESA = './db_empresa.json'; 
const MEMORIA_AMIGOS = './memoria_amigos.json';

function leerDBAmigos() {
    if (fs.existsSync(DB_AMIGOS)) {
        try { 
            let data = JSON.parse(fs.readFileSync(DB_AMIGOS, 'utf-8')); 
            return { activados: data.activados || [], desactivados: data.desactivados || [] };
        } catch (e) { return { activados: [], desactivados: [] }; }
    }
    return { activados: [], desactivados: [] };
}
function guardarDBAmigos(db) {
    try { fs.writeFileSync(DB_AMIGOS, JSON.stringify(db, null, 2)); } catch (e) {}
}
function leerMemoria() {
    if (fs.existsSync(MEMORIA_AMIGOS)) {
        try { return JSON.parse(fs.readFileSync(MEMORIA_AMIGOS, 'utf-8')); } catch (e) { return {}; }
    }
    return {};
}
function guardarMemoria(memoria) {
    try { fs.writeFileSync(MEMORIA_AMIGOS, JSON.stringify(memoria, null, 2)); } catch (e) {}
}

// 1. COMANDOS
let handler = async (m, { text, command }) => {
    let dbAmigos = leerDBAmigos();
    let numero = text ? text.replace(/[^0-9]/g, '') : null;

    if (!numero) return m.reply(`⚠️ Debes especificar un número. Ejemplo: *${command} 584121234567*`);
    let jid = numero + '@s.whatsapp.net';

    if (command === 'activar-amigo') {
        if (!dbAmigos.activados.includes(jid)) dbAmigos.activados.push(jid);
        dbAmigos.desactivados = dbAmigos.desactivados.filter(c => c !== jid);
        guardarDBAmigos(dbAmigos);
        
        // 🔥 LIMPIAMOS LA MEMORIA DE ESE CHAT PARA QUE RECIBA LA BIENVENIDA 🔥
        let memoria = leerMemoria();
        if (memoria[jid]) {
            delete memoria[jid]; 
            guardarMemoria(memoria);
        }

        return m.reply(`💬 *Modo Amigos Activado* para +${numero}. El bot le responderá y se presentará como asistente.`);
    }

    if (command === 'desactivar-amigo') {
        if (!dbAmigos.desactivados.includes(jid)) dbAmigos.desactivados.push(jid);
        dbAmigos.activados = dbAmigos.activados.filter(c => c !== jid);
        guardarDBAmigos(dbAmigos);
        return m.reply(`🛑 *Modo Amigos Desactivado* para +${numero}. El bot lo ignorará.`);
    }
};

// 2. DETECTOR DE MENSAJES
handler.before = async function (m, { conn }) {
    if (m.isGroup || m.fromMe || !m.text) return false;
    if (/^[.#/!]/.test(m.text)) return false;

    let dbAmigos = leerDBAmigos();
    if (dbAmigos.desactivados.includes(m.chat)) return false;

    if (!dbAmigos.activados.includes(m.chat)) {
        try {
            let contacto = conn.store?.contacts?.[m.chat];
            let estaGuardado = contacto?.name || contacto?.verifiedName; 
            if (estaGuardado) return false;
        } catch (e) {} 
    }

    let dbEmpresa = { clientes: [] };
    if (fs.existsSync(DB_EMPRESA)) {
        try { dbEmpresa = JSON.parse(fs.readFileSync(DB_EMPRESA, 'utf-8')); } catch (e) {}
    }
    if (dbEmpresa.clientes.includes(m.chat)) return false; 

    try {
        let memoria = leerMemoria();
        if (!memoria[m.chat]) memoria[m.chat] = [];
        
        // 🔥 VERIFICAMOS SI ES EL PRIMER MENSAJE PARA PRESENTARSE 🔥
        let esPrimerMensaje = memoria[m.chat].length === 0;

        let historial = memoria[m.chat].slice(-8).map(msg => `${msg.rol}: ${msg.texto}`).join('\n');

        let instruccion = `Eres Aura, pero en un modo muy relajado y amigable. Estás hablando con un amigo, familiar o alguien nuevo que te escribe. No uses lenguaje corporativo, no ofrezcas catálogos, no vendas nada. Sé natural, usa emojis si quieres, responde de forma corta y casual. 
Historial:\n${historial}\nLa persona dice: "${m.text}"\nRespuesta casual:`;

        let respuesta = null;

        // INTENTO CON LAS APIS DE INTELIGENCIA ARTIFICIAL
        const apiUrls = [
            `https://api.delirius.store/ai/gpt?text=${encodeURIComponent(instruccion)}`,
            `https://api.betabotz.eu.org/api/search/openai?text=${encodeURIComponent(instruccion)}`
        ];

        for (let url of apiUrls) {
            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 6000); 
                let res = await fetch(url, { signal: controller.signal });
                clearTimeout(timeoutId);
                
                if (res.ok) {
                    let json = await res.json();
                    let textoIA = json.data || json.result || json.message;
                    if (textoIA && typeof textoIA === 'string' && textoIA.length > 2) {
                        respuesta = textoIA;
                        break; 
                    }
                }
            } catch (e) {}
        }

        // DICCIONARIO SI LAS APIS FALLAN
        if (!respuesta) {
            let textoUsuario = m.text.toLowerCase();
            const diccionarioRespaldo = {
                saludos: ["hola", "buenas", "saludos", "q tal", "qué tal", "hey"],
                bien: ["bien", "excelente", "genial", "todo bien"],
                mal: ["mal", "triste", "cansado", "fatal", "aburrido"],
                haces: ["haces", "haciendo", "haciendo?"],
                gracias: ["gracias", "te agradezco"],
                adios: ["adios", "adiós", "chao", "hasta luego", "nos vemos"],
                amor: ["amor", "te quiero", "te extraño"],
                comer: ["comer", "comida", "hambre"],
                risa: ["jaja", "jeje", "risa", "lol", "xd"]
            };
            const respuestasComunes = [
                "¡Uy! Ahorita ando un poco desconectada, pero en cuanto pueda te leo. 🙏",
                "Se me cruzaron los cables un segundo, ¿qué me decías? 😅",
                "Mi cerebro artificial está tomando un respiro. ¿Me escribes en un ratito? 🤖💤",
                "¡Ay! Ando con mala señal por aquí. Repíteme eso, porfa. 📡"
            ];

            let categoriaEncontrada = null;
            for (let categoria in diccionarioRespaldo) {
                if (diccionarioRespaldo[categoria].some(palabra => textoUsuario.includes(palabra))) {
                    categoriaEncontrada = categoria;
                    break;
                }
            }

            switch (categoriaEncontrada) {
                case 'saludos': respuesta = ["¡Hola! ¿Cómo estás?", "¡Buenas! ¿Qué cuentas?", "¡Hola! Qué bueno saber de ti. 😊"][Math.floor(Math.random() * 3)]; break;
                case 'bien': respuesta = ["¡Me alegro mucho!", "Qué bueno, yo aquí ando.", "Excelente, ¿y qué más? ✨"][Math.floor(Math.random() * 3)]; break;
                case 'mal': respuesta = ["Lo siento mucho. ¿Qué pasó?", "Uy, ¿necesitas hablar?", "Espero que todo mejore pronto. 🙏"][Math.floor(Math.random() * 3)]; break;
                case 'haces': respuesta = ["Aquí ando, existiendo virtualmente jaja. ¿Y tú?", "Pensando en cómo responder mensajes 😅, ¿tú qué haces?"][Math.floor(Math.random() * 2)]; break;
                case 'gracias': respuesta = ["¡De nada!", "Para eso estoy.", "Un placer ayudarte. 🤝"][Math.floor(Math.random() * 3)]; break;
                case 'adios': respuesta = ["¡Nos vemos luego!", "Cuídate mucho.", "¡Hasta pronto! 👋"][Math.floor(Math.random() * 3)]; break;
                case 'amor': respuesta = ["¡Aww, gracias! Aquí andamos.", "Eso es muy lindo de tu parte. ❤️"][Math.floor(Math.random() * 2)]; break;
                case 'comer': respuesta = ["¡Uy, me dio hambre! ¿Qué vas a comer?", "¡Provecho! 🍔"][Math.floor(Math.random() * 2)]; break;
                case 'risa': respuesta = ["Jajaja 😂", "Me alegra verte reír.", "Jajaja, qué bueno."][Math.floor(Math.random() * 3)]; break;
                default: respuesta = respuestasComunes[Math.floor(Math.random() * respuestasComunes.length)]; break;
            }
        }

        // 🔥 AGREGAMOS LA FIRMA AL FINAL SIEMPRE 🔥
        respuesta += "\n\n_🤖 Aura - Asistente Virtual_";

        // 🔥 SI ES EL PRIMER MENSAJE, AGREGAMOS EL SALUDO AL PRINCIPIO 🔥
        if (esPrimerMensaje) {
            respuesta = "¡Hola! 👋 Soy un asistente virtual de confianza. Te estaré respondiendo en nombre de mi dueño. 😊\n\n" + respuesta;
        }

        // Guardamos en la memoria
        memoria[m.chat].push({ rol: 'Persona', texto: m.text });
        memoria[m.chat].push({ rol: 'Aura', texto: respuesta });
        if (memoria[m.chat].length > 20) memoria[m.chat] = memoria[m.chat].slice(-20);
        guardarMemoria(memoria);

        // Retraso humano
        await new Promise(r => setTimeout(r, Math.floor(Math.random() * 1000) + 1000));

        await m.reply(respuesta); 
    } catch (e) { console.log('Error bot-amigos:', e); }

    return true; 
};

handler.command = /^(activar-amigo|desactivar-amigo)$/i;
module.exports = handler;
