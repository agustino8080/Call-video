/**
 * Nexo — servidor de videollamadas (señalización WebRTC + archivos)
 * ----------------------------------------------------------------
 *  - Sirve el front (index.html) por HTTP.
 *  - WebSocket para señalización: salas, ofertas/respuestas SDP, ICE.
 *  - Envía y recibe archivos por WebSocket (troceados, relay a la sala).
 *
 *  Uso:  node server.js            (por defecto http://localhost:3000)
 *        PORT=8080 node server.js
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB por archivo
const MAX_ROOM_PEERS = 12;

/* ============================================================
   HTTP estático
   ============================================================ */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  if (urlPath === "/") urlPath = "/index.html";

  // salud / para comprobar que el servidor vive
  if (urlPath === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size, uptime: process.uptime() }));
  }

  const filePath = path.join(ROOT, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ""));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404 — No encontrado");
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(data);
  });
});

/* ============================================================
   Salas
   ============================================================ */
/** @type {Map<string, {peers: Map<string, Peer>, createdAt: number}>} */
const rooms = new Map();

function roomOf(id) {
  if (!rooms.has(id)) rooms.set(id, { peers: new Map(), createdAt: Date.now() });
  return rooms.get(id);
}

function roomList(room) {
  return [...room.peers.values()].map(p => ({
    id: p.id,
    name: p.name,
    muted: p.muted,
    camOn: p.camOn,
    sharing: p.sharing,
    hand: p.hand,
  }));
}

function send(ws, type, payload) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type, ...payload }));
}

function broadcast(room, type, payload, exceptId) {
  for (const p of room.peers.values()) {
    if (p.id === exceptId) continue;
    send(p.ws, type, payload);
  }
}

function cleanRoom(id) {
  const room = rooms.get(id);
  if (room && room.peers.size === 0) rooms.delete(id);
}

/* ============================================================
   WebSocket
   ============================================================ */
const wss = new WebSocketServer({ server, maxPayload: MAX_FILE_BYTES + 1024 * 1024 });
wss.on("connection", ws => attachWs(ws));

function attachWs(ws) {
  ws.isAlive = true;
  ws.on("pong", () => (ws.isAlive = true));

  /** estado de este cliente */
  const me = {
    id: crypto.randomUUID().slice(0, 8),
    ws,
    roomId: null,
    name: "Invitado",
    muted: false,
    camOn: true,
    sharing: false,
    hand: false,
  };

  send(ws, "welcome", { id: me.id });

  ws.on("message", raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== "string") return;

    /* ---------- entrar a una sala ---------- */
    if (msg.type === "join") {
      const roomId = String(msg.room || "").trim().toUpperCase().slice(0, 16);
      if (!roomId) return send(ws, "error", { message: "Código de sala inválido" });

      const room = roomOf(roomId);
      if (room.peers.size >= MAX_ROOM_PEERS) {
        return send(ws, "room-full", { message: `La sala admite hasta ${MAX_ROOM_PEERS} personas` });
      }

      me.roomId = roomId;
      me.name = String(msg.name || "Invitado").slice(0, 40);
      me.muted = !!msg.muted;
      me.camOn = msg.camOn !== false;

      // 1) al que entra: lista actual de participantes + su propio id
      send(ws, "joined", {
        room: roomId,
        selfId: me.id,
        peers: roomList(room),
      });

      // 2) a los demás: llegó alguien nuevo
      broadcast(room, "peer-joined", {
        peer: { id: me.id, name: me.name, muted: me.muted, camOn: me.camOn, sharing: false, hand: false },
      }, me.id);

      room.peers.set(me.id, me);
      console.log(`[${roomId}] + ${me.name} (${me.id}) · ${room.peers.size} en sala`);
      return;
    }

    if (!me.roomId) return;
    const room = rooms.get(me.roomId);
    if (!room) return;

    /* ---------- señalización WebRTC (relevo dirigido) ---------- */
    if (msg.type === "offer" || msg.type === "answer" || msg.type === "ice") {
      const target = room.peers.get(msg.to);
      if (!target) return;
      send(target.ws, msg.type, { from: me.id, sdp: msg.sdp, candidate: msg.candidate });
      return;
    }

    /* ---------- estado (micro, cámara, pantalla, mano) ---------- */
    if (msg.type === "state") {
      if (typeof msg.muted === "boolean") me.muted = msg.muted;
      if (typeof msg.camOn === "boolean") me.camOn = msg.camOn;
      if (typeof msg.sharing === "boolean") me.sharing = msg.sharing;
      if (typeof msg.hand === "boolean") me.hand = msg.hand;
      broadcast(room, "peer-state", {
        id: me.id, muted: me.muted, camOn: me.camOn, sharing: me.sharing, hand: me.hand,
      }, me.id);
      return;
    }

    /* ---------- chat de texto ---------- */
    if (msg.type === "chat") {
      const text = String(msg.text || "").slice(0, 2000);
      if (!text.trim()) return;
      broadcast(room, "chat", {
        from: me.id, name: me.name, text, at: Date.now(),
      }, me.id);
      return;
    }

    /* ---------- archivos ---------- */
    // aviso de que empieza un archivo (los trozos vienen en "file-chunk")
    if (msg.type === "file-start") {
      const meta = {
        fileId: String(msg.fileId || crypto.randomUUID()),
        from: me.id,
        name: String(msg.name || "archivo").slice(0, 160),
        size: Math.min(Number(msg.size) || 0, MAX_FILE_BYTES),
        mime: String(msg.mime || "application/octet-stream"),
      };
      if (meta.size > MAX_FILE_BYTES) {
        return send(ws, "file-rejected", { fileId: meta.fileId, name: meta.name, reason: "supera 50 MB" });
      }
      ws._pendingFiles = ws._pendingFiles || new Map();
      ws._pendingFiles.set(meta.fileId, meta);
      broadcast(room, "file-start", meta, me.id);
      return;
    }

    if (msg.type === "file-chunk") {
      // se reenvía tal cual para no acumular nada en el servidor
      broadcast(room, "file-chunk", { fileId: msg.fileId, data: msg.data }, me.id);
      return;
    }

    if (msg.type === "file-end") {
      const pending = ws._pendingFiles?.get(msg.fileId);
      ws._pendingFiles?.delete(msg.fileId);
      broadcast(room, "file-end", { fileId: msg.fileId, from: me.id }, me.id);
      if (pending) console.log(`[${me.roomId}] archivo ${pending.name} (${pending.size} B) de ${me.name}`);
      return;
    }

    /* ---------- salir ---------- */
    if (msg.type === "leave") {
      leave();
    }
  });

  function leave() {
    if (!me.roomId) return;
    const room = rooms.get(me.roomId);
    if (room) {
      room.peers.delete(me.id);
      broadcast(room, "peer-left", { id: me.id, name: me.name });
      console.log(`[${me.roomId}] - ${me.name} (${me.id}) · ${room.peers.size} en sala`);
      cleanRoom(me.roomId);
    }
    me.roomId = null;
  }

  ws.on("close", leave);
  ws.on("error", leave);
}

/* ping/pong para limpiar conexiones muertas (HTTP y HTTPS) */
const heartbeat = setInterval(() => {
  for (const w of [wss, ...(globalThis.__wssTls ? [globalThis.__wssTls] : [])]) {
    for (const ws of w.clients) {
      if (ws.isAlive === false) { ws.terminate(); continue; }
      ws.isAlive = false;
      try { ws.ping(); } catch (_) {}
    }
  }
}, 30000);

/* ============================================================
   Arranque: HTTP (localhost) + HTTPS (otros dispositivos)
   ------------------------------------------------------------
   Los navegadores solo permiten cámara y micrófono en contextos seguros
   (https:// o localhost). Por eso el mismo servidor escucha también en
   HTTPS con un certificado autofirmado, para que los móviles/PC de la
   misma red puedan usarlo.
   ============================================================ */
function localIPs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) {
      if (n.family === "IPv4" && !n.internal) out.push(n.address);
    }
  }
  return out;
}

const HTTPS_PORT = Number(process.env.HTTPS_PORT) || (PORT + 1);

server.listen(PORT, "0.0.0.0", () => {
  console.log("\n  Nexo · servidor de videollamadas\n");
  console.log(`  Local:    http://localhost:${PORT}`);
  for (const ip of localIPs()) console.log(`  Red:      http://${ip}:${PORT}   (solo escritorio local)`);
  console.log("\n  Comparte el enlace de la sala con quien quieras llamar.");
  console.log("  Ctrl+C para detener.\n");

  startHttps();
});

async function startHttps() {
  let https, selfsigned;
  try {
    https = require("https");
    selfsigned = require("selfsigned");
  } catch (e) {
    console.log("  (HTTPS no disponible: instala selfsigned con  npm i selfsigned)");
    return;
  }

  let creds;
  try {
    // selfsigned v5 devuelve una Promesa
    const pems = await selfsigned.generate(
      [{ name: "commonName", value: "nexo.local" }],
      {
        days: 365,
        keySize: 2048,
        algorithm: "sha256",
        extensions: [
          { name: "basicConstraints", cA: false },
          { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
          { name: "extKeyUsage", serverAuth: true },
          {
            name: "subjectAltName",
            altNames: localIPs().map(ip => ({ type: 7, ip })).concat([{ type: 2, value: "localhost" }]),
          },
        ],
      }
    );
    creds = { key: pems.private, cert: pems.cert };
  } catch (e) {
    console.log("  (No se pudo generar el certificado HTTPS:", e.message, ")");
    return;
  }

  const httpsServer = https.createServer(creds, server.listeners("request")[0]);

  // WebSocket (señalización) sobre TLS
  const wssTls = new WebSocketServer({ server: httpsServer, maxPayload: MAX_FILE_BYTES + 1024 * 1024 });
  globalThis.__wssTls = wssTls;
  wssTls.on("connection", ws => attachWs(ws));

  httpsServer.listen(HTTPS_PORT, "0.0.0.0", () => {
    console.log(`  HTTPS:    https://localhost:${HTTPS_PORT}`);
    for (const ip of localIPs()) console.log(`  Red TLS:  https://${ip}:${HTTPS_PORT}   (misma wifi · cámara y micro)   `);
    console.log("");
    console.log("  Abre el enlace HTTPS en cada dispositivo (acepta el aviso de certificado).");
    console.log("  Así la cámara y el micrófono funcionan en móviles y ordenadores.\n");
  });
  httpsServer.on("error", e => console.log("  HTTPS desactivado:", e.message));
}
