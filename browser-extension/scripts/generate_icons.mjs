// One-time icon generator for the extension (16/48/128px). Draws a simple
// flat clock-face glyph with only Node's built-in zlib (no image library
// dependency). Re-run only if the design changes:
//   node browser-extension/scripts/generate_icons.mjs

import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "..", "icons");

const BG = [13, 148, 136]; // teal (matches the desktop app's accent_dim)
const FACE = [255, 255, 255];
const HAND = [15, 20, 25]; // near-black, matches the dark theme's bg

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}
const CRC_TABLE = makeCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function drawIcon(size) {
  const pixels = new Uint8Array(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const faceRadius = size * 0.42;
  const outlineWidth = Math.max(1, size * 0.05);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const idx = (y * size + x) * 4;
      let color;
      let alpha = 255;
      if (dist > faceRadius) {
        alpha = 0; // transparent outside the badge circle
        color = BG;
      } else if (dist > faceRadius - outlineWidth) {
        color = BG; // teal ring outline
      } else {
        color = FACE; // white clock face interior
      }
      pixels[idx] = color[0];
      pixels[idx + 1] = color[1];
      pixels[idx + 2] = color[2];
      pixels[idx + 3] = alpha;
    }
  }

  // Clock hands: a short "hour" hand pointing up, a longer "minute" hand
  // pointing right -- simple, recognizable at 16px.
  const drawLine = (x0, y0, x1, y1, width) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      for (let ox = -width; ox <= width; ox++) {
        for (let oy = -width; oy <= width; oy++) {
          const ix = Math.round(px + ox);
          const iy = Math.round(py + oy);
          if (ix < 0 || iy < 0 || ix >= size || iy >= size) continue;
          if (ox * ox + oy * oy > width * width) continue;
          const idx = (iy * size + ix) * 4;
          pixels[idx] = HAND[0];
          pixels[idx + 1] = HAND[1];
          pixels[idx + 2] = HAND[2];
          pixels[idx + 3] = 255;
        }
      }
    }
  };
  const handWidth = Math.max(1, size * 0.045);
  drawLine(cx, cy, cx, cy - faceRadius * 0.5, handWidth); // hour hand, up
  drawLine(cx, cy, cx + faceRadius * 0.65, cy, handWidth); // minute hand, right

  return pixels;
}

function encodePNG(size) {
  const pixels = drawIcon(size);
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter type: none
    Buffer.from(pixels.buffer, y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of [16, 48, 128]) {
  const png = encodePNG(size);
  const outPath = path.join(OUT_DIR, `icon${size}.png`);
  writeFileSync(outPath, png);
  console.log(`Wrote ${outPath} (${png.length} bytes)`);
}
