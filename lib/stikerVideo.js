// Video jadi stiker animasi, dipotong otomatis ke 500x500 (tengah, rasio dijaga).
// Stiker WhatsApp tidak punya suara, jadi audio selalu dibuang.
// Semua pengaturan ada di STIKER_VIDEO.

import { writeFile, readFile } from 'fs/promises';
import { addMetadata } from './sticker.js';
import { tmpFile, removeFiles, ffmpeg } from './utils.js';

export const STIKER_VIDEO = {
  crop: 500,        // sisi potong dalam pixel
  canvas: 512,      // kanvas akhir (ukuran stiker WhatsApp), sisa 6 pixel jadi transparan
  maxSeconds: 6,    // durasi maksimal
  fps: 15,
  quality: 60,      // kualitas webp 0-100
  maxBytes: 1024 * 1024, // batas ukuran stiker WhatsApp
};

export async function videoToStickerCrop(buf, seconds = STIKER_VIDEO.maxSeconds, opts = {}) {
  const c = STIKER_VIDEO;
  const fps = opts.fps ?? c.fps;
  const quality = opts.quality ?? c.quality;
  const input = await tmpFile('mp4');
  const output = await tmpFile('webp');
  try {
    await writeFile(input, buf);
    const vf = [
      `fps=${fps}`,
      `scale=${c.crop}:${c.crop}:force_original_aspect_ratio=increase`,
      `crop=${c.crop}:${c.crop}`,
      `pad=${c.canvas}:${c.canvas}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
      'format=rgba',
    ].join(',');
    await ffmpeg([
      '-y', '-i', input, '-t', String(seconds), '-an', '-vf', vf,
      '-c:v', 'libwebp', '-loop', '0', '-quality', String(quality), '-preset', 'default', '-f', 'webp', output,
    ]);
    const out = await readFile(output);
    if (out.length > c.maxBytes) {
      const err = new Error('STICKER_TOO_BIG');
      err.size = out.length;
      throw err;
    }
    return addMetadata(out);
  } finally {
    await removeFiles(input, output);
  }
}
