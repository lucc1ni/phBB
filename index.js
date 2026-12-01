import http from 'node:http';
import { existsSync, createReadStream } from 'node:fs';
import { makeBratSticker } from './brat.js';
import { makeStickerFromImage } from './stc.js';

const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestWaWebVersion,
  downloadVideoForSoundSticker,
  sendVideoAsSoundSticker,
} = await import('@xbibzlibrary/whatsbibz');
const { default: pino } = await import('pino');
const { default: QRCode } = await import('qrcode');

const log = pino({ level: 'info' });
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const PAIRING_NUMBER = (process.env.PAIRING_NUMBER || '').replace(/\D/g, '');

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

function getText(msg) {
  const m = msg.message || {};
  return (m.conversation || m.extendedTextMessage?.text || m.videoMessage?.caption || m.imageMessage?.caption || '').trim();
}

async function handleMessage(sock, msg) {
  if (!msg.message) return;
  const jid = msg.key.remoteJid;
  if (!jid || jid === 'status@broadcast') return;
  if (msg.key.fromMe && !isSelfChat(sock, msg)) return;

  const text = getText(msg);
  const lower = text.toLowerCase();

  if (lower === '!ping') {
    await sock.sendMessage(jid, { text: 'pong' }, { quoted: msg });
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

  if (lower === '.brat' || lower.startsWith('.brat ')) {
    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedText = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
    const arg = (text.slice(5).trim() || quotedText.trim()).slice(0, 200);
    if (!arg) {
      await sock.sendMessage(jid, { text: 'Tulis teksnya, contoh: .brat halo dunia' }, { quoted: msg });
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

  if (lower === '!sticker' || lower.startsWith('!sticker ')) {
    await sock.sendMessage(jid, { text: 'Sedang membuat sticker...' }, { quoted: msg });
    try {
      const video = await downloadVideoForSoundSticker(msg, { mediaHost: sock.getMediaHost?.() });
      await sendVideoAsSoundSticker(sock, jid, video, { quoted: msg, startSeconds: 0 });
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
    if (connection === 'open') log.info('Bot tersambung ke WhatsApp');
    if (connection === 'close') {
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

startSocket().catch((e) => log.error({ err: e?.message }, 'gagal start'));
