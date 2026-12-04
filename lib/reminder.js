// Pengingat pribadi (!ingatkan). Disimpan di reminders.json supaya tidak hilang saat restart.
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'reminders.json';
const MAX_PER_USER = 10;
const MAX_MS = 7 * 86400e3;
const UNIT = { m: 60e3, h: 3600e3, d: 86400e3 };

function load() {
  try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return { next: 1, items: [] }; }
}
let data = load();
const save = () => writeFileSync(FILE, JSON.stringify(data, null, 2));

// Terima "10m", "2h", "1d" (sampai 7 hari) atau "19:30" (jam WIB, hari ini atau besok). Selain itu null.
export function parseWhen(s, now = Date.now()) {
  const rel = /^(\d+)([mhd])$/i.exec(s || '');
  if (rel) {
    const n = Number(rel[1]);
    const ms = n * UNIT[rel[2].toLowerCase()];
    return n >= 1 && ms <= MAX_MS ? now + ms : null;
  }
  const clock = /^(\d{1,2}):(\d{2})$/.exec(s || '');
  if (clock) {
    const H = Number(clock[1]);
    const M = Number(clock[2]);
    if (H > 23 || M > 59) return null;
    const j = new Date(now + 7 * 3600e3);
    let at = Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate(), H, M) - 7 * 3600e3;
    if (at <= now) at += 86400e3;
    return at;
  }
  return null;
}

export const fmtWib = (t) => new Date(t).toLocaleString('id-ID', {
  timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
});

export function addReminder(who, jid, at, text) {
  if (data.items.filter((r) => r.who === who).length >= MAX_PER_USER) return null;
  const item = { id: data.next++, who, jid, text, at };
  data.items.push(item);
  save();
  return item;
}

export const listReminders = (who) => data.items.filter((r) => r.who === who).sort((a, b) => a.at - b.at);

export function delReminder(who, id) {
  const before = data.items.length;
  data.items = data.items.filter((r) => !(r.who === who && r.id === id));
  if (data.items.length === before) return false;
  save();
  return true;
}

// Ambil pengingat yang sudah waktunya, lalu hapus dari daftar
export function dueReminders(now = Date.now()) {
  const due = data.items.filter((r) => r.at <= now);
  if (due.length) {
    data.items = data.items.filter((r) => r.at > now);
    save();
  }
  return due;
}
