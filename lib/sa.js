// !sa: video 5 detik dengan suara dari video di pesan atau video yang di-reply.
// Hasilnya dikirim sebagai video (bukan stiker, karena stiker WhatsApp tidak punya suara).
// Video tanpa audio dianggap gagal. Semua pengaturan ada di SA.

import { writeFile, readFile } from 'fs/promises';
import { findMedia, downloadMedia } from './media.js';
import { tmpFile, removeFiles, ffmpeg } from './utils.js';

export const SA = {
  enabled: true,
  seconds: 15,         // durasi maksimal video hasil; video yang lebih pendek ikut durasi aslinya
  maxWidth: 640,       // lebar maksimal, tinggi menyesuaikan
  crf: 30,             // kualitas video (makin kecil makin bagus, makin besar)
  audioKbps: 96,       // bitrate audio
  maxBytes: 16 * 1024 * 1024, // batas ukuran video WhatsApp
};

export async function makeSaVideo(buf) {
  const c = SA;
  const input = await tmpFile('mp4');
  const output = await tmpFile('mp4');
  try {
    await writeFile(input, buf);
    await ffmpeg([
      '-y', '-i', input, '-t', String(c.seconds),
      '-map', '0:v:0', '-map', '0:a:0',
      '-vf', `scale='min(${c.maxWidth},iw)':-2`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(c.crf), '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', `${c.audioKbps}k`, '-movflags', '+faststart', output,
    ]);
    const out = await readFile(output);
    if (out.length > c.maxBytes) throw new Error('VIDEO_TOO_BIG');
    return out;
  } finally {
    await removeFiles(input, output);
  }
}

// Perintah !sa: dipanggil dari handler.js
export async function saCmd(sock, jid, msg) {
  if (!SA.enabled) return;
  const found = findMedia(msg, ['videoMessage']);
  if (!found) {
    return sock.sendMessage(jid, { text: 'Kirim atau reply video dengan perintah !sa.' }, { quoted: msg });
  }
  await sock.sendMessage(jid, { text: 'Sedang membuat sticker...' }, { quoted: msg });
  try {
    const buf = await downloadMedia(sock, found);
    const video = await makeSaVideo(buf);
    return sock.sendMessage(jid, { video, mimetype: 'video/mp4' }, { quoted: msg });
  } catch (e) {
    const noAudio = /FFMPEG_FAILED/.test(e.message) && /Stream map|matches no streams|does not contain any stream/i.test(e.message);
    const text = e.message === 'VIDEO_TOO_BIG' ? 'Video hasil terlalu besar, coba video yang lebih pendek.'
      : noAudio ? 'Video ini tidak punya suara, pakai video yang ada audionya.'
      : 'Gagal membuat video dengan suara. Coba video lain.';
    return sock.sendMessage(jid, { text }, { quoted: msg });
  }
}
