// Temporary ban (!tban): owner memblokir pengguna sementara dengan durasi dan alasan.
// Disimpan di tban.json. Ban yang sudah habis dihapus otomatis saat dicek.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

export const TBAN = {
  file: 'tban.json',
  maxMs: 365 * 24 * 3600 * 1000, // durasi maksimal 1 tahun
};

const UNIT_MS = {
  s: 1000, detik: 1000,
  m: 60000, menit: 60000,
  h: 3600000, j: 3600000, jam: 3600000,
  d: 86400000, hari: 86400000,
};

// "2h", "30 menit", "1 hari", "45m" -> milidetik. null jika tidak valid.
export function parseDuration(text = '') {
  const m = String(text).trim().toLowerCase().match(/^(\d+)\s*([a-z]*)$/);
  if (!m) return null;
  const unit = m[2] || 'm';
  const mult = UNIT_MS[unit];
  if (!mult) return null;
  const ms = Number(m[1]) * mult;
  return ms > 0 && ms <= TBAN.maxMs ? ms : null;
}

// milidetik -> teks biasa, misalnya "2 jam", "30 menit", "1 hari"
export function fmtDuration(ms) {
  const sec = Math.max(1, Math.ceil(ms / 1000));
  if (sec % 86400 === 0) return `${sec / 86400} hari`;
  if (sec % 3600 === 0) return `${sec / 3600} jam`;
  if (sec % 60 === 0) return `${sec / 60} menit`;
  return `${sec} detik`;
}

let data = load();

function load() {
  try {
    return JSON.parse(readFileSync(TBAN.file, 'utf8'));
  } catch {
    return {};
  }
}

function save() {
  writeFileSync(`${TBAN.file}.tmp`, JSON.stringify(data, null, 2));
  renameSync(`${TBAN.file}.tmp`, TBAN.file);
}

// Mengembalikan { until, label, reason } jika nomor sedang kena tban, selain itu null
export function getTban(phone) {
  const b = data[phone];
  if (!b) return null;
  if (b.until <= Date.now()) {
    delete data[phone];
    save();
    return null;
  }
  return b;
}

export function setTban(phone, { ms, label, reason }) {
  data[phone] = { until: Date.now() + ms, label, reason, setAt: new Date().toISOString() };
  save();
}

// true jika nomor sebelumnya kena tban
export function delTban(phone) {
  const had = !!data[phone];
  delete data[phone];
  save();
  return had;
}

// Daftar tban yang masih aktif
export function listTban() {
  const now = Date.now();
  return Object.entries(data)
    .filter(([, b]) => b.until > now)
    .map(([phone, b]) => ({ phone, ...b }));
}
