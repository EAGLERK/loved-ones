// Draws the app icon as PNG without any image libraries (used for Android/iOS install).
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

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
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function draw(size) {
  const s = size / 512;
  const bg = hex('#1a110c'), red = hex('#c22d35'), dark = hex('#8e1f27'), cream = hex('#f6f1e7');
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const dots = Array.from({ length: 8 }, (_, i) => [256 + 140 * Math.cos((i * Math.PI) / 4), 256 + 140 * Math.sin((i * Math.PI) / 4)]);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const X = (x + 0.5) / s, Y = (y + 0.5) / s;
      let c = bg;
      if (Math.hypot(X - 256, Y - 268) < 170) c = dark;
      if (Math.hypot(X - 256, Y - 256) < 170) c = red;
      for (const [dx, dy] of dots) if (Math.hypot(X - dx, Y - dy) < 11) c = cream;
      // heart
      const hx = (X - 256) / 80, hy = -(Y - 262) / 80;
      if (Math.pow(hx * hx + hy * hy - 1, 3) - hx * hx * hy * hy * hy < 0) c = cream;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
for (const size of [192, 512]) writeFileSync(`public/icon-${size}.png`, draw(size));
console.log('icons written');
