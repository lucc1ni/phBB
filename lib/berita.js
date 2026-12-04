// Berita hangat untuk pemakaian manual: !berita (semua pengguna).
// Sumber RSS sama dengan sapa (lib/sapa.js). Semua pengaturan ada di BERITA di bawah.
import { FEEDS, fetchFeed, ringkas, sendSapa } from './sapa.js';
import { log } from './utils.js';

export const BERITA = {
  pickFrom: 5,                          // ambil acak dari N berita paling baru tiap feed (urutan RSS = paling hangat)
  skipRe: /viral|gosip|selebriti|artis/i, // judul yang dilewati
  captionMax: 1000,                     // batas panjang caption
};

let busy = false;

// Kirim satu berita hangat ke pengirim perintah. Return { ok }, { ok: false } kalau gagal, { busy: true } kalau masih berjalan.
export async function beritaHangat(sock, jid) {
  if (busy) return { busy: true };
  busy = true;
  try {
    const per = await Promise.all(FEEDS.map((f) => fetchFeed(f)
      .then((items) => items.slice(0, BERITA.pickFrom))
      .catch((e) => { log.warn(`berita RSS ${f.name}:`, e.message); return []; })));
    const pool = per.flat().filter((n) => n.title && n.link && !BERITA.skipRe.test(n.title));
    if (!pool.length) return { ok: false };

    const n = pool[Math.floor(Math.random() * pool.length)];
    const isi = await ringkas(n);
    const head = `🔥 *${n.title}*\n\n`;
    const foot = `\n\n🔗 Sumber: ${n.source}\n${n.link}`;
    const body = isi.slice(0, Math.max(0, BERITA.captionMax - head.length - foot.length));
    const caption = head + body + foot;
    const payload = n.image ? { image: { url: n.image }, caption } : { text: caption };

    await sendSapa(sock, jid, payload);
    return { ok: true };
  } catch (e) {
    log.warn('berita:', e.message);
    return { ok: false };
  } finally {
    busy = false;
  }
}
