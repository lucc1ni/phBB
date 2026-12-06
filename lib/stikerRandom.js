// Balasan stiker brat pedas dan menyindir untuk user yang membalas pesan bot dengan stiker.
// Kalimat dipilih acak dari daftar, lalu dibuat jadi stiker lewat makeBrat (lib/brat.js).
// Semua pengaturan ada di ROAST.

import { makeBrat } from './brat.js';

export const ROAST = {
  // Kalimat sindiran (lowercase, tanpa emoji karena font brat tidak punya emoji)
  lines: [
    'apasih anjir?',
    'emang gw pikirin?',
    'diem tot',
    'gak ada yang nanya',
    'ya terus gw harus bilang wow gitu?',
    'sabar ya, otak kamu lagi loading',
    'bacot lu kebanyakan',
    'kocak sih, tapi gak lucu',
    'mending tidur aja deh',
    'lu ngomong apa sih',
    'iya iya, terserah lu aja',
    'gw bukan admin curhat',
    'wkwkwk sok asik banget',
    'lagi ngomong sama tembok ya?',
    'napa lu jadi sok penting',
    'udah? mau gw kasih tepuk tangan?',
    'jangan sok tau deh',
    'males ah, capek ngeladenin lu',
    'basi, ganti materi dong',
    'ini chat bukan sesi curhat',
  ],
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Stiker brat dengan satu kalimat acak
export async function roastStickerBuffer() {
  return makeBrat(pick(ROAST.lines));
}
