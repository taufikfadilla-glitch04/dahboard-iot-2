#pragma once
// ===== PENGATURAN (ubah sesuai kondisi Anda) =====
const char* WIFI_SSID  = "NAMA_WIFI";
const char* WIFI_PASS  = "PASSWORD_WIFI";
const char* SERVER     = "https://ambulancecare.NAMA-AKUN.workers.dev";  // alamat Cloudflare Anda, tanpa / di akhir
const char* DEVICE_KEY = "esp32-rahasia";             // harus sama dengan DEVICE_KEY di server
const char* DEVICE_ID  = "ESP32-A1";                  // nama unik perangkat SOS
#define ROLE_AMBULANCE 0                              // 0 = perangkat SOS warga, 1 = pelacak unit ambulans
const char* UNIT_ID    = "AMB-01";                    // dipakai bila ROLE_AMBULANCE = 1
#define ALLOW_NO_FIX 1                                // 1 = pakai koordinat uji bila GPS belum fix (uji dalam ruangan)
const double TEST_LAT = -5.4285, TEST_LNG = 105.262;

#define TELE_MS 3000                                  // jeda kirim posisi ambulans; naikkan ke 5000 bila HTTPS terasa lambat

