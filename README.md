# 🤖 Aura Bot - Asistente Virtual y Gestor de Comunidades

Aura Bot es un bot avanzado para WhatsApp construido con **Baileys**. Está diseñado para ser un asistente virtual completo (Atención al cliente y Modo Amigos con IA) y, al mismo tiempo, un potente gestor de grupos y clanes de juegos (como Free Fire / Garena).

---

## ✨ Características Principales

*   💼 **Modo Empresa:** Respuestas profesionales con inteligencia artificial para clientes.
*   💬 **Modo Amigos:** Chat casual con IA, memoria independiente y respuestas humanizadas.
*   🛒 **Catálogo:** Gestión de productos, precios y enlaces de compra.
*   🛡️ **Moderación:** Modo guardián (anti-spam/palabras prohibidas), sistema de advertencias, baneos y ranking.
*   🎮 **Sistema de Clanes (Garena):** Registro de IDs, encuestas para armar salas y avisos automáticos de batallas.
*   🎲 **Extras:** Comandos de clima, memes y herramientas de diversión.

---

## 🚀 Guía de Instalación y Despliegue en Railway

Sigue estos pasos para tener tu propio bot funcionando 24/7 en la nube.

### 1. Requisitos Previos
*   Una cuenta en [GitHub](https://github.com/).
*   Una cuenta en [Railway](https://railway.app/).
*   Un número de WhatsApp (se recomienda uno nuevo o que no uses para el bot).

### 2. Despliegue en Railway
1.  **Crea un proyecto:** Entra a Railway y haz clic en **"New Project"**.
2.  **Conecta GitHub:** Selecciona **"Deploy from GitHub repo"** y elige tu repositorio del bot.
3.  **Configura la Variable de Entorno:**
    *   Ve a la pestaña **Variables**.
    *   Agrega una nueva variable llamada `PHONE_NUMBER`.
    *   En el valor, pon tu número con código de país, sin el símbolo `+` y todo junto (Ejemplo: `584121234567`).
4.  **Configura el Comando de Inicio:**
    *   Ve a la pestaña **Settings** (Configuración).
    *   En **Custom Start Command**, escribe: `node index.js`.
5.  **Crea el Volumen de Sesión (¡Súper Importante!):**
    *   Ve a la sección **Volumes** (o haz clic derecho en el lienzo del proyecto y busca "Volume").
    *   Crea un volumen y asegúrate de que la ruta (Mount Path) sea exactamente: `/app/auth_info`.
    *   *Nota: Esto guardará tu sesión para que el bot no pida código cada vez que se reinicie.*
6.  **Vincula tu WhatsApp:**
    *   Ve a la pestaña **Deploy** y busca los **Logs** (Registros).
    *   Espera a que aparezca un texto que diga `🔑 CÓDIGO GENERADO: XXXXXXXX`.
    *   Ve a tu WhatsApp > **Dispositivos vinculados** > **Vincular con número de teléfono** e ingresa el código.

---

## ⚙️ ¿Cómo usar el Bot?

Una vez conectado, puedes usar los siguientes comandos en tus grupos o chats privados:

### Comandos de Administración
*   `.menu` - Muestra el menú principal del bot.
*   `.activar [número]` - Activa el modo empresa para un cliente.
*   `.activar-amigo [número]` - Permite que el bot chatee con un amigo.
*   `.guardian on/off` - Activa el filtro anti-spam en el grupo.
*   `.ban @usuario` - Expulsa a un usuario (solo administradores).

### Comandos del Clan (Juegos)
*   `.menu-clan` - Muestra las opciones para organizar partidas.
*   `.abrir-sala` - Inicia una encuesta para ver quién va a jugar.
*   `.unirse [ID]` - Anota al usuario y guarda su ID de Garena.
*   `.sala [ID] | [Clave]` - Comparte los datos de la sala en el grupo.

---

## 👑 Desarrollador / Créditos

Creado y mantenido por **MC AURA** (El Flow del Bot). 🎤🔥

*   📱 **WhatsApp:** [Contactar](https://wa.me/584262248675)
*   📸 **Instagram:** [@yeshua_229](https://instagram.com/yeshua_229)
*   💻 **GitHub:** [Proyecto Aura](https://github.com/gyeshua61-ux/asistente-)

---
*Este proyecto es de código abierto y fue desarrollado para facilitar la gestión de comunidades y la automatización de respuestas. Peace & Love. ✌️*
