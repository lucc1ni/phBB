// !mining: tambang Botcoin. Tidak memakai limit harian biasa, tapi ada batas tambang per hari dan cooldown.
// !coin: cek saldo. Toko ada di lib/tshop.js, penyimpanan di lib/coin.js.
import { randomInt } from 'node:crypto';
import { config } from '../config.js';
import { checkCooldown } from './utils.js';
import { player, save, today, fmt } from './coin.js';
import { dailyMax } from './tshop.js';

export const MINE_MAX = 10; // tambang per hari WIB
const MINE_COOLDOWN_MS = 60000;
// Perintah yang tidak memakai limit harian biasa (dipakai di handler.js)
export const FREE_CMDS = ['mining', 'tshop', 'coin', 'saldocoin'];

// 100 slot. Hadiah dalam Botcoin: skala 1/50 dari tabel awal, dibulatkan ke atas, minimal 1
const TIERS = [
  { nama: 'Zonk', icon: '😵', n: 30, hadiah: () => 0, pesan: 'Tambangmu kosong, tidak ada hasil.' },
  { nama: 'Kecil', icon: '🪨', n: 35, hadiah: () => 1, pesan: 'Dapat batu kecil.' },
  { nama: 'Sedang', icon: '🥈', n: 20, hadiah: () => 1, pesan: 'Lumayan, dapat bijih perak.' },
  { nama: 'Besar', icon: '🥇', n: 10, hadiah: () => 1 + randomInt(2), pesan: 'Bagus, dapat bijih emas!' },
  { nama: 'Mega', icon: '💎', n: 4, hadiah: () => 4, pesan: 'Wow, dapat berlian!' },
  { nama: 'JACKPOT', icon: '🎰', n: 1, hadiah: () => 20, pesan: '🚨 JACKPOT! Kamu menemukan harta karun!' },
];

// Tambang sekali. exempt = owner dan admin: tanpa batas dan cooldown
export function mining(who, exempt = false) {
  const p = player(who);
  if (p.mineDay !== today()) { p.mineDay = today(); p.mineCount = 0; }
  if (!exempt && p.mineCount >= MINE_MAX) {
    return `⛏️ Jatah tambang hari ini (${MINE_MAX}x) sudah habis. Coba lagi besok.\n💰 Botcoin: ${fmt(p.saldo)} 🪙`;
  }
  if (!exempt) {
    const wait = checkCooldown(`mine:${who}`, MINE_COOLDOWN_MS);
    if (wait) return `⛏️ Tunggu ${wait} detik sebelum menambang lagi.`;
  }

  const r = randomInt(100);
  let acc = 0;
  let tier = TIERS[0];
  for (const t of TIERS) {
    acc += t.n;
    if (r < acc) { tier = t; break; }
  }
  const got = tier.hadiah();
  p.mineCount++;
  p.saldo += got;
  save();

  const hitung = exempt ? '' : `  •  tambang ${p.mineCount}/${MINE_MAX}`;
  return `${tier.icon} *${tier.nama}*${hitung}\n${tier.pesan}\n${got ? `+${got} 🪙 Botcoin` : 'Tidak ada hadiah.'}\n💰 Saldo: ${fmt(p.saldo)} 🪙`;
}

// !coin: saldo dan pemakaian tambang hari ini
export function coinText(who) {
  const p = player(who);
  const used = p.mineDay === today() ? p.mineCount : 0;
  return `🪙 *Botcoin*: ${fmt(p.saldo)}\n⛏️ Tambang hari ini: ${used}/${MINE_MAX}\n🎟️ Batas perintah hari ini: ${dailyMax(who)}`;
}
