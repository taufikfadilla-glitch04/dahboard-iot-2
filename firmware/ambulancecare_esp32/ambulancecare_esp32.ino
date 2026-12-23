// AmbulanceCare - firmware ESP32
// Library (Arduino IDE > Library Manager): TinyGPSPlus, Adafruit SSD1306, Adafruit GFX
// Board: "ESP32 Dev Module"
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <TinyGPSPlus.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#include "config.h"   // salin dari config.example.h lalu isi (berkas config.h tidak boleh di-commit)

// ===== PIN =====
#define GPS_RX   16   // ke pin TX modul GPS
#define GPS_TX   17   // ke pin RX modul GPS
#define BTN_SOS  32
#define BTN_BATAL 33
#define BTN_LAYAR 13
#define BTN_KIRIM 14
#define BUZZER   25
#define LED_R    26
#define LED_G    27

Adafruit_SSD1306 oled(128, 64, &Wire, -1);
TinyGPSPlus gps;
const char* STN[] = {"Menunggu", "Diterima", "Menuju lokasi", "Tiba", "Selesai"};
String reqId = "";
int reqSt = -1;
bool pending = false;
uint8_t page = 0;
unsigned long tTele = 0, tPoll = 0, tRetry = 0, tWifi = 0, tDraw = 0;

void beep(int n) { for (int i = 0; i < n; i++) { digitalWrite(BUZZER, HIGH); delay(80); digitalWrite(BUZZER, LOW); delay(80); } }

bool btn(uint8_t pin) {  // true sekali saat tombol ditekan (debounce 40 ms)
  static unsigned long t[40]; static bool st[40];
  bool now = !digitalRead(pin);
  if (now != st[pin] && millis() - t[pin] > 40) { st[pin] = now; t[pin] = millis(); return now; }
  return false;
}

bool getPos(double &la, double &ln) {
  if (gps.location.isValid() && gps.location.age() < 5000) { la = gps.location.lat(); ln = gps.location.lng(); return true; }
#if ALLOW_NO_FIX
  la = TEST_LAT; ln = TEST_LNG; return true;
#endif
  return false;
}

String http(const char* method, String path, String body, int &code) {
  WiFiClientSecure sc; WiFiClient pc; HTTPClient h;
  String url = String(SERVER) + path;
  if (url.startsWith("https")) { sc.setInsecure(); h.begin(sc, url); }  // lihat catatan keamanan di README
  else h.begin(pc, url);
  h.setTimeout(8000);
  h.addHeader("Content-Type", "application/json");
  h.addHeader("x-key", DEVICE_KEY);
  code = h.sendRequest(method, body);
  String r = code > 0 ? h.getString() : "";
  h.end();
  return r;
}

void sendSOS() {
  double la, ln; int code;
  if (WiFi.status() != WL_CONNECTED || !getPos(la, ln)) { pending = true; beep(3); return; }
  String body = "{\"src\":\"ESP32\",\"device\":\"" + String(DEVICE_ID) + "\",\"name\":\"" + String(DEVICE_ID) +
                "\",\"cat\":\"SOS tombol\",\"lat\":" + String(la, 6) + ",\"lng\":" + String(ln, 6) + "}";
  String r = http("POST", "/api/requests", body, code);
  if (code == 200 || code == 201) {
    int i = r.indexOf("\"id\":\"");
    if (i >= 0) reqId = r.substring(i + 6, r.indexOf('"', i + 6));
    reqSt = 0; pending = false; beep(1);
  } else { pending = true; beep(3); }
}

void cancelSOS() {
  if (reqId == "") return;
  int code; http("POST", "/api/requests/" + reqId + "/cancel", "{}", code);
  if (code == 200) { reqId = ""; reqSt = -1; pending = false; beep(2); }
}

void pollStatus() {
  int code; String r = http("GET", "/api/requests/" + reqId, "", code);
  if (code != 200) return;
  int i = r.indexOf("\"st\":");               // "st" pertama = status permintaan
  int st = i >= 0 ? r.substring(i + 5).toInt() : reqSt;
  if (st != reqSt) beep(2);
  reqSt = st;
  if (r.indexOf("\"cancel\":true") >= 0 || st >= 4) reqId = "";
}

void sendTelemetry() {
  double la, ln; int code;
  if (WiFi.status() != WL_CONNECTED || !getPos(la, ln)) return;
  String body = "{\"lat\":" + String(la, 6) + ",\"lng\":" + String(ln, 6) + ",\"sat\":" + String(gps.satellites.value()) +
                ",\"spd\":" + String(gps.speed.kmph(), 0) + ",\"rssi\":" + String(WiFi.RSSI()) + "}";
  http("POST", "/api/units/" + String(UNIT_ID) + "/telemetry", body, code);
}

void draw() {
  oled.clearDisplay(); oled.setTextSize(1); oled.setTextColor(SSD1306_WHITE); oled.setCursor(0, 0);
  bool wifi = WiFi.status() == WL_CONNECTED;
  bool fix = gps.location.isValid() && gps.location.age() < 5000;
  if (page == 0) {
    oled.println(ROLE_AMBULANCE ? UNIT_ID : DEVICE_ID);
    oled.println(wifi ? "WiFi : OK" : "WiFi : mencari...");
    oled.println(fix ? "GPS  : FIX " + String(gps.satellites.value()) + " sat" : "GPS  : mencari...");
    if (!ROLE_AMBULANCE) {
      oled.println(pending ? "SOS  : TERTUNDA" : reqSt >= 0 ? "SOS  : " + String(STN[reqSt]) : "SOS  : siaga");
      oled.println("[SOS] kirim [Batal]");
    }
  } else if (page == 1) {
    double la, ln; bool ok = getPos(la, ln);
    oled.println("Koordinat");
    if (ok) { oled.println(String(la, 6)); oled.println(String(ln, 6)); }
    if (!fix) oled.println("(koordinat uji)");
  } else {
    oled.println("Server"); oled.println(SERVER);
    oled.println("Sinyal: " + String(wifi ? WiFi.RSSI() : 0) + " dBm");
    oled.println("ID: " + (reqId == "" ? String("-") : reqId));
  }
  oled.display();
}

void setup() {
  Serial.begin(115200);
  pinMode(BTN_SOS, INPUT_PULLUP); pinMode(BTN_BATAL, INPUT_PULLUP);
  pinMode(BTN_LAYAR, INPUT_PULLUP); pinMode(BTN_KIRIM, INPUT_PULLUP);
  pinMode(BUZZER, OUTPUT); pinMode(LED_R, OUTPUT); pinMode(LED_G, OUTPUT);
  Serial2.begin(9600, SERIAL_8N1, GPS_RX, GPS_TX);
  Wire.begin(21, 22);
  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  WiFi.mode(WIFI_STA); WiFi.begin(WIFI_SSID, WIFI_PASS);
  beep(1);
}

void loop() {
  while (Serial2.available()) gps.encode(Serial2.read());
  bool wifi = WiFi.status() == WL_CONNECTED;
  if (!wifi && millis() - tWifi > 10000) { tWifi = millis(); WiFi.reconnect(); }   // sambung ulang otomatis
  digitalWrite(LED_G, wifi); digitalWrite(LED_R, pending);

  if (btn(BTN_LAYAR)) page = (page + 1) % 3;
#if ROLE_AMBULANCE
  if (millis() - tTele > TELE_MS) { tTele = millis(); sendTelemetry(); }
#else
  if (btn(BTN_SOS) || btn(BTN_KIRIM)) sendSOS();                                   // Kirim = coba kirim ulang
  if (btn(BTN_BATAL)) cancelSOS();
  if (pending && millis() - tRetry > 10000) { tRetry = millis(); sendSOS(); }      // kirim ulang otomatis
  if (reqId != "" && millis() - tPoll > 5000) { tPoll = millis(); pollStatus(); }  // ikuti status dari pusat
#endif
  if (millis() - tDraw > 500) { tDraw = millis(); draw(); }
}
