// Fitur lanjutan dengan API gratis tanpa API key: fakta (uselessfacts), trivia (opentdb),
// terjemah (MyMemory), quran (equran.id), meme (meme-api), resep (TheMealDB), lirik (lyrics.ovh),
// btc (CoinGecko), qr (qrserver), tebak nama (agify, genderize, nationalize).
// Fungsi melempar error jika layanan gagal. Input salah dibalas dengan teks petunjuk.
import { randomInt } from 'node:crypto';

const TIMEOUT = 15000;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { 'User-Agent': 'p1sta-Bot' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const dec = (s = '') => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&eacute;/g, 'é');
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const shuffle = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) { const j = randomInt(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
};

// Fakta acak dalam bahasa Inggris
export async function fakta() {
  const j = await getJson('https://uselessfacts.jsph.pl/api/v2/facts/random');
  if (!j?.text) throw new Error('NO_DATA');
  return `🧠 *Fakta unik*\n${j.text.trim()}\n_(bahasa Inggris)_`;
}

// Trivia pilihan ganda per chat. Jawaban disimpan 60 detik, dicek lewat jawab()
const pending = new Map();
const LETTERS = ['A', 'B', 'C', 'D'];
export async function trivia(jid) {
  const j = await getJson('https://opentdb.com/api.php?amount=1');
  const q = j?.results?.[0];
  if (!q) throw new Error('NO_DATA');
  const benar = dec(q.correct_answer);
  const opts = shuffle([benar, ...q.incorrect_answers.map(dec)]);
  pending.set(jid, { jawaban: LETTERS[opts.indexOf(benar)], exp: Date.now() + 60000 });
  return `🎯 *Trivia* (${q.category}, ${q.difficulty})\n${dec(q.question)}\n\n${opts.map((o, i) => `${LETTERS[i]}. ${o}`).join('\n')}\n\nJawab dengan !jawab <huruf>, waktu 60 detik.`;
}

export function jawab(jid, huruf = '') {
  const p = pending.get(jid);
  if (!p || Date.now() > p.exp) { pending.delete(jid); return 'Tidak ada trivia aktif. Ketik !trivia untuk mulai.'; }
  const h = huruf.trim().toUpperCase();
  if (!LETTERS.includes(h)) return 'Pilih A, B, C, atau D. Contoh: !jawab B';
  pending.delete(jid);
  return h === p.jawaban ? `✅ Benar! Jawabannya ${p.jawaban}.` : `❌ Kurang tepat. Jawaban yang benar: ${p.jawaban}.`;
}

// Terjemahan. Pemakaian: terjemah <kode tujuan> <teks>. Asal otomatis: id ke en, atau en ke id
export async function terjemah(args) {
  const p = args.trim().split(/\s+/);
  if (p.length < 2 || !/^[a-z]{2,3}$/i.test(p[0])) {
    return 'Format: !terjemah <kode bahasa> <teks>\nContoh: !terjemah en selamat pagi (Indonesia ke Inggris)\nContoh: !terjemah id good morning (Inggris ke Indonesia)';
  }
  const ke = p.shift().toLowerCase();
  const dari = ke === 'id' ? 'en' : 'id';
  const j = await getJson(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(p.join(' '))}&langpair=${dari}|${ke}`);
  const t = j?.responseData?.translatedText;
  if (!t || String(j.responseStatus) !== '200') throw new Error('NO_DATA');
  return `🌐 *Terjemahan* (${dari} → ${ke})\n${dec(t)}`;
}

// Ayat Quran. Pemakaian: quran <surat 1-114> [ayat atau awal-akhir]. Tanpa ayat: 3 ayat pertama
export async function quran(args = '') {
  const p = args.trim().split(/\s+/).filter(Boolean);
  const usage = 'Format: !quran <surat> [ayat]\nContoh: !quran 1 (3 ayat pertama)\nContoh: !quran 2 255 atau !quran 2 10-15 (maks 10 ayat)';
  const nomor = Number(p[0]);
  if (!Number.isInteger(nomor) || nomor < 1 || nomor > 114) return usage;
  const j = await getJson(`https://equran.id/api/v2/surat/${nomor}`);
  if (!j?.data) throw new Error('NO_DATA');
  const d = j.data;
  let from = 1;
  let to = Math.min(3, d.jumlahAyat);
  if (p[1]) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(p[1]);
    if (!m) return usage;
    from = Number(m[1]);
    to = m[2] ? Number(m[2]) : from;
    if (from < 1 || to < from || from > d.jumlahAyat) return `Ayat surat ${d.namaLatin} harus 1 sampai ${d.jumlahAyat}.`;
    to = Math.min(to, from + 9, d.jumlahAyat);
  }
  const rows = d.ayat.filter((x) => x.nomorAyat >= from && x.nomorAyat <= to)
    .map((x) => `${x.teksArab}\n_${x.teksLatin.trim()}_\n${x.nomorAyat}. ${x.teksIndonesia}`);
  return `📖 *QS ${d.namaLatin} (${d.nomor})* — ${d.arti}\n${d.jumlahAyat} ayat, diturunkan di ${d.tempatTurun}\n\n${rows.join('\n\n')}\n\nAyat lain: !quran ${d.nomor} ${from}-${to}`;
}

// Meme acak (gambar, tanpa NSFW)
export async function meme() {
  for (let i = 0; i < 5; i++) {
    const j = await getJson('https://meme-api.com/gimme');
    if (j?.url && !j.nsfw && /\.(jpe?g|png)$/i.test(j.url)) {
      return { url: j.url, caption: `😂 ${j.title}\nr/${j.subreddit}` };
    }
  }
  throw new Error('NO_DATA');
}

// Resep masakan acak dalam bahasa Inggris
export async function resep() {
  const j = await getJson('https://www.themealdb.com/api/json/v1/1/random.php');
  const m = j?.meals?.[0];
  if (!m) throw new Error('NO_DATA');
  const bahan = [];
  for (let i = 1; i <= 20; i++) {
    const x = (m[`strIngredient${i}`] || '').trim();
    if (!x) continue;
    const takaran = (m[`strMeasure${i}`] || '').trim();
    bahan.push(`• ${x}${takaran ? ` (${takaran})` : ''}`);
  }
  const cara = cut((m.strInstructions || '-').replace(/\r/g, '').trim(), 1500);
  return `🍳 *${m.strMeal}*\n${[m.strCategory, m.strArea].filter(Boolean).join(' • ')}\n\n*Bahan:*\n${bahan.join('\n')}\n\n*Cara:*\n${cara}\n\n_(resep bahasa Inggris)_`;
}

// Lirik lagu. null jika lagu tidak ditemukan
export async function lirik(artis, judul) {
  const j = await getJson(`https://api.lyrics.ovh/v1/${encodeURIComponent(artis)}/${encodeURIComponent(judul)}`);
  if (!j?.lyrics) return null;
  return `🎤 *${judul}* — ${artis}\n\n${cut(j.lyrics.trim(), 3000)}`;
}

// Harga Bitcoin dalam rupiah dan dolar
export async function btc() {
  const j = await getJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=idr,usd');
  const b = j?.bitcoin;
  if (!b) throw new Error('NO_DATA');
  return `₿ *Bitcoin*\nRp ${b.idr.toLocaleString('id-ID')}\n$${b.usd.toLocaleString('en-US')}\n_Sumber: CoinGecko_`;
}

// Tautan gambar QR code untuk teks yang diberikan
export function qrUrl(text) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(text)}`;
}

// Tebakan umur, gender, dan negara dari sebuah nama (statistik, bukan data pribadi)
// Hasil disimpan 24 jam per nama, supaya kuota gratis API (per IP) tidak cepat habis
const tebakCache = new Map();
export async function tebak(nama) {
  const key = nama.toLowerCase();
  const hit = tebakCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.text;
  const n = encodeURIComponent(nama);
  // Tiap API boleh gagal sendiri (kuota habis), hasil yang berhasil tetap ditampilkan
  const [a, g, c] = (await Promise.allSettled([
    getJson(`https://api.agify.io/?name=${n}`),
    getJson(`https://api.genderize.io/?name=${n}`),
    getJson(`https://api.nationalize.io/?name=${n}`),
  ])).map((r) => (r.status === 'fulfilled' ? r.value : null));
  if (!a && !g && !c) throw new Error('NO_DATA');
  const gender = !g ? '-' : g.gender === 'male' ? 'Laki-laki' : g.gender === 'female' ? 'Perempuan' : 'Tidak diketahui';
  const names = new Intl.DisplayNames(['id'], { type: 'region' });
  const negara = (c?.country || []).slice(0, 3)
    .map((x) => `${names.of(x.country_id) || x.country_id} (${Math.round(x.probability * 100)}%)`).join(', ') || '-';
  const text = `🔮 *Tebak nama: ${nama}*\nUmur perkiraan: ${a?.age ?? '-'} tahun\nGender: ${gender}${g?.probability ? ` (${Math.round(g.probability * 100)}%)` : ''}\nNegara: ${negara}\n_Hanya tebakan statistik dari nama, bisa meleset._`;
  tebakCache.set(key, { exp: Date.now() + 86400000, text });
  return text;
}
