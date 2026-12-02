// Pembuat sticker teks gaya .brat: background putih, teks hitam, font Arimo (metrik sama dengan Arial).
// Teks diubah jadi path SVG lewat opentype.js, jadi tidak butuh font sistem.
import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';
import sharp from 'sharp';
import { addStickerMetadata } from './stickermeta.js';
import { measure, renderRun } from './emoji.js';

const SIZE = 512;
const PADDING = 26;
const MAX_W = SIZE - PADDING * 2;
const MAX_H = SIZE - PADDING * 2;
const FONT_URL = new URL('./node_modules/@fontsource/arimo/files/arimo-latin-400-normal.woff', import.meta.url);

let font;
export function loadFont() {
  if (!font) {
    const b = readFileSync(FONT_URL);
    font = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  return font;
}

function wrap(text, size) {
  const f = loadFont();
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(f, next, size) > MAX_W) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function layout(text) {
  const f = loadFont();
  // Cari ukuran terbesar yang muat di kotak
  for (let size = 120; size >= 24; size -= 4) {
    const lines = wrap(text, size);
    const lineH = size * 1.2;
    const widthOk = lines.every((l) => measure(f, l, size) <= MAX_W);
    if (widthOk && lines.length * lineH <= MAX_H) return { size, lines, lineH };
  }
  const size = 24;
  return { size, lines: wrap(text, size), lineH: size * 1.2 };
}

export async function makeBratSticker(text) {
  const f = loadFont();
  const { size, lines, lineH } = layout(text);
  const top = (SIZE - lines.length * lineH) / 2;
  const ascent = (f.ascender / f.unitsPerEm) * size;
  const parts = lines.map((line, i) => {
    const x = PADDING;
    const baseline = top + i * lineH + (lineH - size) / 2 + ascent;
    return renderRun(f, line, x, baseline, size);
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">` +
    `<rect width="${SIZE}" height="${SIZE}" fill="#ffffff"/>` +
    `${parts.join('')}</svg>`;
  const webp = await sharp(Buffer.from(svg)).flatten({ background: '#ffffff' }).resize(SIZE, SIZE).webp({ quality: 90 }).toBuffer();
  return addStickerMetadata(webp);
}
