# AmbulanceCare (versi Cloudflare)

Dashboard Warga, Dashboard Pusat UGD, backend, dan firmware ESP32. Berjalan di Cloudflare Workers dengan database D1, jadi bisa diakses publik lewat internet tanpa komputer yang harus menyala terus.

## 1. Siapa boleh mengakses apa

| Bagian | Alamat | Siapa | Cara dibatasi |
|---|---|---|---|
| Dashboard Warga | `/` | Semua orang | Terbuka. Warga hanya bisa membuat permintaan dan memantau permintaannya sendiri |
| Dashboard Pusat | `/pusat/` | Petugas saja | Halaman terpisah, tidak ditautkan dari halaman warga, serta wajib kunci operator |
| API operator | `/api/state`, `/api/photo/*`, `PATCH /api/requests/*/status` | Petugas saja | Ditolak (401) tanpa `OPERATOR_KEY`. Pembatasan ini ada di server, jadi tidak bisa dilewati lewat browser |
| API perangkat | `POST /api/units/*/telemetry`, SOS dari ESP32 | ESP32 | Wajib `DEVICE_KEY` |

Jawaban untuk pertanyaan "apakah warga bisa membuka dashboard pusat?":
- Warga tidak bisa melihat data atau mengendalikan apa pun. Jika warga menebak alamat `/pusat/`, ia hanya melihat kotak masuk kunci. Tanpa kunci, semua data ditolak server.
- Warga hanya bisa melihat permintaannya sendiri lewat ID acak (13 karakter), tidak bisa melihat daftar permintaan orang lain.
- Untuk perlindungan lebih kuat, pasang **Cloudflare Access** di depan `/pusat/*` (bagian 6) agar halaman pusat bahkan tidak bisa dibuka oleh publik.

## 2. Struktur folder

```
src/worker.js          backend (API + database D1)
schema.sql             tabel database
public/index.html      Dashboard Warga
public/pusat/index.html Dashboard Pusat
wrangler.toml          konfigurasi Cloudflare
firmware/...           program ESP32
```

## 3. Mencoba di komputer sendiri

```
npm install
cp .dev.vars.example .dev.vars      # berisi kunci uji
npm run db:local                    # membuat tabel lokal
npm run dev                         # buka http://localhost:8787
```
Warga: `http://localhost:8787/`. Pusat: `http://localhost:8787/pusat/` (kunci `operator123`).

## 4. Menaruh di GitHub

1. Buat akun di github.com, lalu buat repository baru (misalnya `ambulancecare`). Jangan centang README, `.gitignore`, atau lisensi karena sudah ada di proyek.
2. Di folder proyek jalankan:
   ```
   git init
   git add .
   git commit -m "AmbulanceCare pertama"
   git branch -M main
   git remote add origin https://github.com/USERNAME/ambulancecare.git
   git push -u origin main
   ```
3. Berkas `.gitignore` sudah menjaga agar `.dev.vars` (kunci uji), `node_modules`, dan `firmware/**/config.h` (kata sandi Wi-Fi Anda) tidak ikut terunggah. Pastikan kunci asli dan kata sandi Wi-Fi tidak pernah masuk repository.

## 5. Deploy ke Cloudflare

Perlu akun Cloudflare (gratis). Jalankan sekali:

```
npx wrangler login
npx wrangler d1 create ambulancecare
```
Salin `database_id` dari hasilnya ke `wrangler.toml` (ganti `GANTI_DENGAN_DATABASE_ID`). ID ini bukan rahasia, boleh di-commit. Lalu:

```
npm run db:remote                          # membuat tabel di database online
npx wrangler secret put OPERATOR_KEY       # ketik kunci petugas yang kuat
npx wrangler secret put DEVICE_KEY         # ketik kunci untuk ESP32
npm run deploy
```
Hasilnya alamat publik `https://ambulancecare.NAMA-AKUN.workers.dev`. HTTPS aktif otomatis, sehingga lokasi GPS di HP warga juga berfungsi.

Deploy otomatis dari GitHub (opsional): di dashboard Cloudflare buka **Workers & Pages > Create > Import a repository**, pilih repository Anda. Deploy command: `npx wrangler deploy`. Setiap `git push` ke `main` akan men-deploy ulang. Kunci rahasia tetap diisi lewat `wrangler secret put` atau di **Settings > Variables and Secrets**.

Domain sendiri: **Workers > ambulancecare > Settings > Domains & Routes > Add > Custom domain** (domain harus dikelola di Cloudflare).

## 6. Mengunci Dashboard Pusat dengan Cloudflare Access (disarankan)

Ini membuat petugas harus login dulu (email dan kode sekali pakai) sebelum halaman pusat terbuka. Warga dan ESP32 tidak terpengaruh.

1. Dashboard Cloudflare, menu **Zero Trust > Access > Applications > Add an application > Self-hosted**.
2. Isi domain Anda, lalu tambahkan alamat yang dilindungi: `/pusat*`, `/api/state`, `/api/photo/*`, dan `/api/requests/*/status`.
3. Buat kebijakan *Allow* yang hanya berisi email petugas.

Nama menu bisa sedikit berbeda karena Cloudflare sering memperbarui tampilannya. Access paling mudah dipakai dengan domain sendiri.

Lindungi juga dari penyalahgunaan SOS palsu: di **Security > WAF > Rate limiting rules** batasi `POST /api/requests` per alamat IP (misalnya 5 permintaan per menit).

## 7. ESP32

1. Buka `firmware/ambulancecare_esp32/`, salin `config.example.h` menjadi `config.h`, lalu isi Wi-Fi, `SERVER` (alamat workers.dev Anda), dan `DEVICE_KEY`.
2. Pasang library TinyGPSPlus, Adafruit SSD1306, dan Adafruit GFX, lalu unggah ke ESP32.
3. Tombol dan kabel sama seperti sebelumnya: GPS TX ke GPIO16 dan RX ke GPIO17, OLED SDA ke GPIO21 dan SCL ke GPIO22, tombol SOS/Batal/Layar/Kirim ke GPIO32/33/13/14 (kaki lain ke GND), buzzer GPIO25, LED merah GPIO26, LED hijau GPIO27.
4. `ROLE_AMBULANCE 0` = perangkat SOS warga. `ROLE_AMBULANCE 1` = pelacak ambulans (isi `UNIT_ID`), mengirim posisi tiap `TELE_MS`.

Catatan keamanan: untuk HTTPS, firmware memakai `setInsecure()` (tidak memeriksa sertifikat server) agar mudah dicoba. Untuk pemakaian serius, ganti dengan `setCACert()` berisi sertifikat root, supaya kunci perangkat tidak bisa disadap lewat serangan perantara.

## 8. Batas paket gratis dan catatan

- Cloudflare Workers gratis: 100.000 permintaan API per hari. Satu dashboard yang terbuka seharian memakai sekitar 28.800 permintaan (polling 3 detik), dan satu ESP32 ambulans sekitar 28.800 per hari juga. Naikkan jeda `setInterval(sync,3000)` atau `TELE_MS` bila perlu, atau pakai paket berbayar. Berkas halaman statis tidak dihitung.
- Karena Worker tidak punya timer, simulasi gerak unit dijalankan saat ada yang membuka data. Unit dengan telemetri ESP32 nyata tidak disimulasikan (label "live" di panel armada).
- Pembaruan masih polling, bukan real-time penuh. Tahap lanjut bisa memakai Durable Objects atau WebSocket.
- Ini masih prototipe proyek, belum layak dipakai sebagai layanan darurat sungguhan.

## 9. Masalah umum

| Gejala | Solusi |
|---|---|
| `wrangler dev` error database | Jalankan `npm run db:local` dulu |
| Pusat meminta kunci terus | Kunci salah. Cek yang Anda isi di `wrangler secret put OPERATOR_KEY` |
| Perubahan kode tidak muncul | Jalankan ulang `npm run deploy`, lalu muat ulang dengan Ctrl+Shift+R |
| ESP32 kode 401 | `DEVICE_KEY` di `config.h` berbeda dengan di Cloudflare |
| ESP32 kode negatif (-1, -11) | Wi-Fi putus, `SERVER` salah ketik, atau TLS gagal. Cek alamat dan jaringan |

## 10. Yang perlu diubah

Wajib sebelum online: `database_id` di `wrangler.toml`; kunci rahasia lewat `npx wrangler secret put OPERATOR_KEY` dan `DEVICE_KEY` (jangan pakai kunci contoh); `config.h` di firmware (Wi-Fi, `SERVER`, `DEVICE_KEY`, `DEVICE_ID` unik).

Disesuaikan: daftar unit ambulans di `schema.sql`, area peta (rumus `const P=...` di kedua halaman), dan nama Worker di `wrangler.toml`.

Sebelum pemakaian nyata: hapus tombol "Simulasi SOS", ganti koordinat demo saat izin lokasi ditolak dengan pesan "aktifkan lokasi", set `ALLOW_NO_FIX 0`, ganti `setInsecure()` dengan `setCACert()`, dan pasang Cloudflare Access serta pembatasan laju. Daftar lengkap ada di `catatan.md`.
