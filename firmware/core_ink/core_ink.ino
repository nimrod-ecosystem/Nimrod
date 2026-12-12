// core_ink.ino - THE M5STACK CORE INK AS A SMALL NIMROD SCREEN (Mike, 2026-12-09: "Could you make it so I could select which
// Nimrod module/dashboard shows on it from another device ... Then I would like to be able to control the core ink with the
// joystick module, so I can play brickbreaker, did you know, etc.").
//
// WHAT IT DOES: a menu (Did you know, Brick breaker, Wi-Fi and Nimrod, and since 2026-12-11 a Bluetooth mouse, off until
// chosen: ble_mouse.h); each is played here with the Joystick 2 unit or
// the Core Ink's own wheel. Once it is paired (the menu's "Wi-Fi and Nimrod", or the site's "Add a device" page over the
// cable), the site's list of screens (My dashboards -> Devices) has a "Shows" choice on its row: pick Did you know or Brick
// breaker there, from any device signed in, and it switches within SHOWS_EVERY_MS (app.py /api/device/shows).
//
// WHY ITS OWN VERSIONS OF THE MODULES, NOT THE SITE'S PAGES: the Core Ink cannot run a web page (no browser on an ESP32),
// and drawing a page somewhere else and sending pictures needs a computer always on and a round trip per frame. Argued
// FOR pictures: every module at once, one copy of each. AGAINST, and it decides it: a 200 x 200 black-and-white screen that
// redraws a few times a second at best wants modules MADE for it, and the content is the same either way: Did you know
// reads the site's own research files (nimrodecosystem.com/research/), the very ones the site's module reads.
//
// MEASURED ON MIKE'S CORE INK (2026-12-09): one fast e-ink refresh is about 257 ms, so brick breaker runs at about 270-290 ms
// a frame (10 frames in 2.7-2.9 s, over USB). A slow game ON PURPOSE (the ball steps, the paddle is wide), not a port of
// the site's. A full-quality redraw (a card, the menu) is about 1 s. AND THE TRAP FOUND ON THE WAY: M5GFX refreshes an
// e-ink screen after EVERY drawing call made outside a write, so each frame here is one startWrite() ... endWrite() (show()):
// without it the first brick field took 40 s, one refresh per brick.
//
// THE CONTROLS, the same words everywhere (the Joystick 2 unit on the Core Ink's port, found at start; or the Core Ink's own):
//   Joystick: push up/down/left/right, press it in = select.  Core Ink wheel: turn up/down, press = select.
//   The top button: back (to the menu).  Over the USB cable, for testing: the letters u d l r s b.
//
// THE NUMBERS HERE (Rule 1, argued; each can become a setting the site sends with "shows"):
//   JOY_TILT 80 / JOY_BACK 30   a push counts past 80 of 128 from rest, and must come back within 30 before the next: the
//                               buttons firmware's numbers (dual_buttons.ino), so the stick feels the same on both.
//   DYK_EVERY_MS 600000         a new card every 10 minutes by itself. The site's default is a minute; argued for longer
//                               here: every new card is a full e-ink redraw that flashes black, and an e-ink card costs
//                               nothing to leave up. FOR a minute: it matches the site. Next is always a push away.
//   GHOST_EVERY 40              brick breaker cleans the screen (a full redraw) every 40 frames: fast redraws leave
//                               grey ghosts that build up. FOR fewer: less flashing; more ghosting.
//   SHOWS_EVERY_MS 30000        how often it asks the site what to show. FOR shorter: a pick from a phone lands sooner.
//                               AGAINST: each ask is an HTTPS request (a second or two of radio, and a pause in a game)
//                               on a 390 mAh battery. Half a minute is "it changed while I put my phone down".

#include <M5Unified.h>
#include <NimrodDevice.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <vector>
#include "ble_mouse.h"

extern const uint8_t x509_crt_bundle_start[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t x509_crt_bundle_end[] asm("_binary_x509_crt_bundle_end");

const char *SITE = "https://nimrodecosystem.com";
const int JOY_TILT = 80, JOY_BACK = 30;
const uint8_t JOY_ADDR = 0x63, JOY_REG_X = 0x10, JOY_REG_Y = 0x11, JOY_REG_BTN = 0x20;
const uint32_t DYK_EVERY_MS = 600000;
const int GHOST_EVERY = 40;
const uint32_t SHOWS_EVERY_MS = 30000;
const int W = 200, H = 200;

Preferences prefs;
String jsonString(const String &s, size_t &i);
// The controls' words (here at the top: the Arduino builder writes its prototypes above the first function).
enum Word { W_NONE, W_UP, W_DOWN, W_LEFT, W_RIGHT, W_SELECT, W_BACK, W_SWITCH };   // W_SWITCH: the site picked another

// ---- the drawing ------------------------------------------------------------------------------------------------------
// Text from the site is UTF-8; the built-in fonts are ASCII. Common letters and marks are folded to their nearest ASCII.
String ascii(const String &s) {
  String o;
  o.reserve(s.length());
  for (size_t i = 0; i < s.length(); i++) {
    uint8_t c = s[i];
    if (c < 0x80) { o += (char)c; continue; }
    uint32_t cp = 0;
    int extra = (c >= 0xF0) ? 3 : (c >= 0xE0) ? 2 : (c >= 0xC0) ? 1 : 0;
    cp = c & (0x3F >> extra);
    for (int k = 0; k < extra && i + 1 < s.length(); k++) cp = (cp << 6) | (s[++i] & 0x3F);
    const char *r = "";
    if (cp == 0x2018 || cp == 0x2019 || cp == 0x2032) r = "'";
    else if (cp == 0x201C || cp == 0x201D || cp == 0x2033) r = "\"";
    else if (cp == 0x2013 || cp == 0x2014 || cp == 0x2212) r = "-";
    else if (cp == 0x2026) r = "...";
    else if (cp == 0x00B0) r = " degrees";
    else if (cp == 0x00D7) r = "x";
    else if (cp == 0x00A0) r = " ";
    else if (cp >= 0xC0 && cp <= 0xFF) {
      static const char *base = "AAAAAAACEEEEIIIIDNOOOOOxOUUUUYTsaaaaaaaceeeeiiiidnooooo/ouuuuyty";
      static char one[2] = { 0, 0 };
      one[0] = base[cp - 0xC0];
      r = one;
    } else r = "";
    o += r;
  }
  return o;
}

// Wrapped text in a box: the largest of three fonts that fits. Returns the bottom of what was drawn.
int drawWrapped(const String &text, int x, int y, int w, int h) {
  const lgfx::IFont *fonts[] = { &fonts::FreeSans12pt7b, &fonts::FreeSans9pt7b, &fonts::Font2 };
  for (int f = 0; f < 3; f++) {
    M5.Display.setFont(fonts[f]);
    const int lh = M5.Display.fontHeight() + 2;
    std::vector<String> lines;
    String line, word;
    String t = text + " ";
    for (size_t i = 0; i < t.length(); i++) {
      char c = t[i];
      if (c != ' ') { word += c; continue; }
      String tryLine = line.length() ? line + " " + word : word;
      if (M5.Display.textWidth(tryLine) <= w) line = tryLine;
      else { if (line.length()) lines.push_back(line); line = word; }
      word = "";
    }
    if (line.length()) lines.push_back(line);
    if ((int)lines.size() * lh <= h || f == 2) {
      M5.Display.setTextDatum(top_left);
      int yy = y;
      for (auto &l : lines) { if (yy + lh > y + h + lh) break; M5.Display.drawString(l, x, yy); yy += lh; }
      return yy;
    }
  }
  return y;
}

void fullScreen() { M5.Display.setEpdMode(epd_mode_t::epd_quality); M5.Display.startWrite(); M5.Display.fillScreen(TFT_WHITE); M5.Display.setTextColor(TFT_BLACK, TFT_WHITE); }
// A frame is one write: on e-ink every drawing call outside a write is a refresh of its own (measured 2026-12-09: the
// brick field's 40 calls took 40 s). fullScreen() and drawField() open it; show() closes it, which refreshes once.
void show() { M5.Display.endWrite(); M5.Display.waitDisplay(); }

void card(const String &title, const String &l1, const String &l2 = "", const String &foot = "") {
  fullScreen();
  M5.Display.setFont(&fonts::FreeSansBold12pt7b);
  M5.Display.setTextDatum(top_center);
  M5.Display.drawString(title, W / 2, 10);
  M5.Display.drawFastHLine(10, 40, W - 20, TFT_BLACK);
  int y = drawWrapped(l1, 10, 50, W - 20, 90);
  if (l2.length()) drawWrapped(l2, 10, y + 6, W - 20, 160 - y);
  if (foot.length()) { M5.Display.setFont(&fonts::Font2); M5.Display.setTextDatum(bottom_center); M5.Display.drawString(foot, W / 2, H - 4); }
  show();
}

// ---- the controls -----------------------------------------------------------------------------------------------------
const char *WORD_NAME[] = { "none", "up", "down", "left", "right", "select", "back", "switch" };
bool hasJoy = false;
int joyRestX = 128, joyRestY = 128, joyBtnRest = 1;
bool joyArmed = true, joyBtnWas = false;

int unitByte(uint8_t reg) {
  uint8_t v;
  return M5.Ex_I2C.readRegister(JOY_ADDR, reg, &v, 1, 100000) ? v : -1;
}
void findJoystick() {
  if (!M5.Ex_I2C.begin()) return;
  hasJoy = M5.Ex_I2C.scanID(JOY_ADDR, 100000);
  if (!hasJoy) { M5.Ex_I2C.release(); return; }
  const int x = unitByte(JOY_REG_X), y = unitByte(JOY_REG_Y), b = unitByte(JOY_REG_BTN);
  if (x >= 0) joyRestX = x;
  if (y >= 0) joyRestY = y;
  if (b >= 0) joyBtnRest = b;
  Serial.printf("Nimrod Core Ink: Joystick 2 on the port, rests x %d y %d button %d\n", joyRestX, joyRestY, joyBtnRest);
}
// How far the stick is pushed left (-) or right (+), -128..127, 0 with no stick.
int joyX() {
  if (!hasJoy) return 0;
  const int x = unitByte(JOY_REG_X);
  return x < 0 ? 0 : x - joyRestX;
}
Word joyWord() {
  if (!hasJoy) return W_NONE;
  const int x = unitByte(JOY_REG_X), y = unitByte(JOY_REG_Y), b = unitByte(JOY_REG_BTN);
  if (b >= 0) {
    const bool down = b != joyBtnRest;
    if (down && !joyBtnWas) { joyBtnWas = true; return W_SELECT; }
    if (!down) joyBtnWas = false;
  }
  if (x < 0 || y < 0) return W_NONE;
  const int dx = x - joyRestX, dy = y - joyRestY;
  if (abs(dx) < JOY_BACK && abs(dy) < JOY_BACK) { joyArmed = true; return W_NONE; }
  if (!joyArmed || (abs(dx) < JOY_TILT && abs(dy) < JOY_TILT)) return W_NONE;
  joyArmed = false;
  if (abs(dx) >= abs(dy)) return dx > 0 ? W_RIGHT : W_LEFT;
  return dy > 0 ? W_UP : W_DOWN;
}
// ---- what the site says this shows (step 2) --------------------------------------------------------------------------
// Every SHOWS_EVERY_MS, once paired: "this is what I can show" and the answer "show this" ("" = its own choice). A NEW
// answer switches to it; the same answer again does not, so somebody who goes back to the menu here is not pulled back.
const char *APP_IDS[] = { "didyouknow", "brickbreaker" };
const char *APP_NAMES[] = { "Did you know", "Brick breaker" };
const int NSHOWABLE = 2;
int pendingApp = -1;
String lastShows = "";
uint32_t showsAskedAt = 0;
bool showsAskedOnce = false;
bool askShows() {
  if (!nimrod::hasKey() || WiFi.status() != WL_CONNECTED) return false;
  if (showsAskedOnce && millis() - showsAskedAt < SHOWS_EVERY_MS) return false;
  showsAskedAt = millis();
  showsAskedOnce = true;
  String body = "{\"can_show\":[", ans;
  for (int i = 0; i < NSHOWABLE; i++) body += String(i ? "," : "") + "{\"id\":\"" + APP_IDS[i] + "\",\"label\":\"" + APP_NAMES[i] + "\"}";
  body += "]}";
  const int code = nimrod::call("POST", "/api/device/shows", body, ans, 6000);
  if (code != 200) { Serial.printf("Nimrod Core Ink: shows -> %d\n", code); return false; }
  int at = ans.indexOf("\"shows\"");
  String shows;
  if (at >= 0) { size_t q = ans.indexOf('"', ans.indexOf(':', at) + 1); if (q != (size_t)-1) shows = jsonString(ans, q); }
  if (shows == lastShows) return false;
  lastShows = shows;
  Serial.printf("Nimrod Core Ink: the site says show \"%s\"\n", shows.c_str());
  for (int i = 0; i < NSHOWABLE; i++) if (shows == APP_IDS[i]) { pendingApp = i; return true; }
  return false;
}

uint32_t joyPolledAt = 0;
Word nextWord() {
  if (askShows()) return W_SWITCH;
  M5.update();
  if (M5.BtnEXT.wasPressed() || M5.BtnPWR.wasClicked()) return W_BACK;
  if (M5.BtnA.wasPressed()) return W_UP;      // the wheel turned up
  if (M5.BtnC.wasPressed()) return W_DOWN;    // the wheel turned down
  if (M5.BtnB.wasPressed()) return W_SELECT;  // the wheel pressed
  if (millis() - joyPolledAt >= 20) { joyPolledAt = millis(); Word w = joyWord(); if (w != W_NONE) return w; }
  // Over the USB cable, for testing from a computer: one letter is one word (u d l r s b). An "I" is left where it is: it
  // starts an Improv packet (the site's "Add a device" page), which the menu hands to nimrod::serveUsb.
  while (Serial.available() && Serial.peek() != 'I') {
    switch (Serial.read()) {
      case 'u': return W_UP; case 'd': return W_DOWN; case 'l': return W_LEFT; case 'r': return W_RIGHT;
      case 's': return W_SELECT; case 'b': return W_BACK; default: break;
    }
  }
  return W_NONE;
}

// ---- the site: HTTPS GET --------------------------------------------------------------------------------------------
WiFiClientSecure tls;
bool siteGet(const String &path, String &out) {
  if (WiFi.status() != WL_CONNECTED) return false;
  HTTPClient http;
  http.setTimeout(10000);
  if (!http.begin(tls, String(SITE) + path)) return false;
  const int code = http.GET();
  if (code == 200) out = http.getString();
  http.end();
  Serial.printf("Nimrod Core Ink: GET %s -> %d, %u bytes\n", path.c_str(), code, out.length());
  return code == 200;
}

// A JSON string starting at s[i] (the opening quote): its value, and i past the closing quote.
String jsonString(const String &s, size_t &i) {
  String o;
  for (i++; i < s.length(); i++) {
    char c = s[i];
    if (c == '"') { i++; return o; }
    if (c != '\\') { o += c; continue; }
    if (++i >= s.length()) break;
    char e = s[i];
    if (e == 'n' || e == 't' || e == 'r') o += ' ';
    else if (e == 'u' && i + 4 < s.length()) {
      uint32_t cp = strtoul(s.substring(i + 1, i + 5).c_str(), nullptr, 16);
      i += 4;
      if (cp < 0x80) o += (char)cp;
      else if (cp < 0x800) { o += (char)(0xC0 | (cp >> 6)); o += (char)(0x80 | (cp & 0x3F)); }
      else { o += (char)(0xE0 | (cp >> 12)); o += (char)(0x80 | ((cp >> 6) & 0x3F)); o += (char)(0x80 | (cp & 0x3F)); }
    } else o += e;
  }
  return o;
}

// The "text" of every item of a research pack whose "status" is "verified" (the site's "Only checked ones", on by default).
// A small walk over the JSON: depth 1 is the pack, 2 the items list, 3 an item; only an item's own keys are read.
void packFacts(const String &js, std::vector<String> &out, size_t cap) {
  int depth = 0;
  String key, text, status;
  bool expectValue = false;
  for (size_t i = 0; i < js.length() && out.size() < cap;) {
    char c = js[i];
    if (c == '{' || c == '[') {
      depth++;
      if (depth == 3) { text = ""; status = ""; }
      expectValue = false; i++; continue;
    }
    if (c == '}' || c == ']') {
      if (depth == 3 && c == '}' && text.length() && status == "verified") out.push_back(ascii(text));
      depth--; expectValue = false; i++; continue;
    }
    if (c == ':') { expectValue = true; i++; continue; }
    if (c == ',') { expectValue = false; i++; continue; }
    if (c == '"') {
      String v = jsonString(js, i);
      if (!expectValue) key = v;
      else if (depth == 3 && key == "text") text = v;
      else if (depth == 3 && key == "status") status = v;
      expectValue = false;
      continue;
    }
    i++;
  }
}

// ---- Did you know -----------------------------------------------------------------------------------------------------
std::vector<String> packs, facts;
String packName;
int factAt = 0;
uint32_t factShownAt = 0;

String topicOf(const String &pack) {   // "facts__the-ocean.json" -> "the ocean"
  String t = pack.substring(pack.indexOf("__") + 2, pack.lastIndexOf('.'));
  t.replace("-", " ");
  return t;
}

bool loadPack() {
  if (!packs.size()) {
    String idx;
    if (!siteGet("/research/index.json", idx)) return false;
    for (int at = 0; (at = idx.indexOf("\"facts__", at)) >= 0;) {
      size_t i = at;
      packs.push_back(jsonString(idx, i));
      at = i;
    }
    if (!packs.size()) return false;
  }
  packName = packs[esp_random() % packs.size()];
  String js;
  if (!siteGet("/research/" + packName, js)) return false;
  facts.clear();
  packFacts(js, facts, 80);
  for (int i = facts.size() - 1; i > 0; i--) std::swap(facts[i], facts[esp_random() % (i + 1)]);   // a shuffled order
  factAt = 0;
  Serial.printf("Nimrod Core Ink: %u checked facts from %s\n", facts.size(), packName.c_str());
  return facts.size() > 0;
}

void drawFact() {
  card("Did you know?", facts[factAt], "", topicOf(packName) + "  " + String(factAt + 1) + " of " + String(facts.size()));
  factShownAt = millis();
}

void didYouKnow() {
  card("Did you know?", "Looking for a fact...");
  uint32_t until = millis() + 20000;
  while (WiFi.status() != WL_CONNECTED && millis() < until) { { const Word e = nextWord(); if (e == W_BACK || e == W_SWITCH) return; } delay(50); }
  if (!loadPack()) {
    card("Did you know?", WiFi.status() == WL_CONNECTED ? "The site did not answer." : "It needs Wi-Fi.",
         "Back: the menu. There, Wi-Fi sets it up.", "");
    while (true) { const Word e = nextWord(); if (e == W_BACK || e == W_SWITCH) break; delay(20); }
    return;
  }
  drawFact();
  while (true) {
    const Word w = nextWord();
    if (w == W_BACK || w == W_SWITCH) return;
    const bool fwd = w == W_RIGHT || w == W_DOWN || w == W_SELECT || millis() - factShownAt >= DYK_EVERY_MS;
    const bool back = w == W_LEFT || w == W_UP;
    if (fwd) {
      if (++factAt >= (int)facts.size()) { card("Did you know?", "Finding more..."); if (!loadPack()) factAt = 0; }
      drawFact();
    } else if (back && factAt > 0) { factAt--; drawFact(); }
    delay(10);
  }
}

// ---- Brick breaker, made for e-ink ------------------------------------------------------------------------------------
// The field is the whole screen: bricks at the top, a wide paddle at the bottom. Each frame (about half a second) the
// ball steps STEP pixels each way; the paddle follows the stick (or a turn of the wheel moves it a step). The ball's last
// place is drawn as a ring so its direction can be seen on a screen this slow.
const int COLS = 8, ROWS = 4, BW = 25, BH = 10, TOP = 22;
const int PADDLE_W = 56, PADDLE_H = 6, PADDLE_Y = H - 12, BALL = 8, STEP = 12, PADDLE_STEP = 28;
bool brick[ROWS][COLS];

void drawField(int px, int bx, int by, int lx, int ly, int lives, int score, bool full) {
  M5.Display.setEpdMode(full ? epd_mode_t::epd_quality : epd_mode_t::epd_fastest);
  M5.Display.startWrite();
  M5.Display.fillScreen(TFT_WHITE);
  M5.Display.setTextColor(TFT_BLACK, TFT_WHITE);
  M5.Display.setFont(&fonts::Font2);
  M5.Display.setTextDatum(top_left);
  M5.Display.drawString("Score " + String(score), 4, 2);
  M5.Display.setTextDatum(top_right);
  M5.Display.drawString("Lives " + String(lives), W - 4, 2);
  for (int r = 0; r < ROWS; r++)
    for (int c = 0; c < COLS; c++)
      if (brick[r][c]) M5.Display.fillRect(c * BW + 1, TOP + r * BH + 1, BW - 2, BH - 2, TFT_BLACK);
  M5.Display.fillRect(px, PADDLE_Y, PADDLE_W, PADDLE_H, TFT_BLACK);
  if (lx >= 0) M5.Display.drawCircle(lx + BALL / 2, ly + BALL / 2, BALL / 2, TFT_BLACK);
  M5.Display.fillCircle(bx + BALL / 2, by + BALL / 2, BALL / 2, TFT_BLACK);
  show();
}

void brickBreaker() {
  for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) brick[r][c] = true;
  int px = (W - PADDLE_W) / 2, lives = 3, score = 0, frames = 0, left = ROWS * COLS;
  int bx = px + PADDLE_W / 2 - BALL / 2, by = PADDLE_Y - BALL, vx = STEP, vy = -STEP, lx = -1, ly = -1;
  bool launched = false;
  drawField(px, bx, by, lx, ly, lives, score, true);
  while (true) {
    // Gather the controls for one frame: words as they come, and where the stick is at the end.
    Word w = nextWord();
    if (w == W_BACK || w == W_SWITCH) return;
    int move = 0;
    if (w == W_LEFT || w == W_UP) move = -PADDLE_STEP;
    if (w == W_RIGHT || w == W_DOWN) move = PADDLE_STEP;
    if (w == W_SELECT) launched = true;
    const int jx = joyX();
    if (abs(jx) >= JOY_BACK) { move = jx * PADDLE_STEP / 100; launched = true; }
    if (!move && launched == false && w == W_NONE) { delay(20); continue; }   // waiting to start: no redraw
    px = constrain(px + move, 0, W - PADDLE_W);
    if (!launched) { bx = px + PADDLE_W / 2 - BALL / 2; drawField(px, bx, by, -1, -1, lives, score, false); continue; }
    lx = bx; ly = by;
    // The ball's step, in small pieces so it cannot pass through a brick.
    for (int s = 0; s < STEP; s += 2) {
      bx += vx / (STEP / 2); by += vy / (STEP / 2);
      if (bx <= 0) { bx = 0; vx = abs(vx); }
      if (bx >= W - BALL) { bx = W - BALL; vx = -abs(vx); }
      if (by <= TOP - 4) { by = TOP - 4; vy = abs(vy); }
      if (vy > 0 && by + BALL >= PADDLE_Y && by + BALL <= PADDLE_Y + PADDLE_H + 2 && bx + BALL >= px && bx <= px + PADDLE_W) {
        vy = -abs(vy);
        const int hit = (bx + BALL / 2) - (px + PADDLE_W / 2);   // where on the paddle: the edges send it sideways
        vx = hit < -PADDLE_W / 6 ? -STEP : hit > PADDLE_W / 6 ? STEP : (vx > 0 ? STEP / 2 : -STEP / 2);
      }
      const int c = (bx + BALL / 2) / BW, r = (by + BALL / 2 - TOP) / BH;
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS && brick[r][c]) { brick[r][c] = false; vy = -vy; score += 10; left--; }
    }
    if (by > H) {
      if (--lives <= 0) {
        card("Brick breaker", "Game over.", "Score " + String(score) + ".", "Select: again   Back: menu");
        while (true) { Word e = nextWord(); if (e == W_BACK || e == W_SWITCH) return; if (e == W_SELECT) break; delay(20); }
        brickBreaker();
        return;
      }
      launched = false; lx = -1; vy = -STEP; vx = STEP;
      bx = px + PADDLE_W / 2 - BALL / 2; by = PADDLE_Y - BALL;
    }
    if (!left) {
      card("Brick breaker", "Every brick!", "Score " + String(score) + ".", "Select: again   Back: menu");
      while (true) { Word e = nextWord(); if (e == W_BACK || e == W_SWITCH) return; if (e == W_SELECT) break; delay(20); }
      brickBreaker();
      return;
    }
    static uint32_t tenAt = 0;
    if (frames % 10 == 0) { if (tenAt) Serial.printf("Nimrod Core Ink: brick breaker, 10 frames in %u ms; score %d, lives %d, bricks left %d\n", (unsigned)(millis() - tenAt), score, lives, left); tenAt = millis(); }
    drawField(px, bx, by, lx, ly, lives, score, ++frames % GHOST_EVERY == 0);
  }
}

// ---- Wi-Fi and pairing, and the menu ----------------------------------------------------------------------------------
int chooseByWords(const String *names, int n) {
  int i = 0;
  while (true) {
    card("Whose screens?", names[i], "", "Turn or push: next   Press: this one");
    while (true) {
      Word w = nextWord();
      if (w == W_SELECT) return i;
      if (w == W_DOWN || w == W_RIGHT) { i = (i + 1) % n; break; }
      if (w == W_UP || w == W_LEFT) { i = (i + n - 1) % n; break; }
      delay(20);
    }
  }
}
bool backPressed() { return nextWord() == W_BACK; }

const char *APPS[] = { "Did you know", "Brick breaker", "Wi-Fi and Nimrod", "Bluetooth mouse" };
const int NAPPS = 4;
const int APP_MOUSE = 3;

// ---- Bluetooth mouse (Mike, 2026-12-11; ble_mouse.h argues off-until-chosen) -----------------------------------------
// The Joystick 2 moves the pointer and its press is the left button; the Core Ink's wheel scrolls and its press clicks;
// Back (the top button) goes to the menu. THE NUMBERS (Rule 1, argued; the same as joystick_mouse.ino's, so the stick
// feels the same on an AtomS3R and here): MOUSE_DEAD 10 of 128 (a stick at rest is never quite centred; a pointer that
// creeps is worse than a small dead middle), MOUSE_SPEED 6 pixels a step at full tilt, a step every MOUSE_STEP_MS 10 ms
// (a full push crosses a 1080-pixel screen in about 1.8 s), squared (MOUSE_CURVE 2: a little push is fine movement).
// FOR faster: big screens. FOR slower: a hand that is not steady. Settings once the device reads them from the site.
const int MOUSE_DEAD = 10;
const float MOUSE_SPEED = 6.0f, MOUSE_CURVE = 2.0f;
const uint32_t MOUSE_STEP_MS = 10;

int mouseAxis(int d) {
  if (abs(d) <= MOUSE_DEAD) return 0;
  float n = (float)(abs(d) - MOUSE_DEAD) / (float)(128 - MOUSE_DEAD);
  if (n > 1) n = 1;
  int v = (int)(powf(n, MOUSE_CURVE) * MOUSE_SPEED + 0.5f);
  if (v == 0) v = 1;
  return d < 0 ? -v : v;
}

void mouseCard(bool linked) {
  card("Bluetooth mouse", linked ? "Connected." : "Not connected.",
       linked ? (hasJoy ? "Stick: move. Press: click." : "Wheel: scroll. Press: click.")
              : "Pair \"Nimrod Core Ink\" in the computer's Bluetooth settings.",
       "Back: the menu");
}

void bluetoothMouse() {
  // A START THAT CRASHES MUST NOT LOOP: the Core Ink comes back as a mouse after a restart (setup), so a Bluetooth start
  // that fails would restart it into the same failure for ever. "starting" is set until the start returns; found set at
  // boot, it goes to the menu instead (2026-12-11: it did loop, once, on Mike's).
  prefs.putBool("bleStarting", true);
  blemouse::begin("Nimrod Core Ink");
  prefs.putBool("bleStarting", false);
  bool shown = blemouse::connected();
  mouseCard(shown);
  uint32_t last = 0;
  while (true) {
    M5.update();
    if (M5.BtnEXT.wasPressed() || M5.BtnPWR.wasClicked()) { blemouse::press(false); return; }
    if (M5.BtnA.wasPressed()) blemouse::scroll(1);    // the wheel turned up
    if (M5.BtnC.wasPressed()) blemouse::scroll(-1);   // the wheel turned down
    if (M5.BtnB.wasPressed()) { blemouse::press(true); blemouse::press(false); }
    if (Serial.available() && Serial.peek() == 'b') { Serial.read(); return; }
    if (blemouse::connected() != shown) { shown = blemouse::connected(); mouseCard(shown); }
    if (hasJoy && millis() - last >= MOUSE_STEP_MS) {
      last = millis();
      const int x = unitByte(JOY_REG_X), y = unitByte(JOY_REG_Y), b = unitByte(JOY_REG_BTN);
      if (x >= 0 && y >= 0) blemouse::move(mouseAxis(x - joyRestX), -mouseAxis(y - joyRestY));   // stick up = pointer up
      if (b >= 0) blemouse::press(b != joyBtnRest);
    }
    delay(2);
  }
}

void drawMenu(int at) {
  fullScreen();
  M5.Display.setFont(&fonts::FreeSansBold12pt7b);
  M5.Display.setTextDatum(top_center);
  M5.Display.drawString("Nimrod", W / 2, 8);
  M5.Display.setFont(&fonts::FreeSans9pt7b);
  M5.Display.setTextDatum(middle_left);
  for (int i = 0; i < NAPPS; i++) {
    const int y = 52 + i * 34;   // four items above the Wi-Fi line
    if (i == at) { M5.Display.fillRoundRect(6, y - 16, W - 12, 32, 6, TFT_BLACK); M5.Display.setTextColor(TFT_WHITE, TFT_BLACK); }
    else M5.Display.setTextColor(TFT_BLACK, TFT_WHITE);
    M5.Display.drawString(APPS[i], 16, y);
  }
  M5.Display.setTextColor(TFT_BLACK, TFT_WHITE);
  M5.Display.setFont(&fonts::Font2);
  M5.Display.setTextDatum(bottom_center);
  M5.Display.drawString(WiFi.status() == WL_CONNECTED ? "On Wi-Fi" : "No Wi-Fi", W / 2, H - 4);
  show();
}

void run(int app) {
  prefs.putInt("app", app);
  if (app == 0) didYouKnow();
  else if (app == 1) brickBreaker();
  else if (app == APP_MOUSE) { bluetoothMouse(); prefs.putInt("app", -1); }   // left by Back: the menu next time
  else {
    if (nimrod::connect(chooseByWords, backPressed)) card("Nimrod", "Paired.", nimrod::personName(), "Back: the menu");
    else card("Nimrod", WiFi.status() == WL_CONNECTED ? "On Wi-Fi, not paired." : "Not set up.", "", "Back: the menu");
    while (true) { const Word e = nextWord(); if (e == W_BACK || e == W_SWITCH) break; delay(20); }
    prefs.putInt("app", 0);
  }
}

void setup() {
  auto cfg = M5.config();
  cfg.serial_baudrate = 115200;
  M5.begin(cfg);
  tls.setCACertBundle(x509_crt_bundle_start, x509_crt_bundle_end - x509_crt_bundle_start);
  prefs.begin("coreink", false);
  findJoystick();
  nimrod::begin({ "Nimrod Core Ink", "Nimrod Core Ink setup", SITE, false });
  nimrod::startWiFi();
  if (nimrod::resumeSetup()) { nimrod::connect(chooseByWords, backPressed); }
  const int app = constrain(prefs.getInt("app", -1), -1, NAPPS - 1);
  Serial.printf("Nimrod Core Ink: started, last module %d, joystick %d\n", app, hasJoy);
  const bool bleFailed = prefs.getBool("bleStarting", false);
  if (bleFailed) { prefs.putBool("bleStarting", false); prefs.putInt("app", -1); Serial.println("Nimrod Core Ink: Bluetooth failed to start last time; the menu"); }
  else if ((app >= 0 && app < 2) || app == APP_MOUSE) run(app);   // back where it was (a mouse comes back a mouse)
}

int menuAt = 0;
// The site's "Add a device" page over the cable: the Wi-Fi, then pairing. A packet may arrive in pieces, so once one
// starts it is read until the cable has been quiet for a moment.
bool usbSetup() {
  if (Serial.peek() != 'I') return false;
  bool did = false;
  for (uint32_t quietAt = millis(); millis() - quietAt < 300;) {
    if (Serial.available()) { did |= nimrod::serveUsb(chooseByWords, backPressed); quietAt = millis(); }
    delay(5);
  }
  return did;
}

void loop() {
  drawMenu(menuAt);
  while (true) {
    if (usbSetup()) break;   // something changed (the Wi-Fi, pairing): draw the menu again
    if (pendingApp >= 0) { const int a = pendingApp; pendingApp = -1; menuAt = a; run(a); break; }
    Word w = nextWord();
    if (w == W_DOWN || w == W_RIGHT) { menuAt = (menuAt + 1) % NAPPS; break; }
    if (w == W_UP || w == W_LEFT) { menuAt = (menuAt + NAPPS - 1) % NAPPS; break; }
    if (w == W_SELECT) { run(menuAt); break; }
    if (w != W_NONE) Serial.printf("Nimrod Core Ink: %s\n", WORD_NAME[w]);
    delay(20);
  }
}
