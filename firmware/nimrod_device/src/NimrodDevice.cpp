// NimrodDevice.cpp - see NimrodDevice.h for what this is and why.
//
// THE NUMBERS HERE (Rule 1, argued; each belongs in a setting once a device reads its settings from the site):
//   POLL_MS 3000          the pairing poll, the site's own screen_pair.js POLL_MS.
//   PAIR_WAIT_MS 15 min   how long one code is shown before a new one is asked for (the site's codes expire sooner, and
//                         an expired code gets a new one at once; this only bounds a poll that never hears back).
//   JOIN_MS 20 s          how long joining the Wi-Fi may take before the setup page comes up instead.
//   SAVED_JOIN_MS 40 s    (2026-12-27) how long the saved network is tried at the start before the setup page comes up:
//                         the time the two 20 s tries took before it (JOIN_TRIES 2, gone), kept so a network that really
//                         is gone shows its setup page no later than it did. FOR longer: after a USB reset the router let
//                         a Dial back in only after 23 to 101 s in the light-tiles session's tests. AGAINST: a changed
//                         network or password waits that much longer for its setup page, and that page goes on trying
//                         the saved network anyway (RETRY_MS), so the long case is still caught there.
//   REJOIN_QUIET_MS 10 s  (2026-12-27) within SAVED_JOIN_MS, once the radio has given up and been silent this long, the
//                         saved network is asked again, and the silence wanted doubles each time (10 s, then 20 s: asks
//                         at about 0, 11 and 32 s). After a USB reset the router turns the Dial away for a while; whether
//                         that while runs from the reset or starts again at each ask is not known (the tests: an ask
//                         about 20 s after the last got in once in three; 30 s and more of silence always did). FOR
//                         shorter: if it runs from the reset, sooner asks get in sooner. AGAINST: if each ask starts it
//                         again, close asks keep the Dial out for good, and every ask is noise on somebody's network.
//                         Doubling gives the first case its early chance and the second its silence. While the radio
//                         retries by itself (a network not found), it is never silent, so nothing is added.
//   GOODBYE_MS 100 ms     (2026-12-27) how long a restart of our own waits after telling the router goodbye, so the
//                         frame is sent before the chip resets. One frame takes far less, retries included. FOR longer: a
//                         busy channel. AGAINST: every restart waits it, though a tenth of a second is not seen.
//   SETUP_MS 10 min       how long the setup page waits for somebody before trying the saved Wi-Fi again.
//   RETRY_MS 60 s         (2026-12-27) with a network saved, how often the setup page tries it again by itself, while
//                         nobody is on the setup network or the USB page; joined, it goes on without a restart. A Dial
//                         went to "Set up Wi-Fi" on 2026-12-27 after a restart, with its Wi-Fi most likely still saved,
//                         and would have sat there ten minutes. Short enough that a router back up is joined within a
//                         minute; long enough that a phone joining the setup network has time to do it.
//   FORGET_HOLD_MS 5 s    (2026-12-27) how much longer the start-up hold must last, with a countdown, before Wi-Fi and
//                         pairing are forgotten. A press as it starts was enough before, and a knob in use is pressed.
//   ASIDE_FLOOR 30000     (2026-12-27) bytes: callAside's connection is kept open only while the largest free block of
//                         memory is at least this, so the press connection has room for a handshake of its own (its biggest
//                         single pieces are two buffers of about 16 KB). Below it, the aside connection is closed after each
//                         question, as every connection was before. 40000 first, a guess. (2027-01-01) Read on Mike's Dial:
//                         after a press and a game the largest block stays at 36,852 even with both connections closed and
//                         154,000 bytes free, so 40000 meant a new connection for every question from then on, 1.6 s each. And
//                         some 270 new connections in a row were opened with the largest block at 31,732 to 36,852.
//   ASIDE_FREE 70000      (2027-01-01) bytes free in all, the other half of that: an open connection takes about 43 KB and a
//                         handshake some more while it lasts. The Dial has about 115,000 with the sign's connection open.
//   IDLE_MS 20 s          (2026-12-27) a kept connection with no answer for this long is closed and opened fresh, not
//                         reused: a router or the site may have dropped it without the device seeing, and then a press
//                         is written into nothing and waits out its whole limit, lost. One new handshake for the first
//                         press after a pause is the cheaper cost (every press had one before), and a lost Yes or No
//                         on the dual buttons, minutes apart, is the dear one. Over the sign's 5 s question, so its
//                         connection stays warm; under any idle limit on the way, which nobody has measured. 60 s
//                         first, made 20 at the devices session's argument: the price of too short is a handshake.
//   DROP_LINE_MS 60 s     (2026-12-27) the USB line's "Wi-Fi dropped" line is printed when the reason changes, and
//                         otherwise at most this often, with a count of the drops it stood for. FOR shorter: a join that
//                         fails three ways in a minute shows each way, and a new reason always prints at once anyway.
//                         AGAINST: with the network gone, the library retries every few seconds for hours and the line
//                         would bury everything else on it.
//   FACE_MARGIN 4 px      (2026-12-27) how far inside the round screen's ring (and a square screen's edge) a face line
//                         may reach before it is cut with "...". FOR more: letters touching the ring are harder to read.
//                         AGAINST: every pixel of margin is a letter less on the bottom line, which has only about 197.

#include "NimrodDevice.h"
#include <M5Unified.h>
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <NetworkClientSecure.h>
#include <HTTPClient.h>
#include <StreamString.h>
#include <Preferences.h>
#include <esp_heap_caps.h>
#include <esp_system.h>   // esp_register_shutdown_handler (the goodbye before a restart)
#include <esp_wifi.h>     // esp_wifi_disconnect
#include "NimrodVoice.h"
#include "NimrodInside.h"
// (2026-12-27) Only in the updater's desk tests (NIMROD_TRY, firmware/tools/desk_try.py, which writes this header outside
// the repository): the address and the certificate of a copy of the site on the desktop.
#if defined(NIMROD_TRY) && __has_include("nimrod_try_site.h")
#include "nimrod_try_site.h"
#endif

// The core is built with the full default certificate bundle (CONFIG_MBEDTLS_CERTIFICATE_BUNDLE_DEFAULT_FULL).
extern const uint8_t x509_crt_bundle_start[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t x509_crt_bundle_end[] asm("_binary_x509_crt_bundle_end");

namespace nimrod {

static const uint32_t POLL_MS = 3000;
static const uint32_t PAIR_WAIT_MS = 15UL * 60UL * 1000UL;
static const uint32_t JOIN_MS = 20000;
static const uint32_t SAVED_JOIN_MS = 40000;
static const uint32_t REJOIN_QUIET_MS = 10000;
static const uint32_t GOODBYE_MS = 100;
static const uint32_t SETUP_MS = 600000;
static const uint32_t RETRY_MS = 60000;
static const uint32_t FORGET_HOLD_MS = 5000;
static const uint32_t ASIDE_FLOOR = 30000;
static const uint32_t ASIDE_FREE = 70000;
static const uint32_t IDLE_MS = 20000;
static const uint32_t DROP_LINE_MS = 60000;
static const int FACE_MARGIN = 4;
static const int MAX_PEOPLE = 8;

static Preferences prefs;
// (2026-12-31) A CONNECTION THAT PAUSES WHILE IT WAITS. The board package reads an answer's body in a loop with no pause in
// it (Stream::timedRead, 3.3.10), for as long as the request may wait. The sign asks on core 0, where the watchdog restarts
// the Dial after 5 s without a pause: 0.3.15 restarted 25 times in an hour on Mike's Dial, nearly always in that loop, with
// the rest of an answer not come. Every read there asks available() first, so the pause is here: one tick (1 ms), only when
// there is nothing to read. Why the answers stopped halfway is another question; this makes one that does harmless.
class PausingClient : public NetworkClientSecure {
public:
  int available() override {
    const int n = NetworkClientSecure::available();
    if (n <= 0) vTaskDelay(1);
    return n;
  }
};
static PausingClient tls;
static PausingClient tlsAside;   // callAside's own (2026-12-27)
static Config conf;
static String base, ssid, pass, key, person, pname;
// (2026-12-27) base, key, person and pname are read by a second task now (callAside, personId: the Dial's sign asks on a
// task of its own), while the loop's pairing and the USB page can change them. A String being replaced frees its old
// memory, so a copy taken mid-change could read freed memory. Every change takes idLock, and every read from another
// task takes a copy under it. The loop's own reads need no lock: only the loop changes them.
static SemaphoreHandle_t idLock = nullptr;
static SemaphoreHandle_t asideLock = nullptr;   // (2026-12-27) tlsAside, one question at a time: the sign's, or the updater's
static void setId(String &field, const String &v) {
  if (idLock) xSemaphoreTake(idLock, portMAX_DELAY);
  field = v;
  if (idLock) xSemaphoreGive(idLock);
}
static String copyId(const String &field) {
  if (idLock) xSemaphoreTake(idLock, portMAX_DELAY);
  String c = field;
  if (idLock) xSemaphoreGive(idLock);
  return c;
}

// ---- the face ---------------------------------------------------------------------------------------------------------
// (2026-12-27) EVERY LINE FITS. Lines ran off the round Dial ("next: to a screen (..."), so each is measured in the font
// it is drawn in (textWidth) against the room at its height, and cut with "..." at the end when it does not fit. The
// fixed lines were written short enough to fit whole (measured against M5GFX's FreeSans advances, 2026-12-27); the cut
// is for names nobody controls here: screens, people, networks.
// Room on a round screen: the width of the circle FACE_MARGIN inside its ring, at the edge of the line's letters nearer
// the screen's edge (taken as 0.3 of the font's line height either side of the middle: about half a capital, in both
// fonts used). A screen that is not round: its width less a margin each side.
static int faceRoom(int y) {
  auto &d = M5.Display;
  const int w = d.width(), h = d.height();
  if (w != h || d.isEPD()) return w - 2 * FACE_MARGIN;
  const float r = w / 2.0f - 3 - FACE_MARGIN, dy = fabsf(y - h / 2.0f) + d.fontHeight() * 0.3f;
  return dy >= r ? 0 : (int)(2 * sqrtf(r * r - dy * dy));
}
static String faceFit(const String &s, int y) {
  auto &d = M5.Display;
  const int room = faceRoom(y);
  if (d.textWidth(s.c_str()) <= room) return s;
  String t = s;
  while (t.length() && d.textWidth((t + "...").c_str()) > room) t.remove(t.length() - 1);
  t.trim();
  return t + "...";
}

void face(const String &title, const String &l1, const String &l2, const String &l3) {
  auto &d = M5.Display;
  const int w = d.width(), h = d.height(), cx = w / 2;
  // One write for the whole face (2026-12-09): on an e-ink screen (the Core Ink) every drawing call outside a write is
  // a refresh of its own, about a second each. On the Dial's and the Core2's screens it only groups the transfers.
  d.startWrite();
  d.fillScreen(TFT_BLACK);
  if (w == h && !d.isEPD()) d.drawCircle(cx, h / 2, w / 2 - 3, 0x2E6A);   // a round screen gets its ring (the Core Ink is square)
  d.setTextDatum(middle_center);
  d.setTextColor(TFT_WHITE, TFT_BLACK);
  d.setFont(&fonts::FreeSansBold12pt7b);
  const int yt = h * 70 / 240, y1 = h * 112 / 240, y2 = h * 140 / 240, y3 = h * 168 / 240;
  d.drawString(faceFit(title, yt), cx, yt);
  d.setFont(&fonts::FreeSans9pt7b);
  if (l1.length()) d.drawString(faceFit(l1, y1), cx, y1);
  if (l2.length()) d.drawString(faceFit(l2, y2), cx, y2);
  if (l3.length()) d.drawString(faceFit(l3, y3), cx, y3);
  d.endWrite();
}

static void bigCode(const String &code) {
  auto &d = M5.Display;
  const int w = d.width(), h = d.height(), cx = w / 2;
  d.startWrite();   // one refresh on e-ink, as face()
  d.fillScreen(TFT_BLACK);
  d.setTextDatum(middle_center);
  d.setTextColor(TFT_WHITE, TFT_BLACK);
  // (2026-12-27) Lower than before: at 80 of 240 the address was wider (about 215 px) than the round screen there
  // (about 205); at 98 there is about 215 and more. Measured from M5GFX's font advances, not on a Dial.
  d.setFont(&fonts::FreeSans9pt7b);
  d.drawString("Type this code at", cx, h * 72 / 240);
  d.drawString("nimrodecosystem.com/pair", cx, h * 98 / 240);
  d.setFont(&fonts::FreeSansBold24pt7b);
  d.drawString(code.substring(0, 3) + " " + code.substring(3), cx, h * 140 / 240);
  d.setFont(&fonts::FreeSans9pt7b);
  d.drawString("signed in", cx, h * 186 / 240);
  d.endWrite();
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
// (2026-12-27) ONE HTTPClient PER CONNECTION, KEPT FOR AS LONG AS THE PROGRAM RUNS. Each request made its own before,
// and ~HTTPClient() stops the connection (HTTPClient.cpp, board package 3.3.10), so setReuse did nothing and every
// press was a whole TLS handshake: the Dial's joystick cursor followed a couple of seconds late (Mike, 2026-12-27; the
// light-tiles session found the cause). Kept, the next request goes out on the open connection (HTTPClient::connect
// reuses a connected client), and a closed one is opened again as before.
//
// A kept connection is never reused after the Wi-Fi went away (a disconnect, or pauseWiFi's standby: the radio off with
// the connection still marked open), nor after IDLE_MS unused: either way it may be dead without the device seeing,
// and a press written into a dead connection is lost. Each connection keeps its own count of the drops it has seen, so
// each task closes only its own.
static uint32_t wifiDrops = 0;   // Wi-Fi disconnects since start (the event task and pauseWiFi add to it)
static void dropped() { __atomic_add_fetch(&wifiDrops, 1, __ATOMIC_RELAXED); }
// (2026-12-27) For joinSaved's asks: the radio's attempts that ended (every drop but our own leave, reason 8), and when
// the radio last dropped at all. Written on the Wi-Fi event task only.
static uint32_t attemptsEnded = 0, lastDropAt = 0;
struct Conn {
  NetworkClientSecure &client;
  HTTPClient http;
  uint32_t seenDrops = 0;   // wifiDrops when it was last used
  uint32_t lastUsed = 0;    // millis() at its last answer
  explicit Conn(NetworkClientSecure &c) : client(c) {}
};
static Conn mainConn(tls), asideConn(tlsAside);
// The main connection (`tls`) is used by the loop (pairing, the USB page, `call`) and, on the Dial, by its sending task
// (`press`): one at a time. Recursive, so a request made while a caller already holds it cannot lock itself out.
static SemaphoreHandle_t mainLock = nullptr;
static Timing timing{};        // the main connection's, since the last takeTiming
static Timing asideTiming{};   // callAside's, since the last takeAsideTiming
static portMUX_TYPE asideMux = portMUX_INITIALIZER_UNLOCKED;

// A request on a kept connection that finds it closed by the far end fails before anything is sent: connect() fails
// (-1) or the headers cannot be written (-2). Only then is it sent once more, on a new connection. Anything later (-3
// and on: headers went, the answer did not come) may have reached the site, and a "next" sent twice moves twice.
static bool neverWent(int code) { return code == HTTPC_ERROR_CONNECTION_REFUSED || code == HTTPC_ERROR_SEND_HEADER_FAILED; }

// (2026-12-31) A press connection idle for IDLE_MS is never used again (requestOn opens a new one), but it kept its
// memory, about 43 KB, until the next press. On Mike's Dial one press left the largest free block at 36,852 bytes, under
// ASIDE_FLOOR as it was then, so from then on the sign opened a new connection for every question: 1.6 s each, not 0.2. So it is closed when
// its time is up. Asked by callAside, before its own question; a press in progress has the lock, and is left alone.
static void closeIdleMain() {
  if (!mainLock || xSemaphoreTakeRecursive(mainLock, 0) != pdTRUE) return;
  if (mainConn.lastUsed && millis() - mainConn.lastUsed > IDLE_MS) { mainConn.client.stop(); mainConn.lastUsed = 0; }
  xSemaphoreGiveRecursive(mainLock);
}

static int requestOnce(HTTPClient &http, NetworkClientSecure &client, const String &site, const String &devKey,
                       const char *method, const String &path, const String &json, String &answer, bool withKey,
                       uint32_t waitMs, bool *cutOff) {
  http.setReuse(true);
  http.setTimeout(waitMs);
  http.setConnectTimeout(waitMs);
  if (!http.begin(client, site + path)) return -1;
  if (withKey) http.addHeader("X-Device-Key", devKey);
  int code;
  if (strcmp(method, "POST") == 0) { http.addHeader("Content-Type", "application/json"); code = http.POST(json); }
  else code = http.GET();
  answer = "";
  if (code > 0 && http.getSize() != 0) {   // 0: the site said there is none
    // Not getString(): it hands over half an answer as if it were all of it. writeToStream says so, and closes the connection.
    StreamString body;
    const int got = http.writeToStream(&body);
    if (got >= 0) answer = body;
    else {
      if (cutOff) *cutOff = true;
      // On the USB line, to find out why (2026-12-31). Numbers only: how much came is a length, not the answer.
      Serial.printf("nimrod: an answer stopped at %lu s: %s, code %d, error %d, %u letters came, free heap %u\n",
                    (unsigned long)(millis() / 1000), &client == &tls ? "press connection" : "second connection", code, got,
                    (unsigned)body.length(), (unsigned)ESP.getFreeHeap());
      // Asking has no answer, then: the sign took an empty one for "nothing to show". A press keeps its code: the site had it.
      if (strcmp(method, "GET") == 0) code = got;
    }
  }
  // One that never began (-11: the whole wait), or was never asked (-1, -2). 0.3.16's hour had a wait of 5 s in most
  // stretches of ten minutes and nothing that said when, or on which connection.
  else if (code < 0)
    Serial.printf("nimrod: no answer at %lu s: %s, error %d, free heap %u\n", (unsigned long)(millis() / 1000),
                  &client == &tls ? "press connection" : "second connection", code, (unsigned)ESP.getFreeHeap());
  http.end();   // with reuse, and the site not asking to close, this leaves the connection open (it clears the headers)
  return code;
}
// `wasOpen`: set when the request went out on a connection kept from before (the timing figures count them).
static int requestOn(Conn &c, const String &site, const String &devKey, const char *method, const String &path,
                     const String &json, String &answer, bool withKey, uint32_t waitMs, bool *wasOpen = nullptr,
                     bool *cutOff = nullptr) {
  const uint32_t drops = __atomic_load_n(&wifiDrops, __ATOMIC_RELAXED);
  if (c.client.connected() && (drops != c.seenDrops || millis() - c.lastUsed > IDLE_MS)) c.client.stop();
  c.seenDrops = drops;
  const bool open = c.client.connected();
  int code = requestOnce(c.http, c.client, site, devKey, method, path, json, answer, withKey, waitMs, cutOff);
  if (open && neverWent(code)) {
    c.client.stop();
    code = requestOnce(c.http, c.client, site, devKey, method, path, json, answer, withKey, waitMs, cutOff);
    if (wasOpen) *wasOpen = false;
  } else if (wasOpen) *wasOpen = open;
  if (code > 0) c.lastUsed = millis();   // an answer came: it was alive then
  return code;
}
static int request(const char *method, const String &path, const String &json, String &answer, bool withKey,
                   uint32_t waitMs = 8000) {
  if (mainLock) xSemaphoreTakeRecursive(mainLock, portMAX_DELAY);
  const uint32_t t0 = millis();
  bool open = false;
  // Copies: on the Dial this runs on its sending task, while the loop's pairing can change them (idLock, above).
  bool cut = false;
  const int code = requestOn(mainConn, copyId(base), copyId(key), method, path, json, answer, withKey, waitMs, &open, &cut);
  const uint32_t took = millis() - t0;
  timing.requests++;
  if (open) timing.reused++;
  if (cut) timing.cutOff++;
  timing.totalMs += took;
  if (took > timing.longestMs) timing.longestMs = took;
  if (mainLock) xSemaphoreGiveRecursive(mainLock);
  return code;
}
bool takeTiming(Timing &t) {
  if (mainLock) xSemaphoreTakeRecursive(mainLock, portMAX_DELAY);
  t = timing;
  timing = Timing{};
  if (mainLock) xSemaphoreGiveRecursive(mainLock);
  return t.requests > 0;
}
bool takeAsideTiming(Timing &t) {
  portENTER_CRITICAL(&asideMux);
  t = asideTiming;
  asideTiming = Timing{};
  portEXIT_CRITICAL(&asideMux);
  return t.requests > 0;
}

// ---- 1. Wi-Fi, from a phone ---------------------------------------------------------------------------------------------
static Cancel cancelled = nullptr;
static bool resumeFlag = false;   // (row 2.443) the setup page saved a network just before this start
static bool wantsOut() { return cancelled && cancelled(); }

// (below, in 4) the USB page during the phone setup: 0 nothing came, USB_JOINED it joined a network the page sent,
// USB_OTHER the page asked something else (or the join failed).
static const int USB_JOINED = 1, USB_OTHER = 2;
static int usbInPortal();
static void waitUsbClaim();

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
  auto showPortal = [&]() {
    // (2026-12-27) a saved network is still saved: say so, so nobody thinks it was lost. Worded to fit the round Dial:
    // "Or join" and the setup network's name ran off it on one line, so the name has its own.
    if (ssid.length())
      face("Can't join yet", ssid, "Still saved; or join", String("\"") + conf.setupSsid + "\"");
    else
      face("Set up Wi-Fi", "On a phone, join", String("\"") + conf.setupSsid + "\"", cancelled ? "Hold to stop" : "or Add a device by USB");
  };
  showPortal();
  uint32_t t0 = millis(), lastTry = millis(), tryingSince = 0, lastBusy = millis();
  bool out = false;
  while (!saved && millis() - t0 < SETUP_MS) {
    dns.processNextRequest(); web.handleClient(); delay(5);
    if (wantsOut()) { out = true; break; }
    // (2026-12-27) The saved network, tried again by itself while nobody is setting it up; joined, carry on, no restart.
    if (WiFi.softAPgetStationNum() > 0) lastBusy = millis();
    if (tryingSince && lastBusy > tryingSince) { WiFi.disconnect(false); tryingSince = 0; lastTry = millis(); }   // somebody came
    if (ssid.length() && !tryingSince && millis() - lastTry >= RETRY_MS && millis() - lastBusy >= RETRY_MS) {
      WiFi.mode(WIFI_AP_STA);
      WiFi.begin(ssid.c_str(), pass.c_str());
      tryingSince = millis();
    }
    if (tryingSince) {
      if (WiFi.status() == WL_CONNECTED) {
        web.stop(); dns.stop(); WiFi.softAPdisconnect(true); WiFi.mode(WIFI_STA);
        face("Wi-Fi", "Joined", ssid);
        Serial.println("nimrod: joined the saved Wi-Fi from the setup page");
        return;
      }
      if (millis() - tryingSince >= JOIN_MS) { WiFi.disconnect(false); tryingSince = 0; lastTry = millis(); }
    }
    // (2026-12-21) The site's "Add a device" page over the USB cable works here too, not only from a phone: before this,
    // a device with no Wi-Fi yet sat in this loop and never answered the page ("The device did not answer").
    const int usb = usbInPortal();
    if (usb) {
      lastBusy = millis();
      // Stop a retry of the old network, so their scan works; but NOT when this request just joined the network they
      // sent (USB_JOINED): it is connected on the new one now, and a disconnect here would drop it.
      if (tryingSince) { if (usb != USB_JOINED) WiFi.disconnect(false); tryingSince = 0; lastTry = millis(); }
      if (usb == USB_JOINED) {   // joined (saved) and the page has its claim link
        web.stop(); dns.stop(); WiFi.softAPdisconnect(true);
        waitUsbClaim();
        return;   // on to pairing (if the claim did not happen) and whose screens, without a restart
      }
      if (!(WiFi.getMode() & WIFI_AP)) { WiFi.mode(WIFI_AP); WiFi.softAP(conf.setupSsid); }   // a failed join took it down
      showPortal();
      t0 = millis();   // somebody is setting it up: the wait starts again
    }
  }
  if (out) {   // back to what it was doing, its own network gone
    web.stop(); dns.stop(); WiFi.softAPdisconnect(true);
    startWiFi();
    return;
  }
  delay(800);
  ESP.restart();
}

// (2026-12-27) Why the radio's join or connection ended, on the USB line: status 6 alone only says "disconnected". The
// reason number and its name, the signal, and how long after the start, never the network's name or the router's
// address. Printed when the reason changes, else at most every DROP_LINE_MS with a count of the drops it stands for.
// Our own leaving (the setup page ending a try, the goodbye before a restart) shows as 8 ASSOC_LEAVE; that one is
// expected. Runs on the Wi-Fi event task, the only place these statics are touched.
static void dropLine(uint8_t reason, int8_t rssi) {
  static int lastReason = -1;
  static uint32_t lastLine = 0, since = 0;
  const uint32_t now = millis();
  since++;
  if (reason == lastReason && now - lastLine < DROP_LINE_MS) return;
  Serial.printf("nimrod: Wi-Fi dropped at %lu s, reason %u %s, signal %d dBm (%lu drop%s since the last line)\n",
                (unsigned long)(now / 1000), (unsigned)reason, WiFi.disconnectReasonName((wifi_err_reason_t)reason),
                (int)rssi, (unsigned long)since, since == 1 ? "" : "s");
  lastReason = reason;
  lastLine = now;
  since = 0;
}

static bool joinWiFi(const char *how = "Joining") {
  WiFi.mode(WIFI_STA);
  if (WiFi.status() != WL_CONNECTED) WiFi.begin(ssid.c_str(), pass.c_str());
  face("Wi-Fi", how, ssid);
  uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < JOIN_MS && !wantsOut()) delay(200);
  return WiFi.status() == WL_CONNECTED;
}

// (2026-12-27) The saved network at the start, for SAVED_JOIN_MS before the setup page comes up. After a USB reset (which
// says no goodbye) the router most likely still holds the Dial's old link and turns the new one away (the restart tests
// point there; the drop line will name the reason). The Wi-Fi library asks once more and then goes silent for any reason
// not on its retry list, and "come back later" is not on it. Two fresh 20 s tries (JOIN_TRIES, the first fix) were two
// asks at 0 and 20 s, and got in once in three. So: ask again whenever the radio has given up and
// been silent REJOIN_QUIET_MS, doubling the silence each time (see the numbers). The radio's own retries, as for a
// network not found, keep it from being silent, so no ask is added on top of them, and with the network gone the setup
// page comes up at SAVED_JOIN_MS, as at 2 x JOIN_MS before.
static bool joinSaved() {
  WiFi.mode(WIFI_STA);
  if (WiFi.status() == WL_CONNECTED) return true;
  uint32_t ended = __atomic_load_n(&attemptsEnded, __ATOMIC_RELAXED);
  WiFi.begin(ssid.c_str(), pass.c_str());
  face("Wi-Fi", "Joining", ssid);
  const uint32_t t0 = millis();
  uint32_t quiet = REJOIN_QUIET_MS;
  int asks = 1;
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < SAVED_JOIN_MS) {
    if (wantsOut()) return false;
    delay(200);
    const bool over = __atomic_load_n(&attemptsEnded, __ATOMIC_RELAXED) != ended;   // the last ask has ended
    const uint32_t at = __atomic_load_n(&lastDropAt, __ATOMIC_RELAXED);             // (read before millis(): no wrap)
    if (over && millis() - at >= quiet) {
      asks++;
      Serial.printf("nimrod: Wi-Fi asked again at %lu s, after %lu s of quiet (ask %d)\n",
                    (unsigned long)(millis() / 1000), (unsigned long)(quiet / 1000), asks);
      ended = __atomic_load_n(&attemptsEnded, __ATOMIC_RELAXED);
      WiFi.begin(ssid.c_str(), pass.c_str());   // the radio is idle: no leave first (begin leaves only a live link)
      face("Wi-Fi", "Joining again", ssid);
      quiet *= 2;
    }
  }
  if (WiFi.status() == WL_CONNECTED) return true;
  if (!wantsOut())
    Serial.printf("nimrod: Wi-Fi did not join in %lu s, %d ask%s (status %d)\n", (unsigned long)(SAVED_JOIN_MS / 1000),
                  asks, asks == 1 ? "" : "s", (int)WiFi.status());
  return false;
}

// (2026-12-27) Our own restarts say goodbye to the router first. ESP.restart() is esp_restart(), and in this build nothing
// stops the Wi-Fi on the way: ESP-IDF registers esp_wifi_stop as a restart handler only in wifi_default.c
// (esp_wifi_set_default_wifi_sta_handlers), which the Arduino core never calls (read with nm in the 3.3.10 libraries and
// by searching the core's source, 2026-12-27). So a restart of our own left the router holding the old link, as a USB
// reset does. Restart handlers run before the scheduler stops, so the wait works, and one handler covers every
// ESP.restart() in every sketch on this library. A USB reset gives no warning: nothing can say goodbye for it.
static void goodbye() {
  if (WiFi.status() == WL_CONNECTED) { esp_wifi_disconnect(); vTaskDelay(pdMS_TO_TICKS(GOODBYE_MS)); }
}

// ---- 2. pairing ---------------------------------------------------------------------------------------------------------
static void serveUsbQuietly();   // (below) answers the USB page's questions while a wait runs

// A new code from the site: true with `code` and `poll` set.
static bool askCode(String &code, String &poll) {
  String ans;
  int c = request("POST", "/api/screen-pair/request", String("{\"label\":\"") + jsonEsc(conf.label) + "\"}", ans, false);
  if (c != 200) return false;
  code = jsonStr(ans, "code"); poll = jsonStr(ans, "poll_token");
  return code.length() == 6 && poll.length();
}

// Show the code and wait for somebody to claim it. True when claimed (the key is saved).
static bool waitClaimed(const String &code, const String &poll) {
  bigCode(code);
  uint32_t t0 = millis();
  while (millis() - t0 < PAIR_WAIT_MS) {
    for (uint32_t w = 0; w < POLL_MS; w += 50) { if (wantsOut()) return false; serveUsbQuietly(); delay(50); }
    String st;
    if (request("POST", "/api/screen-pair/status", "{\"code\":\"" + code + "\",\"poll_token\":\"" + jsonEsc(poll) + "\"}", st, false) != 200) continue;
    String state = jsonStr(st, "state");
    if (state == "claimed") {
      setId(key, jsonStr(st, "device_key"));
      if (key.length()) { prefs.putString("key", key); face("Paired", "It is on your", "account now"); delay(1500); return true; }
    }
    if (state == "expired" || state == "unknown") return false;   // a new code
  }
  return false;
}

static bool pairNow() {
  String code, poll;
  if (!askCode(code, poll)) { face("Pairing", "The site did not answer", "Trying again"); delay(5000); return false; }
  return waitClaimed(code, poll);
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
  setId(person, ids[i]);
  setId(pname, names[i]);
  prefs.putString("person", person);
  prefs.putString("pname", pname);
  return true;
}

// ---- 4. (row 2.443) set up over USB: Improv Wi-Fi Serial ----------------------------------------------------------------
// The site's "Add a device" page (web/client/add_device.html, with ESP Web Tools) speaks the open Improv Wi-Fi Serial
// standard (https://www.improv-wifi.com/serial/) over the USB cable: it asks what the device is, lists the networks it
// can see, and sends the Wi-Fi name and password. The device joins, asks the site for a pairing code, and answers with
// the link that claims it (/pair?code=...), which the page offers to open: the person is signed in there already, so
// nothing is typed. Then whose screens is chosen on the device, as always.
// A packet: "IMPROV", version 1, type, length, data, a checksum (the low byte of the sum of every byte before it), and
// a newline (as ESPHome sends one; a reader looks for the header, so other output on the line does no harm).
static const uint8_t IMP_STATE = 0x01, IMP_ERROR = 0x02, IMP_RPC = 0x03, IMP_RESULT = 0x04;
static const uint8_t ST_READY = 0x02, ST_PROVISIONING = 0x03, ST_PROVISIONED = 0x04;
static const uint8_t ERR_NONE = 0x00, ERR_INVALID = 0x01, ERR_UNKNOWN_CMD = 0x02, ERR_NO_CONNECT = 0x03;
static const uint8_t CMD_WIFI = 0x01, CMD_STATE = 0x02, CMD_INFO = 0x03, CMD_SCAN = 0x04;
static uint8_t ibuf[300];
static size_t ipos = 0;
static uint8_t istate = ST_READY;
static String linkUrl;            // what the page is sent once the Wi-Fi works
static String usbCode, usbPoll;   // a pairing code asked for over USB, still to be claimed
static Chooser usbChoose = nullptr;

static void impSend(uint8_t type, const uint8_t *data, size_t len) {
  if (len > 250) len = 250;
  uint8_t out[262];
  memcpy(out, "IMPROV", 6);
  out[6] = 1; out[7] = type; out[8] = (uint8_t)len;
  memcpy(out + 9, data, len);
  uint8_t sum = 0;
  for (size_t i = 0; i < 9 + len; i++) sum += out[i];
  out[9 + len] = sum;
  out[10 + len] = '\n';
  Serial.write(out, 11 + len);
  Serial.flush();
}
static void impState(uint8_t s) { istate = s; impSend(IMP_STATE, &s, 1); }
static void impError(uint8_t e) { impSend(IMP_ERROR, &e, 1); }
static void impResult(uint8_t cmd, const String *strs, int n) {
  uint8_t d[250];
  size_t p = 2;
  d[0] = cmd;
  for (int i = 0; i < n; i++) {
    size_t l = strs[i].length();
    if (p + 1 + l > sizeof d) break;
    d[p++] = (uint8_t)l;
    memcpy(d + p, strs[i].c_str(), l);
    p += l;
  }
  d[1] = (uint8_t)(p - 2);
  impSend(IMP_RESULT, d, p);
}

static const char *chipName() {
#if defined(CONFIG_IDF_TARGET_ESP32S3)
  return "ESP32-S3";
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
  return "ESP32-C3";
#else
  return "ESP32";
#endif
}

// The Wi-Fi works: the link to send. Paired already: the site; else a new code's claim link.
static String linkForPage() {
  if (paired()) return base + "/";
  if (askCode(usbCode, usbPoll)) return base + "/pair?code=" + usbCode;
  return base + "/pair";
}

// One whole packet in ibuf: act on it. `quiet`: only questions (state, what it is), as during a wait already under way.
static void impHandle(bool quiet) {
  const uint8_t type = ibuf[7], len = ibuf[8];
  if (type != IMP_RPC || len < 2) return;
  const uint8_t *d = ibuf + 9;
  const uint8_t cmd = d[0];
  impError(ERR_NONE);
  if (cmd == CMD_STATE) {
    impState(istate);
    if (istate == ST_PROVISIONED) impResult(CMD_WIFI, &linkUrl, 1);
  } else if (cmd == CMD_INFO) {
    String info[4] = { conf.label, conf.version ? conf.version : "0", chipName(), conf.label };
    impResult(CMD_INFO, info, 4);
  } else if (cmd == CMD_SCAN && !quiet) {
    face("Setting up", "Looking for Wi-Fi", "over USB");
    int n = WiFi.scanNetworks();
    for (int i = 0; i < n && i < 20; i++) {
      if (!WiFi.SSID(i).length()) continue;
      String row[3] = { WiFi.SSID(i), String(WiFi.RSSI(i)), WiFi.encryptionType(i) == WIFI_AUTH_OPEN ? "NO" : "YES" };
      impResult(CMD_SCAN, row, 3);
    }
    WiFi.scanDelete();
    impResult(CMD_SCAN, nullptr, 0);
  } else if (cmd == CMD_WIFI && !quiet) {
    const uint8_t sl = d[2];
    if (3 + sl >= (size_t)len) { impError(ERR_INVALID); return; }
    const uint8_t pl = d[3 + sl];
    if (4 + sl + pl > (size_t)len) { impError(ERR_INVALID); return; }
    String s, p;
    for (int i = 0; i < sl; i++) s += (char)d[3 + i];
    for (int i = 0; i < pl; i++) p += (char)d[4 + sl + i];
    impState(ST_PROVISIONING);
    ssid = s; pass = p;
    WiFi.disconnect();
    if (!joinWiFi()) { impError(ERR_NO_CONNECT); impState(ST_READY); ssid = prefs.getString("ssid", ""); pass = prefs.getString("pass", ""); return; }
    prefs.putString("ssid", ssid);
    prefs.putString("pass", pass);
    WiFi.setAutoReconnect(true);
    face("Wi-Fi works", "Asking the site", "for a code");
    linkUrl = linkForPage();
    impState(ST_PROVISIONED);
    impResult(CMD_WIFI, &linkUrl, 1);
  } else if (cmd != CMD_SCAN && cmd != CMD_WIFI) {
    impError(ERR_UNKNOWN_CMD);
  }
}

// Read what has come over USB; true when a whole packet was handled.
static bool impRead(bool quiet) {
  bool did = false;
  // (2026-12-27) > 0, not "not 0": with the serial port ended (a Dial as a USB mouse) available() is -1, and this loop
  // would read -1 for ever and hang the device.
  while (Serial.available() > 0) {
    uint8_t b = (uint8_t)Serial.read();
    static const char *H = "IMPROV";
    if (ipos < 6) { if (b == (uint8_t)H[ipos]) ibuf[ipos++] = b; else ipos = (b == 'I') ? (ibuf[0] = b, 1) : 0; continue; }
    if (ipos == 6 && b != 1) { ipos = 0; continue; }
    ibuf[ipos++] = b;
    if (ipos < 9) continue;
    const size_t need = 9 + ibuf[8] + 1;
    if (ipos < need) { if (ipos >= sizeof ibuf) ipos = 0; continue; }
    uint8_t sum = 0;
    for (size_t i = 0; i < need - 1; i++) sum += ibuf[i];
    if (sum == ibuf[need - 1]) { impHandle(quiet); did = true; }
    else impError(ERR_INVALID);
    ipos = 0;
  }
  return did;
}

static void serveUsbQuietly() { impRead(true); }

static int usbInPortal() {
  if (!impRead(false)) return 0;
  return istate == ST_PROVISIONED ? USB_JOINED : USB_OTHER;
}

// The page has the claim link: show the code it carries and wait for the claim (the key is saved when it comes).
static void waitUsbClaim() {
  if (!usbCode.length() || paired()) return;
  String code = usbCode, poll = usbPoll;
  usbCode = ""; usbPoll = "";
  waitClaimed(code, poll);
}

bool serveUsb(Chooser choose, Cancel cancel) {
  usbChoose = choose;
  if (!impRead(false)) return false;
  if (usbCode.length() && !paired()) {   // the page has the link; the device shows the code and waits for the claim
    cancelled = cancel;
    String code = usbCode, poll = usbPoll;
    usbCode = ""; usbPoll = "";
    if (waitClaimed(code, poll)) { while (!person.length() && !wantsOut()) { if (pickPerson(usbChoose)) break; } }
    cancelled = nullptr;
  }
  return true;
}

// ---- the sketch's calls -------------------------------------------------------------------------------------------------
void begin(const Config &cfg) {
  conf = cfg;
  // (2026-12-21) The USB setup (Improv, section 4) needs the serial port open, and M5Unified opens it only when the
  // sketch sets cfg.serial_baudrate (its default is 0). dial_wifi did not, so the Dial never read the cable and the
  // "Add a device" page said it did not answer. Opened here, so no sketch can forget it; opening it again is harmless.
  Serial.begin(115200);
  prefs.begin("nimrod", false);
  const esp_reset_reason_t why = esp_reset_reason();
  bool forget = cfg.forgetWifi && why != ESP_RST_SW;
  if (forget && cfg.stillHeld) {   // (2026-12-27) a countdown, and letting go keeps everything
    const uint32_t t0 = millis();
    int shown = -1;
    while (millis() - t0 < FORGET_HOLD_MS) {
      if (!cfg.stillHeld()) { forget = false; face("Kept", "Wi-Fi and pairing", "are still saved"); delay(1200); break; }
      const int left = (FORGET_HOLD_MS - (millis() - t0) + 999) / 1000;
      if (left != shown) { shown = left; face("Forget Wi-Fi?", "Keep holding to forget", String(left) + " s", "Let go to keep it"); }
      delay(50);
    }
  }
  if (forget) { prefs.clear(); face("Forgotten", "Wi-Fi and pairing", "are cleared"); delay(1500); }
  // (2026-12-27) What is saved, as yes or no only, never the values: "Set up Wi-Fi" after a restart is then a lost
  // network or a failed join, told apart on the USB line without anybody guessing.
  Serial.printf("nimrod: start (reset %d); saved Wi-Fi %s, key %s, person %s\n", (int)why,
                prefs.getString("ssid", "").length() ? "yes" : "no", prefs.getString("key", "").length() ? "yes" : "no",
                prefs.getString("person", "").length() ? "yes" : "no");
  ssid = prefs.getString("ssid", "");
  pass = prefs.getString("pass", "");
  if (!idLock) idLock = xSemaphoreCreateMutex();
  if (!asideLock) asideLock = xSemaphoreCreateMutex();
  if (!mainLock) {
    mainLock = xSemaphoreCreateRecursiveMutex();
    WiFi.onEvent([](arduino_event_id_t, arduino_event_info_t info) {
      dropped();
      __atomic_store_n(&lastDropAt, millis(), __ATOMIC_RELAXED);
      if (info.wifi_sta_disconnected.reason != WIFI_REASON_ASSOC_LEAVE) __atomic_add_fetch(&attemptsEnded, 1, __ATOMIC_RELAXED);
      dropLine(info.wifi_sta_disconnected.reason, info.wifi_sta_disconnected.rssi);
    }, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
    if (esp_register_shutdown_handler(goodbye) != ESP_OK) Serial.println("nimrod: no goodbye before restarts (no room)");
  }
#ifdef TRY_SITE   // the saved Wi-Fi, but a pairing of its own, so the real one is still there afterwards
  prefs.end();
  prefs.begin("nimrodtry", false);
  setId(base, TRY_SITE);
#else
  setId(base, prefs.getString("base", cfg.defaultBase));
#endif
  setId(key, prefs.getString("key", ""));
  setId(person, prefs.getString("person", ""));
  setId(pname, prefs.getString("pname", ""));
  resumeFlag = prefs.getBool("resume", false);
  if (resumeFlag) prefs.remove("resume");
#ifdef TRY_SITE
  tls.setCACert(TRY_CA);
  tlsAside.setCACert(TRY_CA);
#else
  tls.setCACertBundle(x509_crt_bundle_start, x509_crt_bundle_end - x509_crt_bundle_start);
  tlsAside.setCACertBundle(x509_crt_bundle_start, x509_crt_bundle_end - x509_crt_bundle_start);
#endif
  inside::updateBegin();
}

void ensureReady(Chooser choose) {
  if (!ssid.length() || !joinSaved()) setupPortal();
  while (!key.length()) { if (pairNow()) break; }
  while (!person.length()) { if (pickPerson(choose)) break; }
}

bool online() { return WiFi.status() == WL_CONNECTED; }
void rejoin() { face("Wi-Fi", "Lost: joining again"); joinWiFi(); }

// ---- (row 2.443) working without the site -------------------------------------------------------------------------------
void startWiFi() {
  if (!ssid.length()) { WiFi.mode(WIFI_OFF); return; }
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid.c_str(), pass.c_str());
}

// (2026-12-06) A device's standby: the radio off, because a light sleep cannot keep a Wi-Fi connection, and the radio
// looking for a network it is away from is most of a carried battery. resumeWiFi() joins the saved one again; true when
// there is one to join.
static bool wifiPaused = false;
void pauseWiFi() {
  if (WiFi.getMode() == WIFI_OFF) return;
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
  dropped();   // the kept connections are dead now, whatever they say (2026-12-27)
  wifiPaused = true;
}
bool resumeWiFi() {
  if (!wifiPaused) return false;
  wifiPaused = false;
  startWiFi();
  return ssid.length() > 0;
}

bool paired() { return key.length() && person.length(); }
bool resumeSetup() { return resumeFlag; }

bool connect(Chooser choose, Cancel cancel) {
  cancelled = cancel;
  resumeFlag = false;
  bool ok = false;
  if (!ssid.length() || !joinSaved()) {
    if (!wantsOut()) setupPortal();   // restarts once a network is saved; returns if cancelled or (2026-12-27) joined
  }
  if (WiFi.status() == WL_CONNECTED && !wantsOut()) {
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

static uint32_t pressedAt = 0;
Sent press(const char *device, const char *word, uint32_t waitMs) {
  pressedAt = millis() | 1;
  String ans;
  Sent s{0, 0};
  s.http = request("POST", "/api/device/press/" + copyId(person),   // a copy: the Dial presses from a task of its own
                   String("{\"device\":\"") + device + "\",\"word\":\"" + word + "\"}", ans, true, waitMs);
  if (s.http == 200) {
    int at = ans.indexOf("\"screens\"");
    s.screens = at >= 0 ? ans.substring(ans.indexOf(':', at) + 1).toInt() : 0;
    s.to = jsonStr(ans, "to");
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
String personId() { return copyId(person); }

// (2026-12-09) Any other question for the site, with the device's key: the Core Ink asks what it should show.
int call(const char *method, const String &path, const String &json, String &answer, uint32_t waitMs) {
  if (!key.length()) return -2;
  if (WiFi.status() != WL_CONNECTED) return -3;
  return request(method, path, json, answer, true, waitMs);
}
static int aside(const char *method, const String &path, const String &json, String &answer, uint32_t waitMs, bool close) {
  const String site = copyId(base), devKey = copyId(key);
  if (!devKey.length()) return -2;
  if (WiFi.status() != WL_CONNECTED) return -3;
  closeIdleMain();
  if (asideLock) xSemaphoreTake(asideLock, portMAX_DELAY);
  const uint32_t t0 = millis();
  bool open = false;
  bool cut = false;
  const int code = requestOn(asideConn, site, devKey, method, path, json, answer, true, waitMs, &open, &cut);
  const uint32_t took = millis() - t0;
  const bool low = heap_caps_get_largest_free_block(MALLOC_CAP_8BIT) < ASIDE_FLOOR || ESP.getFreeHeap() < ASIDE_FREE;
  if (close || low) tlsAside.stop();   // room for the presses first
  if (asideLock) xSemaphoreGive(asideLock);
  if (close) return code;   // the updater's: the figures are the sign's
  portENTER_CRITICAL(&asideMux);
  asideTiming.requests++;
  if (open) asideTiming.reused++;
  if (cut) asideTiming.cutOff++;
  asideTiming.totalMs += took;
  if (took > asideTiming.longestMs) asideTiming.longestMs = took;
  if (low) asideTiming.closedForMemory++;
  portEXIT_CRITICAL(&asideMux);
  return code;
}
int callAside(const String &path, String &answer, uint32_t waitMs) { return aside("GET", path, "", answer, waitMs, false); }

// For NimrodUpdate.cpp (NimrodInside.h).
namespace inside {
String site() { return copyId(base); }
NetworkClientSecure &mainClient() { return tls; }
MainHold::MainHold() {
  if (mainLock) xSemaphoreTakeRecursive(mainLock, portMAX_DELAY);
  if (asideLock) xSemaphoreTake(asideLock, portMAX_DELAY);
  tlsAside.stop();
  if (asideLock) xSemaphoreGive(asideLock);
}
MainHold::~MainHold() { if (mainLock) xSemaphoreGiveRecursive(mainLock); }
uint32_t lastPressAt() { return pressedAt; }
String jsonText(const String &body, const char *name) { return jsonStr(body, name); }
int askAside(const char *method, const String &path, const String &json, String &answer, uint32_t waitMs) {
  return aside(method, path, json, answer, waitMs, true);
}
}  // namespace inside
bool hasKey() { return key.length() > 0; }

void showSent(const String &said, const Sent &s) {
  // (2026-12-27) The result first, then which screen took it, on a line of its own (so a press that went to another of
  // the account's screens says so; a site without `to` yet, an older deploy, says only "Sent"). "next: to a screen (..."
  // ran off the round Dial; face() now cuts a long screen name to fit with "...". "No screen is on" has its line alone,
  // so it is seen at a glance.
  String a, b;
  if (s.http == 200 && s.screens > 0) { a = "Sent: " + said; if (s.to.length()) b = "to " + s.to; }
  else if (s.http == 200) { a = "No screen is on"; b = said + ": not shown"; }
  else if (s.http == 403) { a = "Not allowed"; b = "Pair it again"; }
  else if (s.http == 429) { a = "Slower, please"; b = said + ": not sent"; }
  // Not named in words: sender.h's own -3 (no Wi-Fi) and -4 (queue full) are also HTTPClient's SEND_PAYLOAD_FAILED and
  // NOT_CONNECTED, so a word for either could be wrong. The number is kept for whoever reads the USB line beside it.
  else { a = "Not sent: " + said; b = s.http < 0 ? String("No answer (code ") + s.http + ")" : String("The site said ") + s.http; }
  face(pname.length() ? pname : String("Ready"), a, b);
}

}  // namespace nimrod
