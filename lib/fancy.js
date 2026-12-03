// Stiker teks: ttp dan attp (teks RGB berkedip, animasi webp), qc (kartu kutipan gaya chat)
import sharp from 'sharp';
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { getFont } from './brat.js';
import { imageToSticker, addMetadata } from './sticker.js';
import { ffmpeg } from './utils.js';

const SIZE = 512;
const SIZES = [120, 100, 84, 72, 62, 54, 46, 40, 34, 30];
const FRAMES = 12;   // jumlah frame, satu siklus warna penuh
const FPS = 10;      // 100 ms per frame
const OFF_EVERY = 4; // setiap frame ke-4 teks hilang (kedip)

const tw = (s, fs) => getFont().getAdvanceWidth(s, fs);
const asc = (fs) => (getFont().ascender * fs) / getFont().unitsPerEm;
const pathOf = (s, x, y, fs) => getFont().getPath(s, x, y, fs).toPathData(2);

// Warna pelangi dari sudut hue (HSL, saturasi 100%, kecerahan 50%) dalam bentuk hex
function rgbOfHue(h) {
  const k = (n) => (n + h / 30) % 12;
  const f = (n) => 0.5 - 0.5 * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  const hex = (v) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

// Pecah teks per kata sesuai lebar nyata
function wrapText(text, fs, maxW) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const cand = line ? line + ' ' + w : w;
      if (!line || tw(cand, fs) <= maxW) line = cand;
      else { lines.push(line); line = w; }
    }
    lines.push(line);
  }
  return lines;
}

// Ukuran font terbesar yang muat di kotak
function fit(text, maxW, maxH) {
  for (const fs of SIZES) {
    const lines = wrapText(text, fs, maxW);
    if (lines.length * fs * 1.2 <= maxH) return { fs, lines };
  }
  const fs = SIZES[SIZES.length - 1];
  return { fs, lines: wrapText(text, fs, maxW) };
}

const svgPng = (body) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">${body}</svg>`)).png().toBuffer();

const outline = (fs) => `stroke="#000" stroke-width="${Math.max(3, Math.round(fs / 12))}" paint-order="stroke"`;

// Animasi teks: warna berputar pelangi, teks berkedip. Hasil webp animasi untuk stiker.
async function makeBlink(text, maxW, maxH) {
  const { fs, lines } = fit(text, maxW, maxH);
  const lh = fs * 1.2;
  const top = (SIZE - lines.length * lh) / 2;
  const paths = lines.map((l, i) => ({
    d: pathOf(l, (SIZE - tw(l, fs)) / 2, top + i * lh + asc(fs), fs),
  }));

  const dir = `tmp/blink-${randomBytes(4).toString('hex')}`;
  await mkdir(dir, { recursive: true });
  const out = `${dir}/out.webp`;
  try {
    for (let i = 0; i < FRAMES; i++) {
      const on = i % OFF_EVERY !== OFF_EVERY - 1;
      const color = rgbOfHue((i * 360) / FRAMES);
      const body = on
        ? paths.map((p) => `<path d="${p.d}" fill="${color}" ${outline(fs)}/>`).join('')
        : '';
      await writeFile(`${dir}/f${String(i + 1).padStart(3, '0')}.png`, await svgPng(body));
    }
    await ffmpeg(['-y', '-framerate', String(FPS), '-i', `${dir}/f%03d.png`, '-c:v', 'libwebp', '-loop', '0',
      '-q:v', '60', '-an', '-f', 'webp', out], 120000);
    const buf = await readFile(out);
    if (buf.length > 1024 * 1024) throw new Error('STICKER_TOO_BIG');
    return addMetadata(buf);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ttp: teks RGB berkedip (animasi)
export async function makeTtp(text) {
  return makeBlink(text, 440, 440);
}

// attp: sama seperti ttp, dengan teks lebih pendek agar tetap besar
export async function makeAttp(text) {
  return makeBlink(text, 440, 300);
}

// qc: kartu kutipan berlatar gelap berisi nama dan teks
export async function makeQuote(name, text) {
  const FS = 34;
  const NFS = 28;
  const PAD = 24;
  const MAXW = 420;
  const LH = 1.3;
  const who = String(name || '').slice(0, 30);
  const lines = wrapText(String(text).slice(0, 300), FS, MAXW - PAD * 2);
  const textW = Math.max(0, ...lines.map((l) => tw(l, FS)));
  const bw = Math.min(MAXW, Math.max(tw(who, NFS), textW) + PAD * 2);
  const bh = PAD + NFS * LH + 8 + lines.length * FS * LH + PAD;
  const x0 = (SIZE - bw) / 2;
  const y0 = (SIZE - bh) / 2;
  let body = `<rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="26" fill="#1f2c34"/>`;
  body += `<path d="${pathOf(who, x0 + PAD, y0 + PAD + asc(NFS), NFS)}" fill="#53bdeb"/>`;
  const firstLine = y0 + PAD + NFS * LH + 8 + asc(FS);
  lines.forEach((l, i) => {
    body += `<path d="${pathOf(l, x0 + PAD, firstLine + i * FS * LH, FS)}" fill="#e9edef"/>`;
  });
  return imageToSticker(await svgPng(body));
}
