import { inspect } from 'node:util';
import { config } from './config.js';
import { log, uptime, checkCooldown } from './lib/utils.js';
import { findMedia, downloadMedia, textOf, quotedTextOf } from './lib/media.js';
import { imageToSticker, videoToSticker } from './lib/sticker.js';
import { makeBrat, hasEmoji } from './lib/brat.js';
import { makeAttp } from './lib/fancy.js';
import { createMailbox, currentAddress, listInbox, readMessage } from './lib/tempmail.js';
import { toVoiceNote } from './lib/audio.js';
import { makeMeme } from './lib/meme.js';
import { HOSTS, extractUrl, hostAllowed, download, searchAudio } from './lib/downloader.js';
import { isOwner as ownerInRegistry, isRegistered, registerUser, parseRegister, normalizePhone, listUsers, removeUser } from './registry.js';
import { statfs } from 'node:fs/promises';
import os from 'node:os';
import { getSettings, setMode, banUser, unbanUser, isBanned } from './lib/settings.js';
import { getWeather } from './lib/weather.js';
import { getWiki, shortenUrl } from './lib/info.js';
import { takeDaily, recordCmd, statsToday } from './lib/limit.js';
import { bjStart, bjHit, bjStand, bjDouble } from './lib/blackjack.js';
import { saldoText, klaim, tukar, dailyMax } from './lib/economy.js';
import { gempa, sholat, kurs, arti, quote, kucing, anjing, iss, libur } from './lib/freeapi.js';
import { fakta, trivia, jawab, terjemah, quran, meme, resep, lirik, btc, qrUrl, tebak } from './lib/funapi.js';

// Perintah blackjack dan koin tidak kena limit harian, hanya cooldown
const NO_DAILY_LIMIT = ['bj', 'hit', 'stand', 'double', 'saldo', 'klaim', 'tukar'];
import { askAi } from './lib/ai.js';

const num = (id = '') => id.split('@')[0].split(':')[0];
const isOwner = (id) => ownerInRegistry(id) || config.owners.includes(num(id));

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

// Pengirim bisa berupa LID (@lid), bukan nomor HP. Diubah ke nomor HP lewat mapping Baileys.
async function phoneOf(sock, id) {
  if (id.endsWith('@lid')) {
    const pn = await sock.signalRepository?.lidMapping?.getPNForLID(id).catch(() => null);
    if (pn) return num(pn);
  }
  return num(id);
}

const MENU = `╭━━━━━━━━━━━━━━━━━━━━╮
   ✨ *${config.botName}* ✨
╰━━━━━━━━━━━━━━━━━━━━╯
   Prefix: *${config.prefix}*  •  Ketik perintah di bawah

┌─ 🌐 *UMUM*
│ ◦ ${config.prefix}menu  _daftar perintah_
│ ◦ ${config.prefix}ping  _cek kecepatan respon_
│ ◦ ${config.prefix}info  _info bot dan server_
│ ◦ ${config.prefix}cuaca <kota>  _info cuaca_
│ ◦ ${config.prefix}wiki <topik>  _ringkasan Wikipedia_
│ ◦ ${config.prefix}short <url>  _pemendek link_
│ ◦ ${config.prefix}tempmail  _email sementara_
│ ◦ ${config.prefix}daftar Nama | 08xxx  _registrasi_
│ ◦ @bot <pertanyaan>  _tanya AI_
└──────────────

┌─ 🃏 *BLACKJACK*
│ ◦ ${config.prefix}bj <jumlah>  _main, taruhan 10-5.000_
│ ◦ ${config.prefix}hit  _ambil kartu_
│ ◦ ${config.prefix}stand  _berhenti_
│ ◦ ${config.prefix}double  _gandakan taruhan_
│ ◦ ${config.prefix}saldo  _cek koin_
│ ◦ ${config.prefix}klaim  _500 koin tiap hari_
│ ◦ ${config.prefix}tukar  _koin jadi tambahan perintah_
└──────────────

┌─ 🌍 *INFO & HIBURAN*
│ ◦ ${config.prefix}gempa  _gempa terkini BMKG_
│ ◦ ${config.prefix}sholat <kota>  _jadwal sholat_
│ ◦ ${config.prefix}kurs <jumlah> <dari> <ke>  _kurs mata uang_
│ ◦ ${config.prefix}arti <kata>  _arti (Inggris)_
│ ◦ ${config.prefix}quote  _kutipan acak_
│ ◦ ${config.prefix}kucing / ${config.prefix}anjing  _gambar acak_
│ ◦ ${config.prefix}iss  _posisi ISS_
│ ◦ ${config.prefix}libur [tahun]  _libur nasional_
│ ◦ ${config.prefix}fakta  _fakta unik (Inggris)_
│ ◦ ${config.prefix}trivia  _kuis pilihan ganda_
│ ◦ ${config.prefix}jawab <A/B/C/D>  _jawab trivia_
│ ◦ ${config.prefix}terjemah <kode> <teks>  _terjemah_
│ ◦ ${config.prefix}quran <surat> [ayat]  _ayat Al-Quran_
│ ◦ ${config.prefix}meme  _meme acak_
│ ◦ ${config.prefix}resep  _resep acak (Inggris)_
│ ◦ ${config.prefix}lirik <artis> | <judul>  _lirik lagu_
│ ◦ ${config.prefix}btc  _harga Bitcoin_
│ ◦ ${config.prefix}qr <teks>  _buat QR code_
│ ◦ ${config.prefix}tebak <nama>  _tebak umur & gender_
└──────────────

┌─ 🎨 *STIKER*
│ ◦ ${config.prefix}s / ${config.prefix}sticker  _foto/video_
│ ◦ ${config.prefix}brat <teks>  _gaya brat_
│ ◦ ${config.prefix}attp <teks>  _teks animasi_
│ ◦ ${config.prefix}smeme atas|bawah  _meme_
└──────────────

┌─ 🎧 *AUDIO*
│ ◦ ${config.prefix}vn  _jadi voice note_
│ ◦ ${config.prefix}musik <judul>  _cari & kirim audio_
└──────────────

┌─ 📥 *DOWNLOADER*
│ ◦ ${config.prefix}ytmp3 <link>  _audio YouTube_
│ ◦ ${config.prefix}ytmp4 <link>  _video YouTube_
│ ◦ ${config.prefix}igdl <link>  _Instagram_
│ ◦ ${config.prefix}ttdl <link>  _TikTok_
│ ◦ ${config.prefix}dl <link>  _otomatis_
└──────────────

_💡 Kirim atau reply media untuk perintah stiker, meme, vn._
_🖋️ ${config.stickerAuthor}_`;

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
    const wait = checkCooldown(who, config.cooldownMs);
    if (wait) return reply(sock, jid, msg, { text: `Tunggu ${wait} detik sebelum bertanya lagi.` });
    if (!takeDaily(who, dailyMax(who))) {
      return reply(sock, jid, msg, { text: `Limit harian kamu (${dailyMax(who)} perintah) sudah habis. Coba lagi besok.` });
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
  if (!isCmd && !isBotTagged(sock, msg)) return;

  const parts = isCmd ? body.slice(config.prefix.length).split(/\s+/) : [];
  const cmd = (parts[0] || '').toLowerCase();
  const args = parts.slice(1).join(' ').trim();
  const who = await phoneOf(sock, sender);
  const owner = isOwner(who);
  if (!owner && isBanned(who)) return;
  if (!owner && getSettings().mode === 'self') return;
  log.info(`${num(sender)} -> ${isCmd ? cmd : 'ai (tag)'}`);

  try {
    // Registrasi: nama dan nomor HP. Owner tidak perlu daftar.
    if (cmd === 'daftar') {
      if (owner) return reply(sock, jid, msg, { text: 'Nomor owner tidak perlu didaftarkan.' });
      if (isRegistered(who)) return reply(sock, jid, msg, { text: 'Kamu sudah terdaftar.' });
      const data = parseRegister(args);
      if (!data) return reply(sock, jid, msg, { text: `Format salah. Contoh:\n${config.prefix}daftar Budi Santoso | 081234567890` });
      registerUser(who, data);
      return reply(sock, jid, msg, { text: `Pendaftaran berhasil, ${data.name}. Ketik ${config.prefix}menu untuk mulai.` });
    }
    // Tag bot dari pengguna yang belum daftar diabaikan diam-diam (agar grup tidak penuh pesan)
    if (!isCmd) {
      if (!owner && !isRegistered(who)) return;
      await showTyping(sock, jid, 1200, 2500);
      return aiAnswer(sock, jid, msg, who, owner, body);
    }
    if (!owner && !isRegistered(who)) {
      return reply(sock, jid, msg, { text: `Kamu belum terdaftar. Daftar dulu dengan:\n${config.prefix}daftar Nama | 081234567890` });
    }

    // Cooldown 5 detik untuk perintah apa pun, lalu batas harian. Owner tidak kena keduanya.
    if (!owner) {
      const wait = checkCooldown(who, config.cooldownMs);
      if (wait) return reply(sock, jid, msg, { text: `Tunggu ${wait} detik sebelum perintah berikutnya.` });
      if (!NO_DAILY_LIMIT.includes(cmd) && !takeDaily(who, dailyMax(who))) {
        return reply(sock, jid, msg, { text: `Limit harian kamu (${dailyMax(who)} perintah) sudah habis. Coba lagi besok.` });
      }
    }

    recordCmd(cmd, who);
    await showTyping(sock, jid);
    switch (cmd) {
      case 'menu':
      case 'help':
        return reply(sock, jid, msg, { text: MENU });

      case 'ping': {
        const t = Date.now();
        await reply(sock, jid, msg, { text: 'pong' });
        return reply(sock, jid, msg, { text: `🏓 Latency: ${Date.now() - t} ms` });
      }

      case 'info':
        return reply(sock, jid, msg, { text:
          `*${config.botName}*\nUptime: ${uptime()}\nNode: ${process.version}\nPlatform: ${process.platform} ${process.arch}\nRAM: ${Math.round(process.memoryUsage().rss / 1048576)} MB` });

      case 's':
      case 'sticker': {
        const buf = await inputMedia(sock, msg, ['imageMessage', 'videoMessage', 'stickerMessage']);
        const found = findMedia(msg, ['imageMessage', 'videoMessage', 'stickerMessage']);
        const sticker = found.type === 'imageMessage' ? await imageToSticker(buf) : await videoToSticker(buf);
        return sock.sendMessage(jid, { sticker }, { quoted: msg });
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
        if (!owner) return;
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

      case 'bj':
        return reply(sock, jid, msg, { text: bjStart(who, args) });

      case 'hit':
        return reply(sock, jid, msg, { text: bjHit(who) });

      case 'stand':
        return reply(sock, jid, msg, { text: bjStand(who) });

      case 'double':
        return reply(sock, jid, msg, { text: bjDouble(who) });

      case 'saldo':
        return reply(sock, jid, msg, { text: saldoText(who) });

      case 'klaim':
        return reply(sock, jid, msg, { text: klaim(who) });

      case 'tukar':
        return reply(sock, jid, msg, { text: tukar(who, args) });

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

      case 'status': {
        if (!owner) return;
        const disk = await statfs(process.cwd()).catch(() => null);
        const diskTxt = disk ? `${Math.round((disk.blocks - disk.bfree) * disk.bsize / 1048576)} / ${Math.round(disk.blocks * disk.bsize / 1048576)} MB` : '-';
        const s = getSettings();
        return reply(sock, jid, msg, { text:
          `*Status ${config.botName}*\nUptime: ${uptime()}\nMode: ${s.mode}\nRAM bot: ${Math.round(process.memoryUsage().rss / 1048576)} MB\nRAM sistem: ${Math.round((os.totalmem() - os.freemem()) / 1048576)} / ${Math.round(os.totalmem() / 1048576)} MB\nBeban CPU (1 mnt): ${os.loadavg()[0].toFixed(2)}\nDisk: ${diskTxt}\nPengguna terdaftar: ${listUsers().length}\nDiblokir: ${s.banned.length}` });
      }

      case 'statistik': {
        if (!owner) return;
        const s = statsToday();
        const top = s.top.length ? s.top.map(([c, n], i) => `${i + 1}. ${config.prefix}${c} (${n})`).join('\n') : '-';
        return reply(sock, jid, msg, { text: `*Statistik ${s.day}*\nPerintah hari ini: ${s.total}\nPengguna aktif: ${s.users}\nTop 5 perintah:\n${top}\n_Dihitung sejak bot terakhir restart._` });
      }

      case 'broadcast': {
        if (!owner) return;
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

      case 'ban':
      case 'unban': {
        if (!owner) return;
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

      case 'mode': {
        if (!owner) return;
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

      case 'eval':
        if (!owner) return;
        return evalCommand(sock, jid, msg, args);

      default:
        return;
    }
  } catch (err) {
    log.error(`perintah ${cmd} gagal:`, err?.message);
    const text = ERR[err?.message] || 'Terjadi kesalahan saat memproses perintah.';
    await reply(sock, jid, msg, { text }).catch(() => {});
  }
}
