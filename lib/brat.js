import sharp from 'sharp';
import opentype from 'opentype.js';
import { fileURLToPath } from 'node:url';
import { addMetadata } from './sticker.js';

// Font Roboto Light (tipis). Teks diubah jadi path SVG, jadi tidak butuh font di sistem.
const FONT_FILE = fileURLToPath(new URL('../assets/fonts/Roboto-Light.ttf', import.meta.url));
let font = null;
export const getFont = () => (font ??= opentype.loadSync(FONT_FILE));

const SIZE = 512;
const PAD = 40;
const W = SIZE - PAD * 2;
const H = SIZE - PAD * 2;

// Emoji dilarang di !brat (pengecekan dipanggil dari handler)
const EMOJI_RE = /\p{Extended_Pictographic}|\p{Emoji_Presentation}|\u200d|\ufe0f/u;
export const hasEmoji = (s = '') => EMOJI_RE.test(s);

const textWidth = (str, fs) => getFont().getAdvanceWidth(str, fs);

// Pecah teks per kata sesuai lebar nyata pada ukuran fs. Kata yang lebih lebar dari kotak dipotong per karakter.
function wrap(text, fs) {
  const lines = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push([]); continue; }
    let line = [];
    for (const w of words) {
      const cand = [...line, w];
      if (textWidth(cand.join(' '), fs) <= W) { line = cand; continue; }
      if (line.length) lines.push(line);
      line = [w];
      while (textWidth(line[0], fs) > W) {
        let cut = line[0].length - 1;
        while (cut > 1 && textWidth(line[0].slice(0, cut), fs) > W) cut--;
        lines.push([line[0].slice(0, cut)]);
        line[0] = line[0].slice(cut);
      }
    }
    lines.push(line);
  }
  return lines;
}

// Ukuran font terbesar yang muat di kotak
function layout(text) {
  const sizes = [140, 120, 100, 88, 76, 66, 58, 50, 44, 38, 32, 28];
  for (const fs of sizes) {
    const lines = wrap(text, fs);
    const lh = fs * 1.05;
    if (lines.length * lh <= H) return { fs, lines, lh };
  }
  const fs = sizes[sizes.length - 1];
  return { fs, lines: wrap(text, fs), lh: fs * 1.05 };
}

// Satu baris rata kiri-kanan (justify). Baris terakhir dan baris satu kata tetap rata kiri.
// shown: jumlah kata yang tampil (posisi kata tetap seperti gambar penuh). fade: opasitas kata terakhir yang tampil.
function drawLine(words, y, fs, justify, shown = words.length, fade = 1) {
  if (!words.length) return '';
  const f = getFont();
  const widths = words.map((w) => textWidth(w, fs));
  const sum = widths.reduce((a, b) => a + b, 0);
  const gap = justify && words.length > 1
    ? (W - sum) / (words.length - 1)
    : textWidth(' ', fs);
  let x = PAD;
  let d = '';
  let faded = '';
  for (let i = 0; i < words.length; i++) {
    if (i < shown) {
      const p = f.getPath(words[i], x, y, fs).toPathData(2);
      if (i === shown - 1 && fade < 1) faded += `<path d="${p}" fill="#000" fill-opacity="${fade}"/>`;
      else d += p;
    }
    x += widths[i] + gap;
  }
  return (d ? `<path d="${d}" fill="#000"/>` : '') + faded;
}

// Efek burik: resolusi diturunkan lalu dinaikkan lagi, ditambah grain, lalu kompresi JPEG rendah
async function roughen(png, seed = null) {
  const small = await sharp(png).resize(180, 180, { kernel: 'lanczos3' }).png().toBuffer();
  const pixel = await sharp(small).resize(SIZE, SIZE, { kernel: 'nearest' }).png().toBuffer();
  // seed: grain tetap sama antar frame animasi supaya tidak berkedip
  let s = seed;
  const rnd = seed == null ? Math.random : () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const grain = Buffer.alloc(SIZE * SIZE * 3);
  for (let i = 0; i < grain.length; i++) grain[i] = 190 + Math.floor(rnd() * 66);
  const noise = await sharp(grain, { raw: { width: SIZE, height: SIZE, channels: 3 } }).png().toBuffer();
  const grainy = await sharp(pixel).composite([{ input: noise, blend: 'multiply' }]).png().toBuffer();
  const jpg = await sharp(grainy).jpeg({ quality: 18 }).toBuffer();
  return sharp(jpg).webp({ quality: 50 }).toBuffer();
}

const normalize = (input) => input.toLowerCase().replace(/[ \t]+/g, ' ').trim();

// Jumlah kata hasil layout (dipakai !vbrat untuk menghitung frame)
export function bratWordCount(input) {
  const { lines } = layout(normalize(input));
  return lines.reduce((a, l) => a + l.length, 0);
}

// Render gaya brat tanpa metadata stiker. opts.reveal: jumlah kata yang tampil, opts.fade: opasitas kata terakhir, opts.seed: grain tetap
export async function renderBrat(input, opts = {}) {
  const { fs, lines, lh } = layout(normalize(input));
  const f = getFont();
  const top = PAD + (H - lines.length * lh) / 2;
  const ascent = (f.ascender * fs) / f.unitsPerEm;
  const total = lines.reduce((a, l) => a + l.length, 0);
  const shown = opts.reveal ?? total;
  let seen = 0;
  const body = lines.map((words, i) => {
    const start = seen;
    seen += words.length;
    const n = Math.max(0, Math.min(words.length, shown - start));
    const fade = shown - 1 >= start && shown - 1 < start + words.length ? (opts.fade ?? 1) : 1;
    return drawLine(words, top + i * lh + ascent, fs, i < lines.length - 1, n, fade);
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return roughen(png, opts.seed ?? null);
}

// Gaya brat: latar putih, teks hitam tipis huruf kecil, rata kiri-kanan, sedikit burik
export async function makeBrat(input) {
  return addMetadata(await renderBrat(input));
}
