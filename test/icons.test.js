import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const icon = name => readFileSync(new URL(`../icons/${name}`, import.meta.url));

function decode(buf) {
  assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const idat = [];
  for (let i = 8; i < buf.length;) {
    const len = buf.readUInt32BE(i);
    if (buf.toString('latin1', i + 4, i + 8) === 'IDAT') idat.push(buf.subarray(i + 8, i + 8 + len));
    i += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4 + 1;
  const px = (x, y) => [...raw.subarray(y * stride + 1 + x * 4, y * stride + 1 + x * 4 + 4)];
  return { width, height, px };
}

test('icons are PNGs of the sizes the manifest promises', () => {
  for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['icon-512-maskable.png', 512]]) {
    const { width, height } = decode(icon(name));
    assert.equal(width, size, name);
    assert.equal(height, size, name);
  }
});

test('maskable icon fills the corners and keeps the jar inside the safe zone', () => {
  const { width, px } = decode(icon('icon-512-maskable.png'));
  const bg = [0x2b, 0x2d, 0x42, 255];
  assert.deepEqual(px(0, 0), bg);
  assert.deepEqual(px(width - 1, width - 1), bg);
  const edge = Math.round(width * 0.1);
  for (let i = 0; i < width; i++) {
    for (const [x, y] of [[i, edge], [i, width - 1 - edge], [edge, i], [width - 1 - edge, i]]) {
      assert.deepEqual(px(x, y), bg, `mark crosses the 10% edge at ${x},${y}`);
    }
  }
});

test('plain icon draws the jar mark in the palette', () => {
  const { width, px } = decode(icon('icon-512.png'));
  assert.deepEqual(px(width / 2, Math.round(width * 0.62)).slice(0, 3), [0xef, 0x23, 0x3c]);
});
