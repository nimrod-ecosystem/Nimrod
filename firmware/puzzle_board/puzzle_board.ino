// puzzle_board.ino - A GAME AND NOTIFICATION BOARD: a row of four M5Stack Puzzle units (8x8 LED squares) driven by an
// AtomS3R or a Dial, with whatever controls are plugged in: a Joystick 2, a CardKB2 keyboard, a Byte Button (8 buttons).
// 2026-12-20/21. Third version: the Dial and the units (Mike, 2026-12-21: "yes, add Dial support. Could I add the Kb2 to
// it?"). Mike's earlier words: "I plugged an AtomS3R into the bottom of a 1x4 row of Puzzle units. I'm thinking we can use
// tilt controls and the button." "If I hold it vertically, the side the AtomS3R and byte buttons are plugged into should
// be the bottom. If it's horizontal, that side is the left. For notifications it will be vertical. I want it to read like
// one long scrolling sign."
// NEXT, NOT HERE: the Dial as Nimrod's multi-controller (its knob as today's Dial, the keyboard, joystick and buttons sent
// to whichever screen it drives, the sign showing the site's statuses). That joins this with firmware/dial_wifi.
//
// TWO VIEWS OF THE SAME 32x8 LEDS:
//   THE SIGN (Idle): stood up with the host's side at the bottom, letters upright, scrolling right to left, and the clock
//     when the host has one (the Dial). Type on the keyboard and press Enter: the sign scrolls what you typed (kept).
//   THE GAMES: held flat with that side on the left, so the long way runs away from you and you are at the near end.
//
// THE CONTROLS. The host's button (the AtomS3R's screen, the Dial's knob pressed): hold it for the next mode; press it to
// act. The Dial's knob: in Idle and Settings it moves through the choices and a press chooses; in the games it steers.
//   Idle         the sign. A press: the colour wash (or, on the Dial, the mode the knob is on).
//   Gem Roll     roll a ball onto the gems: tilt (AtomS3R), the joystick, or the keys W A S D.
//   Star Patrol  move across (tilt, knob, joystick, A and D, the Byte Button's end pairs), fire (press, the joystick's
//                press, Space or Enter, the Byte Button's middle four). Three lives.
//   Beat Line    notes come down four lanes; hit each as it crosses the line: the lane by tilt, knob or joystick, then a
//                press; or the keys 1 2 3 4; or the Byte Button's pairs.
//   Settings     what this host has: the LED layout, tilt, the joystick's turn, which end is near you, brightness,
//                sound, the clock, the LED wire.
//
// THE HARDWARE, from M5Stack's pages and their unit libraries (MIT), read 2026-12-20/21:
//   * Puzzle unit: no chip; 64 WS2812E LEDs, data in on the YELLOW wire of Grove IN, on through Grove OUT. The order of
//     the 64 LEDs is not published, so it is three settings picked by eye (Turn, Order, Zigzag), tested with 1 2 3 4
//     drawn one per unit: they must stand up and read 1 2 3 4 left to right.
//   * The Dial: Port A G13 yellow, G15 white (the I2C units); Port B G2 yellow, G1 white (the Puzzles: yellow = G2). The
//     buzzer and the BM8563 clock are M5Unified's (M5.Speaker, M5.Rtc); the knob is the M5Dial library's encoder.
//   * The AtomS3R: ONE Grove plug (G2 yellow, G1 white) and a BMI270 tilt sensor. The units' I2C data is the yellow wire,
//     the same wire the Puzzles take their LED data on, so on the AtomS3R the LEDs are either on the Grove (and the units
//     are left alone) or moved to a bottom pin (G5-G8, G38, G39): the LED wire setting, which restarts the board.
//   * The units, all on one I2C port (a Grove hub joins them), at 100 kHz (the joystick's driver found 400 kHz timing out):
//       Joystick 2  0x63: 0x10 X and 0x11 Y one byte each (about 128 at rest), 0x20 its button (0 = pressed). Which way
//                   is up depends on how it sits: the "Joystick turn" setting. (As firmware/dual_buttons and joystick_mouse.)
//       CardKB2     0x5F: read one byte, no register: the ASCII of a key just pressed, 0 for none; Enter 0x0A or 0x0D,
//                   Backspace 0x08, Esc (Fn+1) 0x1B. It repeats a held key. Its arrows send nothing in this mode.
//       Byte Button 0x47: 0x00 the 8 switches one bit each (the level at start is taken as "up"); 0x10+n brightness of
//                   LED n; 0x19 LED mode (0 = set by us); 0x20+4n LED n colour, blue, green, red, 0.
//     A register is read as dual_buttons does: the register written, a STOP, then the read (some of these units do not
//     answer a repeated start), falling back to the repeated start. Plugged in later: looked for every few seconds.
//   * M5Stack advises about 10% brightness for long use (heat). Brightness is a setting (5, 10, 20, 30%), default 10%.
//
// NUMBERS FIXED HERE, ARGUED (Rule 1):
//   * MAX_MILLIAMPS 500, A SAFETY LIMIT, NOT A PREFERENCE. FastLED dims any frame that would draw more. 256 LEDs at full
//     white would draw several amps through a USB port and the host's thin traces; 500 mA is what any USB port gives.
//     Raising it is a deliberate code change with a power supply to match, never a menu item.
//   * UNITS 4 in one row (Mike's build). Game speeds and the Beat Line tempo are first guesses, to be tuned by playing.
//
// COMPILED (M5Stack board package 3.3.10, M5Unified 0.3.1, M5Dial 1.0.3, FastLED 3.10.3). From the public repo's root:
//   AtomS3R: arduino-cli compile -b m5stack:esp32:m5stack_atoms3r --board-options FlashSize=8M,PartitionScheme=default_8MB firmware/puzzle_board
//   Dial:    arduino-cli compile -b m5stack:esp32:m5stack_dial --board-options FlashSize=8M,PartitionScheme=default_8MB firmware/puzzle_board
// and `upload -p COMn` with the same board and options. If the port is gone: the AtomS3R's reset button held about 2 s
// (green light); a charge-only USB cable shows nothing at all on the computer.
#if defined(ARDUINO_M5STACK_DIAL)
#include <M5Dial.h>
#define HAS_KNOB 1
#else
#include <M5Unified.h>
#define HAS_KNOB 0
#endif
#include <FastLED.h>
#include <Preferences.h>

static const int UNITS = 4;
static const int SW = 8 * UNITS, SH = 8, N = SW * SH;   // the sign: SW wide, SH tall
static const int GA = 8, GT = SW;                        // the games: across, along (toward you)
static const int MAX_MILLIAMPS = 500;
static const uint8_t BRIGHT_LEVELS[] = {13, 26, 51, 77};   // 5, 10, 20, 30 % of 255
static const char *BRIGHT_NAMES[] = {"5%", "10%", "20%", "30%"};
static const uint8_t SOUND_LEVELS[] = {0, 70, 180};
static const char *SOUND_NAMES[] = {"Off", "Quiet", "Loud"};
#if HAS_KNOB
static const uint8_t LED_PINS[] = {2, 1};
static const char *LED_PIN_NAMES[] = {"Port B yellow (G2)", "Port B white (G1)"};
#else
static const uint8_t LED_PINS[] = {2, 5, 6, 7, 8, 38, 39};
static const char *LED_PIN_NAMES[] = {"Grove (G2)", "Bottom G5", "Bottom G6", "Bottom G7", "Bottom G8", "Bottom G38", "Bottom G39"};
#endif
static const int WIRE_COUNT = sizeof(LED_PINS);
static const uint32_t HOLD_MS = 700;
static const uint32_t SETTINGS_IDLE_MS = 30000;
static const uint32_t UNIT_HZ = 100000;
static const uint8_t JOY_ADDR = 0x63, KB_ADDR = 0x5F, BB_ADDR = 0x47;
static const int STEPS_PER_CLICK = 4;   // the Dial's knob: 64 pulses, 16 clicks a turn (as dial_wifi)
static const char *DEFAULT_MESSAGE = "NIMROD";

CRGB leds[N];
CRGB fb[SW][SH];   // always in sign coordinates
Preferences prefs;
uint8_t turnSet = 0, orderSet = 0, zigzagSet = 0, tiltSet = 0, joyTurn = 0, nearSet = 0, brightIdx = 1, soundIdx = 1,
        clock24 = 0, wireSet = 0;
String message = DEFAULT_MESSAGE;
bool hasImu = false, hasSpeaker = false, hasRtc = false, unitsAllowed = false;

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
  if (nearSet == 0) spx(t, 7 - a, c); else spx(GT - 1 - t, a, c);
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
  if (s == textNow && textCanvas.width()) return;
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

// ---------- sound (the Dial's buzzer) ----------
void beep(float hz, uint32_t ms) { if (hasSpeaker && soundIdx) M5.Speaker.tone(hz, ms); }

// ---------- tilt, in game directions: ta across (+ = right), tt along (+ = toward you) ----------
float ta = 0, tt = 0;
void readTilt() {
  if (!hasImu) return;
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

// ---------- the units on the I2C port ----------
bool unitRead(uint8_t addr, uint8_t reg, uint8_t *out, size_t n) {
  auto &b = M5.Ex_I2C;
  if (b.start(addr, false, UNIT_HZ) && b.write(reg) && b.stop()) {
    delayMicroseconds(200);
    if (b.start(addr, true, UNIT_HZ) && b.read(out, n, true) && b.stop()) return true;
  }
  b.stop();
  return b.readRegister(addr, reg, out, n, UNIT_HZ);
}
bool unitWrite(uint8_t addr, uint8_t reg, const uint8_t *d, size_t n) { return M5.Ex_I2C.writeRegister(addr, reg, d, n, UNIT_HZ); }
bool unitRaw(uint8_t addr, uint8_t *out) {   // one byte, no register (the CardKB2)
  auto &b = M5.Ex_I2C;
  bool ok = b.start(addr, true, UNIT_HZ) && b.read(out, 1, true);
  b.stop();
  return ok;
}

bool hasJoy = false, hasKb = false, hasBb = false;
int joyRestX = 128, joyRestY = 128;
float jx = 0, jy = 0;               // the stick, -1..1, after its turn: jx across (+ right), jy along (+ toward you)
bool joyDown = false, joyPrevDown = false;
int joyDir = 0, joyPrevDir = 0;     // 0 none, 1 away, 2 toward, 3 left, 4 right
uint8_t bbUp = 0, bbState = 0, bbPrev = 0;   // bit n set = button n is down
CRGB bbShown[9];
char keyNow = 0;                    // the key pressed this frame
uint32_t unitsLookedAt = 0;

void bbSetup() {
  uint8_t mode = 0; unitWrite(BB_ADDR, 0x19, &mode, 1);
  for (uint8_t i = 0; i < 9; i++) { uint8_t br = 120; unitWrite(BB_ADDR, 0x10 + i, &br, 1); bbShown[i] = CRGB(1, 2, 3); }
  unitRead(BB_ADDR, 0x00, &bbUp, 1);
}
void lookForUnits() {
  if (!unitsAllowed) return;
  unitsLookedAt = millis();
  if (!hasJoy && M5.Ex_I2C.scanID(JOY_ADDR, UNIT_HZ)) {
    uint8_t x = 128, y = 128;
    if (unitRead(JOY_ADDR, 0x10, &x, 1) && unitRead(JOY_ADDR, 0x11, &y, 1)) { hasJoy = true; joyRestX = x; joyRestY = y; }
  }
  if (!hasKb && M5.Ex_I2C.scanID(KB_ADDR, UNIT_HZ)) { hasKb = true; uint8_t c; for (int i = 0; i < 8 && unitRaw(KB_ADDR, &c) && c; i++) {} }
  if (!hasBb && M5.Ex_I2C.scanID(BB_ADDR, UNIT_HZ)) { hasBb = true; bbSetup(); }
}
void pollUnits() {
  keyNow = 0;
  joyPrevDown = joyDown; joyPrevDir = joyDir; bbPrev = bbState;
  if (!unitsAllowed) return;
  if (hasJoy) {
    uint8_t x, y, btn;
    if (unitRead(JOY_ADDR, 0x10, &x, 1) && unitRead(JOY_ADDR, 0x11, &y, 1) && unitRead(JOY_ADDR, 0x20, &btn, 1)) {
      int dx = (int)x - joyRestX, dy = (int)y - joyRestY;
      for (int k = 0; k < joyTurn; k++) { int t = dx; dx = -dy; dy = t; }
      auto norm = [](int d) { if (abs(d) <= 12) return 0.0f; float v = (abs(d) - 12) / 110.0f; if (v > 1) v = 1; return d < 0 ? -v : v; };
      jx = norm(dx); jy = norm(dy);
      joyDown = btn == 0;
      joyDir = 0;
      if (fabsf(jx) > 0.5f || fabsf(jy) > 0.5f) joyDir = fabsf(jx) >= fabsf(jy) ? (jx > 0 ? 4 : 3) : (jy > 0 ? 2 : 1);
    } else { hasJoy = false; jx = jy = 0; joyDown = false; joyDir = 0; }
  }
  if (hasKb) {
    uint8_t c = 0;
    if (unitRaw(KB_ADDR, &c)) { if (c == 0x0D) c = 0x0A; if (c == 0x08 || c == 0x0A || c == 0x1B || (c >= 0x20 && c <= 0x7E)) keyNow = (char)c; }
    else hasKb = false;
  }
  if (hasBb) {
    uint8_t v;
    if (unitRead(BB_ADDR, 0x00, &v, 1)) bbState = v ^ bbUp; else { hasBb = false; bbState = 0; }
  }
  if (millis() - unitsLookedAt > 4000 && !(hasJoy && hasKb && hasBb)) lookForUnits();
}
bool joyPressed() { return joyDown && !joyPrevDown; }
int joyPushed() { return joyDir != joyPrevDir ? joyDir : 0; }
bool bbDown(int i) { return bbState & (1 << i); }
bool bbPressed(int i) { return (bbState & (1 << i)) && !(bbPrev & (1 << i)); }
bool bbAnyPressed() { return bbState & ~bbPrev; }
void bbColour(int i, CRGB c) {
  if (!hasBb || bbShown[i] == c) return;
  bbShown[i] = c;
  uint8_t d[4] = {c.b, c.g, c.r, 0};
  unitWrite(BB_ADDR, 0x20 + 4 * i, d, 4);
}
void bbAll(CRGB c) { for (int i = 0; i < 8; i++) bbColour(i, c); }
bool keyIs(const char *set) { return keyNow && strchr(set, keyNow); }

// ---------- the knob (the Dial) ----------
int32_t knobLast = 0;
int knobNow = 0;   // clicks turned this frame, + = clockwise
void readKnob() {
#if HAS_KNOB
  int32_t c = (M5Dial.Encoder.read() - knobLast) / STEPS_PER_CLICK;
  knobNow = c;
  knobLast += c * STEPS_PER_CLICK;
#else
  knobNow = 0;
#endif
}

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

// ---------- the host's own screen (the AtomS3R's 128 square, the Dial's 240 round) ----------
String shown[5];
String unitsLine() {
  if (!unitsAllowed) return "Units: off (LED wire)";
  String s = "";
  if (hasJoy) s += " Joy";
  if (hasKb) s += " Keys";
  if (hasBb) s += " Btns";
  return s.length() ? "Units:" + s : "No units found";
}
void panel(const String &title, const String &a = "", const String &b = "", const String &c = "") {
  String u = unitsLine();
  if (title == shown[0] && a == shown[1] && b == shown[2] && c == shown[3] && u == shown[4]) return;
  shown[0] = title; shown[1] = a; shown[2] = b; shown[3] = c; shown[4] = u;
  auto &d = M5.Display;
  const bool big = d.width() >= 200;
  const int cx = d.width() / 2;
  d.fillScreen(TFT_BLACK);
  d.setTextDatum(big ? top_center : top_left);
  const int x = big ? cx : 4;
  d.setFont(big ? &fonts::FreeSansBold12pt7b : &fonts::FreeSansBold9pt7b);
  d.setTextColor(TFT_CYAN);
  d.drawString(title, x, big ? 40 : 4);
  if (big) d.setFont(&fonts::FreeSans9pt7b); else d.setFont(&fonts::Font2);
  d.setTextColor(TFT_WHITE);
  d.drawString(a, x, big ? 82 : 34);
  d.drawString(b, x, big ? 108 : 56);
  d.setTextColor(TFT_YELLOW);
  d.drawString(c, x, big ? 140 : 84);
  d.setFont(&fonts::Font2);
  d.setTextColor(TFT_DARKGREY);
  d.drawString(u, x, big ? 182 : 110);
}

// ---------- the clock (the Dial's BM8563) ----------
bool clockSet() {
  if (!hasRtc) return false;
  auto dt = M5.Rtc.getDateTime();
  return dt.date.year >= 2025;
}
String clockText() {
  auto t = M5.Rtc.getTime();
  int h = t.hours;
  if (!clock24) { h %= 12; if (!h) h = 12; }
  char b[8];
  snprintf(b, sizeof b, clock24 ? "%02d:%02d" : "%d:%02d", h, t.minutes);
  return String(b);
}

// ---------- modes ----------
enum Mode { IDLE, GEMS, PATROL, BEAT, SETTINGS, MODE_COUNT };
static const char *MODE_NAMES[] = {"Sign", "Gem Roll", "Star Patrol", "Beat Line", "Settings"};
Mode mode = IDLE;
void enterMode(Mode m);
static const CRGB MODE_COLOURS[] = {CRGB(60, 60, 60), CRGB(255, 150, 0), CRGB(0, 200, 255), CRGB(200, 0, 255), CRGB(80, 80, 80)};

// Idle: the sign, and the clock between passes when the host keeps time. The keyboard types a new message.
bool idleWash = false, idleClock = false, typing = false;
uint8_t hueTick = 0;
int idleChoice = 0;
uint32_t clockUntil = 0;
String typed;
void idleUpdate(float dt, bool pressed) {
  uint32_t now = millis();
  // the keyboard: type, Enter keeps it, Esc leaves it as it was, Backspace rubs out
  if (keyNow) {
    if (!typing && keyNow >= 0x20) { typing = true; typed = ""; }
    if (typing) {
      if (keyNow == 0x0A) { message = typed.length() ? typed : String(DEFAULT_MESSAGE); prefs.putString("message", message); typing = false; scrollPos = SW; beep(1500, 40); }
      else if (keyNow == 0x1B) typing = false;
      else if (keyNow == 0x08) { if (typed.length()) typed.remove(typed.length() - 1); }
      else if (typed.length() < 60) typed += keyNow;
    }
  }
  if (typing) {
    clearFb();
    String tail = typed.length() > 4 ? typed.substring(typed.length() - 4) : typed;
    setText(tail);
    drawText(0, 0, false, CRGB(255, 200, 80));
    if ((now / 400) % 2) for (int y = 0; y < SH; y++) spx(min(textW + 1, SW - 1), y, CRGB(80, 80, 80));
    panel("Typing", typed.length() > 16 ? "..." + typed.substring(typed.length() - 16) : typed, "Enter: show it", "Esc: leave it");
    return;
  }
  if (knobNow) { idleChoice = ((idleChoice + knobNow) % MODE_COUNT + MODE_COUNT) % MODE_COUNT; beep(2400, 5); }
  if (pressed) { if (idleChoice == 0) idleWash = !idleWash; else { enterMode((Mode)idleChoice); return; } }
  if (bbPressed(6)) idleWash = !idleWash;
  if (bbPressed(0) || bbPressed(1)) { enterMode(GEMS); return; }
  if (bbPressed(2) || bbPressed(3)) { enterMode(PATROL); return; }
  if (bbPressed(4) || bbPressed(5)) { enterMode(BEAT); return; }
  if (bbPressed(7)) { enterMode(SETTINGS); return; }
  for (int i = 0; i < 6; i++) bbColour(i, MODE_COLOURS[1 + i / 2] / 3);
  bbColour(6, CRGB(30, 30, 30)); bbColour(7, CRGB(20, 20, 20));
  hueTick++;
  clearFb();
  if (idleWash) {
    uint32_t t = now / 12;
    for (int x = 0; x < SW; x++) for (int y = 0; y < SH; y++) {
      uint8_t v = sin8(x * 9 + t) / 2 + sin8(y * 23 - t / 2) / 2;
      fb[x][y] = CHSV(v + t / 4, 230, 90 + v / 3);
    }
  } else if (idleClock) {
    String c = clockText();
    setText(c);
    drawText((SW - textW) / 2, 0, false, CRGB(255, 255, 255));
    if (now >= clockUntil) { idleClock = false; scrollPos = SW; }
  } else {
    setText(message);
    bool done = scrollStep(dt, 10);
    drawText(lroundf(scrollPos), hueTick, true);
    if (done && clockSet()) { idleClock = true; clockUntil = now + 5000; }
  }
  String hint = HAS_KNOB ? (idleChoice ? String("Press: start it") : String("Press: colour wash")) : String("Press: colour wash");
  panel(HAS_KNOB ? (String("> ") + MODE_NAMES[idleChoice]) : String("Sign"), HAS_KNOB ? "Turn: choose" : "Hold: next mode",
        hint, hasKb ? "Type: a new message" : (clockSet() ? clockText() : ""));
}

// Gem Roll
float ba, bt, bva, bvt;
int gemA, gemT, gems;
void newGem() { do { gemA = random(GA); gemT = random(GT); } while (abs(gemT - (int)bt) < 6); }
void gemsStart() { ba = GA / 2; bt = GT / 2; bva = bvt = 0; gems = 0; newGem(); clearSparks(); }
void gemsUpdate(float dt, bool pressed) {
  const float PULL = 60, MAXV = 28, BOUNCE = 0.55f;
  float pa = ta + jx * 0.6f, pt = tt + jy * 0.6f;
  if (keyIs("aA")) bva -= 6;
  if (keyIs("dD")) bva += 6;
  if (keyIs("wW")) bvt -= 10;
  if (keyIs("sS")) bvt += 10;
  bva += pa * PULL * dt + knobNow * 4; bvt += pt * PULL * dt;
  bva *= 0.985f; bvt *= 0.985f;
  if (pressed || bbAnyPressed() || joyPressed() || keyIs(" \n")) {
    float s = sqrtf(bva * bva + bvt * bvt);
    if (s < 1) bvt = random(2) ? 12 : -12; else { bva *= 2; bvt *= 2; }
    burst(ba, bt, 160, 6); beep(900, 30);
  }
  bva = constrain(bva, -MAXV, MAXV); bvt = constrain(bvt, -MAXV, MAXV);
  ba += bva * dt; bt += bvt * dt;
  if (ba < 0) { ba = 0; bva = -bva * BOUNCE; }
  if (ba > GA - 1) { ba = GA - 1; bva = -bva * BOUNCE; }
  if (bt < 0) { bt = 0; bvt = -bvt * BOUNCE; }
  if (bt > GT - 1) { bt = GT - 1; bvt = -bvt * BOUNCE; }
  if (lroundf(ba) == gemA && lroundf(bt) == gemT) { gems++; burst(gemA, gemT, 32, 14); newGem(); beep(1320, 50); }
  fadeFb(150);
  uint8_t tw = sin8(millis() / 3);
  gpx(gemA, gemT, CHSV(32 + tw / 16, 200, 120 + tw / 2));
  updateSparks(dt);
  gpx(lroundf(ba), lroundf(bt), CRGB(200, 230, 255));
  bbAll(CRGB(60, 40, 0));
  panel("Gem Roll", hasImu ? "Tilt to roll" : "Joystick or WASD", "Press: a push", "Gems: " + String(gems));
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
  bool fire = pressed || joyPressed() || keyIs(" \nwW") || bbPressed(2) || bbPressed(3) || bbPressed(4) || bbPressed(5);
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
  nudge += jx * 14 * dt + knobNow;
  if (keyIs("aA")) nudge -= 1;
  if (keyIs("dD")) nudge += 1;
  float tiltPart = hasImu ? (ta - taZero) * 14 : 0;
  shipA = constrain(3.5f + tiltPart + nudge, 0.0f, (float)(GA - 1));
  nudge = shipA - 3.5f - tiltPart;   // no wind-up past the edge
  int sa = lroundf(shipA);
  if (fire) for (auto &s : shots) if (!s.on) { s = {sa, (float)(GT - 3), true}; beep(1800, 20); break; }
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
      s.on = false; f.on = false; score++; burst(f.a, f.t, 0, 10); beep(600, 60);
    }
    if (!f.on) continue;
    bool hitShip = f.t > GT - 3 && f.a == sa;
    if (hitShip || f.t > GT) { f.on = false; lives--; burst(f.a, GT - 2, 96, 12); beep(180, 220); }
  }
  if (lives <= 0) { over = true; overAt = now; scrollPos = SW; }
  fadeFb(110);
  for (auto &s : shots) if (s.on) { gpx(s.a, lroundf(s.t), CRGB(255, 255, 160)); gpx(s.a, lroundf(s.t) + 1, CRGB(90, 90, 40)); }
  for (auto &f : foes) if (f.on) { int ft = lroundf(f.t); gpx(f.a, ft, CRGB(255, 0, 90)); gpx(f.a, ft - 1, CRGB(110, 0, 50)); }
  updateSparks(dt);
  gpx(sa, GT - 1, CRGB(0, 90, 120)); gpx(sa, GT - 2, CRGB(0, 220, 255));
  bbColour(0, CRGB(0, 60, 80)); bbColour(1, CRGB(0, 60, 80)); bbColour(6, CRGB(0, 60, 80)); bbColour(7, CRGB(0, 60, 80));
  for (int i = 2; i < 6; i++) bbColour(i, CRGB(90, 70, 0));
  panel("Star Patrol", HAS_KNOB ? "Turn: move" : (hasImu ? "Tilt: move" : "Joystick: move"), "Press: fire",
        "Score " + String(score) + "  Lives " + String(lives));
}

// Beat Line: four lanes, two LEDs wide; notes come down toward the line near you.
struct Note { float t; uint8_t lane; bool on; };
Note notes[16];
static const float BPM = 100, HIT_T = GT - 3;
static const CRGB LANE_COLOURS[] = {CRGB(255, 0, 60), CRGB(255, 160, 0), CRGB(0, 220, 80), CRGB(0, 120, 255)};
static const float LANE_HZ[] = {523, 659, 784, 1047};
uint32_t beatMs, nextBeat;
int lane, combo, beatScore;
uint32_t flashUntil, laneFlash[4];
CRGB flashColour;
float noteSpeed, laneNudge;
void beatStart() {
  for (auto &n : notes) n.on = false;
  beatMs = 60000 / BPM; nextBeat = millis() + beatMs;
  noteSpeed = HIT_T / (4.0f * beatMs / 1000.0f);   // a note takes four beats to reach the line
  taZero = ta; lane = 1; laneNudge = 0; combo = 0; beatScore = 0; flashUntil = 0; clearSparks();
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
    beep(LANE_HZ[l], 80);
  } else { combo = 0; flashUntil = now + 120; flashColour = CRGB(120, 0, 0); beep(150, 80); }
}
void beatUpdate(float dt, bool pressed) {
  uint32_t now = millis();
  // the chosen lane: tilt on the AtomS3R, else the knob or a push of the joystick
  if (hasImu && !HAS_KNOB && !hasJoy) lane = constrain((int)floorf(2 + (ta - taZero) * 8), 0, 3);   // 1/8 g a lane
  else {
    int p = joyPushed();
    if (p == 3) lane--;
    if (p == 4) lane++;
    lane += knobNow;
    lane = constrain(lane, 0, 3);
  }
  if (now >= nextBeat) {
    nextBeat += beatMs;
    beep(2000, 8);
    if (random(100) < 75) addNote(random(4));
    if (combo >= 8 && random(100) < 30) addNote(random(4));   // a run going: chords
  }
  for (auto &n : notes) {
    if (!n.on) continue;
    n.t += noteSpeed * dt;
    if (n.t > HIT_T + 1.8f) { n.on = false; combo = 0; flashUntil = now + 150; flashColour = CRGB(120, 0, 0); }
  }
  for (int i = 0; i < 8; i++) if (bbPressed(i)) hitLane(i / 2, now);
  if (keyIs("1aA")) hitLane(0, now);
  if (keyIs("2sS")) hitLane(1, now);
  if (keyIs("3dD")) hitLane(2, now);
  if (keyIs("4fF")) hitLane(3, now);
  if (pressed || joyPressed() || keyIs(" \n")) hitLane(lane, now);
  clearFb();
  uint32_t since = beatMs - (nextBeat > now ? nextBeat - now : 0);
  uint8_t pulse = since < 120 ? 60 - since / 2 : 0;
  for (int a = 0; a < GA; a++) gpx(a, 0, CRGB(pulse, 0, pulse));
  for (int a = 0; a < GA; a++) gpx(a, lroundf(HIT_T), now < flashUntil ? flashColour : CRGB(25, 25, 25));
  for (int l = 0; l < 4; l++) {
    bool lit = now < laneFlash[l] || l == lane;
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
  panel("Beat Line", HAS_KNOB ? "Turn: lane" : "Tilt: lane", hasKb ? "Press, or keys 1-4" : "Press on the line",
        "Score " + String(beatScore) + "  x" + String(combo));
}

// Settings. The AtomS3R: press = next, hold = choose; in an item press = next value (shown live), hold = keep.
// The Dial: turn = next or back, press = choose; in an item turn = change, press = keep. Only what this host has.
enum Item { I_TURN, I_ORDER, I_ZIGZAG, I_TILT, I_JOY, I_NEAR, I_BRIGHT, I_SOUND, I_CLOCK24, I_SETCLOCK, I_WIRE, I_BACK };
static const char *ITEM_NAMES[] = {"Turn", "Order", "Zigzag", "Tilt", "Joystick turn", "Near end", "Brightness", "Sound",
                                   "Clock style", "Set the clock", "LED wire", "Back"};
int items[12], itemCount = 0, item = 0;
bool inItem = false, clockField = false;
uint8_t wirePick;
int setH = 12, setM = 0;
uint32_t settingsTouched;
void settingsStart() {
  itemCount = 0;
  for (int i = I_TURN; i <= I_BACK; i++) {
    if (i == I_TILT && !hasImu) continue;
    if (i == I_JOY && !hasJoy) continue;
    if (i == I_SOUND && !hasSpeaker) continue;
    if ((i == I_CLOCK24 || i == I_SETCLOCK) && !hasRtc) continue;
    items[itemCount++] = i;
  }
  item = 0; inItem = false; settingsTouched = millis(); wirePick = wireSet;
}
void saveSettings() {
  prefs.putUChar("turn", turnSet); prefs.putUChar("order", orderSet); prefs.putUChar("zigzag", zigzagSet);
  prefs.putUChar("tilt", tiltSet); prefs.putUChar("joy", joyTurn); prefs.putUChar("near", nearSet);
  prefs.putUChar("bright", brightIdx); prefs.putUChar("sound", soundIdx); prefs.putUChar("clock24", clock24);
}
void changeItem(int it, int d) {   // d = +1 or -1
  auto step = [d](uint8_t v, int n) { return (uint8_t)(((int)v + d + n) % n); };
  switch (it) {
    case I_TURN: turnSet = step(turnSet, 8); break;
    case I_ORDER: orderSet ^= 1; break;
    case I_ZIGZAG: zigzagSet ^= 1; break;
    case I_TILT: tiltSet = step(tiltSet, 8); break;
    case I_JOY: joyTurn = step(joyTurn, 4); break;
    case I_NEAR: nearSet ^= 1; break;
    case I_BRIGHT: brightIdx = step(brightIdx, 4); FastLED.setBrightness(BRIGHT_LEVELS[brightIdx]); break;
    case I_SOUND: soundIdx = step(soundIdx, 3); M5.Speaker.setVolume(SOUND_LEVELS[soundIdx]); beep(1000, 60); break;
    case I_CLOCK24: clock24 ^= 1; break;
    case I_SETCLOCK: if (clockField) setM = (setM + d + 60) % 60; else setH = (setH + d + 24) % 24; break;
    case I_WIRE: wirePick = step(wirePick, WIRE_COUNT); break;
  }
}
void keepItem(int it) {
  if (it == I_WIRE) {
    if (wirePick != wireSet) {
      prefs.putUChar("wire", wirePick);
      panel("LED wire", LED_PIN_NAMES[wirePick], "Restarting...");
      delay(800);
      ESP.restart();
    }
  } else if (it == I_SETCLOCK) {
    if (!clockField) { clockField = true; return; }   // hours kept: on to the minutes
    auto dt = M5.Rtc.getDateTime();
    if (dt.date.year < 2025) { dt.date.year = 2026; dt.date.month = 1; dt.date.date = 1; }
    dt.time.hours = setH; dt.time.minutes = setM; dt.time.seconds = 0;
    M5.Rtc.setDateTime(dt);
  } else saveSettings();
  inItem = false;
}
void settingsUpdate(float dt, bool clicked, bool held) {
  uint32_t now = millis();
  if (clicked || held || knobNow) settingsTouched = now;
  if (now - settingsTouched > SETTINGS_IDLE_MS) { enterMode(IDLE); return; }   // never left open by itself
  int it = items[item];
  if (!inItem) {
    bool choose = HAS_KNOB ? (clicked || held) : held;
    if (HAS_KNOB) { if (knobNow) item = ((item + knobNow) % itemCount + itemCount) % itemCount; }
    else if (clicked) item = (item + 1) % itemCount;
    if (choose) {
      it = items[item];
      if (it == I_BACK) { enterMode(IDLE); return; }
      inItem = true; clockField = false;
      if (it == I_SETCLOCK) { if (clockSet()) { auto t = M5.Rtc.getTime(); setH = t.hours; setM = t.minutes; } }
    }
  } else {
    if (HAS_KNOB) { for (int k = 0; k < abs(knobNow); k++) changeItem(it, knobNow > 0 ? 1 : -1); if (clicked || held) keepItem(it); }
    else { if (clicked) changeItem(it, 1); if (held) keepItem(it); }
  }
  it = items[item];
  clearFb();
  if (inItem && it == I_TILT) {
    gpx(lroundf(constrain(3.5f + ta * 10, 0.0f, 7.0f)), lroundf(constrain(15.5f + tt * 40, 0.0f, 31.0f)), CRGB(0, 255, 120));
    for (int a = 0; a < GA; a++) gpx(a, GT - 1, CRGB(0, 20, 40));
  } else if (inItem && it == I_JOY) {
    gpx(lroundf(3.5f + jx * 3.5f), lroundf(15.5f + jy * 15.5f), CRGB(255, 200, 0));
    for (int a = 0; a < GA; a++) gpx(a, GT - 1, CRGB(0, 20, 40));
  } else if (inItem && it == I_NEAR) {
    for (int a = 0; a < GA; a++) { gpx(a, GT - 1, CRGB(0, 160, 255)); gpx(a, GT - 2, CRGB(0, 60, 100)); }
  } else if (inItem && (it == I_BRIGHT || it == I_SOUND || it == I_WIRE)) {
    setText(message); scrollStep(dt, 10); drawText(lroundf(scrollPos), 0, true);
  } else if (inItem && (it == I_CLOCK24 || it == I_SETCLOCK)) {
    char b[8];
    if (it == I_SETCLOCK) snprintf(b, sizeof b, "%02d:%02d", setH, setM); else strcpy(b, clock24 ? "13:00" : "1:00");
    setText(b); drawText((SW - textW) / 2, 0, false, CRGB::White);
  } else drawUnitNumbers();
  const String next = HAS_KNOB ? "Turn: change" : "Press: next";
  const String keep = HAS_KNOB ? "Press: keep" : "Hold: keep";
  if (!inItem) panel("Settings", String("> ") + ITEM_NAMES[it], HAS_KNOB ? "Turn: next" : "Press: next", HAS_KNOB ? "Press: choose" : "Hold: choose");
  else switch (it) {
    case I_TURN:   panel("Turn " + String(turnSet + 1) + "/8", "Stand it up as a sign:", "the numbers stand up", next + ", " + keep); break;
    case I_ORDER:  panel(orderSet ? "Order: reversed" : "Order: normal", "It should read", "1 2 3 4 from the left", next + ", " + keep); break;
    case I_ZIGZAG: panel(zigzagSet ? "Zigzag: on" : "Zigzag: off", "Change it if the", "numbers look broken", next + ", " + keep); break;
    case I_TILT:   panel("Tilt " + String(tiltSet + 1) + "/8", "Hold it flat, tip it:", "the dot rolls downhill", next + ", " + keep); break;
    case I_JOY:    panel("Joystick turn " + String(joyTurn + 1) + "/4", "Push the stick away:", "the dot goes away", next + ", " + keep); break;
    case I_NEAR:   panel(nearSet ? "Near end: left" : "Near end: right", "Hold it flat: the bar", "should be nearest you", next + ", " + keep); break;
    case I_BRIGHT: panel("Brightness", BRIGHT_NAMES[brightIdx], next, keep); break;
    case I_SOUND:  panel("Sound", SOUND_NAMES[soundIdx], next, keep); break;
    case I_CLOCK24: panel("Clock style", clock24 ? "24-hour" : "12-hour", next, keep); break;
    case I_SETCLOCK: panel("Set the clock", clockField ? "Minutes" : "Hours", next, clockField ? keep : (HAS_KNOB ? "Press: on to minutes" : "Hold: on to minutes")); break;
    case I_WIRE:   panel("LED wire", LED_PIN_NAMES[wirePick], next, keep + " + restart"); break;
  }
}

void enterMode(Mode m) {
  mode = m; clearSparks(); scrollPos = SW;
  if (m == GEMS) gemsStart();
  if (m == PATROL) patrolStart();
  if (m == BEAT) beatStart();
  if (m == SETTINGS) { settingsStart(); bbAll(CRGB(20, 20, 20)); }
  if (m == IDLE) { idleClock = false; typing = false; }
}

void addLedsOn(uint8_t pin) {
  switch (pin) {
#if HAS_KNOB
    case 1:  FastLED.addLeds<WS2812, 1, GRB>(leds, N); break;
#else
    case 5:  FastLED.addLeds<WS2812, 5, GRB>(leds, N); break;
    case 6:  FastLED.addLeds<WS2812, 6, GRB>(leds, N); break;
    case 7:  FastLED.addLeds<WS2812, 7, GRB>(leds, N); break;
    case 8:  FastLED.addLeds<WS2812, 8, GRB>(leds, N); break;
    case 38: FastLED.addLeds<WS2812, 38, GRB>(leds, N); break;
    case 39: FastLED.addLeds<WS2812, 39, GRB>(leds, N); break;
#endif
    default: FastLED.addLeds<WS2812, 2, GRB>(leds, N); break;
  }
}

void setup() {
  auto cfg = M5.config();
#if HAS_KNOB
  M5Dial.begin(cfg, true, false);
#else
  M5.begin(cfg);
#endif
  M5.BtnA.setHoldThresh(HOLD_MS);
  hasImu = M5.Imu.isEnabled();
  hasSpeaker = M5.Speaker.isEnabled();
  hasRtc = M5.Rtc.isEnabled();
  prefs.begin("puzzleboard", false);
  turnSet = prefs.getUChar("turn", 0) % 8;
  orderSet = prefs.getUChar("order", 0) % 2;
  zigzagSet = prefs.getUChar("zigzag", 0) % 2;
  tiltSet = prefs.getUChar("tilt", 0) % 8;
  joyTurn = prefs.getUChar("joy", 0) % 4;
  nearSet = prefs.getUChar("near", 0) % 2;
  brightIdx = prefs.getUChar("bright", 1) % 4;
  soundIdx = prefs.getUChar("sound", 1) % 3;
  clock24 = prefs.getUChar("clock24", 0) % 2;
  wireSet = prefs.getUChar("wire", 0) % WIRE_COUNT;
  message = prefs.getString("message", DEFAULT_MESSAGE);
  if (hasSpeaker) M5.Speaker.setVolume(SOUND_LEVELS[soundIdx]);
  // The units' port: on the Dial, Port A (the LEDs are on Port B); on the AtomS3R, the Grove plug only when the LEDs
  // are not on its yellow wire. Decided from M5Unified's pin table BEFORE touching the port, so the LED wire is never
  // driven as I2C, and before the LEDs take their pin.
  const int sda = M5.getPin(m5::pin_name_t::ex_i2c_sda), scl = M5.getPin(m5::pin_name_t::ex_i2c_scl);
  unitsAllowed = sda >= 0 && scl >= 0 && sda != LED_PINS[wireSet] && scl != LED_PINS[wireSet] && M5.Ex_I2C.begin();
  addLedsOn(LED_PINS[wireSet]);
  FastLED.setMaxPowerInVoltsAndMilliamps(5, MAX_MILLIAMPS);
  FastLED.setBrightness(BRIGHT_LEVELS[brightIdx]);
  lookForUnits();
#if HAS_KNOB
  knobLast = M5Dial.Encoder.read();
#endif
  randomSeed(esp_random());
  enterMode(IDLE);
}

uint32_t lastMs = 0;
void loop() {
#if HAS_KNOB
  M5Dial.update();
#else
  M5.update();
#endif
  readKnob();
  readTilt();
  pollUnits();
  uint32_t now = millis();
  float dt = lastMs ? (now - lastMs) / 1000.0f : 0.016f;
  if (dt > 0.05f) dt = 0.05f;
  lastMs = now;
  bool pressed = M5.BtnA.wasPressed(), clicked = M5.BtnA.wasClicked(), held = M5.BtnA.wasHold();
  if (mode == SETTINGS) settingsUpdate(dt, clicked, held);
  else {
    if (held) { enterMode((Mode)((mode + 1) % MODE_COUNT)); pressed = false; }
    // On the Dial a press in Idle starts what the knob is on: act on the click, so a hold is not also a start.
    if (HAS_KNOB && mode == IDLE) pressed = clicked;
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
