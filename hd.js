// Perintah !hd: meningkatkan kualitas foto tanpa AI.
// Alur: rotasi EXIF, upscale 2x (Lanczos3, maks sisi 4096 px), penajaman, sedikit saturasi,
// normalisasi kontras, lalu JPEG kualitas 95 dengan chroma 4:4:4 (warna tidak dikurangi).
// Hasil disimpan di folder hd-temp dan dihapus otomatis setelah 24 jam.
import sharp from 'sharp';
import { mkdir, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { downloadMediaMessage, normalizeMessageContent } from '@xbibzlibrary/whatsbibz';
import { getImageTarget } from './stc.js';

const HD_DIR = path.resolve('hd-temp');
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const MAX_SIDE = 4096;

// Proses satu buffer gambar, dipisah agar bisa diuji tanpa WhatsApp
export async function enhanceBuffer(input) {
  const src = await sharp(input).rotate().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = src.info;
  const longest = Math.max(w, h);
  const scale = longest >= MAX_SIDE ? 1 : Math.min(2, MAX_SIDE / longest);
  const outW = Math.round(w * scale);
  const outH = Math.round(h * scale);
  const data = await sharp(src.data)
    .resize(outW, outH, { kernel: 'lanczos3', fit: 'fill' })
    .sharpen({ sigma: 1, m1: 1, m2: 0.6 })
    .modulate({ saturation: 1.05 })
    .normalise()
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer();
  return { data, width: outW, height: outH, srcWidth: w, srcHeight: h };
}

// Ambil foto dari pesan (langsung atau reply), tingkatkan, simpan, dan kembalikan buffer
export async function enhanceImage(msg) {
  const target = getImageTarget(msg);
  const fileLength = Number(normalizeMessageContent(target.message)?.imageMessage?.fileLength || 0);
  if (fileLength > MAX_INPUT_BYTES) throw new Error('TOO_LARGE');
  const input = await downloadMediaMessage(target, 'buffer', {});
  const out = await enhanceBuffer(input);
  await mkdir(HD_DIR, { recursive: true });
  const fileName = `hd-${Date.now()}-${randomBytes(3).toString('hex')}.jpg`;
  await writeFile(path.join(HD_DIR, fileName), out.data);
  return { buffer: out.data, fileName, width: out.width, height: out.height, srcWidth: out.srcWidth, srcHeight: out.srcHeight };
}

// Hapus file hd-temp yang lebih tua dari 24 jam
export async function cleanupHdFiles() {
  await mkdir(HD_DIR, { recursive: true });
  const now = Date.now();
  let removed = 0;
  for (const name of await readdir(HD_DIR).catch(() => [])) {
    const p = path.join(HD_DIR, name);
    const st = await stat(p).catch(() => null);
    if (st && now - st.mtimeMs >= TTL_MS) {
      await unlink(p).catch(() => {});
      removed++;
    }
  }
  return removed;
}
