=========================================================
PANDUAN UPLOAD & INSTALL BOT WA DI KIOSPANEL
=========================================================

1. EDIT KONFIGURASI (config.js)
   - Buka file 'config.js' (bisa diedit langsung di File Manager Kiospanel setelah di-extract).
   - Ubah 'ownerNumber' dan 'phoneNumber' menjadi nomor WhatsApp khusus bot (format 628xxx, tanpa + atau spasi).
   - Pastikan 'usePairingCode: true' jika ingin menautkan nomor menggunakan Kode Pairing 8 digit di Console (lebih praktis daripada scan QR di panel).

2. UPLOAD KE KIOSPANEL
   - Login ke dashboard Kiospanel dan buka server bot kamu.
   - Masuk ke menu 'File Manager'.
   - Upload file 'bot-wa-kiospanel.zip' ini, lalu klik tombol titik tiga / klik kanan -> 'Unarchive' (Extract).

3. ATUR STARTUP & VERSI NODE.JS
   - Masuk ke menu 'Startup' di Kiospanel.
   - Pastikan 'Startup Command' berisi: npm start (atau node index.js).
   - Pastikan versi Node.js minimal Node 18 atau Node 20.

4. INSTALL DEPENDENSI & JALANKAN BOT
   - Buka tab 'Console'.
   - Ketik perintah: npm install
   - Tunggu sampai proses selesai (muncul folder node_modules).
   - Klik tombol 'Start' / 'Restart' pada panel.
   - Jika menggunakan Pairing Code, kode 8 digit akan muncul di Console. Masukkan kode tersebut di aplikasi WhatsApp > Perangkat Tertaut > Tautkan dengan nomor telepon.
