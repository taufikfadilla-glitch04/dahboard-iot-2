# Catatan Proyek AmbulanceCare

Isi berkas ini: (A) catatan tiap diskusi, (B) daftar yang perlu diubah, (C) apa yang masuk GitHub dan apa yang diatur di Cloudflare, (D) ringkasan sistem akhir.

---

## A. Catatan tiap diskusi

### Diskusi 1: Permintaan awal
- **Permintaan:** membuat dashboard untuk client/warga (mudah, tidak ribet, menarik) dan untuk pusat (monitoring dan kontrol), berdasarkan dua dokumen: `Laporan_Proyek_IoT_AmbulanceCare.md` dan `25782059_Aila_BabIoT_Revisi10Hal-v2.docx`.
- **Isi dokumen yang dipakai:**
  - Laporan proyek: status Menunggu, Diterima, Dalam perjalanan, Tiba di lokasi, Selesai; backend Node.js/Express; ESP32 dengan tombol SOS, Batal, Layar, Kirim.
  - Bab IoT: foto laporan, kategori kejadian, jarak Haversine, ETA, telemetri GPS ambulans tiap 3 detik, OLED, buzzer dan LED, GPS di GPIO16/17.
- **Keputusan:** kedua dokumen berbeda soal backend (Node.js vs Firebase). Dipilih Node.js/Express karena endpoint-nya sudah ada di laporan.
- **Hasil:** demo satu halaman dengan tab Warga dan Pusat, data simulasi. Pratinjau: https://claude.ai/artifact/1MCfjd3sgYGymGN2fDTaW4

### Diskusi 2: "Lanjutkan sampai selesai dan jelaskan"
- **Hasil:** backend Node.js/Express (data di `data.json`), dashboard tersambung API, firmware ESP32, dan panduan. Berkas: `ambulancecare-iot.zip`.
- **Diuji:** alur API lengkap dan sintaks JavaScript.
- **Catatan:** versi ini hanya berjalan di komputer sendiri (localhost). Tidak dipakai lagi setelah Diskusi 3.

### Diskusi 3: GitHub, Cloudflare publik, dan pembatasan akses
- **Pertanyaan:** bagaimana menaruh di GitHub, dashboard harus publik (Cloudflare), dan apakah client bisa mengakses dashboard pusat.
- **Jawaban inti:** versi Node.js tidak cocok untuk Cloudflare (butuh server menyala dan menulis berkas). Backend ditulis ulang untuk Cloudflare Workers dengan database D1. Halaman Warga dan Pusat dipisah. Akses pusat dikunci di server dengan `OPERATOR_KEY`, ditambah saran Cloudflare Access.
- **Hasil:** `ambulancecare-cloudflare.zip`, `README.md`.
- **Diuji (Wrangler lokal + D1 lokal):** buat SOS, SOS ESP32 tanpa duplikat, kunci salah ditolak (401), status berurutan, unit terdekat, ambulans bergerak dan tiba otomatis, telemetri, batal.

### Diskusi 4: Lanjutan
- Menyelesaikan pengujian kedatangan otomatis ambulans, menulis `README.md`, dan mengemas ZIP.

### Diskusi 5: Catatan, dua dashboard, API, dan file GitHub
- **Pertanyaan:** buat `catatan.md`, pastikan ada dua dashboard, serta API dan file apa saja yang diunggah.
- **Hasil:** diperiksa bahwa halaman Warga tidak berisi UI atau kode Pusat dan sebaliknya. Daftar file GitHub dicek dengan simulasi `git add -A`.

### Diskusi 6: Langkah demi langkah push dan upload
- **Hasil:** panduan Tahap 0 sampai 7 (persiapan, repository GitHub, push, login Wrangler, buat D1, buat tabel, deploy, isi kunci rahasia, tes, deploy otomatis dari GitHub, ESP32, Cloudflare Access).
- **Diverifikasi ke dokumentasi Cloudflare:** menyambungkan Worker ke GitHub lewat Settings > Builds > Connect, dan perintah deploy bawaan `npx wrangler deploy`.

### Diskusi 7: Apa yang perlu diubah, catatan tiap diskusi, GitHub vs Cloudflare
- **Hasil:** berkas ini (bagian B dan C ditambahkan).

---

## B. Yang perlu diubah

### B1. Wajib (tanpa ini sistem tidak jalan)

| No | Berkas | Yang diubah | Cara |
|---|---|---|---|
| 1 | `wrangler.toml` baris 13 | `database_id = "GANTI_DENGAN_DATABASE_ID"` | Isi dengan ID dari `npx wrangler d1 create ambulancecare`, lalu commit dan push |
| 2 | Cloudflare (bukan berkas) | `OPERATOR_KEY` | `npx wrangler secret put OPERATOR_KEY`. Kunci panjang dan acak |
| 3 | Cloudflare (bukan berkas) | `DEVICE_KEY` | `npx wrangler secret put DEVICE_KEY`. Berbeda dari kunci operator |
| 4 | Remote git | `USERNAME` pada alamat repository | Ganti dengan nama akun GitHub Anda |

### B2. Wajib untuk ESP32 (`firmware/ambulancecare_esp32/config.h`, salin dari `config.example.h`)

| Isian | Nilai bawaan | Ubah menjadi |
|---|---|---|
| `WIFI_SSID` dan `WIFI_PASS` | `NAMA_WIFI`, `PASSWORD_WIFI` | Wi-Fi Anda (hotspot HP atau router) |
| `SERVER` | `https://ambulancecare.NAMA-AKUN.workers.dev` | Alamat hasil deploy Anda, tanpa `/` di akhir |
| `DEVICE_KEY` | `esp32-rahasia` | Sama persis dengan rahasia `DEVICE_KEY` di Cloudflare |
| `DEVICE_ID` | `ESP32-A1` | Nama unik per perangkat SOS (A1, A2, ...) |
| `ROLE_AMBULANCE` | `0` | `0` perangkat SOS warga, `1` pelacak ambulans |
| `UNIT_ID` | `AMB-01` | Nama unit, harus ada di tabel `units` (hanya bila `ROLE_AMBULANCE 1`) |
| `ALLOW_NO_FIX` | `1` | `0` untuk pemakaian nyata di luar ruangan. `1` hanya untuk uji dalam ruangan |

### B3. Disesuaikan dengan kondisi Anda

| Hal | Letak | Catatan |
|---|---|---|
| Daftar ambulans dan posisi awal | `schema.sql` baris 6 sampai 8 | Tambah atau ubah baris `INSERT OR IGNORE INTO units`. Nama unit harus sama dengan `UNIT_ID` di firmware. Jalankan `npm run db:remote` lagi untuk menambah (aman diulang) |
| Nama Worker | `wrangler.toml` baris 1 (`name`) | Menentukan alamat `NAMA.workers.dev`. Jika diganti, ubah juga `SERVER` di firmware |
| Teks, kategori kejadian, nomor 119 | `public/index.html` | Daftar kategori ada di konstanta `CATS`. Nomor darurat tertulis `119` |
| Jeda pembaruan | `setInterval(sync,3000)` di kedua halaman, `TELE_MS` di firmware | Naikkan jika mendekati batas gratis Cloudflare |

### B4. Perlu diubah sebelum dipakai nyata (bukan sekadar demo)

1. **Lokasi demo.** Di `public/index.html`: jika izin lokasi ditolak atau lokasi berada di luar kotak peta, sistem **memakai koordinat acak di sekitar Bandar Lampung**, bukan lokasi asli pelapor. Untuk layanan nyata ini harus diganti: wajib lokasi asli, atau minta pelapor menandai lokasi sendiri.
2. **Batas peta.** Kotak peta tertulis di fungsi `P` pada kedua halaman: lintang -5,40 sampai -5,46 dan bujur 105,23 sampai 105,30. Titik di luar kotak ini digambar di tepi peta. Untuk wilayah lain, ubah angka tersebut, atau ganti dengan peta Leaflet.
3. **Tombol "Simulasi SOS dari ESP32"** di `public/pusat/index.html`. Hapus bila tidak dibutuhkan.
4. **Cloudflare Access** untuk `/pusat*`, dan aturan **rate limiting** untuk `POST /api/requests` (dibuat di dashboard, bukan di kode).
5. **Sertifikat HTTPS di ESP32.** Firmware memakai `setInsecure()` (tidak memeriksa sertifikat). Ganti dengan `setCACert()`.
6. **Login petugas dengan akun masing-masing**, bukan satu kunci bersama.

---

## C. Apa yang masuk GitHub dan apa yang diatur di Cloudflare

### C1. Masuk GitHub (kode sumber, tidak berisi rahasia)

```
.dev.vars.example
.gitignore
README.md
catatan.md
package.json
package-lock.json
schema.sql
wrangler.toml                  <- boleh berisi database_id (bukan rahasia)
src/worker.js                  <- API
public/index.html              <- Dashboard Warga
public/pusat/index.html        <- Dashboard Pusat
public/_headers
firmware/ambulancecare_esp32/ambulancecare_esp32.ino
firmware/ambulancecare_esp32/config.example.h
```

### C2. Tidak boleh masuk GitHub (sudah dijaga `.gitignore`)

```
.dev.vars                      <- kunci uji lokal
firmware/.../config.h          <- kata sandi Wi-Fi dan DEVICE_KEY asli
node_modules/                  <- dibuat ulang oleh npm install
.wrangler/                     <- data lokal sementara
```
Sebelum `git commit`, jalankan `git status` dan pastikan empat hal di atas tidak muncul.

### C3. Diatur di Cloudflare (tidak ikut GitHub)

| Hal | Bagaimana | Kapan |
|---|---|---|
| Database D1 | `npx wrangler d1 create ambulancecare` | Sekali |
| Tabel dan data awal unit | `npm run db:remote` | Sekali, dan ulangi bila `schema.sql` berubah |
| `OPERATOR_KEY` dan `DEVICE_KEY` | `npx wrangler secret put ...` | Sekali, dan saat mengganti kunci |
| Kode (Worker dan halaman) | `npm run deploy`, atau otomatis lewat Settings > Builds > Connect ke repository GitHub | Setiap ada perubahan kode |
| Cloudflare Access (login petugas) | Zero Trust > Access > Applications | Sekali |
| Rate limiting | Security > WAF > Rate limiting rules | Sekali |
| Domain sendiri (opsional) | Worker > Settings > Domains & Routes | Sekali |

### C4. Tidak lewat keduanya

- `config.h` hanya ada di komputer Anda dan diunggah ke ESP32 lewat Arduino IDE.
- Isi database (permintaan, log) hanya ada di Cloudflare D1, tidak pernah ke GitHub.
- Mengubah `schema.sql` di GitHub **tidak** mengubah database online. Harus dijalankan `npm run db:remote`.
- Menyambungkan GitHub ke Cloudflare hanya mengirim kode. Rahasia tidak ikut dan database tidak otomatis dibuat.

---

## D. Ringkasan sistem akhir

| Bagian | Alamat | Berkas | Pengguna |
|---|---|---|---|
| Dashboard Warga | `/` | `public/index.html` | Semua orang |
| Dashboard Pusat | `/pusat/` | `public/pusat/index.html` | Petugas (kunci operator, disarankan plus Cloudflare Access) |
| API | `/api/...` | `src/worker.js` | Kedua dashboard dan ESP32 |

### API

| Metode | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/api/health` | Bebas | Cek server hidup |
| POST | `/api/requests` | Warga bebas; ESP32 pakai kunci perangkat | Kirim atau perbarui SOS |
| GET | `/api/requests/:id` | Pemilik ID | Status satu permintaan dan posisi unit |
| POST | `/api/requests/:id/cancel` | Pemilik ID | Batalkan |
| PATCH | `/api/requests/:id/status` | Operator | Majukan status (`{"status":1}` sampai `4`) |
| GET | `/api/state` | Operator | Semua permintaan, armada, log |
| GET | `/api/photo/:id` | Operator | Foto laporan |
| POST | `/api/units/:id/telemetry` | Perangkat | Posisi GPS ambulans |

Kunci dikirim lewat header `x-key`. Status berurutan: 0 Menunggu, 1 Diterima, 2 Dalam perjalanan, 3 Tiba, 4 Selesai. Saat status 1, server memilih unit siaga terdekat (Haversine).

### Yang sudah diuji dan yang belum
- **Sudah:** seluruh alur API di Wrangler lokal dengan D1 lokal, dan sintaks JavaScript kedua halaman.
- **Belum:** tampilan visual di browser, firmware di ESP32 sungguhan, deploy ke akun Cloudflare Anda, Cloudflare Access, dan GitHub.

### Batasan
- Prototipe proyek, belum layak untuk layanan darurat sungguhan.
- Pembaruan polling tiap 3 detik, bukan real-time penuh.
- Peta skematik, bukan peta jalan nyata. ETA dari jarak garis lurus dengan kecepatan 40 km/jam.
- Paket gratis Cloudflare Workers: 100.000 permintaan API per hari.
- Unit tanpa telemetri ESP32 disimulasikan oleh server (label "simulasi" di panel armada).

### Langkah lanjutan yang bisa dikerjakan
1. Ganti lokasi demo dengan lokasi wajib atau penanda manual.
2. Peta nyata dengan Leaflet.
3. Real-time dengan Durable Objects atau WebSocket.
4. Pemeriksaan sertifikat HTTPS di ESP32.
5. Login petugas dengan akun masing-masing.
6. Notifikasi suara saat SOS baru masuk di pusat.
