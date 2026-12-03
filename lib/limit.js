// Batas perintah harian per pengguna. Dihitung per tanggal WIB, reset otomatis tiap hari.
// Data hanya di memori: hitungan kembali nol saat bot restart.
const usage = new Map(); // nomor pengguna -> { day, count }

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

// Mengembalikan true dan menambah hitungan jika masih di bawah batas, false jika sudah habis
export function takeDaily(key, max) {
  const day = today();
  const cur = usage.get(key);
  const rec = cur && cur.day === day ? cur : { day, count: 0 };
  usage.set(key, rec);
  if (rec.count >= max) return false;
  rec.count++;
  return true;
}
