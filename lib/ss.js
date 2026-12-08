// !ss: stiker dengan suara (eksperimental, TIDAK RESMI).
// Cara kerja: stiker WebP animasi + audio Ogg Opus dirakit manual di level protobuf
// (Message.field 134 -> FutureProofMessage.field 1 -> Message.field 26 StickerMessage,
// dengan StickerMessage.field 24 = 0 dan field 26 = AudioMessage).
// Baileys 7.0.1 tidak punya field ini, jadi proto.Message.encode dipatch di memori.
// Bisa rusak kalau WhatsApp atau Baileys berubah. Semua pengaturan ada di SS.
// Pengiriman tidak bisa dipastikan dari sisi WhatsApp di sini.

import { proto, generateWAMessageContent, generateMessageIDV2 } from '@whiskeysockets/baileys';
import { writeFile, readFile } from 'fs/promises';
import { tmpFile, removeFiles, ffmpeg } from './utils.js';
import { videoToStickerCrop, STIKER_VIDEO } from './stikerVideo.js';
import { findMedia, downloadMedia } from './media.js';

export const SS = {
  enabled: true,         // false = perintah !ss diabaikan
  maxSeconds: 15,        // durasi maksimal stiker dan audio; video lebih pendek ikut durasi aslinya
  audioKbps: 32,         // bitrate Opus
};

const RAW = '__ssRaw';   // kunci pesan yang isi bytes-nya sudah jadi

// ---- helper protobuf wire ----
function varint(n) {
  const out = [];
  while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); }
  out.push(n);
  return Buffer.from(out);
}
const tag = (num, wire) => varint(num * 8 + wire);
const ld = (num, buf) => Buffer.concat([tag(num, 2), varint(buf.length), buf]);
const vfield = (num, value) => Buffer.concat([tag(num, 0), varint(value)]);

// Bytes Message(134 -> FutureProofMessage(1 -> Message(26 -> StickerMessage+24+26)))
export function buildSoundStickerRaw(stickerBytes, audioBytes) {
  const sticker = Buffer.concat([stickerBytes, vfield(24, 0), ld(26, audioBytes)]);
  const inner = ld(26, sticker);          // Message.stickerMessage
  const future = ld(1, inner);            // FutureProofMessage.message
  return ld(134, future);                 // Message.field 134
}

let patched = false;
// Patch sekali: hanya panggilan encode tingkat atas yang memakai bytes khusus
export function installSoundStickerPatch() {
  if (patched) return;
  patched = true;
  const orig = proto.Message.encode;
  proto.Message.encode = function (m, w) {
    if (!w && m && m[RAW]) return { finish: () => Buffer.from(m[RAW]) };
    return orig.call(this, m, w);
  };
}

// Video -> audio Ogg Opus mono 48 kHz, dipotong sepanjang stiker. Tanpa audio = gagal.
export async function makeStickerOgg(buf, seconds = SS.maxSeconds) {
  const input = await tmpFile('mp4');
  const output = await tmpFile('ogg');
  try {
    await writeFile(input, buf);
    await ffmpeg([
      '-y', '-i', input, '-t', String(seconds), '-map', '0:a:0', '-vn',
      '-c:a', 'libopus', '-b:a', `${SS.audioKbps}k`, '-ac', '1', '-ar', '48000', '-f', 'ogg', output,
    ]);
    return await readFile(output);
  } finally {
    await removeFiles(input, output);
  }
}

// Kirim stiker bersuara ke jid. webp = stiker animasi, ogg = audio Opus.
export async function sendSoundSticker(sock, jid, webp, ogg) {
  installSoundStickerPatch();
  const up = sock.waUploadToServer;
  const s = await generateWAMessageContent({ sticker: webp }, { upload: up });
  const a = await generateWAMessageContent({ audio: ogg, mimetype: 'audio/ogg; codecs=opus' }, { upload: up });
  const raw = buildSoundStickerRaw(
    proto.Message.StickerMessage.encode(s.stickerMessage).finish(),
    proto.Message.AudioMessage.encode(a.audioMessage).finish(),
  );
  const id = generateMessageIDV2(sock.user?.id);
  await sock.relayMessage(jid, { stickerMessage: s.stickerMessage, [RAW]: raw }, { messageId: id });
  return id;
}

// Stiker harus <= 1 MB. Encode itu lambat, jadi maksimal 3 kali coba.
// Tiap gagal: ukuran hasil dipakai untuk menurunkan jumlah frame (fps dulu, sampai 8, baru durasi) dan kualitas.
export async function makeSoundStickerFit(buf) {
  let secs = SS.maxSeconds, fps = 15, quality = 60;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const webp = await videoToStickerCrop(buf, secs, { fps, quality });
      return { webp, seconds: secs };
    } catch (e) {
      if (e.message !== 'STICKER_TOO_BIG' || attempt === 2) throw e;
      const ratio = (STIKER_VIDEO.maxBytes * 0.9) / e.size;
      const frames = secs * fps * ratio;
      fps = Math.max(8, Math.min(fps, Math.floor(frames / secs)));
      if (fps === 8 && secs * fps > frames) secs = Math.max(3, Math.floor(frames / fps));
      quality = Math.max(25, quality - 15);
    }
  }
}

// Perintah !ss: reply atau kirim video. Dipanggil dari handler.js
export async function ssCmd(sock, jid, msg) {
  if (!SS.enabled) return;
  const found = findMedia(msg, ['videoMessage']);
  if (!found) {
    return sock.sendMessage(jid, { text: 'Kirim atau reply video dengan perintah !ss.' }, { quoted: msg });
  }
  await sock.sendMessage(jid, { text: 'Sedang membuat sticker...' }, { quoted: msg });
  try {
    const buf = await downloadMedia(sock, found);
    const { webp, seconds } = await makeSoundStickerFit(buf);
    const ogg = await makeStickerOgg(buf, seconds);
    await sendSoundSticker(sock, jid, webp, ogg);
  } catch (e) {
    console.error('[ss] gagal:', e.message);
    const noAudio = /matches no streams|does not contain any stream/i.test(e.message);
    const tooBig = e.message === 'STICKER_TOO_BIG';
    const text = noAudio ? 'Video ini tidak punya suara, pakai video yang ada audionya.'
      : tooBig ? 'Stiker terlalu besar (lebih dari 1 MB). Coba video yang lebih pendek atau lebih sederhana.'
      : 'Gagal membuat stiker dengan suara. Coba video lain.';
    return sock.sendMessage(jid, { text }, { quoted: msg });
  }
}
