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

// Statistik pemakaian perintah hari ini (per tanggal WIB). Hanya di memori, reset saat bot restart.
const stat = { day: '', total: 0, users: new Set(), cmds: new Map() };

export function recordCmd(cmd, who) {
  const day = today();
  if (stat.day !== day) { stat.day = day; stat.total = 0; stat.users = new Set(); stat.cmds = new Map(); }
  stat.total++;
  stat.users.add(who);
  stat.cmds.set(cmd, (stat.cmds.get(cmd) || 0) + 1);
}

export function statsToday() {
  const same = stat.day === today();
  const top = same ? [...stat.cmds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5) : [];
  return { day: today(), total: same ? stat.total : 0, users: same ? stat.users.size : 0, top };
}
