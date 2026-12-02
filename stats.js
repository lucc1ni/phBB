import os from 'node:os';
import { promises as fs } from 'node:fs';
import path from 'node:path';

// Batas penyimpanan paket Mini (1536 MB), tidak terbaca dari container
const STORAGE_LIMIT_MB = Number(process.env.STORAGE_LIMIT_MB || 1536);
const MB = 1024 * 1024;
const CG = '/sys/fs/cgroup';
const BOT_START = Date.now() - process.uptime() * 1000;

async function readCg(name) {
  try {
    return (await fs.readFile(path.join(CG, name), 'utf8')).trim();
  } catch {
    return null;
  }
}

async function cpuUsageUsec() {
  const stat = await readCg('cpu.stat');
  const m = stat && stat.match(/usage_usec (\d+)/);
  return m ? Number(m[1]) : null;
}

// Ukuran semua file di folder panel (termasuk node_modules)
async function folderSize(dir) {
  let total = 0;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += await folderSize(p);
    else if (e.isFile()) total += (await fs.stat(p).catch(() => ({ size: 0 }))).size;
  }
  return total;
}

function formatDuration(sec) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const parts = [];
  if (d) parts.push(`${d} hari`);
  if (h) parts.push(`${h} jam`);
  if (m) parts.push(`${m} menit`);
  parts.push(`${s} detik`);
  return parts.join(' ');
}

const mb = (bytes) => `${(bytes / MB).toFixed(1)} MB`;
const pct = (part, whole) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : '-');

export async function buildStatsReport({ waConnected }) {
  // Sampel CPU 1 detik dari cgroup container
  const cpu1 = await cpuUsageUsec();
  const t1 = process.hrtime.bigint();
  const [, storageBytes] = await Promise.all([
    new Promise((r) => setTimeout(r, 1000)),
    folderSize(path.resolve('.')),
  ]);
  const cpu2 = await cpuUsageUsec();
  const elapsedUs = Number(process.hrtime.bigint() - t1) / 1000;

  // Batas CPU dari cpu.max ("quota period"), 100000 100000 = 1 core
  const cpuMax = (await readCg('cpu.max')) || '';
  const [quota, period] = cpuMax.split(' ');
  const cores = quota && quota !== 'max' && Number(period) ? Number(quota) / Number(period) : os.cpus().length;
  const cpuPct = cpu1 !== null && cpu2 !== null && elapsedUs > 0
    ? ((cpu2 - cpu1) / (elapsedUs * cores)) * 100
    : null;

  // RAM container: memory.current dikurangi cache file tidak aktif
  const memCurrent = Number((await readCg('memory.current')) || 0);
  const memStat = (await readCg('memory.stat')) || '';
  const inactive = Number((memStat.match(/inactive_file (\d+)/) || [])[1] || 0);
  const memUsed = Math.max(memCurrent - inactive, 0);
  const memMaxRaw = await readCg('memory.max');
  const memLimit = memMaxRaw && memMaxRaw !== 'max' ? Number(memMaxRaw) : 0;

  const botRss = process.memoryUsage().rss;
  const storageLimit = STORAGE_LIMIT_MB * MB;
  const now = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });

  return [
    '📊 *Status Panel bot-p1sta*',
    '',
    `🟢 Server: ONLINE`,
    `📱 WhatsApp: ${waConnected ? '*Tersambung*' : '*Belum tersambung*'}`,
    `⏱ Bot berjalan: ${formatDuration(process.uptime())}`,
    `🕒 Sejak: ${new Date(BOT_START).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`,
    '',
    `🧠 RAM: ${mb(memUsed)} / ${memLimit ? mb(memLimit) : '-'} (${pct(memUsed, memLimit)})`,
    `   └ Proses bot: ${mb(botRss)}`,
    `⚙️ CPU: ${cpuPct === null ? '-' : cpuPct.toFixed(1) + '%'} dari ${cores} core`,
    `💾 Penyimpanan: ${mb(storageBytes)} / ${STORAGE_LIMIT_MB} MB (${pct(storageBytes, storageLimit)})`,
    '',
    `Dicek: ${now} WIB`,
  ].join('\n');
}
