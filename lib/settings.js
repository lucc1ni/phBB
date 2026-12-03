// Pengaturan bot yang diubah owner lewat chat: mode (public/self) dan daftar blokir. Disimpan di settings.json.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

const FILE = 'settings.json';

function load() {
  try {
    return { mode: 'public', banned: [], ...JSON.parse(readFileSync(FILE, 'utf8')) };
  } catch {
    return { mode: 'public', banned: [] };
  }
}

let data = load();

function save() {
  writeFileSync(`${FILE}.tmp`, JSON.stringify(data, null, 2));
  renameSync(`${FILE}.tmp`, FILE);
}

export const getSettings = () => data;
export const isBanned = (phone) => data.banned.includes(phone);

export function setMode(mode) {
  data.mode = mode;
  save();
}

export function banUser(phone) {
  if (!data.banned.includes(phone)) {
    data.banned.push(phone);
    save();
  }
}

// Mengembalikan true jika nomor sebelumnya diblokir
export function unbanUser(phone) {
  const had = data.banned.includes(phone);
  data.banned = data.banned.filter((p) => p !== phone);
  save();
  return had;
}
