// NimrodDevice.cpp - see NimrodDevice.h for what this is and why.
//
// THE NUMBERS HERE (Rule 1, argued; each belongs in a setting once a device reads its settings from the site):
//   POLL_MS 3000          the pairing poll, the site's own screen_pair.js POLL_MS.
//   PAIR_WAIT_MS 15 min   how long one code is shown before a new one is asked for (the site's codes expire sooner, and
//                         an expired code gets a new one at once; this only bounds a poll that never hears back).
//   JOIN_MS 20 s          how long joining the Wi-Fi may take before the setup page comes up instead.
//   SETUP_MS 10 min       how long the setup page waits for somebody before trying the saved Wi-Fi again.

#include "NimrodDevice.h"
#include <M5Unified.h>
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <NetworkClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include "NimrodVoice.h"

// The core is built with the full default certificate bundle (CONFIG_MBEDTLS_CERTIFICATE_BUNDLE_DEFAULT_FULL).
extern const uint8_t x509_crt_bundle_start[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t x509_crt_bundle_end[] asm("_binary_x509_crt_bundle_end");

namespace nimrod {

static const uint32_t POLL_MS = 3000;
static const uint32_t PAIR_WAIT_MS = 15UL * 60UL * 1000UL;
static const uint32_t JOIN_MS = 20000;
static const uint32_t SETUP_MS = 600000;
static const int MAX_PEOPLE = 8;

static Preferences prefs;
static NetworkClientSecure tls;
static Config conf;
static String base, ssid, pass, key, person, pname;

// ---- the face ---------------------------------------------------------------------------------------------------------
void face(const String &title, const String &l1, const String &l2, const String &l3) {
  auto &d = M5.Display;
  const int w = d.width(), h = d.height(), cx = w / 2;
  d.fillScreen(TFT_BLACK);
  if (w == h) d.drawCircle(cx, h / 2, w / 2 - 3, 0x2E6A);   // a round screen gets its ring
  d.setTextDatum(middle_center);
  d.setTextColor(TFT_WHITE, TFT_BLACK);
  d.setFont(&fonts::FreeSansBold12pt7b);
  d.drawString(title, cx, h * 70 / 240);
  d.setFont(&fonts::FreeSans9pt7b);
  if (l1.length()) d.drawString(l1, cx, h * 112 / 240);
  if (l2.length()) d.drawString(l2, cx, h * 140 / 240);
  if (l3.length()) d.drawString(l3, cx, h * 168 / 240);
}

static void bigCode(const String &code) {
  auto &d = M5.Display;
  const int w = d.width(), h = d.height(), cx = w / 2;
  d.fillScreen(TFT_BLACK);
  d.setTextDatum(middle_center);
  d.setTextColor(TFT_WHITE, TFT_BLACK);
  d.setFont(&fonts::FreeSans9pt7b);
  d.drawString("Type this code at", cx, h * 58 / 240);
  d.drawString("nimrodecosystem.com/pair", cx, h * 80 / 240);
  d.setFont(&fonts::FreeSansBold24pt7b);
  d.drawString(code.substring(0, 3) + " " + code.substring(3), cx, h * 132 / 240);
  d.setFont(&fonts::FreeSans9pt7b);
  d.drawString("signed in", cx, h * 182 / 240);
}

// ---- a little JSON, by hand: the answers are small and known, and a library is one more thing to carry ----------------
static String jsonStr(const String &body, const String &name, int from = 0) {
  int k = body.indexOf("\"" + name + "\"", from);
  if (k < 0) return "";
  int c = body.indexOf(':', k);
  int q = body.indexOf('"', c + 1);
  if (c < 0 || q < 0) return "";
  String out;
  for (int i = q + 1; i < (int)body.length(); i++) {
    char ch = body[i];
    if (ch == '\\' && i + 1 < (int)body.length()) { out += body[++i]; continue; }
    if (ch == '"') break;
    out += ch;
  }
  return out;
}
static String jsonEsc(const String &s) {
  String o;
  for (char ch : s) { if (ch == '"' || ch == '\\') o += '\\'; if ((uint8_t)ch >= 0x20) o += ch; }
  return o;
}

static String htmlEsc(const String &s) {
  String o;
  for (char ch : s) {
    if (ch == '&') o += "&amp;"; else if (ch == '<') o += "&lt;"; else if (ch == '>') o += "&gt;";
    else if (ch == '\'') o += "&#39;"; else if (ch == '"') o += "&quot;"; else o += ch;
  }
  return o;
}

// ---- the site ---------------------------------------------------------------------------------------------------------
static int request(const char *method, const String &path, const String &json, String &answer, bool withKey,
                   uint32_t waitMs = 8000) {
  HTTPClient http;
  http.setReuse(true);          // the connection stays open between presses: most of what a socket would save
  http.setTimeout(waitMs);
  http.setConnectTimeout(waitMs);
  if (!http.begin(tls, base + path)) return -1;
  if (withKey) http.addHeader("X-Device-Key", key);
  int code;
  if (strcmp(method, "POST") == 0) { http.addHeader("Content-Type", "application/json"); code = http.POST(json); }
  else code = http.GET();
  answer = code > 0 ? http.getString() : "";
  http.end();
  return code;
}

// ---- 1. Wi-Fi, from a phone ---------------------------------------------------------------------------------------------
static Cancel cancelled = nullptr;
static bool resumeFlag = false;   // (row 2.442) the setup page saved a network just before this start
static bool wantsOut() { return cancelled && cancelled(); }

static void setupPortal() {
  WiFi.mode(WIFI_AP);
  WiFi.softAP(conf.setupSsid);
  DNSServer dns;
  dns.start(53, "*", WiFi.softAPIP());
  WebServer web(80);
  bool saved = false;
  auto page = [&]() {
    String h = String("<!doctype html><meta name=viewport content='width=device-width'><title>") + conf.label + "</title>"
               "<body style='font:18px sans-serif;max-width:28em;margin:24px auto;padding:0 16px'>"
               "<h1>" + conf.label + "</h1><p>Which Wi-Fi should it use?</p><form method=post action=/save>"
               "<p><label>Network name<br><input name=s style='font:inherit;width:100%' value='" + htmlEsc(ssid) + "'></label></p>"
               "<p><label>Password<br><input name=p type=password style='font:inherit;width:100%'></label></p>"
               "<p><label>Site (leave it as it is)<br><input name=b style='font:inherit;width:100%' value='" + htmlEsc(base) + "'></label></p>"
               "<p><button style='font:inherit;padding:8px 18px'>Save</button></p></form></body>";
    web.send(200, "text/html", h);
  };
  web.on("/", HTTP_GET, page);
  web.onNotFound(page);   // a phone's "sign in to this network" check lands here too
  web.on("/save", HTTP_POST, [&]() {
    prefs.putString("ssid", web.arg("s"));
    prefs.putString("pass", web.arg("p"));
    String b = web.arg("b");
    b.trim();
    if (b.startsWith("https://")) prefs.putString("base", b);
    prefs.putBool("resume", true);   // after the restart, carry on to pairing
    web.send(200, "text/html", "<meta name=viewport content='width=device-width'><body style='font:18px sans-serif;margin:24px'>"
                               "Saved. It is starting again, and this network goes away.</body>");
    saved = true;
  });
  web.begin();
  face("Set up Wi-Fi", "On a phone, join", String("\"") + conf.setupSsid + "\"", cancelled ? "Hold to stop" : "then follow the page");
  uint32_t t0 = millis();
  bool out = false;
  while (!saved && millis() - t0 < SETUP_MS) {
    dns.processNextRequest(); web.handleClient(); delay(5);
    if (wantsOut()) { out = true; break; }
  }
  if (out) {   // back to what it was doing, its own network gone
    web.stop(); dns.stop(); WiFi.softAPdisconnect(true);
    startWiFi();
    return;
  }
  delay(800);
  ESP.restart();
}

static bool joinWiFi() {
  WiFi.mode(WIFI_STA);
  if (WiFi.status() != WL_CONNECTED) WiFi.begin(ssid.c_str(), pass.c_str());
  face("Wi-Fi", "Joining", ssid);
  uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < JOIN_MS && !wantsOut()) delay(200);
  return WiFi.status() == WL_CONNECTED;
}

// ---- 2. pairing ---------------------------------------------------------------------------------------------------------
static bool pairNow() {
  String ans;
  int c = request("POST", "/api/screen-pair/request", String("{\"label\":\"") + jsonEsc(conf.label) + "\"}", ans, false);
  if (c != 200) { face("Pairing", "The site did not answer", "Trying again"); delay(5000); return false; }
  String code = jsonStr(ans, "code"), poll = jsonStr(ans, "poll_token");
  if (code.length() != 6 || !poll.length()) { delay(3000); return false; }
  bigCode(code);
  uint32_t t0 = millis();
  while (millis() - t0 < PAIR_WAIT_MS) {
    for (uint32_t w = 0; w < POLL_MS; w += 50) { if (wantsOut()) return false; delay(50); }
    String st;
    if (request("POST", "/api/screen-pair/status", "{\"code\":\"" + code + "\",\"poll_token\":\"" + jsonEsc(poll) + "\"}", st, false) != 200) continue;
    String state = jsonStr(st, "state");
    if (state == "claimed") {
      key = jsonStr(st, "device_key");
      if (key.length()) { prefs.putString("key", key); face("Paired", "It is on your", "account now"); delay(1500); return true; }
    }
    if (state == "expired" || state == "unknown") return false;   // a new code
  }
  return false;
}

// ---- 3. whose screens ---------------------------------------------------------------------------------------------------
static bool pickPerson(Chooser choose) {
  String ans;
  int c = request("GET", "/api/people", "", ans, true);
  if (c != 200) { face("People", "Could not list them", String("(") + c + ")"); delay(4000); return false; }
  String ids[MAX_PEOPLE], names[MAX_PEOPLE];
  int n = 0, at = 0;
  while (n < MAX_PEOPLE) {
    int k = ans.indexOf("\"id\"", at);
    if (k < 0) break;
    ids[n] = jsonStr(ans, "id", k);
    names[n] = jsonStr(ans, "name", k);
    at = k + 4;
    if (ids[n].length()) n++;
  }
  if (n == 0) { face("People", "Nobody on this", "account yet"); delay(4000); return false; }
  int i = n > 1 && choose ? choose(names, n) : 0;
  if (i < 0 || i >= n) i = 0;
  person = ids[i];
  pname = names[i];
  prefs.putString("person", person);
  prefs.putString("pname", pname);
  return true;
}

// ---- the sketch's calls -------------------------------------------------------------------------------------------------
void begin(const Config &cfg) {
  conf = cfg;
  prefs.begin("nimrod", false);
  if (cfg.forgetWifi) { prefs.clear(); face("Forgotten", "Wi-Fi and pairing", "are cleared"); delay(1500); }
  ssid = prefs.getString("ssid", "");
  pass = prefs.getString("pass", "");
  base = prefs.getString("base", cfg.defaultBase);
  key = prefs.getString("key", "");
  person = prefs.getString("person", "");
  pname = prefs.getString("pname", "");
  resumeFlag = prefs.getBool("resume", false);
  if (resumeFlag) prefs.remove("resume");
  tls.setCACertBundle(x509_crt_bundle_start, x509_crt_bundle_end - x509_crt_bundle_start);
}

void ensureReady(Chooser choose) {
  if (!ssid.length() || !joinWiFi()) setupPortal();
  while (!key.length()) { if (pairNow()) break; }
  while (!person.length()) { if (pickPerson(choose)) break; }
}

bool online() { return WiFi.status() == WL_CONNECTED; }
void rejoin() { face("Wi-Fi", "Lost: joining again"); joinWiFi(); }

// ---- (row 2.442) working without the site -------------------------------------------------------------------------------
void startWiFi() {
  if (!ssid.length()) { WiFi.mode(WIFI_OFF); return; }
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid.c_str(), pass.c_str());
}

bool paired() { return key.length() && person.length(); }
bool resumeSetup() { return resumeFlag; }

bool connect(Chooser choose, Cancel cancel) {
  cancelled = cancel;
  resumeFlag = false;
  bool ok = false;
  if (!ssid.length() || !joinWiFi()) {
    if (!wantsOut()) setupPortal();   // restarts once a network is saved; returns only if cancelled
  } else {
    while (!key.length() && !wantsOut()) { if (pairNow()) break; }
    while (key.length() && !person.length() && !wantsOut()) { if (pickPerson(choose)) break; }
    ok = paired();
  }
  cancelled = nullptr;
  return ok;
}

void forgetAll() {
  prefs.clear();
  face("Forgotten", "Wi-Fi and pairing", "are cleared");
  delay(1500);
  ESP.restart();
}

bool canSpeak() { return M5.Speaker.isEnabled(); }

bool say(const char *word, uint8_t volume) {
  if (!M5.Speaker.isEnabled()) return false;
  for (int i = 0; i < VOICE_COUNT; i++) {
    if (strcmp(VOICE_CLIPS[i].word, word) != 0) continue;
    M5.Speaker.setVolume(volume);
    M5.Speaker.stop();
    // channel 0, stop whatever it was saying: a second press says the new word, not both.
    return M5.Speaker.playRaw(VOICE_CLIPS[i].data, VOICE_CLIPS[i].samples, VOICE_RATE, false, 1, 0, true);
  }
  return false;
}

Sent press(const char *device, const char *word, uint32_t waitMs) {
  String ans;
  Sent s{0, 0};
  s.http = request("POST", "/api/device/press/" + person,
                   String("{\"device\":\"") + device + "\",\"word\":\"" + word + "\"}", ans, true, waitMs);
  if (s.http == 200) {
    int at = ans.indexOf("\"screens\"");
    s.screens = at >= 0 ? ans.substring(ans.indexOf(':', at) + 1).toInt() : 0;
  }
  return s;
}

void forgetPairing() {
  prefs.remove("key"); prefs.remove("person"); prefs.remove("pname");
  face("Forgotten", "Pairing cleared", "Starting again");
  delay(1500);
  ESP.restart();
}

const String &personName() { return pname; }

void showSent(const String &said, const Sent &s) {
  String line;
  if (s.http == 200) line = s.screens > 0 ? said + ": sent" : said + ": no screen is on";
  else if (s.http == 403) line = "Not allowed: pair again";
  else if (s.http == 429) line = "Slower, please";
  else line = said + ": not sent (" + s.http + ")";
  face(pname.length() ? pname : String("Ready"), line);
}

}  // namespace nimrod
