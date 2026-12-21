// puzzle_board.ino - A GAME AND NOTIFICATION BOARD: an M5Stack AtomS3R driving a row of four Puzzle units (8x8 LED
// squares), with a Byte Button unit (8 buttons) when the LED wire allows it. 2026-12-20, second version the same night.
// Mike: "I plugged an AtomS3R into the bottom of a 1x4 row of Puzzle units. I'm thinking we can use tilt controls and the
// button." Then: "If I hold it vertically, the side the AtomS3R and byte buttons are plugged into should be the bottom. If
// it's horizontal, that side is the left. For notifications it will be vertical. I want it to read like one long
// scrolling sign. So the letters are scrolling from right to left across the Puzzles. Like an LED sign."
//
// TWO VIEWS OF THE SAME 32x8 LEDS:
//   THE SIGN (Idle, and later the clock and statuses): stood up with the Atom's side at the bottom, letters upright,
//     scrolling right to left along all four units.
//   THE GAMES: held flat with that side on the left, so the long way runs away from you and you are at the near end.
//     A game is drawn "across" (8) and "along" (32, toward you); which end of the sign is the near end is a setting.
//
// THE BUTTONS. Hold the Atom's screen (it is a button) to go to the next mode; press it to act in the mode. With a Byte
// Button connected (see THE LED WIRE): in Idle its buttons start the games (they light in each mode's colour); in Star
// Patrol the outer pairs move and the middle four fire; in Beat Line each pair is a lane; in Gem Roll any button pushes.
//   Idle         the sign: a scrolling word, or a colour wash (press switches). Statuses and the clock come later.
//   Gem Roll     tilt to roll a ball, collect the gems.
//   Star Patrol  move your ship across, fire at what comes down the board at you. Three lives.
//   Beat Line    notes come down four lanes; hit each as it crosses the line (tilt picks the lane, or a Byte Button pair).
//   Settings     how the LEDs are laid out, which way is tilt, brightness, the LED wire.
//
// THE HARDWARE, from M5Stack's pages and the ByteButton library source (read 2026-12-20):
//   * A Puzzle unit has no chip: 64 WS2812E LEDs, data in on the YELLOW wire of Grove IN, out on Grove OUT's yellow wire.
//     The pages do not give the order of the 64 LEDs, so it is three settings picked by eye (Turn, Order, Zigzag), with the
//     numbers 1 to 4 drawn one per unit as the test: they must stand up and read 1 2 3 4 left to right.
//   * The Byte Button is I2C at 0x47, and on its Grove plug YELLOW IS SDA. So a Byte Button between the Atom and the
//     Puzzles puts the LED data and the I2C data on ONE wire, and reading the buttons would scramble the LEDs. Hence
//     THE LED WIRE setting: "Grove (G2)" (as first wired; the Byte Button is then left alone) or one of the Atom's bottom
//     pins (G5, G6, G7, G8, G38, G39), with the Puzzles' Grove IN wired there (yellow to the pin, red 5V, black GND), which
//     frees the Grove plug for the Byte Button (SDA G2, SCL G1). Changing it restarts the board.
//   * Byte Button registers (M5Unit-ByteButton, MIT): 0x00 the 8 switches, one bit each; 0x10+n brightness of LED n;
//     0x19 LED mode (0 = set by us); 0x20+4n LED n colour, 4 bytes little-endian (blue, green, red, 0). Which bit level
//     means pressed is not stated, so the state at start (nobody pressing) is taken as "up".
//   * The AtomS3R's IMU is a BMI270; which way it sits against the board depends on how it is plugged in, so which way is
//     tilt is a setting (8 ways), tested with a dot that should roll the way the board is tipped.
//   * M5Stack advises about 10% brightness for long use (heat). Brightness is a setting (5, 10, 20, 30%), default 10%.
//
// NUMBERS FIXED HERE, ARGUED (Rule 1):
//   * MAX_MILLIAMPS 500, A SAFETY LIMIT, NOT A PREFERENCE. FastLED dims any frame that would draw more. 256 LEDs at full
//     white would draw several amps through a USB port and the Atom's thin traces; 500 mA is what any USB port gives.
//     Raising it is a deliberate code change with a power supply to match, never a menu item.
//   * UNITS 4 in one row (Mike's build). Game speeds and the Beat Line tempo are first guesses, to be tuned by playing.
// THERE IS NO SOUND: the AtomS3R has no speaker (a piezo on a free bottom pin is the next step for the rhythm game).
//
// COMPILED (M5Stack board package 3.3.10, M5Unified 0.3.1, FastLED 3.10.3). From the public repo's root:
//   arduino-cli compile -b m5stack:esp32:m5stack_atoms3r --board-options FlashSize=8M,PartitionScheme=default_8MB firmware/puzzle_board
// and `upload -p COMn` with the same board and options. If the port is gone: hold the Atom's reset button about 2 s
// until the green light, let go, and upload again. A charge-only USB cable shows nothing at all on the computer.
#include <M5Unified.h>
#include <FastLED.h>
#include <Preferences.h>

static const int UNITS = 4;
static const int SW = 8 * UNITS, SH = 8, N = SW * SH;   // the sign: SW wide, SH tall
static const int GA = 8, GT = SW;                        // the games: across, along (toward you)
static const int MAX_MILLIAMPS = 500;
static const uint8_t BRIGHT_LEVELS[] = {13, 26, 51, 77};   // 5, 10, 20, 30 % of 255
static const char *BRIGHT_NAMES[] = {"5%", "10%", "20%", "30%"};
static const uint8_t LED_PINS[] = {2, 5, 6, 7, 8, 38, 39};
static const char *LED_PIN_NAMES[] = {"Grove (G2)", "Bottom G5", "Bottom G6", "Bottom G7", "Bottom G8", "Bottom G38", "Bottom G39"};
static const uint32_t HOLD_MS = 700;
static const uint32_t SETTINGS_IDLE_MS = 30000;
static const uint8_t BB_ADDR = 0x47;
static const uint32_t BB_HZ = 400000;

CRGB leds[N];
CRGB fb[SW][SH];   // always in sign coordinates
Preferences prefs;
uint8_t turnSet = 0, orderSet = 0, zigzagSet = 0, tiltSet = 0, nearSet = 0, brightIdx = 1, wireSet = 0;

// ---------- sign (X 0..31 left to right, Y 0..7 top to bottom) to the LED's place on the chain ----------
int ledIndex(int X, int Y) {
  int k = X / 8, lx = X % 8, ly = Y;
  int unit = orderSet ? (UNITS - 1 - k) : k;
  int a = (turnSet & 4) ? 7 - lx : lx, b = ly, cx, cy;
  switch (turnSet & 3) {
    case 0: cx = a; cy = b; break;
    case 1: cx = 7 - b; cy = a; break;
    case 2: cx = 7 - a; cy = 7 - b; break;
    default: cx = b; cy = 7 - a; break;
  }
  if (zigzagSet && (cy & 1)) cx = 7 - cx;
  return unit * 64 + cy * 8 + cx;
}
void showFb() {
  for (int x = 0; x < SW; x++) for (int y = 0; y < SH; y++) leds[ledIndex(x, y)] = fb[x][y];
  FastLED.show();
}
void clearFb() { for (int x = 0; x < SW; x++) for (int y = 0; y < SH; y++) fb[x][y] = CRGB::Black; }
void fadeFb(uint8_t keep) { for (int x = 0; x < SW; x++) for (int y = 0; y < SH; y++) fb[x][y].nscale8(keep); }
void spx(int x, int y, CRGB c) { if (x >= 0 && x < SW && y >= 0 && y < SH) fb[x][y] = c; }
// Games: a across (0..7, left to right as held), t along (0 far .. 31 near you).
void gpx(int a, int t, CRGB c) {
  if (a < 0 || a >= GA || t < 0 || t >= GT) return;
  if (nearSet == 0) spx(t, 7 - a, c);     // you at the sign's right end
  else spx(GT - 1 - t, a, c);             // you at the sign's left end
}
void gadd(int a, int t, CRGB c) {
  if (a < 0 || a >= GA || t < 0 || t >= GT) return;
  if (nearSet == 0) fb[t][7 - a] += c; else fb[GT - 1 - t][a] += c;
}

// ---------- text on the sign, drawn with M5GFX's 6x8 font into a small canvas ----------
M5Canvas textCanvas;
int textW = 0;
String textNow;
void setText(const String &s) {
  if (s == textNow) return;
  textNow = s;
  textCanvas.deleteSprite();
  textCanvas.setColorDepth(8);
  textW = s.length() * 6;
  textCanvas.createSprite(textW > 0 ? textW : 1, SH);
  textCanvas.fillSprite(0);
  textCanvas.setFont(&fonts::Font0);
  textCanvas.setTextColor(0xFFFF);
  textCanvas.drawString(s, 0, 0);
}
void drawText(int left, uint8_t hue, bool rainbow, CRGB solid = CRGB::White) {
  for (int x = 0; x < SW; x++) {
    int sx = x - left;
    if (sx < 0 || sx >= textW) continue;
    for (int y = 0; y < SH; y++)
      if (textCanvas.readPixel(sx, y)) spx(x, y, rainbow ? CRGB(CHSV(hue + x * 6, 220, 255)) : solid);
  }
}
float scrollPos = SW;
bool scrollStep(float dt, float speed = 12) {
  scrollPos -= speed * dt;
  if (scrollPos < -textW) { scrollPos = SW; return true; }
  return false;
}
// The layout test: 1 2 3 4, one number in the middle of each unit, upright when the layout is right.
M5Canvas numCanvas;
void drawUnitNumbers() {
  if (!numCanvas.width()) {
    numCanvas.setColorDepth(8);
    numCanvas.createSprite(SW, SH);
    numCanvas.fillSprite(0);
    numCanvas.setFont(&fonts::Font0);
    numCanvas.setTextColor(0xFFFF);
    for (int k = 0; k < UNITS; k++) numCanvas.drawString(String(k + 1), k * 8 + 2, 0);
  }
  static const CRGB cols[] = {CRGB::Red, CRGB::Green, CRGB(0, 80, 255), CRGB::Yellow};
  for (int x = 0; x < SW; x++) for (int y = 0; y < SH; y++) if (numCanvas.readPixel(x, y)) spx(x, y, cols[x / 8]);
}

// ---------- tilt, in game directions: ta across (+ = right), tt along (+ = toward you) ----------
float ta = 0, tt = 0;
void readTilt() {
  float ax, ay, az;
  if (!M5.Imu.getAccel(&ax, &ay, &az)) return;
  float a = (tiltSet & 4) ? -ax : ax, b = ay, ra, rb;
  switch (tiltSet & 3) {
    case 0: ra = a; rb = b; break;
    case 1: ra = b; rb = -a; break;
    case 2: ra = -a; rb = -b; break;
    default: ra = -b; rb = a; break;
  }
  ta = 0.7f * ta + 0.3f * ra;
  tt = 0.7f * tt + 0.3f * rb;
}

// ---------- the Byte Button (only when the LEDs are not on the Grove's yellow wire) ----------
bool bbOn = false;
uint8_t bbUp = 0, bbState = 0, bbPrev = 0;   // bbState: bit n set = button n is down
CRGB bbShown[9];
bool bbWrite(uint8_t reg, const uint8_t *d, size_t n) { return M5.Ex_I2C.writeRegister(BB_ADDR, reg, d, n, BB_HZ); }
bool bbRead(uint8_t reg, uint8_t *d, size_t n) { return M5.Ex_I2C.readRegister(BB_ADDR, reg, d, n, BB_HZ); }
void bbBegin() {
  if (LED_PINS[wireSet] == 2) return;   // the Grove's yellow wire is the LEDs' data: leave I2C off it
  M5.Ex_I2C.begin(I2C_NUM_0, 2, 1);
  uint8_t v = 0;
  if (!bbRead(0xFE, &v, 1)) return;
  bbOn = true;
  uint8_t mode = 0; bbWrite(0x19, &mode, 1);
  for (uint8_t i = 0; i < 9; i++) { uint8_t br = 120; bbWrite(0x10 + i, &br, 1); bbShown[i] = CRGB(1, 2, 3); }
  bbRead(0x00, &bbUp, 1);
}
void bbPoll() {
  if (!bbOn) return;
  uint8_t v;
  if (!bbRead(0x00, &v, 1)) return;
  bbPrev = bbState;
  bbState = v ^ bbUp;
}
bool bbDown(int i) { return bbState & (1 << i); }
bool bbPressed(int i) { return (bbState & (1 << i)) && !(bbPrev & (1 << i)); }
bool bbAnyPressed() { return bbState & ~bbPrev; }
void bbColour(int i, CRGB c) {
  if (!bbOn || bbShown[i] == c) return;
  bbShown[i] = c;
  uint8_t d[4] = {c.b, c.g, c.r, 0};
  bbWrite(0x20 + 4 * i, d, 4);
}
void bbAll(CRGB c) { for (int i = 0; i < 8; i++) bbColour(i, c); }

// ---------- sparks, shared by the games (in game coordinates) ----------
struct Spark { float a, t, va, vt, life; uint8_t hue; };
Spark sparks[48];
void burst(float a, float t, uint8_t hue, int n) {
  for (auto &s : sparks) {
    if (n <= 0) break;
    if (s.life > 0) continue;
    float ang = random(628) / 100.0f, v = 5 + random(12);
    s = {a, t, cosf(ang) * v * 0.6f, sinf(ang) * v, 1.0f, (uint8_t)(hue + random(24))};
    n--;
  }
}
void updateSparks(float dt) {
  for (auto &s : sparks) {
    if (s.life <= 0) continue;
    s.a += s.va * dt; s.t += s.vt * dt; s.life -= dt * 2.2f;
    if (s.life > 0) gadd(lroundf(s.a), lroundf(s.t), CHSV(s.hue, 200, (uint8_t)(s.life * 255)));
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
  d.drawString(b, 4, 56);
  d.setTextColor(TFT_YELLOW);
  d.drawString(c, 4, 84);
  d.setTextColor(TFT_DARKGREY);
  d.drawString(bbOn ? "Byte Button: on" : (LED_PINS[wireSet] == 2 ? "Byte Button: off (LED wire)" : "Byte Button: not found"), 4, 110);
}

// ---------- modes ----------
enum Mode { IDLE, GEMS, PATROL, BEAT, SETTINGS, MODE_COUNT };
Mode mode = IDLE;
void enterMode(Mode m);
static const CRGB MODE_COLOURS[] = {CRGB(60, 60, 60), CRGB(255, 150, 0), CRGB(0, 200, 255), CRGB(200, 0, 255), CRGB(80, 80, 80)};

// Idle: the sign. Byte Button: pairs start Gem Roll, Star Patrol, Beat Line; button 7 opens Settings; 6 the wash.
bool idleWash = false;
uint8_t hueTick = 0;
void idleUpdate(float dt, bool pressed) {
  if (pressed || bbPressed(6)) idleWash = !idleWash;
  if (bbPressed(0) || bbPressed(1)) { enterMode(GEMS); return; }
  if (bbPressed(2) || bbPressed(3)) { enterMode(PATROL); return; }
  if (bbPressed(4) || bbPressed(5)) { enterMode(BEAT); return; }
  if (bbPressed(7)) { enterMode(SETTINGS); return; }
  for (int i = 0; i < 6; i++) bbColour(i, MODE_COLOURS[1 + i / 2] / 3);
  bbColour(6, CRGB(30, 30, 30)); bbColour(7, CRGB(20, 20, 20));
  hueTick++;
  clearFb();
  if (idleWash) {
    uint32_t t = millis() / 12;
    for (int x = 0; x < SW; x++) for (int y = 0; y < SH; y++) {
      uint8_t v = sin8(x * 9 + t) / 2 + sin8(y * 23 - t / 2) / 2;
      fb[x][y] = CHSV(v + t / 4, 230, 90 + v / 3);
    }
  } else {
    setText("NIMROD");
    scrollStep(dt, 10);
    drawText(lroundf(scrollPos), hueTick, true);
  }
  panel("Idle", "Press: word or wash", "Hold: next mode", bbOn ? "Buttons: start games" : "");
}

// Gem Roll
float ba, bt, bva, bvt;
int gemA, gemT, gems;
void newGem() { do { gemA = random(GA); gemT = random(GT); } while (abs(gemT - (int)bt) < 6); }
void gemsStart() { ba = GA / 2; bt = GT / 2; bva = bvt = 0; gems = 0; newGem(); clearSparks(); }
void gemsUpdate(float dt, bool pressed) {
  const float PULL = 60, MAXV = 28, BOUNCE = 0.55f;
  bva += ta * PULL * dt; bvt += tt * PULL * dt;
  bva *= 0.985f; bvt *= 0.985f;
  if (pressed || bbAnyPressed()) {
    float s = sqrtf(bva * bva + bvt * bvt);
    if (s < 1) bvt = random(2) ? 12 : -12; else { bva *= 2; bvt *= 2; }
    burst(ba, bt, 160, 6);
  }
  bva = constrain(bva, -MAXV, MAXV); bvt = constrain(bvt, -MAXV, MAXV);
  ba += bva * dt; bt += bvt * dt;
  if (ba < 0) { ba = 0; bva = -bva * BOUNCE; }
  if (ba > GA - 1) { ba = GA - 1; bva = -bva * BOUNCE; }
  if (bt < 0) { bt = 0; bvt = -bvt * BOUNCE; }
  if (bt > GT - 1) { bt = GT - 1; bvt = -bvt * BOUNCE; }
  if (lroundf(ba) == gemA && lroundf(bt) == gemT) { gems++; burst(gemA, gemT, 32, 14); newGem(); }
  fadeFb(150);
  uint8_t tw = sin8(millis() / 3);
  gpx(gemA, gemT, CHSV(32 + tw / 16, 200, 120 + tw / 2));
  updateSparks(dt);
  gpx(lroundf(ba), lroundf(bt), CRGB(200, 230, 255));
  bbAll(CRGB(60, 40, 0));
  panel("Gem Roll", "Tilt to roll", "Press: a push", "Gems: " + String(gems));
}

// Star Patrol: you are at the near end; they come down the board.
struct Shot { int a; float t; bool on; };
struct Foe { int a; float t; bool on; };
Shot shots[4];
Foe foes[8];
float shipA, taZero, nudge, foeSpeed;
int score, lives;
uint32_t nextFoe, overAt;
bool over;
void patrolStart() {
  for (auto &s : shots) s.on = false;
  for (auto &f : foes) f.on = false;
  taZero = ta; nudge = 0; foeSpeed = 6; score = 0; lives = 3; over = false;
  nextFoe = millis() + 1200; clearSparks(); scrollPos = SW;
}
void patrolUpdate(float dt, bool pressed) {
  uint32_t now = millis();
  bool fire = pressed || bbPressed(2) || bbPressed(3) || bbPressed(4) || bbPressed(5);
  if (over) {
    clearFb();
    setText("SCORE " + String(score));
    scrollStep(dt, 12);
    drawText(lroundf(scrollPos), 0, false, CRGB(255, 120, 0));
    panel("Star Patrol", "Game over", "Press: again", "Score: " + String(score));
    if (fire && now - overAt > 1000) patrolStart();
    return;
  }
  if (bbDown(0) || bbDown(1)) nudge -= 10 * dt;
  if (bbDown(6) || bbDown(7)) nudge += 10 * dt;
  shipA = constrain(3.5f + (ta - taZero) * 14 + nudge, 0.0f, (float)(GA - 1));
  if (shipA <= 0 || shipA >= GA - 1) nudge = shipA - 3.5f - (ta - taZero) * 14;   // no wind-up past the edge
  int sa = lroundf(shipA);
  if (fire) for (auto &s : shots) if (!s.on) { s = {sa, (float)(GT - 3), true}; break; }
  if (now >= nextFoe) {
    for (auto &f : foes) if (!f.on) { f = {(int)random(GA), 0, true}; break; }
    nextFoe = now + max(380, 1300 - score * 25);
    foeSpeed = min(16.0f, 6 + score * 0.25f);
  }
  for (auto &s : shots) if (s.on) { s.t -= 40 * dt; if (s.t < 0) s.on = false; }
  for (auto &f : foes) {
    if (!f.on) continue;
    f.t += foeSpeed * dt;
    for (auto &s : shots) if (s.on && s.a == f.a && s.t <= f.t + 0.6f && s.t >= f.t - 1.6f) {
      s.on = false; f.on = false; score++; burst(f.a, f.t, 0, 10);
    }
    if (!f.on) continue;
    bool hitShip = f.t > GT - 3 && f.a == sa;
    if (hitShip || f.t > GT) { f.on = false; lives--; burst(f.a, GT - 2, 96, 12); }
  }
  if (lives <= 0) { over = true; overAt = now; scrollPos = SW; }
  fadeFb(110);
  for (auto &s : shots) if (s.on) { gpx(s.a, lroundf(s.t), CRGB(255, 255, 160)); gpx(s.a, lroundf(s.t) + 1, CRGB(90, 90, 40)); }
  for (auto &f : foes) if (f.on) { int ft = lroundf(f.t); gpx(f.a, ft, CRGB(255, 0, 90)); gpx(f.a, ft - 1, CRGB(110, 0, 50)); }
  updateSparks(dt);
  gpx(sa, GT - 1, CRGB(0, 90, 120)); gpx(sa, GT - 2, CRGB(0, 220, 255));
  bbColour(0, CRGB(0, 60, 80)); bbColour(1, CRGB(0, 60, 80)); bbColour(6, CRGB(0, 60, 80)); bbColour(7, CRGB(0, 60, 80));
  for (int i = 2; i < 6; i++) bbColour(i, CRGB(90, 70, 0));
  panel("Star Patrol", bbOn ? "Tilt or ends: move" : "Tilt: move", bbOn ? "Middle: fire" : "Press: fire", "Score " + String(score) + "  Lives " + String(lives));
}

// Beat Line: four lanes, two LEDs wide; notes come down toward the line near you.
struct Note { float t; uint8_t lane; bool on; };
Note notes[16];
static const float BPM = 100, HIT_T = GT - 3;
static const CRGB LANE_COLOURS[] = {CRGB(255, 0, 60), CRGB(255, 160, 0), CRGB(0, 220, 80), CRGB(0, 120, 255)};
uint32_t beatMs, nextBeat;
int lane, combo, beatScore;
uint32_t flashUntil, laneFlash[4];
CRGB flashColour;
float noteSpeed;
void beatStart() {
  for (auto &n : notes) n.on = false;
  beatMs = 60000 / BPM; nextBeat = millis() + beatMs;
  noteSpeed = HIT_T / (4.0f * beatMs / 1000.0f);   // a note takes four beats to reach the line
  taZero = ta; lane = 1; combo = 0; beatScore = 0; flashUntil = 0; clearSparks();
  for (auto &f : laneFlash) f = 0;
}
void addNote(uint8_t l) { for (auto &n : notes) if (!n.on) { n = {0, l, true}; break; } }
void hitLane(int l, uint32_t now) {
  Note *best = nullptr;
  for (auto &n : notes) if (n.on && n.lane == l && fabsf(n.t - HIT_T) <= 1.8f && (!best || fabsf(n.t - HIT_T) < fabsf(best->t - HIT_T))) best = &n;
  laneFlash[l] = now + 120;
  if (best) {
    bool perfect = fabsf(best->t - HIT_T) <= 0.8f;
    combo++; beatScore += (perfect ? 2 : 1) + combo / 10;
    burst(l * 2 + 0.5f, HIT_T, perfect ? 96 : 64, perfect ? 12 : 6);
    best->on = false;
    flashUntil = now + 120; flashColour = perfect ? CRGB(0, 120, 30) : CRGB(60, 90, 0);
  } else { combo = 0; flashUntil = now + 120; flashColour = CRGB(120, 0, 0); }
}
void beatUpdate(float dt, bool pressed) {
  uint32_t now = millis();
  if (!bbOn) lane = constrain((int)floorf(2 + (ta - taZero) * 8), 0, 3);   // 1/8 g of tilt per lane
  if (now >= nextBeat) {
    nextBeat += beatMs;
    if (random(100) < 75) addNote(random(4));
    if (combo >= 8 && random(100) < 30) addNote(random(4));   // a run going: chords
  }
  for (auto &n : notes) {
    if (!n.on) continue;
    n.t += noteSpeed * dt;
    if (n.t > HIT_T + 1.8f) { n.on = false; combo = 0; flashUntil = now + 150; flashColour = CRGB(120, 0, 0); }
  }
  if (bbOn) { for (int i = 0; i < 8; i++) if (bbPressed(i)) hitLane(i / 2, now); }
  else if (pressed) hitLane(lane, now);
  clearFb();
  // the pulse: the far end glows on each beat
  uint32_t since = beatMs - (nextBeat > now ? nextBeat - now : 0);
  uint8_t pulse = since < 120 ? 60 - since / 2 : 0;
  for (int a = 0; a < GA; a++) gpx(a, 0, CRGB(pulse, 0, pulse));
  for (int a = 0; a < GA; a++) gpx(a, lroundf(HIT_T), now < flashUntil ? flashColour : CRGB(25, 25, 25));
  for (int l = 0; l < 4; l++) {
    bool lit = now < laneFlash[l] || (!bbOn && l == lane);
    CRGB c = lit ? LANE_COLOURS[l] : LANE_COLOURS[l] / 8;
    gpx(l * 2, GT - 1, c); gpx(l * 2 + 1, GT - 1, c);
    bbColour(l * 2, now < laneFlash[l] ? CRGB::White : LANE_COLOURS[l] / 3);
    bbColour(l * 2 + 1, now < laneFlash[l] ? CRGB::White : LANE_COLOURS[l] / 3);
  }
  for (auto &n : notes) if (n.on) {
    int t = lroundf(n.t);
    CRGB c = LANE_COLOURS[n.lane];
    gpx(n.lane * 2, t, c); gpx(n.lane * 2 + 1, t, c); gpx(n.lane * 2, t - 1, c / 4); gpx(n.lane * 2 + 1, t - 1, c / 4);
  }
  updateSparks(dt);
  panel("Beat Line", bbOn ? "Button pairs: lanes" : "Tilt: lane", bbOn ? "" : "Press on the line", "Score " + String(beatScore) + "  x" + String(combo));
}

// Settings: press = next, hold = choose. In an item: press = next value (shown live), hold = keep it.
enum Item { I_TURN, I_ORDER, I_ZIGZAG, I_TILT, I_NEAR, I_BRIGHT, I_WIRE, I_BACK, ITEM_COUNT };
static const char *ITEMS[] = {"Turn", "Order", "Zigzag", "Tilt", "Near end", "Brightness", "LED wire", "Back"};
int item = 0;
bool inItem = false;
uint8_t wirePick;
uint32_t settingsTouched;
void settingsStart() { item = 0; inItem = false; settingsTouched = millis(); wirePick = wireSet; }
void saveSettings() {
  prefs.putUChar("turn", turnSet); prefs.putUChar("order", orderSet); prefs.putUChar("zigzag", zigzagSet);
  prefs.putUChar("tilt", tiltSet); prefs.putUChar("near", nearSet); prefs.putUChar("bright", brightIdx);
}
void settingsUpdate(float dt, bool clicked, bool held) {
  uint32_t now = millis();
  if (clicked || held) settingsTouched = now;
  if (now - settingsTouched > SETTINGS_IDLE_MS) { enterMode(IDLE); return; }   // never left open by itself
  if (!inItem) {
    if (clicked) item = (item + 1) % ITEM_COUNT;
    if (held) { if (item == I_BACK) { enterMode(IDLE); return; } inItem = true; }
  } else {
    if (clicked) {
      if (item == I_TURN) turnSet = (turnSet + 1) % 8;
      if (item == I_ORDER) orderSet ^= 1;
      if (item == I_ZIGZAG) zigzagSet ^= 1;
      if (item == I_TILT) tiltSet = (tiltSet + 1) % 8;
      if (item == I_NEAR) nearSet ^= 1;
      if (item == I_BRIGHT) { brightIdx = (brightIdx + 1) % 4; FastLED.setBrightness(BRIGHT_LEVELS[brightIdx]); }
      if (item == I_WIRE) wirePick = (wirePick + 1) % sizeof(LED_PINS);
    }
    if (held) {
      if (item == I_WIRE) {
        if (wirePick != wireSet) {
          prefs.putUChar("wire", wirePick);
          panel("LED wire", LED_PIN_NAMES[wirePick], "Restarting...");
          delay(800);
          ESP.restart();
        }
      } else saveSettings();
      inItem = false;
    }
  }
  clearFb();
  if (inItem && item == I_TILT) {
    // the dot rolls the way the board is tipped, held flat as for a game
    gpx(lroundf(constrain(3.5f + ta * 10, 0.0f, 7.0f)), lroundf(constrain(15.5f + tt * 40, 0.0f, 31.0f)), CRGB(0, 255, 120));
    for (int a = 0; a < GA; a++) gpx(a, GT - 1, CRGB(0, 20, 40));
  } else if (inItem && item == I_NEAR) {
    for (int a = 0; a < GA; a++) { gpx(a, GT - 1, CRGB(0, 160, 255)); gpx(a, GT - 2, CRGB(0, 60, 100)); }
  } else if (inItem && item == I_BRIGHT) {
    setText("NIMROD"); scrollStep(dt, 10); drawText(lroundf(scrollPos), 0, true);
  } else {
    drawUnitNumbers();
  }
  if (!inItem) panel("Settings", String("> ") + ITEMS[item], "Press: next", "Hold: choose");
  else switch (item) {
    case I_TURN:   panel("Turn " + String(turnSet + 1) + "/8", "Stand it up as a sign.", "Press until the numbers", "stand up. Hold: keep"); break;
    case I_ORDER:  panel(orderSet ? "Order: reversed" : "Order: normal", "Press until it reads", "1 2 3 4 from the left.", "Hold: keep"); break;
    case I_ZIGZAG: panel(zigzagSet ? "Zigzag: on" : "Zigzag: off", "Press if the numbers", "look broken.", "Hold: keep"); break;
    case I_TILT:   panel("Tilt " + String(tiltSet + 1) + "/8", "Hold it flat. Tip it:", "the dot should roll", "downhill. Hold: keep"); break;
    case I_NEAR:   panel(nearSet ? "Near end: left" : "Near end: right", "Hold it flat: the bar", "should be nearest you.", "Hold: keep"); break;
    case I_BRIGHT: panel("Brightness", BRIGHT_NAMES[brightIdx], "Press: next", "Hold: keep"); break;
    case I_WIRE:   panel("LED wire", LED_PIN_NAMES[wirePick], "Press: next", "Hold: keep + restart"); break;
  }
}

void enterMode(Mode m) {
  mode = m; clearSparks(); scrollPos = SW;
  if (m == GEMS) gemsStart();
  if (m == PATROL) patrolStart();
  if (m == BEAT) beatStart();
  if (m == SETTINGS) { settingsStart(); bbAll(CRGB(20, 20, 20)); }
}

void addLedsOn(uint8_t pin) {
  switch (pin) {
    case 5:  FastLED.addLeds<WS2812, 5, GRB>(leds, N); break;
    case 6:  FastLED.addLeds<WS2812, 6, GRB>(leds, N); break;
    case 7:  FastLED.addLeds<WS2812, 7, GRB>(leds, N); break;
    case 8:  FastLED.addLeds<WS2812, 8, GRB>(leds, N); break;
    case 38: FastLED.addLeds<WS2812, 38, GRB>(leds, N); break;
    case 39: FastLED.addLeds<WS2812, 39, GRB>(leds, N); break;
    default: FastLED.addLeds<WS2812, 2, GRB>(leds, N); break;
  }
}

void setup() {
  auto cfg = M5.config();
  M5.begin(cfg);
  M5.BtnA.setHoldThresh(HOLD_MS);
  prefs.begin("puzzleboard", false);
  turnSet = prefs.getUChar("turn", 0) % 8;
  orderSet = prefs.getUChar("order", 0) % 2;
  zigzagSet = prefs.getUChar("zigzag", 0) % 2;
  tiltSet = prefs.getUChar("tilt", 0) % 8;
  nearSet = prefs.getUChar("near", 0) % 2;
  brightIdx = prefs.getUChar("bright", 1) % 4;
  wireSet = prefs.getUChar("wire", 0) % sizeof(LED_PINS);
  addLedsOn(LED_PINS[wireSet]);
  FastLED.setMaxPowerInVoltsAndMilliamps(5, MAX_MILLIAMPS);
  FastLED.setBrightness(BRIGHT_LEVELS[brightIdx]);
  bbBegin();
  randomSeed(esp_random());
  enterMode(IDLE);
}

uint32_t lastMs = 0;
void loop() {
  M5.update();
  readTilt();
  bbPoll();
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
