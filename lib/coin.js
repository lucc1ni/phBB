// Penyimpanan Botcoin (coin.json): saldo, tambang harian, dan tambahan limit dari !tshop.
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = new URL('../coin.json', import.meta.url);

export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
export const fmt = (n) => Number(n).toLocaleString('id-ID');

function load() {
  try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return { players: {} }; }
}
const data = load();

export function save() {
  writeFileSync(FILE, JSON.stringify(data, null, 2));
}

// Data satu pemain. Dibuat otomatis kalau belum ada.
export function player(who) {
  if (!data.players[who]) data.players[who] = { saldo: 0, mineDay: '', mineCount: 0, bonusDay: '', bonus: 0 };
  return data.players[who];
}

// Tambahan limit harian yang sudah dibeli hari ini (0 kalau belum beli atau sudah ganti hari)
export function bonusToday(who) {
  const p = data.players[who];
  return p && p.bonusDay === today() ? p.bonus : 0;
}
