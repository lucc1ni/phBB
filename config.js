// Semua pengaturan bot dibaca dari .env (lihat .env.example). Tidak ada secret di kode.
// Variabel kosong dari environment panel dibuang dulu, supaya nilai di .env ikut terbaca
for (const k of Object.keys(process.env)) if (process.env[k] === '') delete process.env[k];
try { process.loadEnvFile('.env'); } catch {}

const env = process.env;
const digits = (v = '') => v.replace(/\D/g, '');
const list = (v = '') => v.split(',').map(digits).filter(Boolean);

export const config = {
  botName: env.BOT_NAME || 'p1sta-Bot',
  prefix: env.PREFIX || '!',
  owners: list(env.OWNER_NUMBERS),
  pairingNumber: digits(env.PAIRING_NUMBER || ''),
  sessionDir: env.SESSION_DIR || 'auth',
  port: Number(env.PORT || env.SERVER_PORT || 3000),
  stickerPack: env.STICKER_PACK || '@p1staworld',
  stickerAuthor: env.STICKER_AUTHOR || '@p1staworld',
  cooldownMs: Number(env.COOLDOWN_MS || 5000),
  dailyLimit: 20, // perintah per hari untuk pengguna biasa (owner tidak kena limit)
  maxInputMb: Number(env.MAX_INPUT_MB || 20),
  // Downloader: endpoint API yang kamu punya. Dipanggil GET ?url=...&type=audio|video
  // dan harus mengembalikan JSON {"url": "link file", "title": "..."}
  dlApi: env.DL_API_URL || '',
  dlApiKey: env.DL_API_KEY || '',
  dlMaxMb: Number(env.DL_MAX_MB || 64),
  weatherApiKey: env.WEATHER_API_KEY || '',
  groqApiKey: env.GROQ_API_KEY || '',
  aiModel: env.GROQ_MODEL || 'openai/gpt-oss-120b',
  // Batas panel untuk !panel dan peringatan RAM (sesuai paket: Mini 1 core, 1024 MB RAM, 3072 MB storage)
  ramLimitMb: Number(env.RAM_LIMIT_MB || 1024),
  diskLimitMb: Number(env.DISK_LIMIT_MB || 3072),
  cpuLimit: Number(env.CPU_LIMIT || 1),
  ramAlertPct: Number(env.RAM_ALERT_PCT || 85),
  backupHour: Number(env.BACKUP_HOUR || 3), // jam WIB backup data harian
};
