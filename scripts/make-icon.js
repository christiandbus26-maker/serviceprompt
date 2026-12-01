const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const SIZE = 512;
const outDir = path.join(__dirname, "..", "src-tauri", "icons");
fs.mkdirSync(outDir, { recursive: true });

const BG = [16, 18, 24];
const ACCENT = [124, 111, 255];
const BAR = [148, 158, 180];

function inRoundedRect(x, y, cx, cy, half, r) {
  const dx = Math.max(Math.abs(x - cx) - (half - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (half - r), 0);
  return dx * dx + dy * dy <= r * r;
}

function inTriangle(x, y, ax, ay, bx, by, cx, cy) {
  const s1 = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  const s2 = (cx - bx) * (y - by) - (cy - by) * (x - bx);
  const s3 = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
  const hasNeg = s1 < 0 || s2 < 0 || s3 < 0;
  const hasPos = s1 > 0 || s2 > 0 || s3 > 0;
  return !(hasNeg && hasPos);
}

function inBar(x, y) {
  return inRoundedRect(x, y, 256, 352, 80, 8);
}

function sampleColor(px, py) {
  if (inTriangle(px, py, 196, 196, 196, 316, 316, 256)) return ACCENT;
  if (inBar(px, py)) return BAR;
  if (inRoundedRect(px, py, 256, 256, 256, 112)) return BG;
  return null;
}

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (SIZE * 4 + 1);
  raw[rowStart] = 0;
  for (let x = 0; x < SIZE; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < 3; sy++) {
      for (let sx = 0; sx < 3; sx++) {
        const px = x + (sx + 0.5) / 3 - 0.5;
        const py = y + (sy + 0.5) / 3 - 0.5;
        const c = sampleColor(px, py);
        if (c) {
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
    }
    const n = 9;
    const i = rowStart + 1 + x * 4;
    raw[i] = Math.round(r / n);
    raw[i + 1] = Math.round(g / n);
    raw[i + 2] = Math.round(b / n);
    raw[i + 3] = Math.round(a / n);
  }
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([typeBuf, data])) >>> 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;
ihdr[9] = 6;
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const png = Buffer.concat([
  sig,
  chunk("IHDR", ihdr),
  chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0))
]);

fs.writeFileSync(path.join(outDir, "icon.png"), png);
console.log("icon.png written: " + png.length + " bytes");
