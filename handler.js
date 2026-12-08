import { inspect } from 'node:util';
import { randomInt } from 'node:crypto';
import { config } from './config.js';
import { log, uptime, checkCooldown } from './lib/utils.js';
import { findMedia, downloadMedia, textOf, quotedTextOf } from './lib/media.js';
import { imageToSticker } from './lib/sticker.js';
import { videoToStickerCrop } from './lib/stikerVideo.js';
import { roastStickerBuffer } from './lib/stikerRandom.js';
import { makeBrat, hasEmoji } from './lib/brat.js';
import { makeVbrat, VBRAT } from './lib/vbrat.js';
import { makeAttp } from './lib/fancy.js';
import { createMailbox, currentAddress, listInbox, readMessage } from './lib/tempmail.js';
import { toVoiceNote } from './lib/audio.js';
import { makeMeme } from './lib/meme.js';
import { pokemonCmd } from './lib/pokemon.js';
import { saCmd } from './lib/sa.js';
import { ssCmd } from './lib/ss.js';
import { HOSTS, extractUrl, hostAllowed, download, searchAudio } from './lib/downloader.js';
import { isOwner as ownerInRegistry, isRegistered, registerUser, parseRegister, normalizePhone, listUsers, removeUser } from './registry.js';
import { statfs, readFile } from 'node:fs/promises';
import os from 'node:os';
import { getSettings, setMode, banUser, unbanUser, isBanned, isAdmin, addAdmin, delAdmin, getPerm, setPerm, setMaintenance, setCooldown, setEvalLocked } from './lib/settings.js';
import { logAksi, bacaLog } from './lib/audit.js';
import { getWeather } from './lib/weather.js';
import { getWiki, shortenUrl } from './lib/info.js';
import { takeDaily, recordCmd, statsToday } from './lib/limit.js';
import { gempa, sholat, kurs, arti, quote, kucing, anjing, iss, libur } from './lib/freeapi.js';
import { fakta, trivia, jawab, terjemah, quran, meme, resep, lirik, btc, qrUrl, tebak } from './lib/funapi.js';
import { mulaiNovel, lanjutNovel } from './lib/novel.js';
import { panelText } from './lib/monitor.js';
import { addReminder, listReminders, delReminder, parseWhen, fmtWib } from './lib/reminder.js';
import { spamCheck } from './lib/antispam.js';
import { backupData } from './lib/scheduler.js';
import { menuFull, menuSection, menuKeys } from './lib/menu.js';
import { setGroup, listGroups, pesanSapa, sendSapa, kirimSapa } from './lib/sapa.js';
import { beritaHangat } from './lib/berita.js';
import { menfess, balasMenfess, menfessBan, menfessUnban } from './lib/menfess.js';
import { getTban, setTban, delTban, listTban, parseDuration, fmtDuration } from './lib/tban.js';

import { askAi } from './lib/ai.js';

const num = (id = '') => id.split('@')[0].split(':')[0];
const isOwner = (id) => ownerInRegistry(id) || config.owners.includes(num(id));

// Hak akses: owner penuh, admin hanya perintah yang diizinkan owner (!izin), user biasa tidak kena perintah ini
const OWNER_CMDS = ['user', 'status', 'statistik', 'broadcast', 'ban', 'unban', 'tban', 'mode', 'eval', 'admin', 'izin', 'log', 'maintenance', 'cooldown', 'evalkunci', 'panel', 'backupdata', 'sapa', 'kirimsapa', 'menfessban', 'menfessunban'];
const GRANTABLE = ['user', 'status', 'statistik', 'broadcast', 'ban', 'unban', 'mode', 'log', 'maintenance', 'cooldown'];
// Aksi berbahaya minta konfirmasi lewat !ya dalam 30 detik
const isDanger = (cmd, args) => ['broadcast', 'ban', 'unban'].includes(cmd) || (cmd === 'user' && args.startsWith('del'));
const canUse = (cmd, role) => role === 'owner' || (role === 'admin' && GRANTABLE.includes(cmd) && getPerm(cmd) === 'admin');
const cooldownMs = () => getSettings().cooldownMs ?? config.cooldownMs;
const pending = new Map(); // nomor owner/admin -> aksi yang menunggu !ya

function askConfirm(sock, jid, msg, who, cmd, args) {
  pending.set(who, { cmd, args, exp: Date.now() + 30000 });
  return reply(sock, jid, msg, { text: `Aksi ini perlu konfirmasi. Ketik ${config.prefix}ya dalam 30 detik untuk lanjut, atau biarkan saja untuk batal.` });
}

function takePending(who) {
  const p = pending.get(who);
  pending.delete(who);
  return p && p.exp > Date.now() ? p : null;
}

// Semua JID yang di-mention di pesan (termasuk di dalam wrapper ephemeral / view once)
function mentionsOf(message) {
  if (!message) return [];
  const inner = message.ephemeralMessage?.message || message.viewOnceMessage?.message || message.viewOnceMessageV2?.message;
  if (inner) return mentionsOf(inner);
  return Object.values(message).flatMap((v) => v?.contextInfo?.mentionedJid || []);
}

// Bot dianggap di-tag jika nomor atau LID bot ada di daftar mention
function isBotTagged(sock, msg) {
  const me = [sock.user?.id, sock.user?.lid].filter(Boolean).map(num);
  return mentionsOf(msg.message).some((j) => me.includes(num(j)));
}

// Stiker yang membalas pesan bot (bukan pesan dari bot sendiri)
function isStickerReplyToBot(sock, msg) {
  if (msg.key?.fromMe || !msg.message?.stickerMessage) return false;
  const ctx = msg.message.stickerMessage.contextInfo;
  if (!ctx?.quotedMessage || !ctx.participant) return false;
  const me = [sock.user?.id, sock.user?.lid].filter(Boolean).map(num);
  return me.includes(num(ctx.participant));
}

// Pengirim bisa berupa LID (@lid), bukan nomor HP. Diubah ke nomor HP lewat mapping Baileys.
async function phoneOf(sock, id) {
  if (id.endsWith('@lid')) {
    const pn = await sock.signalRepository?.lidMapping?.getPNForLID(id).catch(() => null);
    if (pn) return num(pn);
  }
  return num(id);
}


const ERR = {
  NO_MEDIA: 'Kirim atau reply media yang sesuai dengan perintah ini.',
  TOO_LARGE: `File terlalu besar (maks ${config.maxInputMb} MB).`,
  STICKER_TOO_BIG: 'Stiker terlalu besar (maks 1 MB). Coba video yang lebih pendek.',
  DL_NOT_CONFIGURED: 'Downloader belum diatur. Owner perlu mengisi DL_API_URL di .env.',
  DL_LIMIT: 'Limit downloader tercapai, coba lagi nanti.',
  DL_NO_LINK: 'Link tidak bisa diunduh (mungkin private atau tidak didukung).',
  DL_TOO_LARGE: `File hasil terlalu besar (maks ${config.dlMaxMb} MB).`,
  WEATHER_NOT_CONFIGURED: 'Cuaca belum diatur. Owner perlu mengisi WEATHER_API_KEY di .env.',
  CITY_NOT_FOUND: 'Kota tidak ditemukan. Coba tulis nama kota lain.',
  WEATHER_FAILED: 'Layanan cuaca sedang bermasalah, coba lagi nanti.',
  TEMPMAIL_FAILED: 'Layanan tempmail sedang bermasalah, coba lagi nanti.',
  TEMPMAIL_AUTH: 'Layanan tempmail sedang bermasalah, coba lagi nanti.',
  WIKI_NOT_FOUND: 'Topik tidak ditemukan di Wikipedia. Coba tulis dengan kata lain.',
  WIKI_FAILED: 'Layanan Wikipedia sedang bermasalah, coba lagi nanti.',
  SHORT_FAILED: 'Layanan pemendek link sedang bermasalah, coba lagi nanti.',
  SHORT_INVALID: 'Link tidak valid. Pastikan diawali http:// atau https://.',
  TEMPMAIL_NO_SESSION: `Kamu belum punya email sementara. Ketik ${config.prefix}tempmail dulu.`,
  AI_NOT_CONFIGURED: 'Fitur AI belum diatur. Owner perlu mengisi GROQ_API_KEY di .env.',
  AI_BUSY: 'Fitur AI sedang sibuk, coba lagi sebentar lagi.',
  AI_FAILED: 'Fitur AI sedang bermasalah, coba lagi nanti.',
  API_FAILED: 'Layanan info sedang bermasalah, coba lagi nanti.',
  WORD_NOT_FOUND: 'Kata tidak ditemukan di kamus bahasa Inggris.',
  LYRICS_NOT_FOUND: 'Lirik tidak ditemukan. Cek lagi nama artis dan judulnya.',
  MUSIC_NOT_FOUND: 'Lagu tidak ditemukan atau tidak bisa diunduh. Coba judul lain, tambahkan nama artis.',
};

// Jawab pertanyaan saat bot di-tag. Memakai cooldown dan limit harian yang sama dengan perintah.
async function aiAnswer(sock, jid, msg, who, owner, body) {
  const question = body.replace(/@\d{5,}/g, '').trim() || quotedTextOf(msg).trim();
  if (!question) return reply(sock, jid, msg, { text: `Tulis pertanyaanmu setelah tag, contoh: @bot apa itu fotosintesis?` });
  if (!owner) {
    const wait = checkCooldown(who, cooldownMs());
    if (wait) return reply(sock, jid, msg, { text: `Tunggu ${wait} detik sebelum bertanya lagi.` });
    if (!takeDaily(who, config.dailyLimit)) {
      return reply(sock, jid, msg, { text: `Limit harian kamu (${config.dailyLimit} perintah) sudah habis. Coba lagi besok.` });
    }
  }
  const answer = await askAi(question);
  return reply(sock, jid, msg, { text: answer.slice(0, 3500) || 'Maaf, aku belum punya jawaban untuk itu.' });
}

async function reply(sock, jid, msg, content) {
  return sock.sendMessage(jid, content, { quoted: msg });
}

// Tampilkan "sedang mengetik..." dan beri jeda acak sebelum bot membalas, biar terasa hidup
async function showTyping(sock, jid, minMs = 900, maxMs = 1800) {
  try { await sock.sendPresenceUpdate('composing', jid); } catch {}
  const ms = minMs + Math.floor(Math.random() * (maxMs - minMs));
  await new Promise((r) => setTimeout(r, ms));
}

// Unduh media input dengan cek ukuran. kinds = jenis pesan yang diterima.
async function inputMedia(sock, msg, kinds) {
  const found = findMedia(msg, kinds);
  if (!found) throw new Error('NO_MEDIA');
  if (Number(found.info.fileLength || 0) > config.maxInputMb * 1024 * 1024) throw new Error('TOO_LARGE');
  return downloadMedia(sock, found);
}

async function downloadCommand(sock, jid, msg, cmd, url, list, type) {
  if (!url) return reply(sock, jid, msg, { text: `Kirim link, contoh: ${config.prefix}${cmd} https://...` });
  if (!hostAllowed(url, list)) return reply(sock, jid, msg, { text: 'Link tidak didukung untuk perintah ini.' });
  await reply(sock, jid, msg, { text: '⏳ Sedang mengunduh...' });
  const { buf, mime, title } = await download(url, type);
  const caption = title ? `🎵 ${title}` : '';
  if (mime.startsWith('image/')) return sock.sendMessage(jid, { image: buf, caption }, { quoted: msg });
  if (mime.startsWith('audio/')) return sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mpeg', fileName: `${title || 'audio'}.mp3` }, { quoted: msg });
  return sock.sendMessage(jid, { video: buf, mimetype: 'video/mp4', caption }, { quoted: msg });
}

// Perintah owner: eval kode JavaScript
async function evalCommand(sock, jid, msg, code) {
  try {
    const result = await (new Function('sock', 'msg', `return (async () => { ${code} })()`))(sock, msg);
    await reply(sock, jid, msg, { text: inspect(result, { depth: 2 }).slice(0, 3500) });
  } catch (e) {
    await reply(sock, jid, msg, { text: `Error: ${e.message}` });
  }
}

// Titik masuk untuk setiap pesan. Semua error ditangkap agar bot tidak mati.
export async function handle(sock, msg) {
  if (!msg.message || !msg.key?.remoteJid) return;
  const jid = msg.key.remoteJid;
  if (jid === 'status@broadcast') return;
  // Pesan dari diri sendiri hanya diproses di self-chat
  if (msg.key.fromMe && num(jid) !== num(sock.user?.id)) return;

  const sender = msg.key.fromMe ? sock.user.id : (msg.key.participant || jid);
  const body = textOf(msg).trim();
  const isCmd = body.startsWith(config.prefix);
  // Pesan biasa yang men-tag bot dijawab AI. Pesan lain diabaikan.
  const stickerReply = !isCmd && isStickerReplyToBot(sock, msg);
  if (!isCmd && !stickerReply && !isBotTagged(sock, msg)) return;

  const parts = isCmd ? body.slice(config.prefix.length).split(/\s+/) : [];
  let cmd = (parts[0] || '').toLowerCase();
  let args = parts.slice(1).join(' ').trim();
  const who = await phoneOf(sock, sender);
  const owner = isOwner(who);
  const admin = !owner && isAdmin(who);
  const role = owner ? 'owner' : admin ? 'admin' : 'user';
  if (!owner && isBanned(who)) return;
  if (!owner) {
    const tb = getTban(who);
    if (tb) {
      if (isCmd) await reply(sock, jid, msg, { text: `Kamu sedang terkena *temporary banned* selama ${tb.label}, *dikarenakan* ${tb.reason}! harap tunggu hingga masa banned selesai.` });
      return;
    }
  }
  if (!owner && !admin && getSettings().mode === 'self') return;
  if (!owner && !admin && getSettings().maintenance) {
    if (isCmd) await reply(sock, jid, msg, { text: 'Bot sedang maintenance. Coba lagi nanti.' });
    return;
  }
  if (!owner && !admin) {
    const spam = spamCheck(who);
    if (spam === 'mute') return reply(sock, jid, msg, { text: 'Terlalu banyak pesan dalam waktu singkat. Kamu diabaikan 2 menit.' });
    if (spam === 'muted') return;
  }
  log.info(`${num(sender)} -> ${isCmd ? cmd : 'ai (tag)'}`);

  try {
    // Registrasi: nama dan nomor HP. Owner tidak perlu daftar.
    if (cmd === 'daftar') {
      if (owner) return reply(sock, jid, msg, { text: 'Nomor owner tidak perlu didaftarkan.' });
      if (isRegistered(who)) return reply(sock, jid, msg, { text: 'Kamu sudah terdaftar.' });
      // Nomor diambil otomatis dari pengirim; user cukup isi nama
      const name = args.trim();
      if (name.length < 2 || name.length > 40) return reply(sock, jid, msg, { text: `Format salah. Contoh:\n${config.prefix}daftar Budi Santoso` });
      const phone = normalizePhone(who);
      if (!phone) return reply(sock, jid, msg, { text: 'Nomor kamu tidak terbaca. Coba lagi nanti.' });
      registerUser(who, { name, phone });
      return reply(sock, jid, msg, { text: `Pendaftaran berhasil, ${name}. Ketik ${config.prefix}menu untuk mulai.` });
    }
    // Tag bot dari pengguna yang belum daftar diabaikan diam-diam (agar grup tidak penuh pesan)
    if (stickerReply) {
      if (!owner && !isRegistered(who)) return;
      return sock.sendMessage(jid, { sticker: await roastStickerBuffer() }, { quoted: msg });
    }
    if (!isCmd) {
      if (!owner && !isRegistered(who)) return;
      await showTyping(sock, jid, 1200, 2500);
      return aiAnswer(sock, jid, msg, who, owner || admin, body);
    }
    if (!owner && !isRegistered(who)) {
      return reply(sock, jid, msg, { text: `Kamu belum terdaftar. Daftar dulu dengan:\n${config.prefix}daftar Nama` });
    }

    // Cooldown 5 detik untuk perintah apa pun, lalu batas harian. Owner tidak kena keduanya.
    if (!owner && !admin) {
      const wait = checkCooldown(who, cooldownMs());
      if (wait) return reply(sock, jid, msg, { text: `Tunggu ${wait} detik sebelum perintah berikutnya.` });
      if (!takeDaily(who, config.dailyLimit)) {
        return reply(sock, jid, msg, { text: `Limit harian kamu (${config.dailyLimit} perintah) sudah habis. Coba lagi besok.` });
      }
    }

    // Ya: jalankan aksi yang menunggu konfirmasi
    let confirmed = false;
    if (cmd === 'ya' && (owner || admin)) {
      const p = takePending(who);
      if (!p) return reply(sock, jid, msg, { text: 'Tidak ada aksi yang menunggu konfirmasi.' });
      cmd = p.cmd;
      args = p.args;
      confirmed = true;
    }
    if (OWNER_CMDS.includes(cmd) && !canUse(cmd, role)) return;
    if (isDanger(cmd, args) && canUse(cmd, role) && !confirmed) return askConfirm(sock, jid, msg, who, cmd, args);
    if (OWNER_CMDS.includes(cmd)) logAksi(who, role, cmd, args);

    recordCmd(cmd, who);
    await showTyping(sock, jid);
    switch (cmd) {
      case 'menu':
      case 'help': {
        const q = args.trim().toLowerCase();
        const key = !q || q === 'all' ? null : q;
        if (key && !menuSection(key)) return reply(sock, jid, msg, { text: `Kategori "${key}" tidak ada. Pilih: ${menuKeys()}` });
        // Gambar dan teks menu dalam satu pesan: teks jadi caption foto
        const image = await readFile(new URL('./assets/menu.png', import.meta.url));
        return sock.sendMessage(jid, { image, caption: key ? menuSection(key) : menuFull() }, { quoted: msg });
      }

      case 'pass':
      case 'password': {
        const n = Math.min(Math.max(parseInt(args, 10) || 12, 8), 64);
        const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
        const pw = Array.from({ length: n }, () => CHARS[randomInt(CHARS.length)]).join('');
        return reply(sock, jid, msg, { text: `🔐 Password acak (${n} karakter):\n${pw}\n\n_Simpan di tempat aman. Pesan ini bisa dibaca di chat ini._` });
      }

      case 'kirimsapa': {
        const r = await kirimSapa(sock);
        if (r.busy) return reply(sock, jid, msg, { text: 'Sapa masih dikirim, tunggu dulu.' });
        return reply(sock, jid, msg, { text: `Sapa terkirim ${r.ok}/${r.total} penerima.` });
      }

      case 'sapa': {
        const sub = args.trim().toLowerCase();
        if (sub === 'on' || sub === 'off') {
          if (!jid.endsWith('@g.us')) return reply(sock, jid, msg, { text: 'Jalankan perintah ini di dalam grup.' });
          setGroup(jid, sub === 'on');
          return reply(sock, jid, msg, { text: sub === 'on' ? 'Grup ini terdaftar untuk sapa. Kirim manual dengan !kirimsapa.' : 'Grup ini dihapus dari sapa.' });
        }
        if (sub === 'list') {
          return reply(sock, jid, msg, { text: `Penerima sapa: ${listUsers().length} pengguna terdaftar, ${listGroups().length} grup.` });
        }
        if (sub === 'tes') {
          await sendSapa(sock, jid, await pesanSapa());
          return;
        }
        return reply(sock, jid, msg, { text: `Perintah sapa:\n${config.prefix}sapa on (di grup)\n${config.prefix}sapa off (di grup)\n${config.prefix}sapa list\n${config.prefix}sapa tes` });
      }

      case 'menfess':
        return reply(sock, jid, msg, { text: await menfess(sock, jid, who, args, msg) });

      case 'balas':
        return reply(sock, jid, msg, { text: await balasMenfess(sock, who, args, msg) });

      case 'berita': {
        const r = await beritaHangat(sock, jid);
        if (r.busy) return reply(sock, jid, msg, { text: 'Berita masih diambil, tunggu sebentar.' });
        if (!r.ok) return reply(sock, jid, msg, { text: 'Berita belum bisa diambil sekarang, coba lagi nanti.' });
        return;
      }

      case 'ping': {
        // Kirim 5 pesan; tiap pesan memakai waktu kirim pesan sebelumnya.
        // Pesan pertama memakai waktu query ke server WA (onWhatsApp) sebagai awal.
        let last;
        const t0 = Date.now();
        await sock.onWhatsApp(jid).catch(() => {});
        last = Date.now() - t0;
        for (let i = 0; i < 5; i++) {
          const t = Date.now();
          await reply(sock, jid, msg, { text: `🏓 Latency: ${last} ms` });
          last = Date.now() - t;
        }
        return;
      }

      case 'info':
        return reply(sock, jid, msg, { text:
          `*${config.botName}*\nUptime: ${uptime()}\nNode: ${process.version}\nPlatform: ${process.platform} ${process.arch}\nRAM: ${Math.round(process.memoryUsage().rss / 1048576)} MB` });

      case 's':
      case 'sticker': {
        const buf = await inputMedia(sock, msg, ['imageMessage', 'videoMessage', 'stickerMessage']);
        const found = findMedia(msg, ['imageMessage', 'videoMessage', 'stickerMessage']);
        const sticker = found.type === 'imageMessage' ? await imageToSticker(buf) : await videoToStickerCrop(buf);
        return sock.sendMessage(jid, { sticker }, { quoted: msg });
      }

      case 'pokemon':
      case 'poke':
        return pokemonCmd(sock, jid, who, args, msg);

      case 'sa':
        return saCmd(sock, jid, msg);

      case 'ss':
        return ssCmd(sock, jid, msg);

      case 'vbrat': {
        const raw = args || quotedTextOf(msg);
        if (!raw) return reply(sock, jid, msg, { text: `Tulis teksnya, contoh: ${config.prefix}vbrat halo dunia` });
        if (hasEmoji(raw)) return reply(sock, jid, msg, { text: 'Dilarang menggunakan emoji!' });
        try {
          const sticker = await makeVbrat(raw.slice(0, 200));
          return sock.sendMessage(jid, { sticker }, { quoted: msg });
        } catch (e) {
          if (e.message === 'TERLALU_PANJANG') return reply(sock, jid, msg, { text: `Maksimal ${VBRAT.maxWords} kata untuk !vbrat.` });
          if (e.message === 'STICKER_TOO_BIG') return reply(sock, jid, msg, { text: 'Teksnya terlalu panjang untuk stiker animasi, coba dipersingkat.' });
          throw e;
        }
      }

      case 'brat': {
        const raw = args || quotedTextOf(msg);
        if (!raw) return reply(sock, jid, msg, { text: `Tulis teksnya, contoh: ${config.prefix}brat halo dunia` });
        if (hasEmoji(raw)) return reply(sock, jid, msg, { text: 'Dilarang menggunakan emoji!' });
        const sticker = await makeBrat(raw.slice(0, 200));
        return sock.sendMessage(jid, { sticker }, { quoted: msg });
      }

      case 'attp': {
        const raw = args || quotedTextOf(msg);
        if (!raw) return reply(sock, jid, msg, { text: `Tulis teksnya, contoh: ${config.prefix}attp halo dunia` });
        const sticker = await makeAttp(raw.slice(0, 80));
        return sock.sendMessage(jid, { sticker }, { quoted: msg });
      }

      case 'smeme': {
        if (!args) return reply(sock, jid, msg, { text: `Contoh: ${config.prefix}smeme Ketika Kamu Lupa\natau atas|bawah: ${config.prefix}smeme Kamu | Lupa` });
        const kinds = ['imageMessage', 'videoMessage', 'stickerMessage'];
        const buf = await inputMedia(sock, msg, kinds);
        const found = findMedia(msg, kinds);
        const out = await makeMeme(buf, found.type === 'videoMessage', args.slice(0, 120));
        return sock.sendMessage(jid, out.isVideo ? { video: out.buf } : { image: out.buf }, { quoted: msg });
      }

      case 'vn': {
        const buf = await inputMedia(sock, msg, ['audioMessage', 'videoMessage', 'documentMessage']);
        const ogg = await toVoiceNote(buf);
        return sock.sendMessage(jid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
      }

      case 'ytmp3':
        return downloadCommand(sock, jid, msg, cmd, extractUrl(args || quotedTextOf(msg)), HOSTS.youtube, 'audio');
      case 'ytmp4':
        return downloadCommand(sock, jid, msg, cmd, extractUrl(args || quotedTextOf(msg)), HOSTS.youtube, 'video');
      case 'igdl':
        return downloadCommand(sock, jid, msg, cmd, extractUrl(args || quotedTextOf(msg)), HOSTS.instagram, 'video');
      case 'ttdl':
        return downloadCommand(sock, jid, msg, cmd, extractUrl(args || quotedTextOf(msg)), HOSTS.tiktok, 'video');
      case 'fbdl':
      case 'fb':
        return downloadCommand(sock, jid, msg, cmd, extractUrl(args || quotedTextOf(msg)), HOSTS.facebook, 'video');
      case 'dl':
        return downloadCommand(sock, jid, msg, cmd, extractUrl(args || quotedTextOf(msg)), HOSTS.any, 'video');

      case 'musik':
      case 'lagu': {
        if (!args) return reply(sock, jid, msg, { text: `Tulis judulnya, contoh: ${config.prefix}musik laskar pelangi` });
        await reply(sock, jid, msg, { text: `🔎 Mencari "${args.slice(0, 80)}"...` });
        const { buf, title } = await searchAudio(args.slice(0, 100)).catch((e) => {
          if (e.message === 'DL_NO_LINK') throw new Error('MUSIC_NOT_FOUND');
          throw e;
        });
        return sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mpeg', fileName: `${title || args}.mp3` }, { quoted: msg });
      }

      case 'user': {
        if (!canUse(cmd, role)) return;
        const [sub = '', ...more] = args.split(/\s+/);
        const val = more.join(' ');
        const usage = `Perintah owner:\n${config.prefix}user list\n${config.prefix}user add Nama | 08xxxxxxxxxx\n${config.prefix}user del 08xxxxxxxxxx`;
        if (sub === 'list') {
          const rows = listUsers();
          if (!rows.length) return reply(sock, jid, msg, { text: 'Belum ada pengguna terdaftar.' });
          return reply(sock, jid, msg, { text: `*Pengguna terdaftar (${rows.length})*\n` + rows.map((u, i) => `${i + 1}. ${u.name} - ${u.phone}`).join('\n') });
        }
        if (sub === 'add') {
          const data = parseRegister(val);
          if (!data) return reply(sock, jid, msg, { text: `Format salah. Contoh:\n${config.prefix}user add Budi | 081234567890` });
          registerUser(data.phone, data);
          return reply(sock, jid, msg, { text: `${data.name} (${data.phone}) ditambahkan.` });
        }
        if (sub === 'del') {
          const phone = normalizePhone(val);
          if (!phone) return reply(sock, jid, msg, { text: `Format salah. Contoh:\n${config.prefix}user del 081234567890` });
          const ok = removeUser(phone);
          return reply(sock, jid, msg, { text: ok ? `${phone} dihapus dari daftar.` : `${phone} tidak ada di daftar.` });
        }
        return reply(sock, jid, msg, { text: usage });
      }

      case 'gempa':
        return reply(sock, jid, msg, { text: await gempa().catch(() => ERR.API_FAILED) });

      case 'sholat': {
        if (!args) return reply(sock, jid, msg, { text: `Tulis nama kota, contoh: ${config.prefix}sholat Bandung` });
        const t = await sholat(args).catch(() => ERR.API_FAILED);
        return reply(sock, jid, msg, { text: t ?? ERR.CITY_NOT_FOUND });
      }

      case 'kurs': {
        const t = await kurs(args).catch(() => ERR.API_FAILED);
        return reply(sock, jid, msg, { text: t ?? `Mata uang tidak dikenal. Contoh: ${config.prefix}kurs 100 usd idr` });
      }

      case 'arti': {
        if (!args) return reply(sock, jid, msg, { text: `Tulis kata, contoh: ${config.prefix}arti hello` });
        const t = await arti(args.split(/\s+/)[0]).catch(() => ERR.API_FAILED);
        return reply(sock, jid, msg, { text: t ?? ERR.WORD_NOT_FOUND });
      }

      case 'quote':
        return reply(sock, jid, msg, { text: await quote().catch(() => ERR.API_FAILED) });

      case 'kucing':
      case 'anjing': {
        const url = await (cmd === 'kucing' ? kucing : anjing)().catch(() => null);
        if (!url) return reply(sock, jid, msg, { text: ERR.API_FAILED });
        return sock.sendMessage(jid, { image: { url }, caption: cmd === 'kucing' ? '🐱 Untukmu' : '🐶 Untukmu' }, { quoted: msg });
      }

      case 'iss':
        return reply(sock, jid, msg, { text: await iss().catch(() => ERR.API_FAILED) });

      case 'libur': {
        const y = /^\d{4}$/.test(args) ? Number(args) : new Date().getFullYear();
        const t = await libur(y).catch(() => ERR.API_FAILED);
        return reply(sock, jid, msg, { text: t });
      }

      case 'fakta':
        return reply(sock, jid, msg, { text: await fakta().catch(() => ERR.API_FAILED) });

      case 'trivia':
        return reply(sock, jid, msg, { text: await trivia(jid).catch(() => ERR.API_FAILED) });

      case 'jawab':
        return reply(sock, jid, msg, { text: jawab(jid, args) });

      case 'terjemah':
        return reply(sock, jid, msg, { text: await terjemah(args).catch(() => ERR.API_FAILED) });

      case 'quran':
        return reply(sock, jid, msg, { text: await quran(args).catch(() => ERR.API_FAILED) });

      case 'meme': {
        const m = await meme().catch(() => null);
        if (!m) return reply(sock, jid, msg, { text: ERR.API_FAILED });
        return sock.sendMessage(jid, { image: { url: m.url }, caption: m.caption }, { quoted: msg });
      }

      case 'resep':
        return reply(sock, jid, msg, { text: await resep().catch(() => ERR.API_FAILED) });

      case 'lirik': {
        const [artis = '', judul = ''] = args.split('|').map((s) => s.trim());
        if (!artis || !judul) return reply(sock, jid, msg, { text: `Format: ${config.prefix}lirik <artis> | <judul>\nContoh: ${config.prefix}lirik Coldplay | Yellow` });
        const t = await lirik(artis, judul).catch(() => ERR.API_FAILED);
        return reply(sock, jid, msg, { text: t ?? ERR.LYRICS_NOT_FOUND });
      }

      case 'btc':
        return reply(sock, jid, msg, { text: await btc().catch(() => ERR.API_FAILED) });

      case 'qr': {
        if (!args) return reply(sock, jid, msg, { text: `Tulis teksnya, contoh: ${config.prefix}qr https://google.com` });
        if (args.length > 500) return reply(sock, jid, msg, { text: 'Teks maksimal 500 karakter.' });
        return sock.sendMessage(jid, { image: { url: qrUrl(args) }, caption: '🔳 QR code kamu' }, { quoted: msg });
      }

      case 'novel': {
        if (!args) return reply(sock, jid, msg, { text: `Tulis temanya, contoh: ${config.prefix}novel petualangan kapal bajak laut` });
        const t = await mulaiNovel(jid, args).catch((e) => ERR[e.message] ?? ERR.AI_FAILED);
        return reply(sock, jid, msg, { text: t });
      }

      case 'lanjut': {
        const t = await lanjutNovel(jid).catch((e) => ERR[e.message] ?? ERR.AI_FAILED);
        return reply(sock, jid, msg, { text: t ?? `Belum ada cerita aktif. Mulai dengan ${config.prefix}novel <tema>` });
      }

      case 'tebak': {
        if (!/^[a-zA-Z]{2,30}$/.test(args.trim())) return reply(sock, jid, msg, { text: `Tulis satu nama, contoh: ${config.prefix}tebak Budi` });
        const t = await tebak(args.trim()).catch(() => ERR.API_FAILED);
        return reply(sock, jid, msg, { text: t });
      }

      case 'wiki': {
        if (!args) return reply(sock, jid, msg, { text: `Tulis topik, contoh: ${config.prefix}wiki Monas` });
        return reply(sock, jid, msg, { text: await getWiki(args) });
      }

      case 'short': {
        if (!/^https?:\/\/\S+$/i.test(args.trim())) return reply(sock, jid, msg, { text: `Contoh: ${config.prefix}short https://google.com` });
        return reply(sock, jid, msg, { text: `🔗 ${await shortenUrl(args.trim())}` });
      }

      case 'cuaca': {
        if (!args) return reply(sock, jid, msg, { text: `Tulis nama kota, contoh: ${config.prefix}cuaca Jakarta` });
        return reply(sock, jid, msg, { text: await getWeather(args) });
      }

      case 'ingatkan': {
        const [sub = '', ...rest] = args.split(/\s+/);
        const usage = `Contoh:\n${config.prefix}ingatkan 10m minum air\n${config.prefix}ingatkan 2h cek email\n${config.prefix}ingatkan 19:30 jemput adik\n${config.prefix}ingatkan list\n${config.prefix}ingatkan del <nomor>`;
        if (!args) return reply(sock, jid, msg, { text: usage });
        if (sub === 'list') {
          const rows = listReminders(who);
          if (!rows.length) return reply(sock, jid, msg, { text: 'Kamu belum punya pengingat.' });
          return reply(sock, jid, msg, { text: '*Pengingat kamu*\n' + rows.map((r) => `${r.id}. ${fmtWib(r.at)} - ${r.text}`).join('\n') });
        }
        if (sub === 'del') {
          const ok = delReminder(who, Number(rest[0]));
          return reply(sock, jid, msg, { text: ok ? 'Pengingat dihapus.' : 'Nomor pengingat tidak ditemukan.' });
        }
        const [when, ...words] = args.split(/\s+/);
        const text = words.join(' ').trim();
        const at = parseWhen(when);
        if (!at || !text) return reply(sock, jid, msg, { text: usage });
        const item = addReminder(who, jid, at, text.slice(0, 300));
        if (!item) return reply(sock, jid, msg, { text: `Pengingat kamu sudah 10 (maks). Hapus dulu dengan ${config.prefix}ingatkan del <nomor>.` });
        return reply(sock, jid, msg, { text: `Oke, aku ingatkan ${fmtWib(at)}: ${item.text}` });
      }

      case 'panel': {
        if (!canUse(cmd, role)) return;
        return reply(sock, jid, msg, { text: await panelText() });
      }

      case 'backupdata': {
        if (!canUse(cmd, role)) return;
        const { dir, copied } = await backupData();
        return reply(sock, jid, msg, { text: `Backup data selesai: ${copied} file ke ${dir}. Disimpan 7 hari terakhir.` });
      }

      case 'status': {
        if (!canUse(cmd, role)) return;
        const disk = await statfs(process.cwd()).catch(() => null);
        const diskTxt = disk ? `${Math.round((disk.blocks - disk.bfree) * disk.bsize / 1048576)} / ${Math.round(disk.blocks * disk.bsize / 1048576)} MB` : '-';
        const s = getSettings();
        return reply(sock, jid, msg, { text:
          `*Status ${config.botName}*\nUptime: ${uptime()}\nMode: ${s.mode}\nRAM bot: ${Math.round(process.memoryUsage().rss / 1048576)} MB\nRAM sistem: ${Math.round((os.totalmem() - os.freemem()) / 1048576)} / ${Math.round(os.totalmem() / 1048576)} MB\nBeban CPU (1 mnt): ${os.loadavg()[0].toFixed(2)}\nDisk: ${diskTxt}\nPengguna terdaftar: ${listUsers().length}\nDiblokir: ${s.banned.length}` });
      }

      case 'statistik': {
        if (!canUse(cmd, role)) return;
        const s = statsToday();
        const top = s.top.length ? s.top.map(([c, n], i) => `${i + 1}. ${config.prefix}${c} (${n})`).join('\n') : '-';
        return reply(sock, jid, msg, { text: `*Statistik ${s.day}*\nPerintah hari ini: ${s.total}\nPengguna aktif: ${s.users}\nTop 5 perintah:\n${top}\n_Dihitung sejak bot terakhir restart._` });
      }

      case 'broadcast': {
        if (!canUse(cmd, role)) return;
        if (!args) return reply(sock, jid, msg, { text: `Contoh: ${config.prefix}broadcast Halo semua` });
        const targets = listUsers();
        let ok = 0;
        for (const u of targets) {
          try {
            await sock.sendMessage(`${u.phone}@s.whatsapp.net`, { text: `📢 ${args}` });
            ok++;
          } catch {}
          await new Promise((r) => setTimeout(r, 1500)); // jeda agar tidak kena limit
        }
        return reply(sock, jid, msg, { text: `Broadcast terkirim ke ${ok} dari ${targets.length} pengguna.` });
      }

      case 'tban': {
        if (!canUse(cmd, role)) return;
        const tbanUsage = `Format: ${config.prefix}tban <nomor> | <durasi> | <alasan>\nContoh: ${config.prefix}tban 081234567890 | 2h | spam\nDurasi: 30m, 2h, 1d (atau 30 menit, 2 jam, 1 hari)\n${config.prefix}tban list\n${config.prefix}tban del <nomor>`;
        if (args.toLowerCase() === 'list') {
          const rows = listTban();
          if (!rows.length) return reply(sock, jid, msg, { text: 'Tidak ada temporary ban yang aktif.' });
          return reply(sock, jid, msg, { text: `*Temporary ban aktif (${rows.length})*\n` + rows.map((r, i) => `${i + 1}. ${r.phone} - sisa ${fmtDuration(r.until - Date.now())} - ${r.reason}`).join('\n') });
        }
        if (/^del\s+/i.test(args)) {
          const phone = normalizePhone(args.replace(/^del\s+/i, ''));
          if (!phone) return reply(sock, jid, msg, { text: tbanUsage });
          return reply(sock, jid, msg, { text: delTban(phone) ? `${phone} tban dibuka.` : `${phone} tidak sedang kena tban.` });
        }
        const [rawNum = '', rawTime = '', ...rest] = args.split('|').map((s) => s.trim());
        const reason = rest.join(' | ').trim();
        const phone = normalizePhone(rawNum);
        const ms = parseDuration(rawTime);
        if (!phone || !ms || !reason) return reply(sock, jid, msg, { text: tbanUsage });
        if (isOwner(phone)) return reply(sock, jid, msg, { text: 'Owner tidak bisa di-tban.' });
        const label = fmtDuration(ms);
        setTban(phone, { ms, label, reason });
        return reply(sock, jid, msg, { text: `${phone} kena temporary banned selama ${label}, alasan: ${reason}.` });
      }

      case 'ban':
      case 'unban': {
        if (!canUse(cmd, role)) return;
        const phone = normalizePhone(args);
        if (!phone) return reply(sock, jid, msg, { text: `Format salah. Contoh: ${config.prefix}${cmd} 081234567890` });
        if (cmd === 'unban') {
          const had = unbanUser(phone);
          return reply(sock, jid, msg, { text: had ? `${phone} dibuka blokirnya.` : `${phone} tidak ada di daftar blokir.` });
        }
        if (isOwner(phone)) return reply(sock, jid, msg, { text: 'Owner tidak bisa diblokir.' });
        banUser(phone);
        return reply(sock, jid, msg, { text: `${phone} diblokir.` });
      }

      case 'menfessban':
      case 'menfessunban': {
        if (!canUse(cmd, role)) return;
        const phone = normalizePhone(args);
        if (!phone) return reply(sock, jid, msg, { text: `Format salah. Contoh: ${config.prefix}${cmd} 081234567890` });
        if (cmd === 'menfessunban') return reply(sock, jid, msg, { text: menfessUnban(phone) });
        if (isOwner(phone)) return reply(sock, jid, msg, { text: 'Owner tidak bisa diblokir dari menfess.' });
        return reply(sock, jid, msg, { text: menfessBan(phone) });
      }

      case 'mode': {
        if (!canUse(cmd, role)) return;
        const m = args.toLowerCase();
        if (!['self', 'public'].includes(m)) return reply(sock, jid, msg, { text: `Pilih: ${config.prefix}mode self (hanya owner) atau ${config.prefix}mode public` });
        setMode(m);
        return reply(sock, jid, msg, { text: `Mode sekarang: ${m}.` });
      }

      case 'tempmail': {
        const [sub = '', ...more] = args.split(/\s+/);
        const p = config.prefix;
        if (sub === '' || sub === 'buat') {
          const addr = await createMailbox(who);
          return reply(sock, jid, msg, { text: `Email sementara kamu:\n${addr}\n\nKirim email ke alamat itu, lalu ketik ${p}tempmail cek.` });
        }
        if (sub === 'cek') {
          const list = await listInbox(who);
          if (!list.length) return reply(sock, jid, msg, { text: 'Inbox masih kosong.' });
          const rows = list.slice(0, 10).map((m, i) => `${i + 1}. ${m.from?.address || '-'}\n   ${m.subject || '(tanpa subjek)'}`).join('\n');
          return reply(sock, jid, msg, { text: `*Inbox ${currentAddress(who)}*\n${rows}\n\nBaca: ${p}tempmail baca <nomor>` });
        }
        if (sub === 'baca') {
          const n = parseInt(more[0], 10);
          if (!n) return reply(sock, jid, msg, { text: `Contoh: ${p}tempmail baca 1` });
          const m = await readMessage(who, n);
          if (!m) return reply(sock, jid, msg, { text: 'Nomor pesan tidak ada.' });
          const body = (m.text || m.intro || '').trim().slice(0, 1500);
          return reply(sock, jid, msg, { text: `*${m.subject || '(tanpa subjek)'}*\nDari: ${m.from?.address || '-'}\n\n${body || '(isi kosong)'}` });
        }
        return reply(sock, jid, msg, { text: `Perintah:\n${p}tempmail - buat email baru\n${p}tempmail cek - lihat inbox\n${p}tempmail baca <nomor> - baca pesan` });
      }

      case 'admin': {
        const [sub = '', ...more] = args.split(/\s+/);
        const phone = normalizePhone(more.join(' '));
        const usage = `Perintah admin:\n${config.prefix}admin list\n${config.prefix}admin add 08xxxxxxxxxx\n${config.prefix}admin del 08xxxxxxxxxx`;
        if (sub === 'list') {
          const a = getSettings().admins;
          return reply(sock, jid, msg, { text: a.length ? `*Admin (${a.length})*\n` + a.map((n, i) => `${i + 1}. ${n}`).join('\n') : 'Belum ada admin.' });
        }
        if (sub === 'add' || sub === 'del') {
          if (!phone) return reply(sock, jid, msg, { text: usage });
          if (sub === 'add') {
            if (isOwner(phone)) return reply(sock, jid, msg, { text: 'Nomor itu owner, sudah punya semua hak.' });
            addAdmin(phone);
            return reply(sock, jid, msg, { text: `${phone} sekarang admin. Hak perintah diatur dengan ${config.prefix}izin.` });
          }
          const ok = delAdmin(phone);
          return reply(sock, jid, msg, { text: ok ? `${phone} bukan admin lagi.` : `${phone} tidak ada di daftar admin.` });
        }
        return reply(sock, jid, msg, { text: usage });
      }

      case 'izin': {
        const [c = '', lvl = ''] = args.toLowerCase().split(/\s+/);
        const usage = `Pilih: ${config.prefix}izin <perintah> admin|owner\nBisa diberikan: ${GRANTABLE.join(', ')}`;
        if (!c) {
          const rows = GRANTABLE.map((g) => `${config.prefix}${g}: ${getPerm(g) === 'admin' ? 'admin & owner' : 'owner saja'}`).join('\n');
          return reply(sock, jid, msg, { text: `*Hak akses perintah*\n${rows}\n\n${usage}` });
        }
        if (!GRANTABLE.includes(c) || !['admin', 'owner'].includes(lvl)) return reply(sock, jid, msg, { text: usage });
        setPerm(c, lvl);
        return reply(sock, jid, msg, { text: `${config.prefix}${c} sekarang bisa dipakai ${lvl === 'admin' ? 'admin & owner' : 'owner saja'}.` });
      }

      case 'log': {
        const n = Math.min(Math.max(parseInt(args, 10) || 10, 1), 30);
        const rows = bacaLog(n);
        if (!rows.length) return reply(sock, jid, msg, { text: 'Belum ada log aksi.' });
        const lines = rows.map((r) => `${r.t.slice(0, 19).replace('T', ' ')} ${r.who} [${r.role}] ${config.prefix}${r.cmd} ${r.args}`.trim()).join('\n');
        return reply(sock, jid, msg, { text: `*Log aksi (${rows.length} terakhir)*\n${lines}`.slice(0, 3500) });
      }

      case 'maintenance': {
        const m = args.toLowerCase();
        if (!['on', 'off'].includes(m)) return reply(sock, jid, msg, { text: `Pilih: ${config.prefix}maintenance on atau off. Sekarang: ${getSettings().maintenance ? 'on' : 'off'}` });
        setMaintenance(m === 'on');
        return reply(sock, jid, msg, { text: m === 'on' ? 'Maintenance aktif. Hanya owner dan admin yang bisa memakai bot.' : 'Maintenance mati. Bot terbuka lagi untuk semua.' });
      }

      case 'cooldown': {
        if (!args) return reply(sock, jid, msg, { text: `Cooldown sekarang ${cooldownMs() / 1000} detik.\nUbah: ${config.prefix}cooldown <0-60> atau ${config.prefix}cooldown reset` });
        if (args.toLowerCase() === 'reset') {
          setCooldown(null);
          return reply(sock, jid, msg, { text: `Cooldown kembali ke default (${config.cooldownMs / 1000} detik).` });
        }
        const sec = Number(args);
        if (!Number.isInteger(sec) || sec < 0 || sec > 60) return reply(sock, jid, msg, { text: 'Isi angka 0 sampai 60 (detik).' });
        setCooldown(sec * 1000);
        return reply(sock, jid, msg, { text: `Cooldown diubah menjadi ${sec} detik.` });
      }

      case 'evalkunci': {
        const m = args.toLowerCase();
        if (!['on', 'off'].includes(m)) return reply(sock, jid, msg, { text: `Pilih: ${config.prefix}evalkunci on atau off. Sekarang: ${getSettings().evalLocked ? 'terkunci' : 'terbuka'}` });
        setEvalLocked(m === 'on');
        return reply(sock, jid, msg, { text: m === 'on' ? `${config.prefix}eval dikunci, tidak ada yang bisa menjalankannya.` : `${config.prefix}eval dibuka kembali.` });
      }

      case 'eval':
        if (!canUse(cmd, role)) return;
        if (getSettings().evalLocked) return reply(sock, jid, msg, { text: `Eval sedang dikunci. Buka dengan ${config.prefix}evalkunci off.` });
        return evalCommand(sock, jid, msg, args);

      default:
        return;
    }
  } catch (err) {
    log.error(`perintah ${cmd} gagal:`, err?.message);
    const text = ERR[err?.message] || 'Terjadi kesalahan saat memproses perintah.';
    await reply(sock, jid, msg, { text }).catch(() => {});
  } finally {
    // Hentikan indikator "sedang mengetik..." setiap kali perintah selesai, berhasil atau gagal
    await sock.sendPresenceUpdate('paused', jid).catch(() => {});
  }
}
