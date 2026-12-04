// Pemantau panel: RAM, CPU, penyimpanan. Dibaca dari cgroup container, dengan cadangan dari sistem.
import { readFile, readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import { config } from '../config.js';
import { uptime } from './utils.js';

const MB = 1048576;
let waOnline = false;
export const setWaOnline = (v) => { waOnline = v; };
export const isWaOnline = () => waOnline;

async function readText(path) {
  return readFile(path, 'utf8').catch(() => '');
}

async function readNum(path) {
  const n = Number((await readText(path)).trim());
  return Number.isFinite(n) ? n : null;
}

// RAM yang dipakai container (tanpa cache file yang bisa dibuang)
export async function ramUsageMb() {
  const cur = (await readNum('/sys/fs/cgroup/memory.current')) ?? (await readNum('/sys/fs/cgroup/memory/memory.usage_in_bytes'));
  if (cur === null) return Math.round((os.totalmem() - os.freemem()) / MB);
  const stat = (await readText('/sys/fs/cgroup/memory.stat')) || (await readText('/sys/fs/cgroup/memory/memory.stat'));
  const inactive = Number((stat.match(/^(?:total_)?inactive_file (\d+)/m) || [])[1] || 0);
  return Math.round(Math.max(0, cur - inactive) / MB);
}

async function cpuUsec() {
  const v2 = (await readText('/sys/fs/cgroup/cpu.stat')).match(/usage_usec (\d+)/);
  if (v2) return Number(v2[1]);
  const v1 = await readNum('/sys/fs/cgroup/cpuacct/cpuacct.usage'); // nanodetik
  return v1 === null ? null : v1 / 1000;
}

// Persen pemakaian CPU terhadap batas core, diukur selama sekitar 1 detik
export async function cpuPercent(sampleMs = 1000) {
  const a = await cpuUsec();
  const t0 = Date.now();
  await new Promise((r) => setTimeout(r, sampleMs));
  const b = await cpuUsec();
  if (a === null || b === null) return null;
  const secs = (Date.now() - t0) / 1000;
  return ((b - a) / 1e6 / secs / config.cpuLimit) * 100;
}

async function dirSize(dir) {
  let total = 0;
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) total += await dirSize(p);
    else if (e.isFile()) total += await stat(p).then((s) => s.size).catch(() => 0);
  }
  return total;
}

const pct = (a, b) => Math.round((a / b) * 100);

export async function panelText() {
  const [ram, cpu, disk] = await Promise.all([ramUsageMb(), cpuPercent(), dirSize(process.cwd())]);
  const diskMb = Math.round(disk / MB);
  const load = os.loadavg()[0];
  const cpuTxt = cpu === null
    ? `${Math.round((load / config.cpuLimit) * 100)}% (perkiraan dari beban sistem)`
    : `${Math.round(cpu)}% dari ${config.cpuLimit} core`;
  return `*📊 Status ${config.botName}*\n` +
    `Uptime: ${uptime()}\n` +
    `WhatsApp: ${waOnline ? 'tersambung ✅' : 'belum tersambung ❌'}\n` +
    `RAM: ${ram} / ${config.ramLimitMb} MB (${pct(ram, config.ramLimitMb)}%)\n` +
    `CPU: ${cpuTxt}\n` +
    `Penyimpanan: ${diskMb} / ${config.diskLimitMb} MB (${pct(diskMb, config.diskLimitMb)}%)`;
}
