#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// scripts/make-brand-assets.mjs — turn the supplied brand plate into web assets.
//
// Input:  brand/sparkpad-logo-source.png  (the 312×257 plate: white gear + R +
//                                          leaf on a black background)
// Output: apps/web/public/brand/*.png     white mark, transparent background,
//                                          cropped, box-filter downsampled
//
// No image library is used on purpose: this has to run in CI and in a sandbox
// with no native deps. PNG decode (filter types 0-4) and encode are ~120 lines.
//
//   node scripts/make-brand-assets.mjs
// ─────────────────────────────────────────────────────────────────────────────
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'brand', 'sparkpad-logo-source.png');
const OUT = path.join(ROOT, 'apps', 'web', 'public', 'brand');

// ── PNG decode ──────────────────────────────────────────────────────────────
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette = null;
  let trns = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') palette = Buffer.from(data);
    else if (type === 'tRNS') trns = Buffer.from(data);
    else if (type === 'IDAT') idat.push(Buffer.from(data));
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`only 8-bit PNGs are supported (got ${bitDepth})`);

  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported colour type ${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rgba = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(stride);
  let off = 0;

  for (let y = 0; y < height; y += 1) {
    const filter = raw[off];
    off += 1;
    const line = Buffer.from(raw.subarray(off, off + stride));
    off += stride;

    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[x] = v & 0xff;
    }
    prev = line;

    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const s = x * channels;
      let r;
      let g;
      let bl;
      let al = 255;
      if (colorType === 6) { r = line[s]; g = line[s + 1]; bl = line[s + 2]; al = line[s + 3]; }
      else if (colorType === 2) { r = line[s]; g = line[s + 1]; bl = line[s + 2]; }
      else if (colorType === 0) { r = g = bl = line[s]; }
      else if (colorType === 4) { r = g = bl = line[s]; al = line[s + 1]; }
      else {
        const idx = line[s];
        r = palette[idx * 3]; g = palette[idx * 3 + 1]; bl = palette[idx * 3 + 2];
        if (trns && idx < trns.length) al = trns[idx];
      }
      rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = bl; rgba[i + 3] = al;
    }
  }
  return { width, height, rgba };
}

// ── PNG encode ──────────────────────────────────────────────────────────────
let CRC = null;
function crcTable() {
  if (CRC) return CRC;
  CRC = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC[n] = c;
  }
  return CRC;
}
function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const t = crcTable();
    let crc = -1;
    for (const byte of body) crc = t[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE((crc ^ -1) >>> 0);
    return Buffer.concat([len, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── Plate → white mark on transparency ──────────────────────────────────────
//
// The source is a white mark on near-black. Luminance becomes alpha, so the
// glyph keeps its antialiasing, and the colour is normalised to pure white:
// the mark has to sit on the dark UI *and* on a light print sheet.
function plateToAlpha({ width, height, rgba }) {
  const out = Buffer.alloc(width * height * 4);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let i = 0, p = 0; i < width * height; i += 1, p += 4) {
    const lum = (0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2]) / 255;
    // Anything darker than ~20% is the plate, not the mark. The smoothstep
    // between 0.20 and 0.55 keeps edge pixels partially transparent instead of
    // turning them into a hard 1-bit cutout.
    const t = Math.min(1, Math.max(0, (lum - 0.2) / 0.35));
    const alpha = Math.round(t * t * (3 - 2 * t) * 255);
    out[p] = 255;
    out[p + 1] = 255;
    out[p + 2] = 255;
    out[p + 3] = alpha;
    if (alpha > 24) {
      const x = i % width;
      const y = (i - x) / width;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return { width, height, rgba: out, box: { minX, minY, maxX, maxY } };
}

// ── Crop + box-filter resize ────────────────────────────────────────────────
function crop({ rgba, width }, box, padRatio = 0.04) {
  const w = box.maxX - box.minX + 1;
  const h = box.maxY - box.minY + 1;
  const pad = Math.round(Math.max(w, h) * padRatio);
  const cw = w + pad * 2;
  const ch = h + pad * 2;
  const out = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y += 1) {
    for (let x = 0; x < cw; x += 1) {
      const sx = box.minX - pad + x;
      const sy = box.minY - pad + y;
      const o = (y * cw + x) * 4;
      if (sx < 0 || sy < 0 || sx >= width || sy >= box.minY - pad + ch) continue;
      const s = (sy * width + sx) * 4;
      out[o] = rgba[s];
      out[o + 1] = rgba[s + 1];
      out[o + 2] = rgba[s + 2];
      out[o + 3] = rgba[s + 3];
    }
  }
  return { width: cw, height: ch, rgba: out };
}

/**
 * Area-average downscale. Averaging premultiplied colour by alpha is the only
 * way to resample a transparent image without dark halos around the edges.
 */
function resize({ width, height, rgba }, targetW) {
  const targetH = Math.max(1, Math.round((height / width) * targetW));
  const out = Buffer.alloc(targetW * targetH * 4);
  const xRatio = width / targetW;
  const yRatio = height / targetH;

  for (let ty = 0; ty < targetH; ty += 1) {
    const y0 = Math.floor(ty * yRatio);
    const y1 = Math.min(height, Math.max(y0 + 1, Math.ceil((ty + 1) * yRatio)));
    for (let tx = 0; tx < targetW; tx += 1) {
      const x0 = Math.floor(tx * xRatio);
      const x1 = Math.min(width, Math.max(x0 + 1, Math.ceil((tx + 1) * xRatio)));
      let r = 0; let g = 0; let b = 0; let a = 0; let n = 0;
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const s = (sy * width + sx) * 4;
          const al = rgba[s + 3] / 255;
          r += rgba[s] * al;
          g += rgba[s + 1] * al;
          b += rgba[s + 2] * al;
          a += al;
          n += 1;
        }
      }
      const o = (ty * targetW + tx) * 4;
      const avgA = n ? a / n : 0;
      if (avgA > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      } else {
        out[o] = 255; out[o + 1] = 255; out[o + 2] = 255;
      }
      out[o + 3] = Math.round(avgA * 255);
    }
  }
  return { width: targetW, height: targetH, rgba: out };
}

// ── Run ─────────────────────────────────────────────────────────────────────
const source = decodePng(fs.readFileSync(SRC));
const normalized = plateToAlpha(source);
const cropped = crop(normalized, normalized.box);
fs.mkdirSync(OUT, { recursive: true });

const sizes = [
  ['sparkpad-mark-32.png', 32],
  ['sparkpad-mark-64.png', 64],
  ['sparkpad-mark-128.png', 128],
  ['sparkpad-mark-256.png', 256],
  ['sparkpad-mark-512.png', 512],
];

for (const [name, size] of sizes) {
  const out = resize(cropped, size);
  const png = encodePng(out.width, out.height, out.rgba);
  fs.writeFileSync(path.join(OUT, name), png);
  console.log(`  ${name.padEnd(24)} ${out.width}×${out.height}  ${(png.length / 1024).toFixed(1)} KB`);
}

// A square icon for the browser tab and install prompts. The mark is wider
// than tall, so it is centred on a transparent square rather than stretched.
const square = 256;
const mark = resize(cropped, 208);
const icon = Buffer.alloc(square * square * 4);
const ox = Math.round((square - mark.width) / 2);
const oy = Math.round((square - mark.height) / 2);
for (let y = 0; y < mark.height; y += 1) {
  for (let x = 0; x < mark.width; x += 1) {
    const s = (y * mark.width + x) * 4;
    const d = ((oy + y) * square + (ox + x)) * 4;
    icon[d] = mark.rgba[s]; icon[d + 1] = mark.rgba[s + 1];
    icon[d + 2] = mark.rgba[s + 2]; icon[d + 3] = mark.rgba[s + 3];
  }
}
const iconPng = encodePng(square, square, icon);
fs.writeFileSync(path.join(OUT, 'icon-256.png'), iconPng);
fs.writeFileSync(path.join(ROOT, 'apps', 'web', 'src', 'app', 'icon.png'), iconPng);
console.log(`  icon-256.png             ${square}×${square}  ${(iconPng.length / 1024).toFixed(1)} KB`);
console.log(`\nsource bbox ${JSON.stringify(normalized.box)} → cropped ${cropped.width}×${cropped.height}`);
