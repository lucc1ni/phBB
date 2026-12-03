// Meme gaya smeme: teks besar putih dengan garis hitam. Gambar jadi gambar, video jadi video (maks 30 detik).
import { writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { ffmpeg, tmpFile, removeFiles } from './utils.js';

const FONT = path.resolve('assets/fonts/Roboto-Light.ttf');
const MAX_CHARS = 16; // perkiraan karakter per baris agar tidak terlalu lebar

// Bungkus teks jadi beberapa baris (huruf besar)
function wrap(text) {
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > MAX_CHARS) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cur ? cur + ' ' + w : w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// "atas|bawah". Tanpa "|" teks ditaruh di bawah.
export function splitText(raw) {
  const parts = raw.split('|');
  const top = parts.length > 1 ? parts[0] : '';
  const bottom = parts.length > 1 ? parts.slice(1).join(' ') : raw;
  return { top: wrap(top), bottom: wrap(bottom) };
}

// Satu filter drawtext per baris. Teks dibaca dari file sementara agar tidak perlu escape.
async function textFilters(top, bottom) {
  const common = `fontfile=${FONT}:fontcolor=white:bordercolor=black:borderw=4:fontsize=h/9:x=(w-text_w)/2`;
  const step = '(h/9)*1.15';
  const filters = [];
  const lineFiles = [];
  const add = async (lines, where) => {
    for (let i = 0; i < lines.length; i++) {
      const f = await tmpFile('txt');
      await writeFile(f, lines[i]);
      lineFiles.push(f);
      const y = where === 'top'
        ? `h*0.03+${i}*${step}`
        : `h-h*0.03-${lines.length - i}*${step}`;
      filters.push(`drawtext=${common}:textfile=${f}:y=${y}`);
    }
  };
  await add(top, 'top');
  await add(bottom, 'bottom');
  return { filters, lineFiles };
}

// buf = gambar atau video. Hasil: { buf, isVideo }
export async function makeMeme(buf, isVideo, text) {
  const { top, bottom } = splitText(text);
  const input = await tmpFile(isVideo ? 'mp4' : 'img');
  const output = await tmpFile(isVideo ? 'mp4' : 'jpg');
  const { filters, lineFiles } = await textFilters(top, bottom);
  try {
    await writeFile(input, buf);
    const vf = ["scale='min(640,trunc(iw/2)*2)':-2", ...filters].join(',');
    const args = isVideo
      ? ['-y', '-i', input, '-t', '30', '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28',
        '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', output]
      : ['-y', '-i', input, '-frames:v', '1', '-vf', vf, '-q:v', '3', output];
    await ffmpeg(args, 180000);
    return { buf: await readFile(output), isVideo };
  } finally {
    await removeFiles(input, output, ...lineFiles);
  }
}
