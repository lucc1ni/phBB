import http from 'node:http';
import { existsSync, createReadStream } from 'node:fs';

// Muat .env (AI_API_KEY, PAIRING_NUMBER, dll), tanpa paket dotenv
try { process.loadEnvFile('.env'); } catch {}
import { makeBratSticker } from './brat.js';
import { makeStickerFromImage } from './stc.js';
import { sendSoundSticker } from './sound.js';
import { makeVBratSticker } from './vbrat.js';
import { buildStatsReport } from './stats.js';
import { enhanceImage, cleanupHdFiles } from './hd.js';
import { isOwner, isRegistered, registerUser, parseRegister } from './registry.js';

const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestWaWebVersion,
  downloadVideoForSoundSticker,
} = await import('@xbibzlibrary/whatsbibz');
const { default: pino } = await import('pino');
const { default: QRCode } = await import('qrcode');

const log = pino({ level: 'info' });
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const PAIRING_NUMBER = (process.env.PAIRING_NUMBER || '').replace(/\D/g, '');
let waOpen = false; // status koneksi WhatsApp untuk !stats

process.on('unhandledRejection', (e) => log.error({ err: e?.message }, 'unhandledRejection'));

// Halaman kecil di port panel: /health dan /qr (QR disimpan saat ada QR)
http
  .createServer((req, res) => {
    const noCache = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };
    if (req.url?.startsWith('/qr.png')) {
      if (!existsSync('qr.png')) {
        res.writeHead(404, noCache);
        return res.end('QR belum ada, tunggu sebentar');
      }
      res.writeHead(200, { 'Content-Type': 'image/png', ...noCache });
      return createReadStream('qr.png').pipe(res);
    }
    if (req.url?.startsWith('/qr')) {
      // Halaman yang refresh sendiri, karena QR WhatsApp kedaluwarsa dalam ~20 detik
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...noCache });
      return res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>QR Login WA</title></head><body style="font-family:sans-serif;text-align:center;padding:20px">
<h3>Scan QR di WhatsApp &gt; Perangkat tertaut</h3>
<img id="q" src="/qr.png?t=${Date.now()}" width="300" height="300" alt="QR">
<p>Halaman ini refresh otomatis tiap 5 detik. Kalau QR tidak tampil, tunggu sebentar.</p>
<script>setInterval(()=>{document.getElementById('q').src='/qr.png?t='+Date.now()},5000)</script>
</body></html>`);
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('WA bot aktif');
  })
  .listen(PORT, '0.0.0.0', () => log.info(`HTTP aktif di 0.0.0.0:${PORT}`));

const ERR_TEXT = {
  VIDEO_NOT_FOUND: 'Kirim atau balas sebuah video (MP4/MOV) bersama perintah !sticker.',
  NO_AUDIO: 'Video harus punya audio.',
  SILENT_AUDIO: 'Audio video terlalu senyap.',
  VIEW_ONCE_REJECTED: 'Video sekali lihat tidak didukung.',
  VIDEO_TOO_LARGE: 'Video terlalu besar (maks 20 MB).',
  UNSUPPORTED_VIDEO: 'Hanya video MP4/MOV yang didukung.',
};

const baseId = (jid = '') => jid.split('@')[0].split(':')[0];

// Pesan dari diri sendiri hanya diproses di self-chat
function isSelfChat(sock, msg) {
  const base = baseId(msg.key.remoteJid);
  const me = baseId(sock.user?.id);
  const meLid = baseId(sock.user?.lid);
  return !!msg.key.fromMe && (base === me || (!!meLid && base === meLid));
}

// Id tombol yang ditekan (quick_reply), dibaca sebagai teks perintah
function buttonId(m) {
  if (m.buttonsResponseMessage?.selectedButtonId) return m.buttonsResponseMessage.selectedButtonId;
  try {
    return JSON.parse(m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson || '{}').id || '';
  } catch {
    return '';
  }
}

function getText(msg) {
  const m = msg.message || {};
  return (m.conversation || m.extendedTextMessage?.text || m.videoMessage?.caption || m.imageMessage?.caption || buttonId(m) || '').trim();
}

async function handleMessage(sock, msg) {
  if (!msg.message) return;
  const jid = msg.key.remoteJid;
  if (!jid || jid === 'status@broadcast') return;
  if (msg.key.fromMe && !isSelfChat(sock, msg)) return;

  const text = getText(msg);
  const lower = text.toLowerCase();

  // Registrasi: hanya nama dan nomor HP. Owner tidak perlu daftar.
  const sender = msg.key.fromMe ? sock.user?.id : (msg.key.participant || jid);
  if (lower === '!daftar' || lower.startsWith('!daftar ')) {
    if (isOwner(sender)) {
      await sock.sendMessage(jid, { text: 'Nomor owner tidak perlu didaftarkan.' }, { quoted: msg });
      return;
    }
    if (isRegistered(sender)) {
      await sock.sendMessage(jid, { text: 'Kamu sudah terdaftar.' }, { quoted: msg });
      return;
    }
    const data = parseRegister(text.slice(7));
    if (!data) {
      await sock.sendMessage(jid, { text: 'Format salah. Contoh:\n!daftar Budi Santoso | 081234567890' }, { quoted: msg });
      return;
    }
    registerUser(sender, data);
    await sock.sendMessage(jid, { text: `Pendaftaran berhasil, ${data.name}. Sekarang kamu bisa memakai perintah bot. Ketik !ping untuk tes.` }, { quoted: msg });
    return;
  }

  // Perintah hanya untuk owner dan pengguna yang sudah terdaftar
  if (lower.startsWith('!') && !isOwner(sender) && !isRegistered(sender)) {
    await sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Daftar dulu dengan:\n!daftar Nama | 081234567890' }, { quoted: msg });
    return;
  }

  if (lower === '!ping') {
    await sock.sendMessage(jid, { text: 'pong' }, { quoted: msg });
    return;
  }

  if (lower === '!stats') {
    try {
      const report = await buildStatsReport({ waConnected: waOpen });
      await sock.sendMessage(jid, {
        text: report,
        footer: '@p1staworld',
        interactiveButtons: [{ name: 'quick_reply', buttonParamsJson: { display_text: '🔄 Perbarui', id: '!stats' } }],
      }, { quoted: msg });
    } catch (err) {
      log.error({ err: err?.message }, 'gagal membuat stats');
      await sock.sendMessage(jid, { text: 'Gagal mengambil status panel.' }, { quoted: msg });
    }
    return;
  }

  if (lower === '!hd') {
    await sock.sendMessage(jid, { text: 'Sedang meningkatkan kualitas foto...' }, { quoted: msg });
    try {
      const out = await enhanceImage(msg);
      await sock.sendMessage(jid, {
        document: out.buffer,
        mimetype: 'image/jpeg',
        fileName: out.fileName,
        caption: `✨ HD: ${out.width}x${out.height} px (asal ${out.srcWidth}x${out.srcHeight} px)\nFile dikirim sebagai dokumen agar resolusi tidak diperkecil WhatsApp. File di panel dihapus otomatis setelah 24 jam.`,
      }, { quoted: msg });
    } catch (err) {
      log.error({ err: err?.message }, 'gagal membuat hd');
      const text = err?.message === 'NO_IMAGE'
        ? 'Kirim foto dengan caption !hd, atau balas sebuah foto dengan !hd.'
        : err?.message === 'TOO_LARGE'
          ? 'Foto terlalu besar (maks 10 MB).'
          : 'Gagal meningkatkan kualitas foto.';
      await sock.sendMessage(jid, { text }, { quoted: msg });
    }
    return;
  }

  if (lower === '!stc') {
    try {
      const webp = await makeStickerFromImage(msg);
      await sock.sendMessage(jid, { sticker: webp }, { quoted: msg });
    } catch (err) {
      log.error({ err: err?.message }, 'gagal membuat stc');
      const text = err?.message === 'NO_IMAGE'
        ? 'Kirim foto dengan caption !stc, atau balas sebuah foto dengan !stc.'
        : 'Gagal membuat sticker dari foto.';
      await sock.sendMessage(jid, { text }, { quoted: msg });
    }
    return;
  }

  if (lower === '!brat' || lower.startsWith('!brat ')) {
    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedText = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
    const arg = (text.slice(6).trim() || quotedText.trim()).slice(0, 200);
    if (!arg) {
      await sock.sendMessage(jid, { text: 'Tulis teksnya, contoh: !brat halo dunia' }, { quoted: msg });
      return;
    }
    try {
      const webp = await makeBratSticker(arg);
      await sock.sendMessage(jid, { sticker: webp }, { quoted: msg });
    } catch (err) {
      log.error({ err: err?.message }, 'gagal membuat brat');
      await sock.sendMessage(jid, { text: 'Gagal membuat sticker brat.' }, { quoted: msg });
    }
    return;
  }

  if (lower === '!vbrat' || lower.startsWith('!vbrat ')) {
    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedText = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
    const arg = (text.slice(6).trim() || quotedText.trim()).slice(0, 200);
    if (!arg) {
      await sock.sendMessage(jid, { text: 'Tulis teksnya, contoh: !vbrat halo dunia' }, { quoted: msg });
      return;
    }
    try {
      const webp = await makeVBratSticker(arg);
      await sock.sendMessage(jid, { sticker: webp }, { quoted: msg });
    } catch (err) {
      log.error({ err: err?.message }, 'gagal membuat vbrat');
      await sock.sendMessage(jid, { text: 'Gagal membuat sticker vbrat.' }, { quoted: msg });
    }
    return;
  }

  if (lower === '!mqr' || lower.startsWith('!mqr ')) {
    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedText = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
    const arg = (text.slice(4).trim() || quotedText.trim()).slice(0, 1000);
    if (!arg) {
      await sock.sendMessage(jid, { text: 'Tulis teksnya, contoh: !mqr https://p1sta.world' }, { quoted: msg });
      return;
    }
    try {
      const png = await QRCode.toBuffer(arg, { width: 500, margin: 2, type: 'png', errorCorrectionLevel: 'M' });
      await sock.sendMessage(jid, { image: png, mimetype: 'image/png' }, { quoted: msg });
    } catch (err) {
      log.error({ err: err?.message }, 'gagal membuat QR');
      await sock.sendMessage(jid, { text: 'Gagal membuat QR.' }, { quoted: msg });
    }
    return;
  }

  if (lower === '!sticker' || lower.startsWith('!sticker ')) {
    await sock.sendMessage(jid, { text: 'Sedang membuat sticker...' }, { quoted: msg });
    try {
      const video = await downloadVideoForSoundSticker(msg, { mediaHost: sock.getMediaHost?.() });
      await sendSoundSticker(sock, jid, video, msg);
    } catch (err) {
      log.error({ code: err?.code, err: err?.message }, 'gagal membuat sound sticker');
      const reason = ERR_TEXT[err?.code] || err?.message || 'error tidak diketahui';
      await sock.sendMessage(jid, { text: `Gagal membuat sticker: ${reason}` }, { quoted: msg });
    }
  }
}

let pairingRequested = false;
let reconnecting = false;

async function startSocket() {
  const { state, saveCreds } = await useMultiFileAuthState('auth');

  let version;
  try {
    ({ version } = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10000) }));
    log.info({ version }, 'versi WA Web');
  } catch {
    log.warn('gagal ambil versi WA Web, pakai versi bawaan library');
  }

  const sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: state,
    autoFollowChannel: false,
    logger: pino({ level: 'silent' }),
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
  });

  sock.ev.on('creds.update', saveCreds);

  if (!state.creds.registered && !pairingRequested) {
    pairingRequested = true;
    if (!PAIRING_NUMBER) {
      log.warn('PAIRING_NUMBER belum diisi. Isi nomor format 62... lalu restart.');
    } else {
      setTimeout(async () => {
        try {
          const code = await sock.requestPairingCode(PAIRING_NUMBER);
          log.info(`KODE PAIRING: ${code} (masukkan di WhatsApp > Perangkat tertaut > Tautkan dengan nomor telepon)`);
        } catch (e) {
          log.error({ err: e?.message }, 'gagal minta kode pairing');
        }
      }, 3000);
    }
  }

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      await QRCode.toFile('qr.png', qr, { scale: 8 });
      log.info('QR disimpan sebagai qr.png, buka /qr di port panel');
    }
    if (connection === 'open') {
      waOpen = true;
      log.info('Bot tersambung ke WhatsApp');
    }
    if (connection === 'close') {
      waOpen = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        log.error('Perangkat dikeluarkan dari WhatsApp (loggedOut). Sesi auth perlu pairing ulang.');
        return;
      }
      if (reconnecting) return;
      reconnecting = true;
      log.warn({ code }, 'Koneksi putus, mencoba lagi...');
      setTimeout(() => {
        reconnecting = false;
        startSocket().catch((e) => log.error({ err: e?.message }, 'gagal start ulang'));
      }, 3000);
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      handleMessage(sock, msg).catch((e) => log.error({ err: e?.message }, 'handler error'));
    }
  });
}

// Bersihkan file !hd yang lebih tua dari 24 jam, saat start dan tiap jam
cleanupHdFiles().catch((e) => log.error({ err: e?.message }, 'gagal bersihkan hd-temp'));
setInterval(() => cleanupHdFiles().catch((e) => log.error({ err: e?.message }, 'gagal bersihkan hd-temp')), 60 * 60 * 1000);

startSocket().catch((e) => log.error({ err: e?.message }, 'gagal start'));
