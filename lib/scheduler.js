// Penjadwal latar: pengingat (tiap 15 detik), cek RAM (tiap 60 detik), backup data harian (jam WIB di config.backupHour).
import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { config } from '../config.js';
import { log } from './utils.js';
import { ramUsageMb, isWaOnline } from './monitor.js';
import { dueReminders } from './reminder.js';

const BACKUP_DIR = 'backup';
const BACKUP_FILES = ['users.json', 'settings.json', 'reminders.json', 'audit.log', 'coin.json'];
const KEEP_DAYS = 7;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TICK_MS = 15000;
let lastRamAlert = 0;
let lastBackupDay = '';
let started = false;

const jakarta = () => new Date(Date.now() + 7 * 3600e3); // WIB = UTC+7, tanpa DST
const dayKey = () => jakarta().toISOString().slice(0, 10);

export async function notifyOwners(sock, text) {
  if (!sock) return;
  for (const n of config.owners) await sock.sendMessage(`${n}@s.whatsapp.net`, { text }).catch(() => {});
}

// Salin data penting ke backup/YYYY-MM-DD/ dan simpan 7 hari terakhir. auth/ (sesi WhatsApp) tidak ikut.
export async function backupData() {
  const dir = `${BACKUP_DIR}/${dayKey()}`;
  await mkdir(dir, { recursive: true });
  let copied = 0;
  for (const f of BACKUP_FILES) {
    if (!existsSync(f)) continue;
    await copyFile(f, `${dir}/${f}`);
    copied++;
  }
  const old = (await readdir(BACKUP_DIR).catch(() => []))
    .filter((n) => DAY_RE.test(n)).sort().slice(0, -KEEP_DAYS);
  for (const d of old) await rm(`${BACKUP_DIR}/${d}`, { recursive: true, force: true });
  log.info(`backup data: ${copied} file ke ${dir}`);
  return { dir, copied };
}

async function tick(getSock, n) {
  const sock = getSock();
  const online = !!sock && isWaOnline();
  if (online) {
    for (const r of dueReminders()) {
      await sock.sendMessage(r.jid, { text: `⏰ Pengingat untuk @${r.who}: ${r.text}`, mentions: [`${r.who}@s.whatsapp.net`] })
        .catch((e) => log.error('pengingat:', e?.message));
    }
  }
  if (n % 4 === 0 && online) {
    const ram = await ramUsageMb();
    const pct = Math.round((ram / config.ramLimitMb) * 100);
    if (pct >= config.ramAlertPct && Date.now() - lastRamAlert > 30 * 60e3) {
      lastRamAlert = Date.now();
      await notifyOwners(sock, `⚠️ RAM tinggi: ${ram} / ${config.ramLimitMb} MB (${pct}%).\nKetik ${config.prefix}panel untuk detail.`);
    }
  }
  if (jakarta().getUTCHours() === config.backupHour && dayKey() !== lastBackupDay) {
    lastBackupDay = dayKey();
    await backupData().catch((e) => log.error('backup:', e?.message));
  }
}

// Dipanggil sekali saat WhatsApp pertama tersambung. getSock mengembalikan socket yang aktif saat ini.
export function startScheduler(getSock) {
  if (started) return;
  started = true;
  let n = 0;
  setInterval(() => {
    n++;
    tick(getSock, n).catch((e) => log.error('scheduler:', e?.message));
  }, TICK_MS);
  notifyOwners(getSock(), `✅ ${config.botName} aktif. Ketik ${config.prefix}panel untuk cek status server.`);
}
