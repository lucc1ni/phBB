// Menu bot: satu sumber data untuk !menu (lengkap) dan !menu <kategori>
import { config } from '../config.js';

// Tiap kategori: kunci pendek untuk !menu <kunci>, ikon, judul, dan daftar [perintah, keterangan]
import { POKE } from './pokemon.js';

const ALL_SECTIONS = [
  { key: 'umum', icon: '🌐', title: 'UMUM', items: [
    ['menu', 'daftar perintah'], ['ping', 'cek kecepatan respon'], ['info', 'info bot dan server'],
    ['cuaca <kota>', 'info cuaca'], ['wiki <topik>', 'ringkasan Wikipedia'], ['short <url>', 'pemendek link'],
    ['tempmail', 'email sementara'], ['ingatkan <waktu> <pesan>', 'pengingat pribadi'],
    ['berita', 'berita hangat terbaru'], ['menfess', 'pesan anonim, ketik untuk panduan'], ['balas <kode> | <pesan>', 'balas menfess'], ['pass [panjang]', 'password acak'], ['daftar Nama | 08xxx', 'registrasi'], ['@bot <pertanyaan>', 'tanya AI'],
  ] },
  { key: 'info', icon: '🌍', title: 'INFO & HIBURAN', items: [
    ['gempa', 'gempa terkini BMKG'], ['sholat <kota>', 'jadwal sholat'], ['kurs <jumlah> <dari> <ke>', 'kurs mata uang'],
    ['arti <kata>', 'arti (Inggris)'], ['quote', 'kutipan acak'], ['kucing / anjing', 'gambar acak'],
    ['iss', 'posisi ISS'], ['libur [tahun]', 'libur nasional'],
    ['fakta', 'fakta unik (Inggris)'], ['trivia', 'kuis pilihan ganda'], ['jawab <A/B/C/D>', 'jawab trivia'],
    ['terjemah <kode> <teks>', 'terjemah'], ['quran <surat> [ayat]', 'ayat Al-Quran'], ['meme', 'meme acak'],
    ['resep', 'resep acak (Inggris)'], ['lirik <artis> | <judul>', 'lirik lagu'], ['btc', 'harga Bitcoin'],
    ['qr <teks>', 'buat QR code'], ['tebak <nama>', 'tebak umur & gender'], ['novel <tema>', 'karangan novel bab 1 (AI)'],
    ['lanjut', 'bab berikutnya'],
  ] },
  { key: 'kartu', icon: '🎴', title: 'KARTU POKÉMON', enabled: POKE.enabled, items: [
    ['pokemon buka', 'buka kartu acak'], ['pokemon koleksi', 'daftar kartu'], ['pokemon lihat <no>', 'lihat kartu'],
    ['pokemon latih <no>', 'tambah xp'], ['pokemon evolve <no>', 'evolve sampai E3'],
  ] },
  { key: 'stiker', icon: '🎨', title: 'STIKER', items: [
    ['s / sticker', 'foto/video'], ['brat <teks>', 'gaya brat'], ['vbrat <teks>', 'brat animasi, kata muncul satu-satu'], ['sa', 'video 5 detik dengan suara (reply video)'], ['ss', 'stiker dengan suara, maks 15 detik (reply video)'], ['attp <teks>', 'teks animasi'],
    ['smeme atas|bawah', 'meme'],
  ] },
  { key: 'audio', icon: '🎧', title: 'AUDIO', items: [
    ['vn', 'jadi voice note'], ['musik <judul>', 'cari & kirim audio'],
  ] },
  { key: 'downloader', icon: '📥', title: 'DOWNLOADER', items: [
    ['ytmp3 <link>', 'audio YouTube'], ['ytmp4 <link>', 'video YouTube'], ['igdl <link>', 'Instagram'],
    ['ttdl <link>', 'TikTok'], ['fbdl <link>', 'Facebook'], ['dl <link>', 'otomatis'],
  ] },
];
// Kategori dengan enabled: false tidak ditampilkan
const SECTIONS = ALL_SECTIONS.filter((s) => s.enabled !== false);

// Tambah prefix di tiap perintah, termasuk setelah " / " (kucing / anjing). Tag @bot dibiarkan.
const fmtCmd = (cmd) => (cmd.startsWith('@') ? cmd : config.prefix + cmd.split(' / ').join(` / ${config.prefix}`));

function block(s) {
  const rows = s.items.map((it) => `│ ◦ ${fmtCmd(it[0])}  _${it[1]}_`);
  return `┌─ ${s.icon} *${s.title}*\n${rows.join('\n')}\n└──────────────`;
}

// Data untuk gambar menu: judul dan daftar [perintah, keterangan] dengan prefix, semua atau satu kategori
export function menuData(key = null) {
  return SECTIONS
    .filter((s) => !key || s.key === key)
    .map((s) => ({ title: s.title, items: s.items.map(([cmd, desc]) => [fmtCmd(cmd), desc]) }));
}

export function menuKeys() {
  return SECTIONS.map((s) => s.key).join(' · ');
}

// Blok satu kategori, null kalau kategori tidak ada
export function menuSection(key) {
  const s = SECTIONS.find((x) => x.key === key);
  return s ? block(s) : null;
}

// Menu lengkap
export function menuFull() {
  return `╭━━━━━━━━━━━━━━━━━━━━╮
   ✨ *${config.botName}* ✨
╰━━━━━━━━━━━━━━━━━━━━╯
   Prefix: *${config.prefix}*  •  Ketik perintah di bawah
   Satu kategori: *${config.prefix}menu <kategori>*
   Kategori: _${menuKeys()}_

${SECTIONS.map(block).join('\n\n')}

_💡 Kirim atau reply media untuk perintah stiker, meme, vn._
_🖋️ ${config.stickerAuthor}_`;
}
