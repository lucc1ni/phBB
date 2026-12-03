const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore
} = require("@whiskeysockets/baileys");
const { Boom } = require("@hapi/boom");
const pino = require("pino");
const readline = require("readline");
const config = require("./config");

const logger = pino({ level: "silent" });

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("./session");
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    logger,
    printQRInTerminal: !config.usePairingCode,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    browser: ["Ubuntu", "Chrome", "20.0.04"],
  });

  // Fitur Pairing Code untuk memudahkan login di Console Kiospanel
  if (config.usePairingCode && !sock.authState.creds.registered) {
    const phoneNumber = config.phoneNumber.replace(/[^0-9]/g, "");
    if (!phoneNumber || phoneNumber === "6281234567890") {
      console.log("[PERINGATAN] Harap isi nomor bot di file config.js terlebih dahulu!");
    } else {
      setTimeout(async () => {
        try {
          let code = await sock.requestPairingCode(phoneNumber);
          code = code?.match(/.{1,4}/g)?.join("-") || code;
          console.log(`\n========================================`);
          console.log(`KODE PAIRING WA KAMU : ${code}`);
          console.log(`Masukkan kode ini di WA > Perangkat Tertaut`);
          console.log(`========================================\n`);
        } catch (err) {
          console.error("Gagal meminta pairing code:", err);
        }
      }, 3000);
    }
  }

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === "close") {
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      console.log(`Koneksi terputus (Kode: ${statusCode}). Menyambung ulang: ${shouldReconnect}`);
      if (shouldReconnect) {
        startBot();
      } else {
        console.log("Sesi logout. Hapus folder 'session' lalu jalankan ulang untuk login kembali.");
      }
    } else if (connection === "open") {
      console.log(`\n[BERHASIL] ${config.botName} sudah online dan terhubung ke WhatsApp!\n`);
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const from = msg.key.remoteJid;
    const isGroup = from.endsWith("@g.us");
    const sender = isGroup ? msg.key.participant : from;

    const body =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      msg.message.imageMessage?.caption ||
      msg.message.videoMessage?.caption ||
      "";

    if (!body.startsWith(config.prefix)) return;

    const args = body.slice(config.prefix.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();
    const text = args.join(" ");

    console.log(`[CMD] ${command} dari ${sender}`);

    switch (command) {
      case "menu":
      case "help": {
        const menuText =
          `*${config.botName}*\n` +
          `Halo! Berikut daftar perintah dasar yang tersedia:\n\n` +
          `• *${config.prefix}menu* - Menampilkan daftar perintah\n` +
          `• *${config.prefix}ping* - Cek status & kecepatan respon bot\n` +
          `• *${config.prefix}info* - Informasi bot & server\n` +
          `• *${config.prefix}echo [teks]* - Mengulang pesan teks kamu\n\n` +
          `_Script siap dikembangkan di Kiospanel._`;
        await sock.sendMessage(from, { text: menuText }, { quoted: msg });
        break;
      }

      case "ping": {
        const start = Date.now();
        await sock.sendMessage(from, { text: "Pinging..." }, { quoted: msg });
        const latency = Date.now() - start;
        await sock.sendMessage(from, { text: `Pong! Kecepatan respon: *${latency} ms*` });
        break;
      }

      case "info": {
        const uptime = process.uptime();
        const hours = Math.floor(uptime / 3600);
        const minutes = Math.floor((uptime % 3600) / 60);
        const seconds = Math.floor(uptime % 60);
        const infoText =
          `*INFO BOT*\n` +
          `• Nama: ${config.botName}\n` +
          `• Prefix: ${config.prefix}\n` +
          `• Uptime: ${hours}j ${minutes}m ${seconds}d\n` +
          `• Node.js: ${process.version}`;
        await sock.sendMessage(from, { text: infoText }, { quoted: msg });
        break;
      }

      case "echo": {
        if (!text) {
          await sock.sendMessage(from, { text: `Contoh penggunaan: *${config.prefix}echo Halo dunia*` }, { quoted: msg });
          break;
        }
        await sock.sendMessage(from, { text }, { quoted: msg });
        break;
      }

      default:
        break;
    }
  });
}

startBot();
