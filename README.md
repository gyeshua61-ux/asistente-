<p align="center">
  <img src="https://i.postimg.cc/hP46PTZK/image-81b8ee6a.jpg" alt="Aura Bot Banner" width="100%" style="border-radius: 10px;">
</p>

# 🤖 Aura Bot - Sistema de Gestión y Automatización

Aura Bot es un sistema avanzado para WhatsApp construido con **Baileys (v7)**. Integra Inteligencia Artificial de última generación (**Groq / Llama 3.1**) para atención al cliente y conversación natural, junto con herramientas de gestión de comunidades, clanes de Free Fire y creación de multimedia.

---

## ✨ Características Principales

*   🧠 **IA Ultrarrápida (Groq):** Respuestas contextuales y humanas en milisegundos.
*   💼 **Atención al Cliente (Empresa):** Asistente de ventas con IA y búsqueda en tiempo real en tiendas web (Shopify).
*   💬 **Módulo Conversacional:** Chat natural y con memoria para amigos o contactos personales.
*   🛒 **Catálogo y Tienda:** Gestión local de productos, precios y vinculación web.
*   🎮 **Gestor de Clanes (Free Fire):** Registro de IDs, puntos por actividad, rangos, logros y salas automatizadas.
*   🖼️ **Multimedia:** Creación de stickers (con/sin audio) y conversión de formatos.
*   🛡️ **Moderación:** Sistema anti-spam, advertencias y gestión de grupos.

---

## 🚀 Despliegue en Railway (24/7)

1.  **Crea un proyecto:** En [Railway](https://railway.app/), selecciona **"Deploy from GitHub repo"** y elige tu repositorio.
2.  **Variables de Entorno:** En la pestaña *Variables*, agrega:
    *   `PHONE_NUMBER`: Número del bot sin el `+` (Ej: `584121234567`).
    *   `GROQ_API_KEY`: Tu clave de API de Groq (Empieza con `gsk_...`).
    *   `NIXPACKS_APT_PKGS`: `ffmpeg` *(Obligatorio para stickers con audio)*.
    *   `RAILPACK_APT_PKGS`: `ffmpeg`.
3.  **Comando de Inicio:** En *Settings* > *Custom Start Command*, escribe: `npm start`.
4.  **Volumen de Sesión (CRÍTICO):**
    *   Ve a **Volumes** y crea uno nuevo.
    *   **Mount Path:** `/app/auth_info` *(Esto evita que el bot cierre sesión al reiniciarse)*.
5.  **Vinculación:**
    *   Ve a los **Logs** de Deploy. Espera el texto `🔑 CÓDIGO GENERADO`.
    *   En WhatsApp: **Dispositivos vinculados > Vincular con número de teléfono**.

---

## ⚙️ Guía de Comandos

*Prefijos permitidos: `.`, `#`, `/`, `!`*

### 💼 IA: Empresa y Conversación (Groq)
**¿Cómo activar?** Tienes 3 métodos:
1. **Chat Privado:** Escribe el comando seguido del número (Ej: `.activar 58412...`).
2. **Menciones:** Escribe `@` y **selecciona el contacto de la lista** (no lo escribas a mano).
3. **Sin número visible:** Responde a un mensaje de esa persona con el comando.

*   `.activar [número / @]` - Activa el modo ventas (Atención al cliente).
*   `.desactivar [número / @]` - Desactiva el modo ventas.
*   `.activar-amigo [número / @]` - Activa la IA conversacional casual.
*   `.desactivar-amigo [número / @]` - Desactiva la IA casual.

### 🖼️ Herramientas Multimedia
*   `.s` / `.s+a` - Crea sticker (normal o con audio) respondiendo a foto/video.
*   `.toimg` / `.tomp4` - Convierte sticker a imagen o video.
*   `.recortar` - Ajusta un video a formato cuadrado 1:1.

### 🛒 Catálogo y Tienda
*   `.catalogo` - Muestra los productos disponibles.
*   `.precio [producto]` - Busca precio local o en la tienda web.
*   `.tienda [url]` / `.tienda test` - Configura y prueba la tienda web.
*   `.agregar` / `.eliminar` - Gestiona productos del catálogo.

### 🎮 Gestión de Clanes (Free Fire)
**Miembros:**
*   `.registrar [ID]` - Crea tu perfil.
*   `.anotarme` / `.salir` - Entra o sal de la sala actual.
*   `.ranking` / `.miperfil` - Mira estadísticas y trofeos.

**Administradores:**
*   `.agendar [día] [hora] | [cupos]` - Crea una sala (Ej: `.agendar sábado 8pm | 8`).
*   `.sala id` / `.sala forzar` - Carga datos de Garena o fuerza el aviso.
*   `.limpiar-inactivos` - Purga usuarios sin actividad en 30 días.

### 👑 Comandos de Dueño y Moderación
*   `.grupos on/off` / `.privado on/off` - Controla dónde opera el bot.
*   `.guardian on/off` - Activa el anti-spam y filtro de palabras.
*   `.ban @usuario` - Expulsa a un usuario problemático.
*   `.menu` - Despliega este menú en WhatsApp.

---

## 👑 Creador y Comunidad

Desarrollado y mantenido por **MC AURA** 🎤🔥

*   📢 **Canal Oficial:** [Soporte Técnico - Aura Bot](https://whatsapp.com/channel/0029Vb9ZV5z9hXEz6RXrmm0U)
*   👥 **Grupo Oficial:** [Únete a la Comunidad](https://chat.whatsapp.com/HKSYrNRs01YEXLDlgkjPTe)
*   📸 **Instagram:** [@yeshua_229](https://instagram.com/yeshua_229)
*   💻 **Repositorio:** [Proyecto Aura en GitHub](https://github.com/gyeshua61-ux/asistente-)

*Este proyecto es de código abierto. Peace & Love. ✌️*
