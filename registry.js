// Registrasi pengguna bot: nama dan nomor HP disimpan di users.json (folder panel).
// Nomor owner tidak perlu daftar dan selalu boleh memakai perintah.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

export const OWNER_NUMBER = '6282281602325';
const FILE = 'users.json';

function load() {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
}

let users = load();

function save() {
  writeFileSync(`${FILE}.tmp`, JSON.stringify(users, null, 2));
  renameSync(`${FILE}.tmp`, FILE);
}

export const baseId = (jid = '') => jid.split('@')[0].split(':')[0];

export function isOwner(id) {
  return baseId(id) === OWNER_NUMBER;
}

export function isRegistered(id) {
  return !!users[baseId(id)];
}

export function registerUser(id, { name, phone }) {
  users[baseId(id)] = { name, phone, registeredAt: new Date().toISOString() };
  save();
}

export function listUsers() {
  return Object.values(users);
}

export function removeUser(id) {
  const key = baseId(id);
  if (!users[key]) return false;
  delete users[key];
  save();
  return true;
}

// Nomor ke format kode negara + nomor (0812... menjadi 62812..., +62 812... juga diterima, nomor luar negeri juga)
export function normalizePhone(raw) {
  let d = String(raw).replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  return /^[1-9]\d{7,14}$/.test(d) ? d : null;
}

// Format: "Nama | 08xxxxxxxxxx" atau "Nama 08xxxxxxxxxx"
export function parseRegister(arg) {
  const s = arg.trim();
  let name;
  let rawPhone;
  if (s.includes('|')) {
    const idx = s.indexOf('|');
    name = s.slice(0, idx).trim();
    rawPhone = s.slice(idx + 1).trim();
  } else {
    const parts = s.split(/\s+/);
    rawPhone = parts.pop() || '';
    name = parts.join(' ').trim();
  }
  const phone = normalizePhone(rawPhone);
  if (!name || name.length < 2 || name.length > 40 || !phone) return null;
  return { name, phone };
}
