// !vbrat: stiker brat animasi. Kata muncul satu-satu, memakai gaya dan render yang sama dengan !brat (lib/brat.js).
// Semua pengaturan ada di VBRAT.

import { mkdtemp, rm, readFile, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import sharp from 'sharp';
import { renderBrat, bratWordCount } from './brat.js';
import { addMetadata } from './sticker.js';
import { ffmpeg } from './utils.js';

export const VBRAT = {
  maxWords: 30,        // batas jumlah kata
  fadeOpacity: 0.5,    // opasitas kata yang baru muncul sebelum penuh (efek halus)
  holdFrames: 12,      // frame diam di akhir supaya teks sempat dibaca
  fpsMin: 10,          // fps minimal
  maxSeconds: 5.5,     // durasi total maksimal, fps dinaikkan kalau perlu
  quality: [50, 35],   // kualitas webp dicoba berurutan kalau ukuran terlalu besar
  maxBytes: 1024 * 1024,
};

export async function makeVbrat(input) {
  const total = bratWordCount(input);
  if (!total) throw new Error('KOSONG');
  if (total > VBRAT.maxWords) throw new Error('TERLALU_PANJANG');

  // Urutan frame: kosong, lalu tiap kata (setengah tampil, lalu penuh), lalu diam di akhir
  const steps = [{ reveal: 0 }];
  for (let k = 1; k <= total; k++) {
    steps.push({ reveal: k, fade: VBRAT.fadeOpacity });
    steps.push({ reveal: k });
  }
  for (let i = 0; i < VBRAT.holdFrames; i++) steps.push({ reveal: total });
  const fps = Math.max(VBRAT.fpsMin, Math.ceil(steps.length / VBRAT.maxSeconds));

  const dir = await mkdtemp(join(tmpdir(), 'vbrat-'));
  try {
    for (let i = 0; i < steps.length; i++) {
      const webp = await renderBrat(input, { ...steps[i], seed: 42 });
      const png = await sharp(webp).png().toBuffer();
      await writeFile(join(dir, `f${String(i).padStart(3, '0')}.png`), png);
    }
    for (const q of VBRAT.quality) {
      const output = join(dir, `out${q}.webp`);
      await ffmpeg([
        '-y', '-framerate', String(fps), '-i', join(dir, 'f%03d.png'), '-an',
        '-c:v', 'libwebp', '-loop', '0', '-quality', String(q), '-preset', 'default', '-f', 'webp', output,
      ]);
      const out = await readFile(output);
      if (out.length <= VBRAT.maxBytes) return addMetadata(out);
    }
    throw new Error('STICKER_TOO_BIG');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
