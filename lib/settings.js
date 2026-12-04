// Pengaturan bot yang diubah owner/admin lewat chat: mode, blokir, admin, izin, maintenance, cooldown, kunci eval. Disimpan di settings.json.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

const FILE = 'settings.json';

const defaults = () => ({
  mode: 'public',
  banned: [],
  admins: [],          // nomor admin (62xxx), hak sesuai izin per perintah
  perms: {},           // perintah -> 'admin' (owner default, tidak disimpan)
  maintenance: false,
  cooldownMs: null,    // null = pakai COOLDOWN_MS dari .env
  evalLocked: false,
});

function load() {
  try {
    return { ...defaults(), ...JSON.parse(readFileSync(FILE, 'utf8')) };
  } catch {
    return defaults();
  }
}

let data = load();

function save() {
  writeFileSync(`${FILE}.tmp`, JSON.stringify(data, null, 2));
  renameSync(`${FILE}.tmp`, FILE);
}

export const getSettings = () => data;
export const isBanned = (phone) => data.banned.includes(phone);
export const isAdmin = (phone) => data.admins.includes(phone);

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

export function addAdmin(phone) {
  if (!data.admins.includes(phone)) {
    data.admins.push(phone);
    save();
  }
}

// Mengembalikan true jika nomor sebelumnya admin
export function delAdmin(phone) {
  const had = data.admins.includes(phone);
  data.admins = data.admins.filter((p) => p !== phone);
  save();
  return had;
}

// Level yang dibutuhkan perintah owner: 'owner' (default) atau 'admin'
export const getPerm = (cmd) => data.perms[cmd] ?? 'owner';

export function setPerm(cmd, level) {
  if (level === 'owner') delete data.perms[cmd];
  else data.perms[cmd] = level;
  save();
}

export function setMaintenance(on) {
  data.maintenance = !!on;
  save();
}

// ms = null untuk kembali ke COOLDOWN_MS dari .env
export function setCooldown(ms) {
  data.cooldownMs = ms;
  save();
}

export function setEvalLocked(on) {
  data.evalLocked = !!on;
  save();
}
