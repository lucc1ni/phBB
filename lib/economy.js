// Ekonomi koin: saldo, klaim harian, dan tukar koin jadi tambahan perintah harian.
// Data pemain di blackjack.json. Harga dan aturan di prices.json (boleh diedit, berlaku tanpa restart).
import { readFileSync, writeFileSync } from 'node:fs';
import { config } from '../config.js';

const DATA = new URL('../blackjack.json', import.meta.url);
const PRICES = new URL('../prices.json', import.meta.url);

export const fmt = (n) => Number(n).toLocaleString('id-ID');
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

export function getPrices() {
  return JSON.parse(readFileSync(PRICES, 'utf8'));
}

function loadData() {
  try { return JSON.parse(readFileSync(DATA, 'utf8')); } catch { return { players: {} }; }
}
export const data = loadData();
data.games ||= {}; // permainan blackjack aktif, disimpan di file agar taruhan tidak hilang saat restart
export function save() {
  writeFileSync(DATA, JSON.stringify(data, null, 2));
}

// Ambil data pemain, membuat akun baru dengan saldo awal jika belum ada
export function player(who) {
  if (!data.players[who]) {
    data.players[who] = { saldo: getPrices().ekonomi.saldoAwal, klaimHari: '', bonusHari: '', bonus: 0 };
    save();
  }
  return data.players[who];
}

export function addSaldo(who, delta) {
  const p = player(who);
  p.saldo += delta;
  save();
  return p.saldo;
}

// Tambahan perintah dari tukar koin, hanya berlaku di hari yang sama
export function bonusToday(who) {
  const p = data.players[who];
  return p && p.bonusHari === today() ? p.bonus : 0;
}

// Batas perintah hari ini: batas biasa + tambahan, tidak lebih dari maksPerHari
export function dailyMax(who) {
  return Math.min(config.dailyLimit + bonusToday(who), getPrices().maksPerHari);
}

export function saldoText(who) {
  const p = player(who);
  const extra = bonusToday(who);
  return `💰 Saldo kamu: *${fmt(p.saldo)}* koin\nBatas perintah hari ini: ${dailyMax(who)}${extra ? ` (termasuk tambahan ${extra})` : ''}`;
}

export function klaim(who) {
  const { klaimHarian } = getPrices().ekonomi;
  const p = player(who);
  if (p.klaimHari === today()) {
    return `Kamu sudah klaim hari ini. Coba lagi besok (reset 00:00 WIB).\n💰 Saldo: ${fmt(p.saldo)} koin`;
  }
  p.klaimHari = today();
  p.saldo += klaimHarian;
  save();
  return `🎁 Klaim berhasil, +${fmt(klaimHarian)} koin.\n💰 Saldo: ${fmt(p.saldo)} koin`;
}

function hargaPaket(pr, item) {
  return pr.promo?.aktif ? Math.floor(item.harga * (100 - pr.promo.diskonPersen) / 100) : item.harga;
}

function tukarList(pr) {
  const rows = pr.paket.map((x) => `${x.id}. ${x.nama} • +${x.tambahan} perintah • ${fmt(hargaPaket(pr, x))} koin`);
  const promo = pr.promo?.aktif ? `\n🔥 ${pr.promo.label}: diskon ${pr.promo.diskonPersen}%` : '';
  return `🛒 *Tukar koin jadi tambahan perintah*\nKetik !tukar <nomor>, contoh: !tukar 3\n\n${rows.join('\n')}${promo}`;
}

export function tukar(who, arg) {
  const pr = getPrices();
  const p = player(who);
  if (!arg) return tukarList(pr);
  const item = pr.paket.find((x) => String(x.id) === arg.trim());
  if (!item) return `Nomor paket tidak ada.\n\n${tukarList(pr)}`;
  const harga = hargaPaket(pr, item);
  if (p.saldo < harga) return `Saldo kurang. Harga ${item.nama} ${fmt(harga)} koin, saldo kamu ${fmt(p.saldo)} koin.`;
  const now = bonusToday(who);
  if (config.dailyLimit + now + item.tambahan > pr.maksPerHari) {
    return `Tidak bisa, melewati batas ${pr.maksPerHari} perintah per hari. Kamu masih bisa menambah ${Math.max(0, pr.maksPerHari - config.dailyLimit - now)} perintah.`;
  }
  if (p.bonusHari !== today()) { p.bonusHari = today(); p.bonus = 0; }
  p.bonus += item.tambahan;
  p.saldo -= harga;
  save();
  return `✅ ${item.nama} dibeli, +${item.tambahan} perintah hari ini (batas sekarang ${dailyMax(who)}).\n🏷️ Harga: ${fmt(harga)} koin\n💰 Saldo: ${fmt(p.saldo)} koin`;
}
