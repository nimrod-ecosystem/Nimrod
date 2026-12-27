// NimrodSign.h - A ROW OF M5STACK PUZZLE UNITS AS ONE SIGN (2026-12-26). Moved here from firmware/puzzle_board, where it
// was written 2026-12-20/21, so the Dial on Wi-Fi (firmware/dial_wifi) draws the same sign with the same layout. Mike,
// 2026-12-20: "If I hold it vertically, the side the AtomS3R and byte buttons are plugged into should be the bottom ...
// For notifications it will be vertical. I want it to read like one long scrolling sign." And 2026-12-26: "I'd like the
// sign, you know, the puzzle pieces to work as a scrolling sign."
//
// THE SIGN is SW x SH LEDs, X 0..31 left to right, Y 0..7 top to bottom, drawn into `fb` and sent by showFb().
// THE HARDWARE (M5Stack's pages, read 2026-12-20): a Puzzle unit has no chip, only 64 WS2812E LEDs, data in on the
// YELLOW wire of Grove IN and on through Grove OUT. CORRECTED 2026-12-26: the order IS drawn, in the "LED arrangement
// order" picture on docs.m5stack.com/en/unit/Unit-Puzzle (the page has no words for it; another session read the
// picture): rows left to right, 0-7 then 8-15, no zigzag, IN at the top edge and OUT at the bottom. How the row of units
// is laid still decides which way is up, so the layout stays a setting: CABLE SIDE first (cableSide(), below), and Turn,
// Order and Zigzag for any other build, checked with drawUnitNumbers(): 1 2 3 4, one per unit, standing up, left to right.
// They are kept under the "puzzleboard" Preferences names, so a host flashed from one firmware to the other keeps them.
//
// THE DEFAULT LAYOUT, DEFAULT_TURN 1 (2026-12-26): units on their sides in one row, the cable going in at the LEFT. That
// is Mike's row (his photo of "11:12" with Turn at the old default, 0, matched Turn 1 and nothing else, by a model of
// ledIndex() and the font), and the picture above says it is how a row joined IN to OUT lies. A layout somebody saved
// still wins; only a host that never chose one changes.
//
// NUMBERS FIXED HERE, ARGUED (Rule 1):
//   * MAX_MILLIAMPS 500, A SAFETY LIMIT, NOT A PREFERENCE. FastLED dims any frame that would draw more. 256 LEDs at full
//     white would draw several amps through a USB port and the host's thin traces; 500 mA is what any USB port gives.
//     Raising it is a deliberate code change with a power supply to match, never a menu item.
//   * UNITS 4 in one row (Mike's build).
//   * Brightness 5, 10, 20 or 30% (a setting, default 10%): M5Stack advises about 10% for long use, for the heat.

#pragma once
#include <M5Unified.h>
#include <FastLED.h>
#include <Preferences.h>

namespace nsign {

static const int UNITS = 4;
static const int SW = 8 * UNITS, SH = 8, N = SW * SH;
static const int MAX_MILLIAMPS = 500;
static const uint8_t BRIGHT_LEVELS[] = {13, 26, 51, 77};   // 5, 10, 20, 30 % of 255
static const char *const BRIGHT_NAMES[] = {"5%", "10%", "20%", "30%"};
static const char *const DEFAULT_MESSAGE = "NIMROD";
#if defined(ARDUINO_M5STACK_DIAL)
static const uint8_t LED_PINS[] = {2, 1};
static const char *const LED_PIN_NAMES[] = {"Port B yellow (G2)", "Port B white (G1)"};
#else
static const uint8_t LED_PINS[] = {2, 5, 6, 7, 8, 38, 39};
static const char *const LED_PIN_NAMES[] = {"Grove (G2)", "Bottom G5", "Bottom G6", "Bottom G7", "Bottom G8", "Bottom G38",
                                            "Bottom G39"};
#endif
static const int WIRE_COUNT = sizeof(LED_PINS);

inline CRGB leds[N];
inline CRGB fb[SW][SH];   // always in sign coordinates
static const uint8_t DEFAULT_TURN = 1;
inline uint8_t turnSet = DEFAULT_TURN, orderSet = 0, zigzagSet = 0;

// CABLE SIDE: the two ways a row of units on their sides is laid, each as Turn and Order together. Left (Turn 1, Order 0)
// is matched to a photo of Mike's row; Right (Turn 3, Order 1) is worked out from M5Stack's picture, not yet seen lit.
// 0 left, 1 right, 2 neither (somebody set Turn, Order or Zigzag by hand).
static const char *const CABLE_NAMES[] = {"Cable at the left", "Cable at the right", "Other (set below)"};
inline int cableSide() {
  if (zigzagSet == 0 && turnSet == 1 && orderSet == 0) return 0;
  if (zigzagSet == 0 && turnSet == 3 && orderSet == 1) return 1;
  return 2;
}
inline void setCableSide(int side) {
  zigzagSet = 0;
  if (side == 1) { turnSet = 3; orderSet = 1; } else { turnSet = 1; orderSet = 0; }
}

// The three layout settings, from the shared names (a host that never chose them gets the default above).
inline void loadLayout(Preferences &p) {
  turnSet = p.getUChar("turn", DEFAULT_TURN) % 8;
  orderSet = p.getUChar("order", 0) % 2;
  zigzagSet = p.getUChar("zigzag", 0) % 2;
}
// Only what differs from what is kept (or, with nothing kept, from the default) is written. Both sketches save every
// setting on the way out of their menus, so writing all three each time pinned whatever was showing, the old default
// included, and a better default (DEFAULT_TURN, above) could then never reach that host. Caught 2026-12-26 by the
// "light tiles" session: a Dial that had only visited its sign settings kept Turn 0 for good.
inline void saveLayout(Preferences &p) {
  if (turnSet != p.getUChar("turn", DEFAULT_TURN) % 8) p.putUChar("turn", turnSet);
  if (orderSet != p.getUChar("order", 0) % 2) p.putUChar("order", orderSet);
  if (zigzagSet != p.getUChar("zigzag", 0) % 2) p.putUChar("zigzag", zigzagSet);
}

// ---------- sign (X, Y) to the LED's place on the chain ----------
inline int ledIndex(int X, int Y) {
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
inline void showFb() {
  for (int x = 0; x < SW; x++) for (int y = 0; y < SH; y++) leds[ledIndex(x, y)] = fb[x][y];
  FastLED.show();
}
inline void clearFb() { for (int x = 0; x < SW; x++) for (int y = 0; y < SH; y++) fb[x][y] = CRGB::Black; }
inline void fadeFb(uint8_t keep) { for (int x = 0; x < SW; x++) for (int y = 0; y < SH; y++) fb[x][y].nscale8(keep); }
inline void spx(int x, int y, CRGB c) { if (x >= 0 && x < SW && y >= 0 && y < SH) fb[x][y] = c; }

// ---------- text on the sign, drawn with M5GFX's 6x8 font into a small canvas ----------
inline M5Canvas textCanvas;
inline int textW = 0;
inline String textNow;
inline void setText(const String &s) {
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
inline void drawText(int left, uint8_t hue, bool rainbow, CRGB solid = CRGB::White) {
  for (int x = 0; x < SW; x++) {
    int sx = x - left;
    if (sx < 0 || sx >= textW) continue;
    for (int y = 0; y < SH; y++)
      if (textCanvas.readPixel(sx, y)) spx(x, y, rainbow ? CRGB(CHSV(hue + x * 6, 220, 255)) : solid);
  }
}
inline float scrollPos = SW;
// Moves the text left by `speed` LEDs a second; true when it has gone off the left (and starts again at the right).
inline bool scrollStep(float dt, float speed = 12) {
  scrollPos -= speed * dt;
  if (scrollPos < -textW) { scrollPos = SW; return true; }
  return false;
}
// The layout test: 1 2 3 4, one number in the middle of each unit, upright when the layout is right.
inline M5Canvas numCanvas;
inline void drawUnitNumbers() {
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

// The LEDs on `pin` (one of LED_PINS: FastLED wants the pin fixed when it is compiled), under the power cap.
inline void begin(uint8_t pin, uint8_t brightness) {
  switch (pin) {
#if defined(ARDUINO_M5STACK_DIAL)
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
  FastLED.setMaxPowerInVoltsAndMilliamps(5, MAX_MILLIAMPS);
  FastLED.setBrightness(brightness);
  // One dark frame now, so the RMT channel (and its interrupt) is made on the caller's core, not on whichever core first
  // draws (2026-12-26: a sign drawn from a task beside the Wi-Fi flashed random colours; see dial_wifi/sign_view.h).
  FastLED.clear(true);
}

}  // namespace nsign
