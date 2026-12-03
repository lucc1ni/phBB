// Email sementara lewat API mail.tm (gratis, tanpa API key).
// Sesi tiap pengguna disimpan di memori: hilang saat bot restart.
import { randomBytes } from 'node:crypto';

const BASE = 'https://api.mail.tm';
const sessions = new Map(); // key (nomor pengguna) -> { address, password, token }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Daftar bisa berupa array biasa atau format hydra (hydra:member)
const members = (data) => (Array.isArray(data) ? data : data?.['hydra:member'] || []);

async function call(path, { method = 'GET', body, token } = {}, retry = true) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(BASE + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('TEMPMAIL_FAILED');
  }
  // Batas API sekitar 10 permintaan per menit per IP: tunggu sebentar lalu coba sekali lagi
  if (res.status === 429 && retry) {
    await sleep(7000);
    return call(path, { method, body, token }, false);
  }
  if (res.status === 401) throw new Error('TEMPMAIL_AUTH');
  if (!res.ok) throw new Error('TEMPMAIL_FAILED');
  return res.json().catch(() => null);
}

// Ambil token baru untuk alamat yang sudah ada
async function login(s) {
  const data = await call('/token', { method: 'POST', body: { address: s.address, password: s.password } });
  s.token = data.token;
  return s;
}

// Panggilan yang butuh token; kalau token kedaluwarsa, login ulang sekali
async function authed(key, path, opts = {}) {
  const s = sessions.get(key);
  if (!s) throw new Error('TEMPMAIL_NO_SESSION');
  try {
    return await call(path, { ...opts, token: s.token });
  } catch (e) {
    if (e.message !== 'TEMPMAIL_AUTH') throw e;
    await login(s);
    return call(path, { ...opts, token: s.token });
  }
}

// Buat alamat baru untuk pengguna ini (menggantikan sesi lama)
let domainCache = { domain: null, at: 0 };

async function activeDomain() {
  if (domainCache.domain && Date.now() - domainCache.at < 10 * 60 * 1000) return domainCache.domain;
  const doms = await call('/domains');
  const domain = members(doms).find((d) => d.isActive)?.domain;
  if (!domain) throw new Error('TEMPMAIL_FAILED');
  domainCache = { domain, at: Date.now() };
  return domain;
}

export async function createMailbox(key) {
  const domain = await activeDomain();
  const address = `${randomBytes(5).toString('hex')}@${domain}`;
  const password = randomBytes(12).toString('hex');
  await call('/accounts', { method: 'POST', body: { address, password } });
  const s = await login({ address, password, token: null });
  sessions.set(key, s);
  return address;
}

export const currentAddress = (key) => sessions.get(key)?.address || null;

// Daftar pesan terbaru (urutan dari API, terbaru dulu)
export async function listInbox(key) {
  const data = await authed(key, '/messages');
  return members(data);
}

// Isi satu pesan berdasarkan nomor di daftar inbox (mulai dari 1)
export async function readMessage(key, n) {
  const list = await listInbox(key);
  const item = list[n - 1];
  if (!item) return null;
  return authed(key, `/messages/${item.id}`);
}
