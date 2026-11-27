import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const INK = [0x2b, 0x2d, 0x42];
const RED = [0xef, 0x23, 0x3c];
const PAPER = [0xed, 0xf2, 0xf4];

const inRect = (u, v, x0, y0, x1, y1, r = 0) => {
  if (u < x0 || u > x1 || v < y0 || v > y1) return false;
  const cx = Math.min(Math.max(u, x0 + r), x1 - r);
  const cy = Math.min(Math.max(v, y0 + r), y1 - r);
  return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
};

function jar(u, v) {
  if (inRect(u, v, 0.31, 0.2, 0.69, 0.28, 0.02)) return RED;
  if (inRect(u, v, 0.35, 0.28, 0.65, 0.34)) return PAPER;
  if (inRect(u, v, 0.3, 0.33, 0.7, 0.8, 0.09)) {
    if (inRect(u, v, 0.325, 0.355, 0.675, 0.775, 0.065)) return v > 0.55 ? RED : INK;
    return PAPER;
  }
  return INK;
}

function render(size, scale) {
  const SS = 3;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const u = 0.5 + ((x + (sx + 0.5) / SS) / size - 0.5) / scale;
        const v = 0.5 + ((y + (sy + 0.5) / SS) / size - 0.5) / scale;
        const c = jar(u, v);
        sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2];
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = Math.round(sum[0] / SS ** 2);
      raw[o + 1] = Math.round(sum[1] / SS ** 2);
      raw[o + 2] = Math.round(sum[2] / SS ** 2);
      raw[o + 3] = 255;
    }
  }
  return raw;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buf => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

function png(size, scale) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(render(size, scale), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../icons/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('icon-192.png', out), png(192, 1.25));
writeFileSync(new URL('icon-512.png', out), png(512, 1.25));
writeFileSync(new URL('icon-512-maskable.png', out), png(512, 1));
