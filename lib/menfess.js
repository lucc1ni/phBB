// Menfess anonim: pengguna kirim pesan (teks, foto, atau video) ke nomor lain lewat bot.
// Identitas pengirim tidak diberikan ke penerima. Penerima bisa membalas pakai kode.
// Semua pengaturan ada di MENFESS di bawah. Data (termasuk nomor, untuk penanganan penyalahgunaan) ada di menfess.json.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { normalizePhone } from '../registry.js';
import { findMedia, downloadMedia } from './media.js';

export const MENFESS = {
  file: 'menfess.json',
  maxLen: 500,           // panjang teks maksimal (karakter)
  maxMediaMb: 16,        // ukuran foto/video maksimal (MB)
  threadDays: 7,         // kode percakapan kedaluwarsa setelah sekian hari tidak aktif
};

const MEDIA_KINDS = ['imageMessage', 'videoMessage'];

function load() {
  let db = { threads: {}, blocked: [], banned: [] };
  try { db = { ...db, ...JSON.parse(fs.readFileSync(MENFESS.file, 'utf8')) }; } catch {}
  const limit = Date.now() - MENFESS.threadDays * 86400e3;
  for (const [code, t] of Object.entries(db.threads)) if (t.lastAt < limit) delete db.threads[code];
  return db;
}

function save(db) {
  const tmp = MENFESS.file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, MENFESS.file);
}

const P = () => config.prefix;
const GARIS = '┈┈┈┈┈┈┈┈┈┈┈┈';

function fmtKirim(code, text) {
  const isi = text ? `${text}\n` : '';
  return `💌 *Ada menfess untukmu*\n${GARIS}\n${isi}${GARIS}\n🔖 Kode: *${code}*\n↩️ Balas: ${P()}balas ${code} | pesan\n🚫 Tutup: ${P()}menfess blokir`;
}

function fmtBalas(code, text) {
  const isi = text ? `${text}\n` : '';
  return `💬 *Balasan menfess*\n${GARIS}\n${isi}${GARIS}\n🔖 Kode: *${code}*\n↩️ Balas lagi: ${P()}balas ${code} | pesan`;
}

// Pesan ke penerima: foto/video dengan teks sebagai caption, atau teks saja
function payload(media, caption) {
  if (!media) return { text: caption };
  if (media.type === 'imageMessage') return { image: media.buf, caption };
  return { video: media.buf, mimetype: media.mime, caption };
}

// Unduh foto/video dari pesan sendiri atau pesan yang di-reply. Lempar error kalau terlalu besar.
async function ambilMedia(sock, msg) {
  const found = findMedia(msg, MEDIA_KINDS);
  if (!found) return null;
  const size = Number(String(found.info?.fileLength ?? 0));
  if (size > MENFESS.maxMediaMb * 1024 * 1024) throw new Error('MEDIA_BESAR');
  const buf = await downloadMedia(sock, found);
  return { type: found.type, buf, mime: found.info?.mimetype || 'video/mp4' };
}

function gagalMedia(e) {
  return e?.message === 'MEDIA_BESAR'
    ? `Media terlalu besar, maksimal ${MENFESS.maxMediaMb} MB.`
    : 'Gagal mengambil foto/video, coba kirim ulang.';
}

function usage() {
  return `📨 *Menfess anonim*\n` +
    `│ ◦ ${P()}menfess <nomor> | <pesan>  _kirim anonim_\n` +
    `│ ◦ ${P()}balas <kode> | <pesan>  _balas menfess_\n` +
    `│ ◦ ${P()}menfess blokir  _tutup/buka terima menfess_\n` +
    `│ _Foto/video: kirim dengan caption perintah, atau reply foto/video lalu ketik perintahnya_\n` +
    `└──────────────`;
}

// Blokir akses menfess oleh owner (beda dengan !menfess blokir, yang dipakai penerima untuk menutup pesan masuk)
const BANNED_MSG = '*Maaf ya, fitur menfess sudah gak bisa lagi kamu pakai.. #move-on*';

export function menfessBan(phone) {
  const db = load();
  if (db.banned.includes(phone)) return `${phone} sudah diblokir dari menfess.`;
  db.banned.push(phone); save(db);
  return `${phone} diblokir dari menfess.`;
}

export function menfessUnban(phone) {
  const db = load();
  const i = db.banned.indexOf(phone);
  if (i < 0) return `${phone} tidak ada di daftar blokir menfess.`;
  db.banned.splice(i, 1); save(db);
  return `${phone} dibuka blokir menfess-nya.`;
}

// Dipanggil dari handler. Selalu mengembalikan teks balasan untuk pengirim.
export async function menfess(sock, jid, who, args, msg) {
  if (load().banned.includes(who)) return BANNED_MSG;
  if (jid.endsWith('@g.us')) return 'Menfess hanya bisa lewat chat pribadi dengan bot.';
  const sub = args.trim().split(/\s+/)[0] || '';
  if (!args.trim()) return usage();
  if (sub.toLowerCase() === 'blokir') return toggleBlock(who);
  return kirim(sock, who, args, msg);
}

function toggleBlock(who) {
  const db = load();
  const i = db.blocked.indexOf(who);
  if (i >= 0) { db.blocked.splice(i, 1); save(db); return 'Menfess dibuka lagi, kamu bisa menerima menfess.'; }
  db.blocked.push(who); save(db);
  return `Kamu tidak akan menerima menfess lagi. Ketik ${P()}menfess blokir lagi untuk membukanya.`;
}

async function kirim(sock, who, args, msg) {
  const idx = args.indexOf('|');
  if (idx < 0) return usage();
  const to = normalizePhone(args.slice(0, idx).trim());
  const text = args.slice(idx + 1).trim();
  const adaMedia = !!findMedia(msg, MEDIA_KINDS);
  if (!to) return 'Nomor tujuan tidak valid. Contoh: ' + P() + 'menfess 081234567890 | halo';
  if (to === who) return 'Tidak bisa kirim menfess ke diri sendiri.';
  if (!text && !adaMedia) return 'Pesan kosong. Isi teks atau lampirkan foto/video.';
  if (text.length > MENFESS.maxLen) return `Pesan terlalu panjang, maksimal ${MENFESS.maxLen} karakter.`;

  const db = load();
  if (db.blocked.includes(to)) return 'Nomor itu tidak menerima menfess.';
  const now = Date.now();

  let media = null;
  try { media = await ambilMedia(sock, msg); } catch (e) { return gagalMedia(e); }

  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  try {
    await sock.sendMessage(`${to}@s.whatsapp.net`, payload(media, fmtKirim(code, text)));
  } catch {
    return 'Gagal mengirim ke nomor itu. Pastikan nomornya aktif di WhatsApp.';
  }
  db.threads[code] = { a: who, b: to, createdAt: now, lastAt: now };
  save(db);
  return `✅ Menfess terkirim. Kode percakapan: *${code}*\nPenerima tidak tahu identitasmu. Kalau dibalas, bot meneruskan balasannya ke kamu dengan kode yang sama.`;
}

// Dipanggil dari handler untuk perintah !balas <kode> | <pesan>
export async function balasMenfess(sock, who, args, msg) {
  if (load().banned.includes(who)) return BANNED_MSG;
  const idx = args.indexOf('|');
  if (idx < 0) return `Format: ${P()}balas <kode> | <pesan>`;
  const code = args.slice(0, idx).trim().toUpperCase();
  const text = args.slice(idx + 1).trim();
  const adaMedia = !!findMedia(msg, MEDIA_KINDS);
  if (!text && !adaMedia) return 'Pesan kosong. Isi teks atau lampirkan foto/video.';
  if (text.length > MENFESS.maxLen) return `Pesan terlalu panjang, maksimal ${MENFESS.maxLen} karakter.`;

  const db = load();
  const t = db.threads[code];
  if (!t || (t.a !== who && t.b !== who)) return 'Kode percakapan tidak ditemukan.';
  const other = t.a === who ? t.b : t.a;
  if (db.blocked.includes(other)) return 'Pesan tidak terkirim, penerima tidak menerima menfess.';
  const now = Date.now();

  let media = null;
  try { media = await ambilMedia(sock, msg); } catch (e) { return gagalMedia(e); }

  try {
    await sock.sendMessage(`${other}@s.whatsapp.net`, payload(media, fmtBalas(code, text)));
  } catch {
    return 'Gagal meneruskan balasan. Coba lagi nanti.';
  }
  t.lastAt = now;
  save(db);
  return `✅ Balasan terkirim ke kode ${code}.`;
}
