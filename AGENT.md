Bot WhatsApp berbasis @whiskeysockets/baileys (ESM, "type": "module"), jalan dengan node index.js.

- Entry: index.js (koneksi, QR, reconnect, HTTP status di PORT, /qr dan /qr.png). Perintah di handler.js (titik masuk handle()). Konfigurasi di config.js (baca .env).
- Login: lewat QR di http://IP:10292/qr. Sesi di auth/. creds.json kadang registered:false walau sudah tersambung, jadi "Belum login" di konsol tidak selalu berarti harus scan ulang. Jika putus, buka /qr.
- Owner: OWNER_NUMBERS di .env (6282281602325). Owner tanpa daftar, cooldown, dan limit. Pengirim LID diubah ke nomor lewat phoneOf().
- Pengguna biasa: harus !daftar Nama | 08xxx (registry.js, users.json). Cooldown 5 detik per nomor, limit 20 perintah per hari WIB (lib/limit.js, memori). Pesan tag AI juga kena aturan ini.
- Mode self/public dan blokir di settings.json (lib/settings.js).

Perintah:
- Umum: menu, ping, info, cuaca <kota> (OpenWeatherMap, WEATHER_API_KEY), tempmail (mail.tm, sesi di memori), daftar.
- Stiker: s/sticker, brat (lib/brat.js, font assets/fonts/Roboto-Light.ttf, emoji ditolak), attp (lib/fancy.js makeAttp, animasi), smeme atas|bawah (lib/meme.js, ffmpeg drawtext).
- Audio: vn (lib/audio.js, OGG Opus).
- Downloader: ytmp3, ytmp4, igdl, ttdl, dl (lib/downloader.js, yt-dlp di bin/yt-dlp, tanpa API key). musik/lagu <judul> (searchAudio: ytsearch1 lalu audio MP3, tidak disimpan ke panel).
- Tag bot (bukan perintah): dijawab AI Groq (lib/ai.js askAi, GROQ_API_KEY di .env, model config.aiModel = env GROQ_MODEL, default openai/gpt-oss-120b). Tanpa riwayat. Deteksi tag: isBotTagged/mentionsOf di handler.js.
- Owner: eval, user list|add|del, status, broadcast (jeda 1,5 detik), ban/unban, mode self|public.

Catatan:
- Update yt-dlp: curl ulang ke releases/latest/download/yt-dlp_linux lalu chmod 755 bin/yt-dlp.
- Downloader punya jalur API (DL_API_URL/DL_API_KEY) yang tidak dipakai. Kalau DL_API_URL diisi, download() memakai API.
- Stiker attp, dan ttp/qc sudah dihapus dari perintah. makeTtp, makeQuote di lib/fancy.js tidak dipakai.
- Fitur media (stiker, meme, vn, downloader Instagram/TikTok, tempmail) belum semuanya diuji dari chat WhatsApp nyata.
- Baileys tidak resmi: nomor bisa dibatasi WhatsApp kalau terlalu banyak pesan.
- Info API (lib/info.js): getWiki (id.wikipedia REST summary, perintah !wiki) dan shortenUrl (TinyURL, perintah !short). is.gd diblokir Cloudflare dari IP panel, jangan dipakai.
- Efek mengetik: showTyping() di handler.js (presence composing + jeda acak 0,9–1,8 detik) sebelum switch perintah, dan 1,2–2,5 detik untuk tag AI.
- Blackjack (lib/blackjack.js): !bj <jumlah> (10-5000, default 100), !hit, !stand, !double. Blackjack alami 3:2, menang 1:1, seri kembali, dealer ambil sampai 17. Game aktif kedaluwarsa 5 menit, taruhan hangus. Satu game per pengguna. Dek baru tiap game.
- Ekonomi (lib/economy.js): saldo awal 1000, !saldo, !klaim (500 sekali sehari WIB), !tukar <nomor> menambah batas perintah harian sampai reset WIB. Data di blackjack.json (players dan games, bukan memori). Harga dan promo di prices.json, berlaku tanpa restart.
- Limit harian memakai dailyMax(who) = config.dailyLimit + tambahan tukar, maksimal maksPerHari (100). Perintah bj, hit, stand, double, saldo, klaim, tukar tidak kena limit harian (NO_DAILY_LIMIT di handler.js), hanya cooldown.
- Info gratis tanpa API key (lib/freeapi.js): !gempa (BMKG), !sholat <kota> (Aladhan, method 20 Kemenag), !kurs [jumlah] [dari] [ke] (open.er-api), !arti <kata> (dictionaryapi.dev, Inggris saja), !quote (zenquotes), !kucing / !anjing (TheCatAPI, dog.ceo, dikirim sebagai gambar), !iss (wheretheiss.at), !libur [tahun] (Nager.Date, hari libur ID).
- Endpoint yang gagal dari panel: api.quotable.io dan api.open-notify.org (tidak bisa diakses). Kamus Indonesia tidak ada di dictionaryapi.dev.
- Fitur API gratis lanjutan (lib/funapi.js): !fakta, !trivia dan !jawab <A-D> (state per chat di memori, 60 detik), !terjemah <kode> <teks> (MyMemory), !quran <surat> [ayat|awal-akhir] (equran.id), !meme (meme-api, tanpa NSFW), !resep (TheMealDB, Inggris), !lirik <artis> | <judul> (lyrics.ovh), !btc (CoinGecko IDR dan USD), !qr <teks> (qrserver, dikirim gambar), !tebak <nama> (agify, genderize, nationalize).
- !kodepos tidak dibuat: zippopotam mengembalikan kosong untuk kode pos Indonesia.
