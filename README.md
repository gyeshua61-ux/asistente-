# 🤖 Aura Bot - Asistente Virtual, IA y Gestor de Clanes

Aura Bot es un bot avanzado para WhatsApp construido con **Baileys (v7)**. Está diseñado para ser un asistente virtual completo (Atención al cliente, Modo Amigos y Catálogo Web con IA) y, al mismo tiempo, un potente gestor de comunidades y clanes de juegos (Free Fire / Garena), además de un creador de stickers multimedia.

---

## ✨ Características Principales

*   🧠 **Inteligencia Artificial (Groq / Llama 3.1):** Respuestas ultrarrápidas, humanas y contextuales para clientes y amigos.
*   💼 **Modo Empresa:** Respuestas profesionales con IA y búsqueda en tiempo real en tiendas web (Shopify/Allbirds).
*   💬 **Modo Amigos:** Chat casual, relajado, con memoria independiente. Soporta activación por número, mención o respondiendo a un mensaje (compatible con nuevos usuarios de WhatsApp).
*   🛒 **Catálogo y Tienda:** Gestión de productos locales, precios y enlaces. Si no se encuentra un producto, el bot busca en la URL de la tienda configurada.
*   🎮 **Sistema de Clanes (Free Fire):** Registro de IDs, sistema de puntos por actividad, rachas, rangos, logros, y encuestas automatizadas para armar salas de juego.
*   🖼️ **Creador de Stickers:** Convierte imágenes, videos y crea stickers con audio (requiere FFmpeg).
*   🛡️ **Moderación:** Modo guardián (anti-spam), sistema de advertencias, baneos y ranking de actividad.
*   ⚙️ **Panel de Control:** Comandos exclusivos para el dueño (grupos permitidos, privacidad, límites).

---

## 🚀 Guía de Instalación y Despliegue en Railway

Sigue estos pasos para tener tu propio bot funcionando 24/7 en la nube.

### 1. Requisitos Previos
*   Una cuenta en [GitHub](https://github.com/).
*   Una cuenta en [Railway](https://railway.app/).
*   Un número de WhatsApp dedicado para el bot.
*   *(Opcional)* Una API Key gratuita de [Groq](https://console.groq.com/) para la IA.

### 2. Despliegue en Railway
1.  **Crea un proyecto:** Entra a Railway y haz clic en **"New Project"**.
2.  **Conecta GitHub:** Selecciona **"Deploy from GitHub repo"** y elige tu repositorio del bot.
3.  **Configura las Variables de Entorno:**
    Ve a la pestaña **Variables** y agrega las siguientes:
    *   `PHONE_NUMBER`: El número del bot con código de país, sin `+` (Ej: `584121234567`).
    *   `GROQ_API_KEY`: Tu clave de API de Groq (Empieza con `gsk_...`) para habilitar la IA avanzada.
    *   `NIXPACKS_APT_PKGS`: `ffmpeg` *(Súper importante para que funcionen los stickers con audio)*.
    *   `RAILPACK_APT_PKGS`: `ffmpeg` *(Por si Railway usa el nuevo sistema de paquetes)*.
4.  **Configura el Comando de Inicio:**
    *   Ve a la pestaña **Settings** (Configuración).
    *   En **Custom Start Command**, escribe: `npm start` o `node index.js`.
5.  **Crea el Volumen de Sesión (¡Súper Importante!):**
    *   Ve a la sección **Volumes**.
    *   Crea un volumen y asegúrate de que la ruta (Mount Path) sea exactamente: `/app/auth_info`.
    *   *Nota: Esto guardará la sesión y la base de datos para que el bot no pierda los registros cada vez que se reinicie.*
6.  **Vincula tu WhatsApp:**
    *   Ve a la pestaña **Deploy** y busca los **Logs** (Registros).
    *   Espera a que aparezca un texto que diga `🔑 CÓDIGO GENERADO: XXXXXXXX`.
    *   Ve a tu WhatsApp > **Dispositivos vinculados** > **Vincular con número de teléfono** e ingresa el código.

---

## ⚙️ ¿Cómo usar el Bot?

El prefijo por defecto es el punto (`.`), pero también puedes usar `#`, `/` o `!`.

### 🖼️ Comandos de Stickers
*   `.s` - Convierte una foto o video (respondiendo) a sticker.
*   `.s+a` - Convierte un video a sticker **CON AUDIO** (Máx 5 seg).
*   `.toimg` - Convierte un sticker a imagen.
*   `.tomp4` - Convierte un sticker animado a video.
*   `.recortar` - Recorta un video a formato cuadrado 1:1.

### 🛒 Catálogo y Tienda Online
*   `.catalogo` - Muestra el catálogo local agrupado por categorías.
*   `.precio [producto]` - Busca un producto local o en la tienda web (Ej: `.precio zapatos`).
*   `.tienda [url]` - Configura la URL de la tienda (Ej: Shopify `/products.json`).
*   `.tienda test` - Prueba la conexión con la tienda web.

### 💼 Modo Empresa y Amigos (IA)
*   `.activar [número]` - Activa el modo empresa para un cliente (Búsqueda web + IA de ventas).
*   `.desactivar [número]` - Desactiva el modo empresa.
*   `.activar-amigo` - Responde al mensaje de un amigo para activarle el modo casual con IA.
*   `.desactivar-amigo [número]` - Desactiva el modo amigos.

### 🎮 Sistema de Clanes (Escribe `.menu-clan` para ver el submenú)
**Para Miembros:**
*   `.registrar [ID_Garena]` - Registra tu ID en el clan.
*   `.miperfil` / `.perfil @usuario` - Ver estadísticas, rango y logros.
*   `.ranking` / `.premios` - Ver el Top 10 y podio de la semana.
*   `.anotarme [ID]` - Anotarse en la sala agendada actual.
*   `.salir` - Salir de la sala.

**Para Administradores:**
*   `.activar-clan` - Habilita los avisos automáticos (Lunes meta, Jueves y Sábado guerra).
*   `.agendar [día] [hora] | [cupos]` - Agenda una sala (Ej: `.agendar sábado 8pm | 8`).
*   `.sala id [ID] | [clave]` - Cargar datos de la sala de Garena.
*   `.sala forzar` - Enviar el aviso de la sala ya mismo.
*   `.setmeta [número]` - Cambiar la meta de medallas de los lunes.
*   `.limpiar-inactivos` - Borra a los miembros sin actividad en 30 días.

### 👑 Comandos de Dueño (Panel de Control)
*   `.grupos on/off` - Permite o niega que el bot funcione en grupos.
*   `.privado on/off` - Permite o niega que el bot funcione en privados.
*   `.listagrupos` - Muestra la lista de grupos donde está el bot.
*   `.permitir [ID]` / `.quitar [ID]` - Lista blanca de grupos.

---

## 👑 Desarrollador / Comunidad

Creado y mantenido por **MC AURA** (El Flow del Bot). 🎤🔥

*   📢 **Canal Oficial:** [Soporte Técnico - Aura Bot](https://whatsapp.com/channel/0029Vb9ZV5z9hXEz6RXrmm0U)
*   👥 **Grupo Oficial:** [Únete a la Comunidad](https://chat.whatsapp.com/HKSYrNRs01YEXLDlgkjPTe)
*   📸 **Instagram:** [@yeshua_229](https://instagram.com/yeshua_229)
*   💻 **GitHub:** [Proyecto Aura](https://github.com/gyeshua61-ux/asistente-)

---
*Este proyecto es de código abierto y fue desarrollado para facilitar la gestión de comunidades y la automatización de respuestas. Peace & Love. ✌️*
