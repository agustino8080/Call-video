/* Genera los iconos PNG de la PWA dibujando en un canvas sin dependencias.
   Ejecutar: node tools/make-icons.js
   Usa un mini rasterizador de trazos (círculo + rectángulo redondeado) y
   codifica el PNG a mano con zlib. */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const OUT = path.join(__dirname, "..", "icons");
fs.mkdirSync(OUT, { recursive: true });

/* ---------- codificador PNG ---------- */
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, "ascii");
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePNG(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/* ---------- helpers de dibujo ---------- */
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

function makeCanvas(size) {
  return { size, px: Buffer.alloc(size * size * 4) };
}
function blend(c, x, y, r, g, b, a) {
  if (a <= 0) return;
  const i = (y * c.size + x) * 4;
  const da = c.px[i + 3] / 255;
  const oa = a + da * (1 - a);
  if (oa <= 0) return;
  c.px[i]     = Math.round((r * a + c.px[i] * da * (1 - a)) / oa);
  c.px[i + 1] = Math.round((g * a + c.px[i + 1] * da * (1 - a)) / oa);
  c.px[i + 2] = Math.round((b * a + c.px[i + 2] * da * (1 - a)) / oa);
  c.px[i + 3] = Math.round(oa * 255);
}

/* rellena con una función de cobertura (signed distance, en px) */
function fill(c, inside, colorAt, ss = 3) {
  const { size } = c;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let cov = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss;
          const py = y + (sy + 0.5) / ss;
          if (inside(px, py)) cov++;
        }
      }
      cov /= ss * ss;
      if (cov > 0) {
        const col = colorAt(x, y);
        blend(c, x, y, col[0], col[1], col[2], cov * (col[3] ?? 1));
      }
    }
  }
}

const roundedRect = (x0, y0, w, h, r) => (px, py) => {
  const cx = Math.max(x0 + r, Math.min(px, x0 + w - r));
  const cy = Math.max(y0 + r, Math.min(py, y0 + h - r));
  const dx = px - cx, dy = py - cy;
  return dx * dx + dy * dy <= r * r;
};
const circle = (cx, cy, r) => (px, py) => (px - cx) ** 2 + (py - cy) ** 2 <= r * r;

/* ---------- composición del icono ---------- */
function drawIcon(size, maskable) {
  const c = makeCanvas(size);
  const S = size;

  // fondo: degradado diagonal violeta → azul
  const bg = roundedRect(0, 0, S, S, maskable ? 0 : S * 0.22);
  fill(c, bg, (x, y) => {
    const t = clamp01((x / S) * 0.45 + (y / S) * 0.55);
    // #6d5cff → #22c8ff
    const r = 109 + (34 - 109) * t;
    const g = 92 + (200 - 92) * t;
    const b = 255 + (255 - 255) * t;
    return [r, g, b, 1];
  });

  // zona segura para maskable (contenido dentro del 80% central)
  const k = maskable ? 0.66 : 0.76;
  const cw = S * k, ch = cw * 0.72;
  const cx = S / 2, cy = S / 2;
  const x0 = cx - cw / 2, y0 = cy - ch / 2;

  // cuerpo de la cámara (rectángulo redondeado blanco)
  const bodyW = cw * 0.76, bodyH = ch;
  fill(c, roundedRect(x0, y0, bodyW, bodyH, ch * 0.26), () => [255, 255, 255, 0.97]);

  // lente interior (círculo con degradado sutil)
  const lensR = ch * 0.2;
  const lensCx = x0 + bodyW * 0.46, lensCy = y0 + bodyH / 2;
  fill(c, circle(lensCx, lensCy, lensR), () => [109, 92, 255, 0.9]);

  // "pico" de la cámara (trazo grueso hacia la derecha)
  const tipX = x0 + bodyW + cw * 0.02;
  const tipW = cw - bodyW - cw * 0.02;
  const tH = ch * 0.44;
  fill(c, (px, py) => {
    // trapecio que se abre hacia la derecha
    const tx = (px - tipX) / tipW;
    if (tx < 0 || tx > 1) return false;
    const halfH = (tH / 2) * (1 - tx * 0.42);
    const mid = cy;
    return Math.abs(py - mid) <= halfH;
  }, () => [255, 255, 255, 0.97]);

  return c;
}

/* ---------- escritura ---------- */
const jobs = [
  { file: "icon-192.png", size: 192, maskable: false },
  { file: "icon-512.png", size: 512, maskable: false },
  { file: "icon-maskable-192.png", size: 192, maskable: true },
  { file: "icon-maskable-512.png", size: 512, maskable: true },
];

for (const j of jobs) {
  const c = drawIcon(j.size, j.maskable);
  fs.writeFileSync(path.join(OUT, j.file), encodePNG(j.size, j.size, c.px));
  console.log("✓", j.file, `${j.size}x${j.size}`);
}

/* capturas de pantalla para la ficha de instalación (fondo + degradado) */
function drawShot(w, h) {
  const c = { size: w, px: Buffer.alloc(w * h * 4) };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const t = clamp01((x / w) * 0.4 + (y / h) * 0.6);
      c.px[i] = Math.round(11 + 14 * (1 - t));
      c.px[i + 1] = Math.round(13 + 12 * (1 - t));
      c.px[i + 2] = Math.round(18 + 34 * (1 - t));
      c.px[i + 3] = 255;
    }
  }
  // "tarjetas" simulando la UI
  const pad = Math.round(w * 0.06);
  const cardH = Math.round((h - pad * 3) / 2);
  for (let n = 0; n < 2; n++) {
    const y0 = pad + n * (cardH + pad);
    for (let y = y0; y < y0 + cardH && y < h; y++) {
      for (let x = pad; x < w - pad; x++) {
        const i = (y * w + x) * 4;
        c.px[i] = 26; c.px[i + 1] = 31; c.px[i + 2] = 44; c.px[i + 3] = 255;
      }
    }
  }
  return c;
}
fs.writeFileSync(path.join(OUT, "screenshot-wide.png"), encodePNG(1280, 720, drawShot(1280, 720).px));
console.log("✓ screenshot-wide.png 1280x720");
fs.writeFileSync(path.join(OUT, "screenshot-narrow.png"), encodePNG(720, 1280, drawShot(720, 1280).px));
console.log("✓ screenshot-narrow.png 720x1280");
