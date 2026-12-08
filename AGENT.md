# AGENT.md

## Proyek
- Bot WhatsApp pakai @whiskeysockets/baileys (tidak resmi), ESM ("type": "module"). Jalan: node index.js.
- Entry: index.js (koneksi, QR, reconnect 3 detik, HTTP status PORT 10292, /qr, /qr.png). Perintah di handler.js (handle()). Konfigurasi config.js (baca .env).
- Folder: lib/ (fitur), auth/ (sesi WA), assets/ (Roboto-Light.ttf, menu.png), bin/yt-dlp.
- Env: OWNER_NUMBERS, WEATHER_API_KEY, GROQ_API_KEY, GROQ_MODEL, BACKUP_HOUR.
- Login: scan QR di http://IP:10292/qr. "Belum login" di konsol tidak selalu berarti harus scan ulang (creds.json kadang registered:false).
- Owner: OWNER_NUMBERS. Pengirim LID diubah ke nomor lewat phoneOf().
- User biasa: !daftar Nama | 08xxx (registry.js, users.json). Cooldown 5 detik, limit 20 perintah per hari WIB (lib/limit.js, memori).
- Mode self/public, blokir, maintenance, admin, cooldown di settings.json (lib/settings.js).
- Anti-spam (lib/antispam.js): lebih dari 6 pesan dalam 10 detik = diabaikan 2 menit. Owner dan admin dikecualikan.
- Indikator mengetik: showTyping, lalu sendPresenceUpdate('paused') di finally handle().

## Perintah
- Umum: menu, ping, info, cuaca (WEATHER_API_KEY, saat ini 401), tempmail, daftar, wiki, short (TinyURL), ingatkan, pass, berita, men
- Foto referensi di assets/a246fd0da26c2c0565bc09f6f0977007.png tidak dipakai sebagai template (tidak bisa dibaca gayanya oleh AI).
- !pokemon (alias !poke) di lib/pokemon.js: buka kartu acak (PokéAPI, 5x sehari WIB), koleksi, latih (xp, naik level sampai 50), evolve sampai E3. Data user di pokemon.json. Pengaturan di POKE. Menu kategori KARTU POKÉMON. Tahap 2+ (bertarung, dungeon, PVP, market, leaderboard) belum dibuat.
- Kode kartu Pokémon yang ditempel pengguna (terobfuskasi, berisi kredensial) tidak dijalankan dan tidak dipakai.
- !sa di lib/sa.js: reply/kirim video, hasil video 5 detik dengan audio (bukan stiker, karena stiker WA tidak punya suara). Video tanpa audio ditolak. Pengaturan di SA. Sudah dites lokal (dengan dan tanpa audio), belum dites dari WA.
- Stiker suara WA: fitur resmi untuk pengguna (beta), belum ada API. Baileys 7.0.1 tidak punya field stiker suara; opsi patch protobuf tidak resmi belum dibuat.
- !pokemon disembunyikan (POKE.enabled = false). !iqc sudah dihapus.
- !ss di lib/ss.js: stiker bersuara eksperimental (tidak resmi). Patch proto.Message.encode menulis field 134 (FutureProofMessage > StickerMessage + audio Ogg Opus). Dimatikan default: SS.enabled = false. Tes lokal lolos (struktur bytes dan konversi Ogg). Belum dites dari WA. Pesan ke diri sendiri (self-chat) kemungkinan tidak kena patch.
