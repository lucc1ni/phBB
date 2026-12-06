# AGENT.md

## Proyek
- Bot WhatsApp pakai @whiskeysockets/baileys (tidak resmi), ESM ("type": "module"). Jalan: node index.js.
- Entry: index.js (koneksi, QR, reconnect 3 detik, HTTP status di PORT 10292, /qr, /qr.png). Perintah di handler.js (handle()). Konfigurasi config.js (baca .env).
- Folder: lib/ (fitur), auth/ (sesi WA), assets/ (Roboto-Light.ttf, menu.png), bin/yt-dlp.
- Env: OWNER_NUMBERS, WEATHER_API_KEY, GROQ_API_KEY, GROQ_MODEL, BACKUP_HOUR.
- Login: scan QR di http://IP:10292/qr. "Belum login" di konsol tidak selalu berarti harus scan ulang (creds.json kadang registered:false).
- Owner: OWNER_NUMBERS. Pengirim LID diubah ke nomor lewat phoneOf().
- User biasa: !daftar Nama | 08xxx (registry.js, users.json). Cooldown 5 detik, limit 20 perintah per hari WIB (lib/limit.js, memori).
- Mode self/public, blokir, maintenance, admin, cooldown di settings.json (lib/settings.js).
- Anti-spam (lib/antispam.js): lebih dari 6 pesan dalam 10 detik = diabaikan 2 menit. Owner dan admin dikecualikan.
- Indikator mengetik: showTyping, lalu sendPresenceUpdate('paused') di blok finally handle().

## Perintah
- Umum: menu, ping, info, cuaca (WEATHER_API_KEY, saat ini 401), tempmail, daftar, wiki, short (TinyURL), ingatkan, pass, berita, menfess.
- Stiker: s, brat, attp, smeme. Audio: vn. Downloader: ytmp3, ytmp4, igdl, ttdl, fbdl (alias fb), dl (yt-dlp). Video diremux ke MP4 supaya bisa dibuka.
- Tag bot: AI Groq (lib/ai.js), tanpa riwayat.
- Info gratis (lib/freeapi.js) dan funapi (lib/funapi.js): tebak sering 429. Novel (lib/novel.js), cerita di memori.
- Botcoin: lib/coin.js (coin.json), lib/tshop.js, lib/mining.js (!mining, !tshop, !coin).
- Owner: eval, user, status, statistik, broadcast, ban, unban, mode, admin, izin, log, maintenance, cooldown, evalkunci, panel, backupdata, sapa, kirimsapa. Aksi berbahaya minta !ya dalam 30 detik.
- Blackjack, saldo, klaim, tukar sudah DIHAPUS. Game 2 pemain (lib/game2p.js) disembunyikan.

## Menu
- Teks di lib/menu.js (SECTIONS, menuFull, menuSection, menuKeys). !menu kirim assets/menu.png dengan teks sebagai caption.
- Format menu lama: kotak ╭━╮, blok ┌─ 🌐 *JUDUL*, item │ ◦ cmd  _desc_, penutup └──────────────. Jangan diganti desain ramai.

## Penjadwal dan pemantau
- lib/scheduler.js: startScheduler(getSock) sekali saat WA tersambung. Pengingat tiap 15 detik. Cek RAM tiap 60 detik. Backup harian jam BACKUP_HOUR WIB.
- Backup (backupData): users.json, settings.json, reminders.json, audit.log, coin.json ke backup/. auth/ tidak ikut.
- lib/monitor.js: panelText() untuk !panel. Batas di config.js (RAM 1024 MB, disk 3072 MB).

## Fitur khusus
- Sapa (lib/sapa.js): MANUAL lewat !kirimsapa (owner). Berita RSS ANTARA dan CNN Indonesia, foto, ringkasan AI, motivasi AI. Penerima: users.json plus grup dengan !sapa on. Belum diuji dari WhatsApp.
- Berita (lib/berita.js): !berita untuk semua pengguna, manual. Belum diuji dari WhatsApp.
- Menfess (lib/menfess.js): chat pribadi saja. Pengirim wajib terdaftar atau owner. Penerima boleh nomor mana pun (kalau gagal kirim, pengirim diberi tahu). Kirim: !menfess <nomor> | <pesan>. Balas: !balas <kode> | <pesan> (case 'balas' di handler, balasMenfess). Blokir: !menfess blokir (toggle). Tidak ada batas harian/cooldown. Pengaturan di objek MENFESS (maxLen 500, maxMediaMb 16, threadDays 7). menfess.json berisi nomor kedua pihak untuk penanganan penyalahgunaan, jangan ditampilkan ke pengguna. Belum diuji dari WhatsApp.

## Catatan teknis
- Update yt-dlp: curl ulang ke releases/latest/download/yt-dlp_linux, chmod 755 bin/yt-dlp.
- Endpoint gagal dari panel: api.quotable.io, api.open-notify.org, Jikan, worldtimeapi, official-joke-api. is.gd diblokir, pakai TinyURL.
- Baileys tidak resmi: nomor bisa dibatasi WhatsApp kalau terlalu banyak pesan.
- State di memori (limit, pending !ya, tempmail, novel, anti-spam, cooldown) reset saat restart. Saldo Botcoin, hak akses, pengingat, menfess aman di file JSON.
- reminders.json dan backup/ belum di-ignore di GitHub (keputusan pengguna).
- Belum diuji dari WhatsApp: stiker, meme, vn, downloader, tempmail, tag AI, novel, !panel, !ingatkan, anti-spam, backupdata, !menu, botcoin, sapa, berita, menfess.
- Menfess sekarang bisa kirim foto dan video (maks 16 MB) dengan teks sebagai caption, dari pesan sendiri atau reply media. Diambil dari lib/media.js (findMedia, downloadMedia).
- Stiker acak realtime (lib/stikerRandom.js, pengaturan STIKER_RANDOM): kalau user membalas pesan bot dengan stiker, bot balas stiker acak (bentuk dan warna acak, dibuat saat itu). Dicek di handler lewat isStickerReplyToBot. Hanya user terdaftar atau owner.
- Balasan stiker: kalau user membalas pesan bot dengan stiker, bot balas stiker brat berisi kalimat sindiran acak (lib/stikerRandom.js, daftar ROAST.lines, pakai makeBrat). Hanya user terdaftar atau owner.
- Blokir menfess oleh owner: !menfessban <nomor> dan !menfessunban <nomor> (handler, OWNER_CMDS, bukan bisa diberikan ke admin). Daftar di menfess.json field banned. Pengguna yang diblokir dibalas "*Maaf ya, fitur menfess sudah gak bisa lagi kamu pakai.. #move-on*" untuk !menfess dan !balas. Fungsi menfessBan dan menfessUnban di lib/menfess.js.
