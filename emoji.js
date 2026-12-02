// Emoji untuk !brat dan !vbrat. Font Arimo (opentype.js) tidak punya glyph emoji,
// jadi emoji digambar sebagai gambar PNG berwarna dari paket emoji-datasource-twitter (64 px).
// Teks biasa tetap digambar sebagai path dari font.
import { readFileSync } from 'node:fs';

const DIR = new URL('./node_modules/emoji-datasource-twitter/img/twitter/64/', import.meta.url);
const EMOJI_RE = /^[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;
const ADVANCE = 1.05; // lebar satu emoji dalam em
const SEG = new Intl.Segmenter('id', { granularity: 'grapheme' });
const cache = new Map();

// Data URI PNG untuk satu emoji (grapheme), null jika gambarnya tidak ada
function emojiDataUri(grapheme) {
  if (cache.has(grapheme)) return cache.get(grapheme);
  const cps = [...grapheme].map((c) => c.codePointAt(0).toString(16).padStart(4, '0'));
  const names = [cps.join('-'), cps.filter((c) => c !== 'fe0f').join('-')];
  let uri = null;
  for (const name of names) {
    try {
      uri = `data:image/png;base64,${readFileSync(new URL(`${name}.png`, DIR)).toString('base64')}`;
      break;
    } catch {
      // coba nama berikutnya
    }
  }
  cache.set(grapheme, uri);
  return uri;
}

// Pecah teks jadi potongan teks dan emoji
function segments(text) {
  const out = [];
  for (const { segment } of SEG.segment(text)) {
    const uri = EMOJI_RE.test(segment) ? emojiDataUri(segment) : null;
    const last = out[out.length - 1];
    if (uri) out.push({ emoji: true, uri });
    else if (last && !last.emoji) last.text += segment;
    else out.push({ emoji: false, text: segment });
  }
  return out;
}

// Lebar teks dalam pixel
export function measure(font, text, size) {
  let w = 0;
  for (const s of segments(text)) w += s.emoji ? size * ADVANCE : font.getAdvanceWidth(s.text, size);
  return w;
}

// SVG untuk satu baris teks (path font + gambar emoji), mulai dari x dan baseline
export function renderRun(font, text, x, baseline, size) {
  let out = '';
  for (const s of segments(text)) {
    if (s.emoji) {
      const y = baseline - size * 0.86;
      out += `<image href="${s.uri}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${size.toFixed(2)}" height="${size.toFixed(2)}"/>`;
      x += size * ADVANCE;
    } else {
      out += `<path d="${font.getPath(s.text, x, baseline, size).toPathData(2)}" fill="#000000"/>`;
      x += font.getAdvanceWidth(s.text, size);
    }
  }
  return out;
}
