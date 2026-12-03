import sharp from 'sharp';
import webp from 'node-webpmux';
import { readFile, writeFile } from 'node:fs/promises';
import { config } from '../config.js';
import { ffmpeg, tmpFile, removeFiles } from './utils.js';

// Metadata EXIF (nama pack dan author) yang dibaca WhatsApp di stiker
function exifBuffer(pack, author) {
  const json = Buffer.from(JSON.stringify({
    'sticker-pack-id': 'p1sta.bot',
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    emojis: ['🤖'],
  }), 'utf8');
  const head = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
  head.writeUIntLE(json.length, 14, 4);
  return Buffer.concat([head, json]);
}

export async function addMetadata(webpBuf) {
  const img = new webp.Image();
  await img.load(webpBuf);
  img.exif = exifBuffer(config.stickerPack, config.stickerAuthor);
  return img.save(null);
}

// Gambar diam jadi stiker 512x512 (rasio dijaga, sisa dibuat transparan)
export async function imageToSticker(buf) {
  const out = await sharp(buf)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 80 })
    .toBuffer();
  return addMetadata(out);
}

// Video/GIF jadi stiker animasi, maks 6 detik, 15 fps, batas 1 MB sesuai WhatsApp
export async function videoToSticker(buf) {
  const input = await tmpFile('mp4');
  const output = await tmpFile('webp');
  try {
    await writeFile(input, buf);
    await ffmpeg([
      '-y', '-i', input, '-t', '6', '-an',
      '-vf', 'fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba',
      '-c:v', 'libwebp', '-loop', '0', '-quality', '60', '-preset', 'default', '-f', 'webp', output,
    ]);
    const out = await readFile(output);
    if (out.length > 1024 * 1024) throw new Error('STICKER_TOO_BIG');
    return addMetadata(out);
  } finally {
    await removeFiles(input, output);
  }
}
