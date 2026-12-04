// Fitur dengan API gratis tanpa API key: gempa (BMKG), sholat (Aladhan), kurs (open.er-api),
// arti (dictionaryapi.dev, kata Inggris), quote (zenquotes), kucing (TheCatAPI), anjing (dog.ceo),
// ISS (wheretheiss.at), libur (Nager.Date). Fungsi melempar error jika layanan gagal, null jika input tidak ditemukan.
const TIMEOUT = 15000;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { 'User-Agent': 'p1sta-Bot' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

// Gempa terkini dari BMKG (5 kejadian terakhir)
export async function gempa() {
  const j = await getJson('https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json');
  const list = j?.Infogempa?.gempa?.slice(0, 5) ?? [];
  if (!list.length) throw new Error('NO_DATA');
  const rows = list.map((g) => `• M${g.Magnitude} • ${g.Tanggal} ${g.Jam}\n  ${g.Wilayah || '-'}${g.Dirasakan ? `\n  Dirasakan: ${g.Dirasakan}` : ''}`);
  return `🌋 *Gempa terkini (BMKG)*\n\n${rows.join('\n')}`;
}

// Jadwal sholat per kota (metode Kemenag, method 20). null jika kota tidak ditemukan
export async function sholat(city) {
  // Aladhan membalas 503 untuk nama kota yang tidak dikenal, jadi error di sini dianggap kota tidak ketemu
  const j = await getJson(`https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=Indonesia&method=20`).catch(() => null);
  if (!j || j.code !== 200) return null;
  const t = j.data.timings;
  return `🕌 *Jadwal sholat ${city}*\n${j.data.date.readable}\n\nSubuh   ${t.Fajr}\nTerbit  ${t.Sunrise}\nDzuhur  ${t.Dhuhr}\nAshar   ${t.Asr}\nMaghrib ${t.Maghrib}\nIsya    ${t.Isha}`;
}

// Kurs: args "usd idr" atau "100 usd idr". Default 1 USD ke IDR. null jika mata uang salah
export async function kurs(args) {
  const p = args.trim().split(/\s+/).filter(Boolean);
  let amount = 1;
  if (p.length && !Number.isNaN(Number(p[0]))) amount = Number(p.shift());
  const from = (p[0] || 'usd').toUpperCase();
  const to = (p[1] || 'idr').toUpperCase();
  const j = await getJson(`https://open.er-api.com/v6/latest/${from}`);
  if (!j || j.result !== 'success' || !j.rates?.[to]) return null;
  const hasil = (amount * j.rates[to]).toLocaleString('id-ID', { maximumFractionDigits: 2 });
  return `💱 *Kurs*\n${amount.toLocaleString('id-ID')} ${from} = *${hasil} ${to}*\n_Sumber: open.er-api.com, update ${j.time_last_update_utc?.slice(5, 16) ?? '-'}_`;
}

// Arti kata bahasa Inggris. null jika kata tidak ada
export async function arti(word) {
  const j = await getJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`);
  if (!Array.isArray(j) || !j.length) return null;
  const e = j[0];
  const lines = [];
  for (const m of e.meanings.slice(0, 2)) {
    const d = m.definitions[0];
    lines.push(`_${m.partOfSpeech}_\n${d.definition}${d.example ? `\nContoh: ${d.example}` : ''}`);
  }
  return `📖 *${e.word}* ${e.phonetic ?? ''}\n\n${lines.join('\n\n')}`;
}

// Kutipan acak dalam bahasa Inggris
export async function quote() {
  const j = await getJson('https://zenquotes.io/api/random');
  if (!Array.isArray(j) || !j[0]?.q) throw new Error('NO_DATA');
  return `💬 “${j[0].q}”\n— ${j[0].a}`;
}

export async function kucing() {
  const j = await getJson('https://api.thecatapi.com/v1/images/search');
  if (!Array.isArray(j) || !j[0]?.url) throw new Error('NO_DATA');
  return j[0].url;
}

export async function anjing() {
  const j = await getJson('https://dog.ceo/api/breeds/image/random');
  if (!j?.message) throw new Error('NO_DATA');
  return j.message;
}

// Posisi ISS sekarang
export async function iss() {
  const j = await getJson('https://api.wheretheiss.at/v1/satellites/25544');
  if (!j) throw new Error('NO_DATA');
  const lat = j.latitude.toFixed(2);
  const lon = j.longitude.toFixed(2);
  return `🛰️ *ISS sekarang*\nLokasi: ${lat}, ${lon}\nKetinggian: ${Math.round(j.altitude)} km\nKecepatan: ${Math.round(j.velocity)} km/jam\nStatus: ${j.visibility}`;
}

// Hari libur nasional Indonesia yang belum lewat di tahun tertentu (default tahun ini)
export async function libur(year) {
  const j = await getJson(`https://date.nager.at/api/v3/PublicHolidays/${year}/ID`);
  if (!Array.isArray(j)) throw new Error('NO_DATA');
  const now = today();
  const next = j.filter((h) => h.date >= now).slice(0, 10);
  if (!next.length) return `Tidak ada lagi hari libur nasional di ${year}.`;
  const rows = next.map((h) => {
    const tgl = new Date(`${h.date}T00:00:00+07:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Jakarta' });
    return `• ${tgl}\n  ${h.localName}`;
  });
  return `🏖️ *Libur nasional ${year}*\n\n${rows.join('\n')}`;
}
