# Nexo — Videollamadas WebRTC

Una aplicación web de videollamadas **P2P** entre navegadores. No requiere registro: solo un nombre y un código de sala. Incluye cámara, micrófono, compartir pantalla, chat, envío de archivos, reacciones y mano levantada.

---

## Estructura del proyecto

```
videollamada/
├── index.html           # Frontend (PWA)
├── server.js            # Servidor Node.js de señalización + archivos estáticos
├── sw.js                # Service Worker para modo offline y cacheo
├── manifest.json        # Manifiesto de la PWA
├── offline.html         # Pantalla de fallback sin conexión
├── package.json
├── node_modules/
├── tools/
│   └── make-icons.js    # Generador de iconos PNG y screenshots
└── icons/               # Iconos generados
    ├── icon-192.png
    ├── icon-512.png
    ├── icon-maskable-192.png
    ├── icon-maskable-512.png
    ├── screenshot-wide.png
    └── screenshot-narrow.png
```

---

## Instalación local

### 1. Requisitos

- [Node.js](https://nodejs.org) 18 o superior.
- Estar en la misma red Wi-Fi si vas a probar con otro dispositivo, o exponer el puerto si es remoto.

### 2. Instalar dependencias

```bash
cd videollamada
npm install
```

Solo necesita `ws` (WebSocket).

### 3. Generar iconos (opcional)

```bash
node tools/make-icons.js
```

Esto crea los iconos y las capturas de pantalla en `icons/`.

### 4. Iniciar el servidor

```bash
node server.js
```

Verás algo como:

```
Nexo · servidor de videollamadas

  Local:    http://localhost:3000
  Red:      http://192.168.1.74:3000   (solo escritorio local)
  HTTPS:    https://localhost:3001
  Red TLS:  https://192.168.1.74:3001   (misma wifi · cámara y micro)
```

### 5. Probar

- Abre `http://localhost:3000` en tu navegador (en tu propio PC).
- Escribe tu nombre.
- Copia el enlace con el botón **Copiar enlace**.
- Abre el mismo enlace en otro navegador, pestaña o dispositivo.
- Pulsa **Entrar con cámara** en ambos.

> **Importante para dos dispositivos:** el navegador solo permite cámara y micrófono en contextos seguros (`https://` o `localhost`). Por eso:
> - En el **mismo PC** sirve `http://localhost:3000`.
> - Desde **otro dispositivo de la misma Wi-Fi** usa el enlace HTTPS: `https://<tu-ip>:3001` (p. ej. `https://192.168.1.74:3001`). El servidor genera un certificado autofirmado; el navegador mostrará un aviso de seguridad: pulsa **Avanzado → Continuar**. Es normal, el certificado es tuyo.
> - Si el móvil no abre el puerto 3001, usa el de `http://<tu-ip>:3000` (el enlace ya es HTTPS con el túnel de abajo).

### 6. Dos dispositivos en la misma red

1. Corre `node server.js` en tu PC.
2. Tu PC: `http://localhost:3000`.
3. Tu móvil u otro PC: `https://192.168.1.74:3001` (sustituye por la IP que muestre el servidor).
4. En los dos escribe el **mismo código de sala** (o pulsa **Copiar enlace** y pásalo al otro dispositivo).
5. Pulsa **Entrar con cámara** en ambos. El código de sala aparece arriba como `NX-XXXXXX`.

**Si aún no se conectan:**

- Los dos dispositivos deben estar en la **misma Wi-Fi**.
- El firewall de Windows debe permitir Node.js en redes privadas (aparece un aviso la primera vez, pulsa **Permitir**).
- No mezcles `localhost` en un dispositivo con la IP en otro: la sala del servidor es la misma, pero usa el enlace completo con `?sala=...`.
- En redes con *aislamiento de clientes* (Wi-Fi de hoteles, públicas), dos dispositivos no se ven: usa un túnel HTTPS o un VPS.

---

## Cómo funciona

- **Frontend** (`index.html`): gestiona la UI, captura cámara/micrófono y crea conexiones WebRTC.
- **Servidor** (`server.js`): sirve los archivos y retransmite los mensajes de señalización entre participantes (ofertas SDP, respuestas, candidatos ICE, chat y archivos).
- **WebRTC**: el audio y el video viajan **directamente** entre navegadores (P2P). El servidor no ve ni escucha la llamada.
- **PWA**: `manifest.json` + `sw.js` permiten instalar la app en escritorio y móvil, y usarla sin conexión (solo el shell).

---

## Funciones incluidas

| Función | Descripción |
|---|---|
| Videollamada | Cámara y micrófono reales entre participantes. |
| Compartir pantalla | Envía tu pantalla en lugar de la cámara. |
| Chat de texto | Mensajes en tiempo real. |
| Archivos e imágenes | Arrastrar, pegar o adjuntar archivos de hasta 50 MB. |
| Reacciones | Emojis flotantes. |
| Mano levantada | Indica que quieres hablar. |
| Ajustes | Cambiar cámara, micrófono, calidad de video, espejo, cancelación de ruido. |
| Atajos | `M` micrófono, `V` cámara, `C` chat, `H` mano, `Esc` cerrar. |

---

## Instalación como app (PWA)

### En escritorio (Chrome / Edge)

1. Abre la URL del servidor.
2. En la barra de direcciones aparece un icono de instalación (➕ o monitor).
3. Pulsa **Instalar Nexo**.
4. La app se abrirá sin barra de navegación y con atajos en el menú de inicio.

### En Android (Chrome)

1. Abre la URL en Chrome.
2. Pulsa el menú **⋮ → Agregar a pantalla de inicio** o acepta el banner de instalación.
3. Se crea un icono en el launcher.

### En iOS (Safari)

1. Abre la URL en Safari.
2. Pulsa **Compartir → Agregar a inicio**.
3. Se crea un icono en la pantalla de inicio.

> iOS requiere que el usuario acepte manualmente cámara y micrófono al entrar a una sala.

---

## Despliegue en internet

Para usar la app fuera de tu red local necesitas un servidor público. Algunas opciones simples:

### Opción A: Railway / Render / Fly.io

1. Sube la carpeta `videollamada` a un repositorio de Git.
2. Crea un nuevo proyecto y conecta el repositorio.
3. Usa como comando de inicio:

```bash
node server.js
```

4. Configura la variable de entorno `PORT` al puerto que te asigne la plataforma.

### Opción B: VPS (DigitalOcean, Hetzner, AWS Lightsail)

1. Clona el repositorio en el servidor.
2. Instala Node.js.
3. Ejecuta `npm install` y `node server.js`.
4. Usa Nginx o Caddy para poner HTTPS (Let’s Encrypt).

### Opción C: Tunel local temporal (ngrok)

Para probar con alguien sin desplegar:

```bash
# Terminal 1
node server.js

# Terminal 2 (elige uno)
npx ngrok http 3000
# o
cloudflared tunnel --url http://localhost:3000
```

Comparte la URL HTTPS que te da el túnel. Funciona para pruebas rápidas entre redes distintas (el túnel reenvía solo al puerto 3000, donde corre el mismo servidor de salas).

---

## Seguridad

- Usa siempre **HTTPS** en producción. WebRTC requiere un contexto seguro para la mayoría de navegadores.
- El servidor solo retransmite señalización; no procesa ni almacena video, audio ni archivos.
- Los archivos se envían directamente entre pares a través del servidor usando chunks base64. Para una app de producción con muchos usuarios considera usar WebRTC data channels o un servicio de almacenamiento.

---

## Personalización rápida

| Qué cambiar | Dónde |
|---|---|
| Nombre / colores de marca | `index.html` → `:root` y `.brand-*` |
| Tamaño máximo de archivos | `server.js` (`MAX_FILE_BYTES`) y `index.html` (`MAX_FILE`) |
| Máximo de participantes | `server.js` (`MAX_ROOM_PEERS`) |
| Servidores STUN/TURN | `index.html` → `ICE_SERVERS` |
| Iconos y capturas | `tools/make-icons.js` y `manifest.json` |

---

## Solución de problemas

| Síntoma | Causa probable | Solución |
|---|---|
| No aparece el botón de instalar | No se cumplen los criterios de PWA (HTTPS, manifest, SW, iconos) | Abre con HTTPS y revisa DevTools → Application |
| La cámara no funciona | HTTP en lugar de HTTPS o permiso denegado | Usa `localhost` o HTTPS; revisa el candado de la URL |
| No se conectan dos dispositivos | Red distinta, firewall o HTTP en vez de HTTPS | Usa `https://<tu-ip>:3001` en la misma Wi-Fi, permite Node.js en el firewall, o expon el puerto 3000 con un túnel HTTPS |
| Solo se oye/ve una parte | Permisos del navegador o autoplay bloqueado | Pulsa en la página para activar el audio; revisa el candado de la URL |
| Pantalla negra al compartir | El track de pantalla terminó | Detén y vuelve a iniciar la compartición |

---

## Licencia

MIT — libre para usar, modificar y distribuir.
