// !tshop: toko tambahan limit harian pakai Botcoin. Ubah harga, jumlah, dan batas di SHOP.
import { config } from '../config.js';
import { player, bonusToday, save, today, fmt } from './coin.js';

export const SHOP = {
  nama: '+5 perintah hari ini',
  tambahan: 5,    // perintah tambahan per pembelian
  harga: 5,      // harga per pembelian (Botcoin)
  maksBonus: 20,  // total tambahan per hari (WIB)
};

// Batas perintah harian: batas biasa + tambahan yang dibeli hari ini
export function dailyMax(who) {
  return config.dailyLimit + bonusToday(who);
}

// !tshop: tampilkan daftar. !tshop beli: beli tambahan limit.
export function tshop(who, arg) {
  const p = player(who);
  const info = `🛒 *TOKEN SHOP*\n◦ ${SHOP.nama}: ${SHOP.harga} 🪙\nKetik ${config.prefix}tshop beli untuk membeli. Maksimal +${SHOP.maksBonus} per hari, berlaku hari ini saja.\n💰 Saldo: ${fmt(p.saldo)} 🪙`;
  if (!arg || arg.trim().toLowerCase() !== 'beli') return info;

  if (bonusToday(who) + SHOP.tambahan > SHOP.maksBonus) {
    return `Tambahan limit hari ini sudah mencapai batas +${SHOP.maksBonus}.`;
  }
  if (p.saldo < SHOP.harga) return `Saldo kurang. Harga ${SHOP.harga} 🪙, saldo kamu ${fmt(p.saldo)} 🪙.`;

  p.saldo -= SHOP.harga;
  if (p.bonusDay !== today()) { p.bonusDay = today(); p.bonus = 0; }
  p.bonus += SHOP.tambahan;
  save();
  return `✅ Dibeli: ${SHOP.nama}. Batas perintah hari ini sekarang ${dailyMax(who)}.\n💰 Saldo: ${fmt(p.saldo)} 🪙`;
}
