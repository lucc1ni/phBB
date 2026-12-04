// Karangan novel bertahap lewat AI Groq (lib/ai.js). Tiap chat punya satu cerita aktif.
// Cerita disimpan di memori: hilang saat bot restart. Bab berikutnya memakai akhir bab sebelumnya sebagai konteks.
import { askAi } from './ai.js';

const stories = new Map(); // jid -> { tema, bab, akhir, exp }
const TTL = 60 * 60 * 1000; // cerita dianggap selesai setelah 1 jam tidak dilanjut
const SYSTEM = 'Kamu penulis novel berbahasa Indonesia. Tulis cerita yang menarik, dengan dialog dan deskripsi. Tanpa markdown, tanpa judul berlebihan, tanpa kalimat pembuka seperti "Tentu". Hindari konten dewasa, kekerasan ekstrem, dan SARA.';

function clean(text) {
  return text.replace(/[*_#`]/g, '').trim();
}

// Bab 1 dari tema yang diberikan
export async function mulaiNovel(jid, tema) {
  const bab = clean(await askAi(`Tulis Bab 1 novel dengan tema: ${tema}. Panjang sekitar 400 sampai 600 kata. Akhiri bab dengan rasa penasaran, tanpa kata "bersambung".`, { system: SYSTEM, maxTokens: 1400 }));
  if (!bab) throw new Error('AI_FAILED');
  const s = { tema, bab: 1, akhir: bab.slice(-1500), exp: Date.now() + TTL };
  stories.set(jid, s);
  return `📖 *Novel: ${tema}*\n*Bab 1*\n\n${bab}\n\n_Ketik !lanjut untuk bab berikutnya._`;
}

// Bab berikutnya untuk cerita aktif. null jika tidak ada cerita aktif
export async function lanjutNovel(jid) {
  const s = stories.get(jid);
  if (!s || s.exp < Date.now()) { stories.delete(jid); return null; }
  const next = s.bab + 1;
  const bab = clean(await askAi(
    `Lanjutkan novel bertema "${s.tema}". Ini akhir bab sebelumnya:\n${s.akhir}\n\nTulis Bab ${next} sekitar 400 sampai 600 kata, dengan alur yang nyambung. Akhiri bab dengan rasa penasaran.`,
    { system: SYSTEM, maxTokens: 1400 },
  ));
  if (!bab) throw new Error('AI_FAILED');
  Object.assign(s, { bab: next, akhir: bab.slice(-1500), exp: Date.now() + TTL });
  return `📖 *Novel: ${s.tema}*\n*Bab ${next}*\n\n${bab}\n\n_Ketik !lanjut untuk bab berikutnya._`;
}
