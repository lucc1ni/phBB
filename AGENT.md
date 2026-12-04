Bot WhatsApp berbasis @whiskeysockets/baileys (tidak resmi), ESM ("type": "module"). Jalan dengan node index.js.

- Entry: index.js (koneksi, QR, reconnect 3 detik, HTTP status di PORT, /qr dan /qr.png). Perintah di handler.js (handle()). Konfigurasi di config.js (baca .env).
- Login: QR di http://IP:10292/qr. Sesi di auth/. creds.json kadang registered:false walau sudah tersambung, jadi "Belum login" di konsol tidak selalu berarti harus scan ulang.
- Owner: OWNER_NUMBERS di .env. Owner tanpa daftar, cooldown, dan limit. Pengirim LID diubah ke nomor lewat phoneOf().
- User biasa: harus !daftar Nama | 08xxx (registry.js, users.json). Cooldown 5 detik, limit 20 perintah per hari WIB (lib/limit.js, memori). Tag AI juga kena aturan ini.
- Mode self/public, blokir, maintenance, admin, cooldown di settings.json (lib/settings.js).
- Anti-spam (lib/antispam.js): lebih dari 6 pesan dalam 10 detik = diabaikan 2 menit. Owner dan admin dikecualikan.

Perintah:
- Umum: menu, ping, info, cuaca <kota> (WEATHER_API_KEY, saat ini 401), tempmail (mail.tm), daftar, wiki, short (TinyURL), ingatkan, pass, berita.
- Stiker: s, brat (assets/fonts/Roboto-Light.ttf), attp, smeme atas|bawah.
- Audio: vn (OGG Opus). Downloader: ytmp3, ytmp4, igdl, ttdl, dl (yt-dlp di bin/yt-dlp), musik/lagu.
- Tag bot: AI Groq (lib/ai.js, GROQ_API_KEY, GROQ_MODEL). Tanpa riwayat.
- Info gratis (lib/freeapi.js): gempa, sholat, kurs, arti, quote, kucing, anjing, iss, libur.
- Funapi (lib/funapi.js): fakta, trivia, jawab, terjemah, quran, meme, resep, lirik, btc, qr, tebak (sering 429).
- Novel (lib/novel.js): novel <tema>, lanjut. Cerita di memori, kedaluwarsa 1 jam.
- Botcoin (lib/mining.js, lib/tshop.js, lib/coin.js, data coin.json): !mining (10x/hari WIB, cooldown 60 detik, owner/admin tanpa batas, tidak memakai limit harian), !tshop, !tshop beli (+5 limit harian, 50 Botcoin, maks +20 per hari), !coin atau !saldocoin. Hadiah skala 1/50 dibulatkan ke atas, minimal 1. Perintah mining, tshop, coin lewat FREE_CMDS. Batas harian pakai dailyMax(who). coin.json masuk BACKUP_FILES.
- Owner: eval, user list|add|del, status, statistik, broadcast, ban, unban, mode, admin list|add|del, izin, log [n], maintenance, cooldown, evalkunci, panel, backupdata, sapa, kirimsapa.
- Aksi berbahaya (broadcast, ban, unban, user del) minta !ya dalam 30 detik.
- Blackjack, saldo, klaim, tukar sudah DIHAPUS.

Menu: teks menu di lib/menu.js (SECTIONS, menuFull, menuSection, menuKeys). !menu dan !menu all kirim assets/menu.png dengan teks sebagai caption. Kategori: umum, info, mining, stiker, audio, downloader.

Pemantau dan penjadwal:
- lib/monitor.js: panelText() untuk !panel. Batas di config.js (RAM 1024 MB, disk 3072 MB, CPU 1, alert 85%).
- lib/scheduler.js: startScheduler(getSock) dipanggil sekali saat WA pertama tersambung. Tiap 15 detik kirim pengingat. Tiap 60 detik cek RAM dan kirim peringatan ke owner (maks sekali per 30 menit). Backup harian jam BACKUP_HOUR WIB.
- Pengingat (lib/reminder.js): !ingatkan <10m|2h|1d|19:30> <pesan>, list, del <nomor>. Maks 10 per user, data di reminders.json.
- Backup data (backupData): users.json, settings.json, reminders.json, audit.log, coin.json ke backup/YYYY-MM-DD/, simpan 7 hari. auth/ tidak ikut.
- lib/sapa.js: sapa MANUAL, tanpa jadwal. Hanya owner lewat !kirimsapa. Berita RSS ANTARA dan CNN Indonesia nasional (acak dari 10 item terbaru, judul viral/gosip dilewati), foto, ringkasan AI 4-6 kalimat, motivasi AI, nama media, link. Foto gagal, kirim teks. Link terkirim di sapa.json (100 terakhir). Penerima: users.json plus grup dengan !sapa on. Perintah: !sapa on/off/list/tes. Jeda 2,5 detik. Belum diuji dari WhatsApp.
- lib/berita.js: !berita untuk semua pengguna (manual). Acak dari 5 berita teratas tiap feed sapa, judul viral/gosip dilewati, ringkasan AI, foto, sumber, link. Pengaturan di objek BERITA (pickFrom, skipRe, captionMax). Tidak mencatat ke sapa.json. Diuji dengan sock palsu, belum dari WhatsApp.

Game 2 pemain (lib/game2p.js) DISEMBUNYIKAN: import, hook, dan case di handler.js dihapus. File tetap ada.

Catatan:
- Update yt-dlp: curl ulang ke releases/latest/download/yt-dlp_linux, lalu chmod 755 bin/yt-dlp.
- Jalur API downloader (DL_API_URL), makeTtp dan makeQuote di lib/fancy.js tidak dipakai.
- Endpoint gagal dari panel: api.quotable.io, api.open-notify.org, Jikan, worldtimeapi, official-joke-api. is.gd diblokir, pakai TinyURL. Feed RSS ANTARA dan CNN terbuka dari panel.
- Belum diuji dari chat WhatsApp nyata: stiker, meme, vn, downloader, tempmail, tag AI, novel, !panel, !ingatkan, anti-spam, backupdata, !menu (foto dan caption), botcoin, sapa, berita.
- Baileys tidak resmi: nomor bisa dibatasi WhatsApp kalau terlalu banyak pesan.
- State di memori (limit, pending !ya, tempmail, novel, anti-spam, cooldown) reset saat restart. Saldo Botcoin, hak akses, pengingat aman di file JSON.
- !pass [panjang] (alias !password): password acak 8-64 karakter, default 12, crypto.randomInt.
- reminders.json dan backup/ belum di-ignore di GitHub (keputusan pengguna).
