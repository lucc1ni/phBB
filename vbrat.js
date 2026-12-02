// Sticker bergerak gaya !brat (perintah !vbrat): tiap kata muncul dengan fade-in dan naik sedikit.
// Frame dibuat dengan sharp, lalu dirangkai jadi WebP animasi lewat ffmpeg (libwebp_anim).
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import sharp from 'sharp';
import { layout, loadFont } from './brat.js';
import { addStickerMetadata } from './stickermeta.js';
import { measure, renderRun } from './emoji.js';

const SIZE = 512;
const PADDING = 26;
const FPS = 15;
const FADE = 0.35;      // detik untuk satu kata muncul
const HOLD = 1.5;       // detik diam di akhir
const MAX_TOTAL = 6;    // total durasi maksimal (detik)

export async function makeVBratSticker(text) {
  const f = loadFont();
  const { size, lines, lineH } = layout(text);
  const top = (SIZE - lines.length * lineH) / 2;
  const ascent = (f.ascender / f.unitsPerEm) * size;

  // Path tiap kata, sudah di posisi akhirnya (rata kiri seperti !brat)
  const words = [];
  lines.forEach((line, li) => {
    const baseline = top + li * lineH + (lineH - size) / 2 + ascent;
    const ws = line.split(' ');
    ws.forEach((w, wi) => {
      const prefix = wi > 0 ? ws.slice(0, wi).join(' ') + ' ' : '';
      const x = PADDING + (wi > 0 ? measure(f, prefix, size) : 0);
      words.push({ svg: renderRun(f, w, x, baseline, size), order: words.length });
    });
  });

  const n = words.length;
  const stagger = n > 1 ? Math.min(0.22, (MAX_TOTAL - FADE - HOLD) / (n - 1)) : 0;
  const total = (n - 1) * stagger + FADE + HOLD;
  const frames = Math.ceil(total * FPS);

  const ffmpeg = spawn('ffmpeg', [
    '-hide_banner', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${SIZE}x${SIZE}`, '-r', String(FPS), '-i', '-',
    '-an', '-c:v', 'libwebp_anim', '-q:v', '60', '-loop', '0', '-f', 'webp', 'pipe:1',
  ]);
  const out = [];
  let errText = '';
  ffmpeg.stdout.on('data', (c) => out.push(c));
  ffmpeg.stderr.on('data', (c) => { errText += c; });
  const closed = once(ffmpeg, 'close');

  for (let i = 0; i < frames; i++) {
    const t = i / FPS;
    const parts = words.map((w) => {
      const p = Math.min(1, Math.max(0, (t - w.order * stagger) / FADE));
      if (p <= 0) return '';
      const e = 1 - (1 - p) ** 3; // ease-out, transisi halus
      return `<g opacity="${e.toFixed(3)}" transform="translate(0 ${((1 - e) * 14).toFixed(2)})">${w.svg}</g>`;
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">` +
      `<rect width="${SIZE}" height="${SIZE}" fill="#ffffff"/>${parts}</svg>`;
    const raw = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
    if (!ffmpeg.stdin.write(raw)) await once(ffmpeg.stdin, 'drain');
  }
  ffmpeg.stdin.end();

  const [code] = await closed;
  if (code !== 0 || out.length === 0) throw new Error(`VBRAT_FFMPEG: ${errText.slice(-300)}`);
  return addStickerMetadata(Buffer.concat(out));
}
