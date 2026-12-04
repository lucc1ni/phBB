// Log aksi owner dan admin: satu baris JSON per perintah di audit.log (folder panel).
import { appendFileSync, readFileSync, existsSync } from 'node:fs';

const FILE = 'audit.log';

export function logAksi(who, role, cmd, args = '') {
  const row = { t: new Date().toISOString(), who, role, cmd, args: String(args).slice(0, 120) };
  try {
    appendFileSync(FILE, JSON.stringify(row) + '\n');
  } catch {}
}

// n baris terakhir, paling baru di bawah
export function bacaLog(n = 10) {
  if (!existsSync(FILE)) return [];
  return readFileSync(FILE, 'utf8').trimEnd().split('\n').filter(Boolean).slice(-n).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}
