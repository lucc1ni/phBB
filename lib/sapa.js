// Sapa manual: berita nasional dari RSS (dengan foto, nama media, dan link) plus kalimat motivasi.
// Hanya dikirim saat owner mengetik !kirimsapa. Penerima: semua pengguna terdaftar dan grup yang diaktifkan owner (!sapa on).
import { readFileSync, writeFileSync } from 'node:fs';
import { askAi } from './ai.js';
import { listUsers } from '../registry.js';
import { log } from './utils.js';

const FILE = 'sapa.json';
const GAP_MS = 2500; // jeda antar pesan supaya tidak dianggap spam
const NEWS_POOL = 10; // berita dipilih acak dari 10 item terbaru tiap feed
const CAPTION_MAX = 1000;
export const FEEDS = [
  { name: 'ANTARA', url: 'https://www.antaranews.com/rss/terkini.xml' },
  { name: 'CNN Indonesia', url: 'https://www.cnnindonesia.com/nasional/rss' },
];
const SKIP_RE = /viral|gosip|selebriti|artis/i;
const MOTIVASI_FALLBACK = [
  'Langkah kecil yang dilakukan hari ini lebih berarti daripada rencana besar yang tidak pernah dimulai.',
  'Kamu tidak harus sempurna, cukup terus melangkah.',
  'Setiap hari adalah kesempatan baru untuk jadi versi terbaik dirimu.',
  'Konsistensi kecil setiap hari akan membawa hasil besar.',
];

function load() {
  try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return { groups: [], sent: [] }; }
}
const data = load();
data.groups ??= [];
data.sent ??= [];
const save = () => writeFileSync(FILE, JSON.stringify(data, null, 2));

export const listGroups = () => data.groups;

export function setGroup(jid, on) {
  const has = data.groups.includes(jid);
  if (on && !has) data.groups.push(jid);
  if (!on && has) data.groups = data.groups.filter((g) => g !== jid);
  save();
}

const decode = (s = '') => s.replace(/<!\[CDATA\[|\]\]>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').trim();
const tagText = (block, name) => {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : '';
};
const plain = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// Ambil item dari satu RSS: judul, link, foto (img, enclosure, atau media:content), dan deskripsi
export async function fetchFeed(f) {
  const xml = await fetch(f.url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) })
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); });
  return xml.split('<item').slice(1, NEWS_POOL + 1).map((raw) => {
    const block = raw.split('</item>')[0];
    const desc = tagText(block, 'description');
    const img = block.match(/<img[^>]+src="([^"]+)"/)?.[1]
      || block.match(/<enclosure[^>]+url="([^"]+)"/)?.[1]
      || block.match(/<media:content[^>]+url="([^"]+)"/)?.[1] || '';
    return {
      source: f.name,
      title: tagText(block, 'title'),
      link: tagText(block, 'link') || tagText(block, 'guid'),
      image: decode(img),
      desc: plain(desc),
    };
  });
}

async function fetchNews() {
  const all = [];
  for (const f of FEEDS) {
    try { all.push(...await fetchFeed(f)); } catch (e) { log.warn(`sapa RSS ${f.name}:`, e.message); }
  }
  return all.filter((n) => n.title && n.link && !SKIP_RE.test(n.title) && !data.sent.includes(n.link));
}

// Ringkasan 1-2 kalimat, hanya dari judul dan deskripsi feed. Kalau AI gagal, pakai deskripsi asli.
export async function ringkas(n) {
  try {
    const s = await askAi(`Judul: ${n.title}\nIsi: ${n.desc}`, {
      system: 'Kamu merangkum berita untuk pesan WhatsApp berbahasa Indonesia. Pakai HANYA informasi dari teks yang diberikan, sekitar 4 sampai 6 kalimat yang jelas dan lengkap, netral, tanpa opini, tanpa markdown, tanpa kata pembuka.',
      maxTokens: 400,
    });
    if (s) return s;
  } catch (e) { log.warn('sapa ringkas:', e.message); }
  return n.desc.slice(0, 500) || n.title;
}

async function motivasi() {
  try {
    const s = await askAi('Tulis satu kalimat motivasi singkat dalam bahasa Indonesia.', {
      system: 'Kamu penulis kalimat motivasi singkat untuk WhatsApp. Jawab hanya kalimatnya, tanpa tanda kutip, tanpa markdown.',
      maxTokens: 120,
    });
    if (s) return s;
  } catch (e) { log.warn('sapa motivasi:', e.message); }
  return MOTIVASI_FALLBACK[Math.floor(Math.random() * MOTIVASI_FALLBACK.length)];
}

// Satu payload untuk semua penerima: { image: {url}, caption } atau { text }
export async function pesanSapa() {
  const quote = await motivasi();
  const news = await fetchNews();
  if (!news.length) return { text: `💪 *Motivasi*\n${quote}` };
  const n = news[Math.floor(Math.random() * news.length)];
  data.sent = [...data.sent, n.link].slice(-100);
  save();
  const isi = await ringkas(n);
  const caption = `📰 *${n.title}*\n\n${isi}\n\n💪 ${quote}\n\n🔗 Sumber: ${n.source}\n${n.link}`.slice(0, CAPTION_MAX);
  return n.image ? { image: { url: n.image }, caption } : { text: caption };
}

// Kirim ke satu tujuan. Kalau foto gagal (URL mati, format ditolak), kirim teksnya saja.
export async function sendSapa(sock, jid, payload) {
  if (!payload.image) return sock.sendMessage(jid, payload);
  try {
    return await sock.sendMessage(jid, payload);
  } catch (e) {
    log.warn('sapa foto gagal, kirim teks:', e.message);
    return sock.sendMessage(jid, { text: payload.caption });
  }
}

let busy = false;

// Dipanggil dari !kirimsapa (owner). Kirim satu sapa ke semua penerima.
export async function kirimSapa(sock) {
  if (busy) return { ok: 0, total: 0, busy: true };
  busy = true;
  try {
    const payload = await pesanSapa();
    const targets = [...listUsers().map((u) => `${u.phone}@s.whatsapp.net`), ...data.groups];
    let ok = 0;
    for (const jid of targets) {
      await sendSapa(sock, jid, payload).then(() => ok++).catch(() => {});
      await new Promise((r) => setTimeout(r, GAP_MS));
    }
    log.info(`sapa manual: ${ok}/${targets.length} terkirim`);
    return { ok, total: targets.length, busy: false };
  } finally {
    busy = false;
  }
}
