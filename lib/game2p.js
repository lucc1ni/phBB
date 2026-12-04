// Game 2 pemain: suit, tebak kata gantian (hangman), dan tebak-tebakan bergantian.
// State di memori per chat (jid grup), reset saat restart. Satu game aktif per chat.
// Fungsi mengembalikan { text, mentions?, group?, dm? }. Pilihan dan kata rahasia lewat chat pribadi.
import { randomInt } from 'node:crypto';

const TTL = 10 * 60 * 1000; // game kedaluwarsa setelah 10 menit tanpa aksi
const JID = (n) => `${n}@s.whatsapp.net`;
const at = (n) => `@${n}`;
const games = new Map(); // jid chat -> game
const setters = new Map(); // nomor pemasang kata -> jid chat

function alive(jid) {
  const g = games.get(jid);
  if (!g) return null;
  if (Date.now() > g.exp) {
    games.delete(jid);
    if (g.setter) setters.delete(g.setter);
    return null;
  }
  return g;
}
const touch = (g) => { g.exp = Date.now() + TTL; };
const mentionsOf = (...nums) => nums.map(JID);

// ---------- SUIT ----------
const PILIH = { batu: 'batu', gunting: 'gunting', kertas: 'kertas' };
const KALAH_OLEH = { batu: 'kertas', kertas: 'gunting', gunting: 'batu' }; // pilihan -> yang mengalahkannya

export function suitStart(jid, a, b) {
  if (alive(jid)) return { text: `Masih ada game aktif di chat ini. Ketik !batalgame untuk membatalkannya.` };
  if (a === b) return { text: 'Tidak bisa suit dengan diri sendiri.' };
  games.set(jid, { type: 'suit', players: [a, b], accepted: false, picks: {}, exp: Date.now() + TTL });
  return {
    text: `✊ *SUIT*\n${at(a)} menantang ${at(b)}!\n${at(b)} ketik !terima untuk main.`,
    mentions: mentionsOf(a, b),
  };
}

export function suitAccept(jid, who) {
  const g = alive(jid);
  if (!g || g.type !== 'suit') return { text: 'Tidak ada tantangan suit di chat ini.' };
  if (who !== g.players[1]) return { text: 'Hanya yang ditantang yang bisa menerima.' };
  if (g.accepted) return { text: 'Tantangan ini sudah diterima.' };
  g.accepted = true;
  touch(g);
  return {
    text: `✅ Tantangan diterima!\n${at(g.players[0])} dan ${at(who)}, kirim pilihanmu lewat chat pribadi ke aku:\n!pilih batu / gunting / kertas\nPilihan baru dibuka setelah keduanya memilih.`,
    mentions: mentionsOf(g.players[0], who),
  };
}

// Pilihan lewat chat pribadi. Hasil diumumkan di grup kalau keduanya sudah memilih.
export function suitPick(who, raw) {
  const pick = PILIH[(raw || '').trim().toLowerCase()];
  if (!pick) return { dm: 'Pilihannya: batu, gunting, atau kertas. Contoh: !pilih batu' };
  let found = null;
  for (const [jid, g] of games) {
    if (g.type === 'suit' && g.accepted && g.players.includes(who) && alive(jid)) { found = [jid, g]; break; }
  }
  if (!found) return { dm: 'Kamu tidak sedang di game suit yang aktif.' };
  const [jid, g] = found;
  if (g.picks[who]) return { dm: 'Pilihanmu sudah tercatat, tunggu lawan.' };
  g.picks[who] = pick;
  touch(g);
  const [a, b] = g.players;
  if (!g.picks[a] || !g.picks[b]) return { dm: 'Pilihanmu tersimpan. Tunggu lawan memilih.' };

  const pa = g.picks[a];
  const pb = g.picks[b];
  games.delete(jid);
  let res;
  if (pa === pb) res = '🤝 Seri!';
  else res = `🏆 ${at(KALAH_OLEH[pa] === pb ? b : a)} menang!`;
  return {
    dm: `Pilihanmu ${pick} diterima. Hasil sudah dikirim ke grup.`,
    group: {
      jid,
      text: `✊✋✌️ *HASIL SUIT*\n${at(a)}: ${pa}\n${at(b)}: ${pb}\n\n${res}`,
      mentions: mentionsOf(a, b),
    },
  };
}

// ---------- TEBAK KATA GANTIAN (hangman) ----------
// Pemasang kata mengisi rahasia lewat chat pribadi (!katarahasia), penebak menebak di grup.
const MAX_SALAH = 6;

const mask = (g) => g.word.split('').map((c) => (g.guessed.has(c) ? c : '_')).join(' ');
const statusTeks = (g) =>
  `Kata: ${mask(g)}\nHuruf dicoba: ${[...g.guessed].join(', ') || '-'}\nSalah: ${g.wrong}/${MAX_SALAH}`;

export function tebakKataStart(jid, setter, guesser) {
  if (alive(jid)) return { text: `Masih ada game aktif di chat ini. Ketik !batalgame untuk membatalkannya.` };
  if (setter === guesser) return { text: 'Tidak bisa main dengan diri sendiri.' };
  games.set(jid, {
    type: 'hangman', players: [setter, guesser], setter, guesser,
    word: null, guessed: new Set(), wrong: 0, exp: Date.now() + TTL,
  });
  setters.set(setter, jid);
  return {
    text: `🔤 *TEBAK KATA*\n${at(setter)} mengisi kata rahasia lewat chat pribadi ke aku:\n!katarahasia <kata>\nLawan: ${at(guesser)}, tunggu kata terisi lalu tebak.`,
    mentions: mentionsOf(setter, guesser),
  };
}

export function kataRahasia(who, raw) {
  const jid = setters.get(who);
  const g = jid && alive(jid);
  if (!g || g.type !== 'hangman' || g.word) return { dm: 'Kamu tidak sedang mengisi kata. Mulai di grup dengan !tebakkata @lawan.' };
  const word = (raw || '').trim().toUpperCase();
  if (!/^[A-Z]{3,15}$/.test(word)) return { dm: 'Kata harus huruf A-Z tanpa spasi, 3 sampai 15 huruf. Contoh: !katarahasia kucing' };
  g.word = word;
  setters.delete(who);
  touch(g);
  return {
    dm: `Kata rahasia tersimpan (${word.length} huruf). Game dimulai di grup.`,
    group: {
      jid,
      text: `🔤 Kata sudah diisi: ${mask(g)}\n${at(g.guesser)} tebak dengan !huruf <a> atau !jawabkata <kata>.\nSalah maksimal ${MAX_SALAH} kali.`,
      mentions: mentionsOf(g.guesser),
    },
  };
}

function cekTebakan(jid, who) {
  const g = alive(jid);
  if (!g || g.type !== 'hangman') return { text: 'Tidak ada game tebak kata yang sedang berjalan.' };
  if (!g.word) return { text: 'Kata rahasia belum diisi oleh pemasang.' };
  if (who !== g.guesser) return { text: 'Hanya penebak yang bisa menebak.' };
  return { g };
}

// Hasil akhir: menang, atau kalah setelah salah 6 kali
function akhir(jid, g, menang) {
  games.delete(jid);
  setters.delete(g.setter);
  if (menang) return `🎉 Benar! Kata-nya *${g.word}*. ${at(g.guesser)} menang!`;
  return `💀 Kesempatan habis. Kata-nya *${g.word}*. ${at(g.setter)} menang!`;
}

export function tebakHuruf(jid, who, raw) {
  const c = cekTebakan(jid, who);
  if (c.text) return c;
  const { g } = c;
  const h = (raw || '').trim().toUpperCase();
  if (!/^[A-Z]$/.test(h)) return { text: 'Kirim satu huruf, contoh: !huruf a' };
  if (g.guessed.has(h)) return { text: `Huruf ${h} sudah pernah dicoba.` };
  g.guessed.add(h);
  if (!g.word.includes(h)) g.wrong++;
  touch(g);
  if (g.wrong >= MAX_SALAH) return { text: akhir(jid, g, false), mentions: mentionsOf(g.setter, g.guesser) };
  if (g.word.split('').every((x) => g.guessed.has(x))) return { text: akhir(jid, g, true), mentions: mentionsOf(g.setter, g.guesser) };
  return { text: `${g.word.includes(h) ? `✅ Ada huruf ${h}!` : `❌ Tidak ada huruf ${h}.`}\n${statusTeks(g)}` };
}

export function tebakKata(jid, who, raw) {
  const c = cekTebakan(jid, who);
  if (c.text) return c;
  const { g } = c;
  const k = (raw || '').trim().toUpperCase();
  if (!k) return { text: 'Tulis katanya, contoh: !jawabkata kucing' };
  if (k === g.word) return { text: akhir(jid, g, true), mentions: mentionsOf(g.setter, g.guesser) };
  g.wrong++;
  touch(g);
  if (g.wrong >= MAX_SALAH) return { text: akhir(jid, g, false), mentions: mentionsOf(g.setter, g.guesser) };
  return { text: `❌ Bukan itu.\n${statusTeks(g)}` };
}

// ---------- TEBAK-TEBAKAN BERGANTIAN ----------
const SOAL = [
  { q: 'Apa yang selalu naik tapi tidak pernah turun?', a: ['umur'] },
  { q: 'Apa yang punya leher tapi tidak punya kepala?', a: ['botol'] },
  { q: 'Apa yang selalu di depanmu tapi tidak bisa terlihat?', a: ['masa depan'] },
  { q: 'Apa yang bisa terbang tanpa sayap?', a: ['waktu'] },
  { q: 'Apa yang kalau diambil malah makin besar?', a: ['lubang'] },
  { q: 'Apa yang punya gigi tapi tidak bisa menggigit?', a: ['sisir'] },
  { q: 'Apa yang bisa dipecahkan tapi tidak pernah disentuh?', a: ['janji', 'ombak', 'es'] },
  { q: 'Apa yang punya kunci tapi tidak bisa membuka pintu?', a: ['piano', 'keyboard'] },
  { q: 'Apa yang punya mata tapi tidak bisa melihat?', a: ['nanas'] },
  { q: 'Apa yang bisa berjalan tanpa kaki?', a: ['jam'] },
  { q: 'Apa yang bisa naik turun tapi tidak bergerak?', a: ['tangga'] },
  { q: 'Apa yang kalau dicuci malah makin kotor?', a: ['air'] },
  { q: 'Apa yang bisa kamu tangkap tapi tidak bisa kamu lempar?', a: ['flu', 'pilek'] },
  { q: 'Apa yang punya kepala dan ekor tapi tidak punya badan?', a: ['koin', 'uang koin'] },
  { q: 'Apa yang kalau pergi tidak pernah kembali?', a: ['waktu', 'kemarin'] },
];
const SOAL_PER_GAME = 5;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

function soalBaru(g) {
  const sisa = SOAL.filter((_, i) => !g.used.includes(i));
  const i = SOAL.indexOf(sisa[randomInt(sisa.length)]);
  g.used.push(i);
  g.soal = SOAL[i];
}

const giliran = (g) => g.players[g.turn];
const lawan = (g) => g.players[1 - g.turn];

function skor(g) {
  const [a, b] = g.players;
  return `${at(a)} ${g.score[a]} - ${g.score[b]} ${at(b)}`;
}

export function tebakTebakanStart(jid, a, b) {
  if (alive(jid)) return { text: 'Masih ada game aktif di chat ini. Ketik !batalgame untuk membatalkannya.' };
  if (a === b) return { text: 'Tidak bisa main dengan diri sendiri.' };
  const g = { type: 'riddle', players: [a, b], turn: 0, round: 1, score: { [a]: 0, [b]: 0 }, used: [], exp: Date.now() + TTL };
  soalBaru(g);
  games.set(jid, g);
  return {
    text: `🧩 *TEBAK-TEBAKAN*\n${at(a)} vs ${at(b)}, ${SOAL_PER_GAME} soal bergantian.\n\nSoal 1: ${g.soal.q}\nGiliran ${at(giliran(g))}, jawab langsung di chat tanpa perintah.`,
    mentions: mentionsOf(a, b),
  };
}

export function hasRiddle(jid) {
  const g = alive(jid);
  return !!g && g.type === 'riddle';
}

// Jawaban teks biasa. Hanya pemain yang sedang giliran yang dicek, lainnya diabaikan.
export function riddleAnswer(jid, who, body) {
  const g = alive(jid);
  if (!g || g.type !== 'riddle' || giliran(g) !== who) return null;
  touch(g);
  const benar = g.soal.a.map(norm).includes(norm(body));
  if (!benar) {
    g.turn = 1 - g.turn;
    return { text: `❌ Salah. Giliran ${at(giliran(g))}.\nSoal ${g.round}: ${g.soal.q}`, mentions: mentionsOf(giliran(g)) };
  }
  g.score[who]++;
  const txt = `✅ Benar, ${at(who)}! +1 poin.`;
  if (g.round >= SOAL_PER_GAME) {
    games.delete(jid);
    const [a, b] = g.players;
    const res = g.score[a] === g.score[b] ? '🤝 Seri!' : `🏆 ${at(g.score[a] > g.score[b] ? a : b)} menang!`;
    return { text: `${txt}\n\n🏁 Selesai! ${skor(g)}\n${res}`, mentions: mentionsOf(a, b) };
  }
  g.round++;
  g.turn = 1 - g.turn;
  soalBaru(g);
  return { text: `${txt}\n\nSoal ${g.round}: ${g.soal.q}\nGiliran ${at(giliran(g))}. Skor: ${skor(g)}`, mentions: mentionsOf(giliran(g)) };
}

// ---------- UMUM ----------
export function batalGame(jid, who) {
  const g = alive(jid);
  if (!g) return { text: 'Tidak ada game aktif di chat ini.' };
  if (!g.players.includes(who)) return { text: 'Hanya pemain game yang bisa membatalkannya.' };
  games.delete(jid);
  if (g.setter) setters.delete(g.setter);
  return { text: 'Game dibatalkan.' };
}
