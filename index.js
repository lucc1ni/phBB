// Entry point bot WhatsApp (Baileys). Jalankan: node index.js (MAIN_FILE)
try { process.loadEnvFile('.env'); } catch {}
import http from 'node:http';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import { config } from './config.js';
import { handle } from './handler.js';
import { log, uptime } from './lib/utils.js';
import { setWaOnline } from './lib/monitor.js';
import { startScheduler } from './lib/scheduler.js';

const silent = pino({ level: 'silent' });
let waOpen = false;
let reconnectTimer = null;
let latestQr = null;
let currentSock = null;

process.on('unhandledRejection', (e) => log.error('unhandledRejection:', e?.stack || e));
process.on('uncaughtException', (e) => log.error('uncaughtException:', e?.stack || e));

// Halaman status kecil di port panel
// /qr = halaman scan QR (refresh otomatis), /qr.png = gambar QR
http.createServer(async (req, res) => {
  const route = new URL(req.url, 'http://localhost').pathname;
  try {
    if (route === '/qr' || route === '/qr.png') {
      const html = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
      if (waOpen) {
        res.writeHead(200, html);
        return res.end('<p style="font-family:sans-serif">Sudah tersambung ke WhatsApp.</p>');
      }
      if (!latestQr) {
        res.writeHead(200, html);
        return res.end('<p style="font-family:sans-serif">QR belum tersedia, tunggu beberapa detik lalu refresh.</p>');
      }
      const png = await QRCode.toBuffer(latestQr, { width: 512, margin: 2 });
      if (route === '/qr.png') {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        return res.end(png);
      }
      res.writeHead(200, html);
      return res.end(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="5"><title>Login QR</title><body style="font-family:sans-serif;text-align:center"><h3>Scan QR di WhatsApp > Perangkat tertaut > Tautkan perangkat</h3><img src="/qr.png?t=${Date.now()}" width="512" height="512"><p>Halaman refresh otomatis tiap 5 detik.</p></body>`);
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`${config.botName} aktif\nWhatsApp: ${waOpen ? 'tersambung' : 'belum tersambung'}\nUptime: ${uptime()}`);
  } catch (e) {
    log.error('http:', e?.message);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('error');
  }
}).listen(config.port, '0.0.0.0', () => log.info(`HTTP aktif di 0.0.0.0:${config.port}`));

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(config.sessionDir);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  log.info('versi WA Web:', version ? version.join('.') : 'bawaan library');

  const sock = makeWASocket({
    version,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, silent) },
    logger: silent,
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
    autoFollowChannel: false,
    markOnlineOnConnect: false,
  });

  currentSock = sock;
  sock.ev.on('creds.update', saveCreds);

  // Login dengan kode pairing (isi PAIRING_NUMBER format 62..., lalu restart)
  if (!state.creds.registered) {
    if (!config.pairingNumber) {
      log.warn('Belum login. Buka /qr di port panel untuk scan QR.');
    } else {
      setTimeout(async () => {
        try {
          const code = await sock.requestPairingCode(config.pairingNumber);
          log.info(`KODE PAIRING: ${code} (WhatsApp > Perangkat tertaut > Tautkan dengan nomor telepon)`);
        } catch (e) {
          log.error('gagal minta kode pairing:', e?.message);
        }
      }, 3000);
    }
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      latestQr = qr;
      log.info('QR siap, buka /qr di port panel untuk scan');
    }
    if (connection === 'open') {
      waOpen = true;
      setWaOnline(true);
      startScheduler(() => currentSock);
      latestQr = null;
      log.info('Bot tersambung ke WhatsApp');
    }
    if (connection === 'close') {
      waOpen = false;
      setWaOnline(false);
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        log.error('Perangkat dikeluarkan dari WhatsApp. Hapus folder sesi lalu pairing ulang.');
        return;
      }
      if (reconnectTimer) return;
      log.warn('Koneksi putus, sambung ulang dalam 3 detik. Kode:', code);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        start().catch((e) => log.error('gagal sambung ulang:', e?.message));
      }, 3000);
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      handle(sock, msg).catch((e) => log.error('handler:', e?.stack || e));
    }
  });
}

start().catch((e) => log.error('gagal start:', e?.stack || e));
