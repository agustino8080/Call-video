# Cómo llevar Nexo a AppCreator24

AppCreator24 es una plataforma **no-code/low-code** para crear apps móviles empaquetando páginas web. La idea es subir tu PWA como contenido web y que AppCreator24 la muestre dentro de un WebView nativo.

> **Importante:** AppCreator24 no ejecuta Node.js en su backend, así que **necesitas un servidor WebSocket/Socket.IO externo** para la señalización. El front (`index.html`) puede vivir dentro de la app, pero `server.js` debe estar en un hosting separado.

---

## Opciones según lo que permita AppCreator24

### Opción 1: Empaquetar el frontend e apuntar a tu servidor externo (recomendada)

1. **Sube el backend** (`server.js`) a un servidor con Node.js:
   - Railway, Render, Fly.io, o un VPS.
   - Obtén una URL pública, por ejemplo `https://nexo-server.up.railway.app`.

2. **Cambia la URL del servidor en el frontend**:

   En `index.html` busca:

   ```js
   const SERVER_URL = (location.protocol === "file:")
     ? "http://localhost:3000"
     : location.origin;
   ```

   Reemplázala por:

   ```js
   const SERVER_URL = "https://nexo-server.up.railway.app";
   ```

3. **Empaqueta solo el frontend**:
   - Sube a AppCreator24 los archivos:
     - `index.html`
     - `manifest.json`
     - `sw.js`
     - `offline.html`
     - carpeta `icons/`
   - Configura la app para que abra `index.html` como página inicial.

4. **Permisos del WebView**:
   - En la configuración de AppCreator24 activa permisos de **cámara** y **micrófono** para el WebView.
   - En Android esto suele ser automático si la app solicita `CAMERA`, `RECORD_AUDIO` y `MODIFY_AUDIO_SETTINGS`.

5. **Prueba**:
   - Genera el APK desde AppCreator24.
   - Instálalo en dos móviles.
   - Abre la app en ambos, pon el mismo código de sala y entra.

---

### Opción 2: Si AppCreator24 solo acepta una URL remota

Algunos generadores solo te dejan introducir una URL y ellos empaquetan un navegador a pantalla completa.

1. Sube todo el proyecto (frontend + backend) a un servidor con Node.js.
2. Apunta AppCreator24 a `https://tu-dominio.com/index.html`.
3. Habilita cámara y micrófono en la configuración del WebView.

---

### Opción 3: Convertir la PWA en APK con herramientas alternativas

Si AppCreator24 no permite permisos de cámara/micrófono en el WebView, usa alguna de estas alternativas:

| Herramienta | Qué hace | Nota |
|---|---|---|
| **Bubblewrap** (Google) | Empaqueta una PWA en APK/TWA con Trusted Web Activity. | Requiere dominio HTTPS y manifest válido. Es la forma más "nativa" de publicar una PWA. |
| **PWA Builder** (Microsoft) | Genera paquetes para Android, iOS, Windows. | Muy fácil: solo pegas la URL de la PWA. |
| **Capacitor / Cordova** | Envuelve una web en una app nativa. | Permisos de cámara y micrófono nativos, control total. Requiere Android Studio. |
| **Ionic** | Framework sobre Capacitor. | Similar a Capacitor, con más componentes de UI. |

Para una videollamada real, **Capacitor** o **PWA Builder** suelen dar mejor resultado que un WebView genérico de AppCreator24, porque manejan correctamente los permisos de media.

---

## Ajustes recomendados para AppCreator24 / WebView

### Permisos necesarios en Android

Asegúrate de que el manifest de la app nativa incluya:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
```

### Configuración del WebView

El WebView debe permitir:

- JavaScript habilitado.
- Media playback sin gestos del usuario (`setMediaPlaybackRequiresUserGesture(false)`).
- Acceso a la cámara y micrófono vía `onPermissionRequest`.
- WebRTC habilitado (en Android 5+ viene por defecto).

Ejemplo mínimo en Android nativo:

```kotlin
webView.settings.javaScriptEnabled = true
webView.settings.mediaPlaybackRequiresUserGesture = false
webView.webChromeClient = object : WebChromeClient() {
    override fun onPermissionRequest(request: PermissionRequest?) {
        request?.grant(request.resources)
    }
}
```

En AppCreator24 esto depende de si la plataforma expone estas opciones. Si no, prueba con **PWA Builder** o **Capacitor**.

---

## Cambios mínimos en el frontend para publicar

1. **URL fija del servidor** (si empaquetas el frontend):

   ```js
   const SERVER_URL = "https://TU_SERVIDOR_DE_SEÑALIZACION";
   ```

2. **Start URL** en `manifest.json**:

   ```json
   "start_url": "./index.html",
   "scope": "./"
   ```

3. **Service Worker**: en un WebView a veces no se registra correctamente. Puedes dejar el registro; si falla, la app sigue funcionando online.

4. **Botón de instalación nativa**: si AppCreator24 no lo usa, no pasa nada; el usuario usa la app directamente.

---

## Flujo resumido para publicar en AppCreator24

```
┌──────────────────┐     HTTPS     ┌──────────────────────────┐
│  App (WebView)   │  ◄──────────► │  Tu servidor Node.js     │
│  index.html      │               │  (señalización WebSocket)│
│  + sw.js         │               │  + archivos estáticos    │
│  + manifest.json │               └──────────────────────────┘
└──────────────────┘                         ▲
       ▲                                     │
       │                                     │
       └──────────── WebRTC P2P ─────────────┘
             (audio/video entre móviles)
```

---

## Conclusión

- **AppCreator24 puede funcionar** si permite un WebView con permisos de cámara/micrófono y apuntar a tu propio servidor.
- Si AppCreator24 limita permisos de media, la alternativa más robusta es **PWA Builder**, **Bubblewrap** o **Capacitor**.
- La app final siempre necesita un backend Node.js corriendo para que los usuarios se encuentren entre sí.
