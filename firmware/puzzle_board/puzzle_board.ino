// puzzle_board.ino - A GAME AND NOTIFICATION BOARD: an M5Stack AtomS3R driving a row of Puzzle units (8x8 LED squares).
// First version, 2026-12-20. Mike: "I plugged an AtomS3R into the bottom of a 1x4 row of Puzzle units. I'm thinking we
// can use tilt controls and the button."
//
// WHAT IT DOES. Hold the AtomS3R's screen (it is the button) to go to the next mode; press it to act in the mode:
//   Idle         scrolls a word, or a slow colour wash (press switches between them). Statuses and the clock come later.
//   Gem Roll     tilt to roll a ball, collect the gems; press for a push.
//   Star Patrol  tilt to move your ship across the rows, press to fire at what comes at you. Three lives.
//   Beat Line    notes slide toward the line; tilt to choose the top or bottom lane, press as a note crosses it.
//   Settings     the LED layout, which way is tilt, and brightness (below).
// The AtomS3R's own small screen says which mode it is, what the button does, and the score.
//
// THE HARDWARE, from M5Stack's pages (docs.m5stack.com, Unit Puzzle U193 and AtomS3R, read 2026-12-20):
//   * A Puzzle unit has no chip of its own: 64 WS2812E LEDs, data in on the YELLOW wire of its Grove IN, out on the yellow
//     wire of Grove OUT to the next unit. The AtomS3R's Grove yellow wire is G2, so DATA_PIN is 2.
//   * The pages do not say in which order the 64 LEDs run (row by row or zigzag) or where LED 0 is. So the order is a
//     SETTING, picked on the board itself (Settings > Layout: press until the test letters read right and scroll left).
//     It is saved on the device. 16 layouts: zigzag or not, mirrored left-right, mirrored up-down, turned.
//   * The AtomS3R's IMU is a BMI270; which way it sits against the row depends on how it is plugged in, so "which way
//     is tilt" is a setting too (Settings > Tilt: four ways).
//   * M5Stack advises about 10% brightness for long use (heat). Brightness is a setting (5, 10, 20, 30%), default 10%.
//
// NUMBERS FIXED HERE, ARGUED (Rule 1):
//   * MAX_MILLIAMPS 500, A SAFETY LIMIT, NOT A PREFERENCE. FastLED dims every frame that would draw more. 256 LEDs at full
//     white would draw several amps through a USB port and the Atom's thin traces; 500 mA is what any USB port gives.
//     Raising it is a deliberate code change with a power supply to match, never a menu item.
//   * UNITS 4, in one row (Mike's build). Another count or a 2x2 square is a later setting; the games are drawn for a
//     32x8 board.
//   * Game speeds and the Beat Line tempo are first guesses for a demo, to be tuned by playing.
// THERE IS NO SOUND: the AtomS3R has no speaker (a piezo on a free pin is the next step if the rhythm game wants one).
//
// COMPILED (M5Stack board package 3.3.10, M5Unified 0.3.1, FastLED 3.10.3). From the public repo's root:
//   arduino-cli compile -b m5stack:esp32:m5stack_atoms3r --board-options FlashSize=8M,PartitionScheme=default_8MB firmware/puzzle_board
// and `upload -p COMn` with the same board and options. If the port is gone: hold the Atom's reset button about 2 s
// until the green light, let go, and upload again.
#include <M5Unified.h>
#include <FastLED.h>
#include <Preferences.h>

static const int UNITS = 4;
static const int W = 8 * UNITS, H = 8, N = W * H;
static const int DATA_PIN = 2;
static const int MAX_MILLIAMPS = 500;
static const uint8_t BRIGHT_LEVELS[] = {13, 26, 51, 77};   // 5, 10, 20, 30 % of 255
static const char *BRIGHT_NAMES[] = {"5%", "10%", "20%", "30%"};
static const uint32_t HOLD_MS = 700;        // a hold is "next mode" or "choose"
static const uint32_t SETTINGS_IDLE_MS = 30000;

CRGB leds[N];
CRGB fb[W][H];
Preferences prefs;
uint8_t layoutBits = 0, tiltRot = 0, brightIdx = 1;

// ---------- the board: logical (x 0..31, y 0..7) to the LED's place on the chain ----------
int ledIndex(int x, int y) {
  if (layoutBits & 2) x = W - 1 - x;
  if (layoutBits & 4) y = H - 1 - y;
  int unit = x / 8, cx = x % 8, cy = y;
  if (layoutBits & 8) { int t = cx; cx = cy; cy = t; }
  if ((layoutBits & 1) && (cy & 1)) cx = 7 - cx;
  return unit * 64 + cy * 8 + cx;
}
void showFb() {
  for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) leds[ledIndex(x, y)] = fb[x][y];
  FastLED.show();
}
void clearFb() { for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) fb[x][y] = CRGB::Black; }
void fadeFb(uint8_t keep) { for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) fb[x][y].nscale8(keep); }
void px(int x, int y, CRGB c) { if (x >= 0 && x < W && y >= 0 && y < H) fb[x][y] = c; }
void addPx(int x, int y, CRGB c) { if (x >= 0 && x < W && y >= 0 && y < H) fb[x][y] += c; }

// ---------- text, drawn with M5GFX's own 6x8 font into a small canvas, then copied onto the board ----------
M5Canvas textCanvas;
int textW = 0;
String textNow;
void setText(const String &s) {
  if (s == textNow) return;
  textNow = s;
  textCanvas.deleteSprite();
  textCanvas.setColorDepth(8);
  textW = s.length() * 6;
  textCanvas.createSprite(textW > 0 ? textW : 1, H);
  textCanvas.fillSprite(0);
  textCanvas.setFont(&fonts::Font0);
  textCanvas.setTextColor(0xFFFF);
  textCanvas.drawString(s, 0, 0);
}
// Draws the text with its left edge at board column `left` (negative = scrolled in).
void drawText(int left, uint8_t hueStart, bool rainbow, CRGB solid = CRGB::White) {
  for (int x = 0; x < W; x++) {
    int sx = x - left;
    if (sx < 0 || sx >= textW) continue;
    for (int y = 0; y < H; y++)
      if (textCanvas.readPixel(sx, y)) px(x, y, rainbow ? CRGB(CHSV(hueStart + x * 6, 220, 255)) : solid);
  }
}
// Scrolls right to left, looping; returns true when one pass finished.
float scrollPos = W;
bool scrollStep(float dt, float speed = 14) {
  scrollPos -= speed * dt;
  if (scrollPos < -textW) { scrollPos = W; return true; }
  return false;
}

// ---------- tilt ----------
float tx = 0, ty = 0;   // smoothed, in g, along the board's x and y
void readTilt() {
  float ax, ay, az;
  if (!M5.Imu.getAccel(&ax, &ay, &az)) return;
  float a = ax, b = ay;
  switch (tiltRot) {
    case 1: a = ay;  b = -ax; break;
    case 2: a = -ax; b = -ay; break;
    case 3: a = -ay; b = ax;  break;
  }
  tx = 0.7f * tx + 0.3f * a;
  ty = 0.7f * ty + 0.3f * b;
}

// ---------- sparks, shared by the games ----------
struct Spark { float x, y, vx, vy, life; uint8_t hue; };
Spark sparks[48];
void burst(float x, float y, uint8_t hue, int n) {
  for (auto &s : sparks) {
    if (n <= 0) break;
    if (s.life > 0) continue;
    float a = random(628) / 100.0f, v = 6 + random(14);
    s = {x, y, cosf(a) * v, sinf(a) * v * 0.6f, 1.0f, (uint8_t)(hue + random(24))};
    n--;
  }
}
void updateSparks(float dt) {
  for (auto &s : sparks) {
    if (s.life <= 0) continue;
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 2.2f;
    if (s.life > 0) addPx(lroundf(s.x), lroundf(s.y), CHSV(s.hue, 200, (uint8_t)(s.life * 255)));
  }
}
void clearSparks() { for (auto &s : sparks) s.life = 0; }

// ---------- the Atom's own screen ----------
String shown[4];
void panel(const String &title, const String &a = "", const String &b = "", const String &c = "") {
  if (title == shown[0] && a == shown[1] && b == shown[2] && c == shown[3]) return;
  shown[0] = title; shown[1] = a; shown[2] = b; shown[3] = c;
  auto &d = M5.Display;
  d.fillScreen(TFT_BLACK);
  d.setTextDatum(top_left);
  d.setFont(&fonts::FreeSansBold9pt7b);
  d.setTextColor(TFT_CYAN);
  d.drawString(title, 4, 4);
  d.setFont(&fonts::Font2);
  d.setTextColor(TFT_WHITE);
  d.drawString(a, 4, 34);
  d.drawString(b, 4, 58);
  d.setTextColor(TFT_YELLOW);
  d.drawString(c, 4, 86);
}

// ---------- modes ----------
enum Mode { IDLE, GEMS, PATROL, BEAT, SETTINGS, MODE_COUNT };
Mode mode = IDLE;
void enterMode(Mode m);

// Idle
bool idleWash = false;
uint8_t hueTick = 0;
void idleUpdate(float dt, bool pressed) {
  if (pressed) idleWash = !idleWash;
  hueTick += 1;
  clearFb();
  if (idleWash) {
    uint32_t t = millis() / 12;
    for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) {
      uint8_t v = sin8(x * 9 + t) / 2 + sin8(y * 23 - t / 2) / 2;
      fb[x][y] = CHSV(v + t / 4, 230, 90 + v / 3);
    }
  } else {
    setText("NIMROD");
    scrollStep(dt, 10);
    drawText(lroundf(scrollPos), hueTick, true);
  }
  panel("Idle", "Press: word or", "colour wash", "Hold: next mode");
}

// Gem Roll
float bx, by, bvx, bvy;
int gemX, gemY, gems;
void newGem() {
  do { gemX = random(W); gemY = random(H); } while (abs(gemX - (int)bx) < 5);
}
void gemsStart() { bx = W / 2; by = H / 2; bvx = bvy = 0; gems = 0; newGem(); clearSparks(); }
void gemsUpdate(float dt, bool pressed) {
  const float PULL = 60, MAXV = 28, BOUNCE = 0.55f;
  bvx += tx * PULL * dt; bvy += ty * PULL * dt;
  bvx *= 0.985f; bvy *= 0.985f;
  if (pressed) { float s = sqrtf(bvx * bvx + bvy * bvy); if (s < 1) { bvx = random(2) ? 12 : -12; } else { bvx *= 2; bvy *= 2; } burst(bx, by, 160, 6); }
  bvx = constrain(bvx, -MAXV, MAXV); bvy = constrain(bvy, -MAXV, MAXV);
  bx += bvx * dt; by += bvy * dt;
  if (bx < 0) { bx = 0; bvx = -bvx * BOUNCE; }
  if (bx > W - 1) { bx = W - 1; bvx = -bvx * BOUNCE; }
  if (by < 0) { by = 0; bvy = -bvy * BOUNCE; }
  if (by > H - 1) { by = H - 1; bvy = -bvy * BOUNCE; }
  if (lroundf(bx) == gemX && lroundf(by) == gemY) { gems++; burst(gemX, gemY, 32, 14); newGem(); }
  fadeFb(150);
  uint8_t tw = sin8(millis() / 3);
  px(gemX, gemY, CHSV(32 + tw / 16, 200, 120 + tw / 2));
  updateSparks(dt);
  px(lroundf(bx), lroundf(by), CRGB(200, 230, 255));
  panel("Gem Roll", "Tilt to roll", "Press: a push", "Gems: " + String(gems));
}

// Star Patrol
struct Shot { float x; int y; bool on; };
struct Foe { float x; int y; bool on; };
Shot shots[4];
Foe foes[8];
float shipY, tyZero, foeSpeed;
int score, lives;
uint32_t nextFoe, overAt;
bool over;
void patrolStart() {
  for (auto &s : shots) s.on = false;
  for (auto &f : foes) f.on = false;
  tyZero = ty; shipY = 3.5f; foeSpeed = 6; score = 0; lives = 3; over = false;
  nextFoe = millis() + 1200; clearSparks(); scrollPos = W;
}
void patrolUpdate(float dt, bool pressed) {
  uint32_t now = millis();
  if (over) {
    clearFb();
    setText("SCORE " + String(score));
    scrollStep(dt, 14);
    drawText(lroundf(scrollPos), 0, false, CRGB(255, 120, 0));
    panel("Star Patrol", "Game over", "Press: again", "Score: " + String(score));
    if (pressed && now - overAt > 1000) patrolStart();
    return;
  }
  shipY = constrain(3.5f + (ty - tyZero) * 14, 0.0f, (float)(H - 1));
  int sy = lroundf(shipY);
  if (pressed) for (auto &s : shots) if (!s.on) { s = {2, sy, true}; break; }
  if (now >= nextFoe) {
    for (auto &f : foes) if (!f.on) { f = {(float)(W - 1), (int)random(H), true}; break; }
    nextFoe = now + max(380, 1300 - score * 25);
    foeSpeed = min(16.0f, 6 + score * 0.25f);
  }
  for (auto &s : shots) if (s.on) { s.x += 40 * dt; if (s.x > W) s.on = false; }
  for (auto &f : foes) {
    if (!f.on) continue;
    f.x -= foeSpeed * dt;
    for (auto &s : shots) if (s.on && s.y == f.y && s.x >= f.x - 0.6f && s.x <= f.x + 1.6f) {
      s.on = false; f.on = false; score++; burst(f.x, f.y, 0, 10);
    }
    if (!f.on) continue;
    bool hitShip = f.x < 2.0f && f.y == sy;
    if (hitShip || f.x < -1) { f.on = false; lives--; burst(1, f.y, 96, 12); }
  }
  if (lives <= 0) { over = true; overAt = now; scrollPos = W; }
  fadeFb(110);
  for (auto &s : shots) if (s.on) { px(lroundf(s.x), s.y, CRGB(255, 255, 160)); px(lroundf(s.x) - 1, s.y, CRGB(90, 90, 40)); }
  for (auto &f : foes) if (f.on) { int fx = lroundf(f.x); px(fx, f.y, CRGB(255, 0, 90)); px(fx + 1, f.y, CRGB(110, 0, 50)); }
  updateSparks(dt);
  px(0, sy, CRGB(0, 90, 120)); px(1, sy, CRGB(0, 220, 255));
  panel("Star Patrol", "Tilt: move", "Press: fire", "Score " + String(score) + "  Lives " + String(lives));
}

// Beat Line
struct Note { float x; uint8_t lane; bool on; };
Note notes[12];
static const float BPM = 100, HIT_X = 2.0f;
uint32_t beatMs, nextBeat;
int lane, combo, beatScore, beatCount;
uint32_t flashUntil;
CRGB flashColour;
float noteSpeed;
void beatStart() {
  for (auto &n : notes) n.on = false;
  beatMs = 60000 / BPM; nextBeat = millis() + beatMs;
  noteSpeed = (W - 1 - HIT_X) / (4.0f * beatMs / 1000.0f);   // a note takes four beats to reach the line
  tyZero = ty; lane = 0; combo = 0; beatScore = 0; beatCount = 0; flashUntil = 0; clearSparks();
}
void addNote(uint8_t l) { for (auto &n : notes) if (!n.on) { n = {(float)(W - 1), l, true}; break; } }
int laneRow(uint8_t l) { return l ? 5 : 1; }
void beatUpdate(float dt, bool pressed) {
  uint32_t now = millis();
  float d = ty - tyZero;
  if (d < -0.08f) lane = 0;
  else if (d > 0.08f) lane = 1;
  if (now >= nextBeat) {
    nextBeat += beatMs; beatCount++;
    if (random(100) < 75) addNote(random(2));
  }
  // Once the player has a run going, add notes between beats.
  if (combo >= 8 && now + beatMs / 2 >= nextBeat && now + beatMs / 2 < nextBeat + 20 && random(100) < 35) addNote(random(2));
  for (auto &n : notes) {
    if (!n.on) continue;
    n.x -= noteSpeed * dt;
    if (n.x < HIT_X - 1.6f) { n.on = false; combo = 0; flashUntil = now + 150; flashColour = CRGB(120, 0, 0); }
  }
  if (pressed) {
    Note *best = nullptr;
    for (auto &n : notes) if (n.on && n.lane == lane && fabsf(n.x - HIT_X) <= 1.5f && (!best || fabsf(n.x - HIT_X) < fabsf(best->x - HIT_X))) best = &n;
    if (best) {
      bool perfect = fabsf(best->x - HIT_X) <= 0.7f;
      combo++; beatScore += (perfect ? 2 : 1) + combo / 10;
      burst(HIT_X, laneRow(best->lane) + 0.5f, perfect ? 96 : 64, perfect ? 12 : 6);
      best->on = false;
      flashUntil = now + 120; flashColour = perfect ? CRGB(0, 120, 30) : CRGB(60, 90, 0);
    } else { combo = 0; flashUntil = now + 120; flashColour = CRGB(120, 0, 0); }
  }
  clearFb();
  // the pulse: the far end glows on each beat
  uint32_t since = beatMs - (nextBeat > now ? nextBeat - now : 0);
  uint8_t pulse = since < 120 ? 60 - since / 2 : 0;
  for (int y = 0; y < H; y++) px(W - 1, y, CRGB(pulse, 0, pulse));
  // the line, and which lane is chosen
  for (int y = 0; y < H; y++) px(lroundf(HIT_X), y, now < flashUntil ? flashColour : CRGB(25, 25, 25));
  for (int y = laneRow(lane); y < laneRow(lane) + 2; y++) { px(0, y, CRGB(0, 160, 255)); px(1, y, CRGB(0, 60, 100)); }
  for (auto &n : notes) if (n.on) {
    int x = lroundf(n.x), r = laneRow(n.lane);
    CRGB c = n.lane ? CRGB(255, 140, 0) : CRGB(200, 0, 255);
    px(x, r, c); px(x, r + 1, c); px(x + 1, r, c / 3); px(x + 1, r + 1, c / 3);
  }
  updateSparks(dt);
  panel("Beat Line", "Tilt: lane", "Press on the line", "Score " + String(beatScore) + "  x" + String(combo));
}

// Settings: press = next, hold = choose. In an item: press = next value (shown live), hold = keep it.
static const char *ITEMS[] = {"Layout", "Tilt", "Brightness", "Back"};
int item = 0;
bool inItem = false;
uint32_t settingsTouched;
float dotX, dotY;
void settingsStart() { item = 0; inItem = false; settingsTouched = millis(); setText("ABC 123"); scrollPos = W; }
void saveSettings() {
  prefs.putUChar("layout", layoutBits); prefs.putUChar("tilt", tiltRot); prefs.putUChar("bright", brightIdx);
}
void settingsUpdate(float dt, bool clicked, bool held) {
  uint32_t now = millis();
  if (clicked || held) settingsTouched = now;
  if (now - settingsTouched > SETTINGS_IDLE_MS) { enterMode(IDLE); return; }   // never left open by itself
  if (!inItem) {
    if (clicked) item = (item + 1) % 4;
    if (held) { if (item == 3) { enterMode(IDLE); return; } inItem = true; }
  } else {
    if (clicked) {
      if (item == 0) layoutBits = (layoutBits + 1) % 16;
      if (item == 1) tiltRot = (tiltRot + 1) % 4;
      if (item == 2) { brightIdx = (brightIdx + 1) % 4; FastLED.setBrightness(BRIGHT_LEVELS[brightIdx]); }
    }
    if (held) { saveSettings(); inItem = false; }
  }
  clearFb();
  if (item == 1 && inItem) {
    // the dot goes the way the board is tilted
    float x = constrain(W / 2 + tx * 30, 0.0f, (float)(W - 1)), y = constrain(H / 2 + ty * 8, 0.0f, (float)(H - 1));
    px(lroundf(x), lroundf(y), CRGB(0, 255, 120));
    px(0, 0, CRGB(60, 0, 0)); px(W - 1, H - 1, CRGB(60, 0, 0));
  } else {
    setText("ABC 123");
    scrollStep(dt, 10);
    drawText(lroundf(scrollPos), 0, false, CRGB(255, 255, 255));
    // corners: red top left, green top right, blue bottom left, yellow bottom right
    px(0, 0, CRGB::Red); px(W - 1, 0, CRGB::Green); px(0, H - 1, CRGB::Blue); px(W - 1, H - 1, CRGB::Yellow);
  }
  if (!inItem) panel("Settings", String("> ") + ITEMS[item], "Press: next", "Hold: choose");
  else if (item == 0) panel("Layout " + String(layoutBits + 1) + "/16", "Press until ABC", "reads right and", "moves left. Hold: keep");
  else if (item == 1) panel("Tilt " + String(tiltRot + 1) + "/4", "Tilt the board:", "the dot should follow", "Press: turn. Hold: keep");
  else panel("Brightness", BRIGHT_NAMES[brightIdx], "Press: next", "Hold: keep");
}

void enterMode(Mode m) {
  mode = m; clearSparks(); scrollPos = W;
  if (m == GEMS) gemsStart();
  if (m == PATROL) patrolStart();
  if (m == BEAT) beatStart();
  if (m == SETTINGS) settingsStart();
}

void setup() {
  auto cfg = M5.config();
  M5.begin(cfg);
  M5.BtnA.setHoldThresh(HOLD_MS);
  prefs.begin("puzzleboard", false);
  layoutBits = prefs.getUChar("layout", 0) % 16;
  tiltRot = prefs.getUChar("tilt", 0) % 4;
  brightIdx = prefs.getUChar("bright", 1) % 4;
  FastLED.addLeds<WS2812, DATA_PIN, GRB>(leds, N);
  FastLED.setMaxPowerInVoltsAndMilliamps(5, MAX_MILLIAMPS);
  FastLED.setBrightness(BRIGHT_LEVELS[brightIdx]);
  randomSeed(esp_random());
  enterMode(IDLE);
}

uint32_t lastMs = 0;
void loop() {
  M5.update();
  readTilt();
  uint32_t now = millis();
  float dt = lastMs ? (now - lastMs) / 1000.0f : 0.016f;
  if (dt > 0.05f) dt = 0.05f;
  lastMs = now;
  bool pressed = M5.BtnA.wasPressed(), clicked = M5.BtnA.wasClicked(), held = M5.BtnA.wasHold();
  if (mode == SETTINGS) settingsUpdate(dt, clicked, held);
  else {
    if (held) { enterMode((Mode)((mode + 1) % MODE_COUNT)); pressed = false; }
    switch (mode) {
      case IDLE: idleUpdate(dt, pressed); break;
      case GEMS: gemsUpdate(dt, pressed); break;
      case PATROL: patrolUpdate(dt, pressed); break;
      case BEAT: beatUpdate(dt, pressed); break;
      default: break;
    }
  }
  showFb();
  uint32_t spent = millis() - now;
  if (spent < 16) delay(16 - spent);
}
