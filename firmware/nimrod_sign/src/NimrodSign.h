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
// THE SHAPE (2026-12-27; Mike wants the four tiles as a square too, two by two). ROW, the default and the only shape
// before, is 32 x 8 and keeps its settings above. SQUARE is 16 x 16, and says for each tile, in the cable's order (1 is the
// one the cable goes into first), which corner it sits in and how many quarter turns it is turned (tilePlace, tileTurn).
// The mirror (Turn's 5 to 8) and Zigzag are of the units, so they stay the same in both shapes. ONE MAPPING for both,
// canvasOf(), from each LED on the chain to its place on the sign: words, the layout test and the tile games all draw in
// sign coordinates (fb, SW x SH) and nothing else knows the layout. The tile games' own shape (nimrod_tilegames
// setShape) is this one: a host asks square() and sets the games to match, so there is one setting.
// Words on a square are the same 8 lights tall, in its middle rows, with 16 columns to scroll across.
// THE SQUARE'S DEFAULT is a guess, not seen lit: Mike's row folded in half, its short cables kept, so tiles 1 and 2 stay
// top left and top right as they lie in the row (Turn 1), and tiles 3 and 4 come back along the bottom, right to left
// (bottom right, bottom left, turned the other way, Turn 3). FOR it: the row he has, refolded with one loop of cable.
// AGAINST: four tiles upright in reading order is simpler to explain. Either way the settings show 1 2 / 3 4 by eye.
// Only the Dial asks for the square (loadLayout's squareOk); the Puzzle board's own games are written for the row.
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
#include "SignAnswer.h"

namespace nsign {

static const int UNITS = 4;
static const int N = 64 * UNITS;
static const int FB_W = 8 * UNITS, FB_H = 16;   // room for either shape
enum Shape : uint8_t { ROW, SQUARE, SHAPE_COUNT };
inline int SW = 8 * UNITS, SH = 8;              // the sign now: 32 x 8, or 16 x 16 (setShape)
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
inline CRGB fb[FB_W][FB_H];   // always in sign coordinates; SW x SH of it is shown
static const uint8_t DEFAULT_TURN = 1;
inline uint8_t turnSet = DEFAULT_TURN, orderSet = 0, zigzagSet = 0;
inline uint8_t shapeSet = ROW;
// The square's tiles, in the cable's order. Corners: 0 top left, 1 top right, 2 bottom left, 3 bottom right. Turns: the
// quarter turns of Turn 1 to 4, one for each tile. The defaults are the folded row (THE SQUARE'S DEFAULT, above).
static const uint8_t DEFAULT_PLACE[UNITS] = {0, 1, 3, 2}, DEFAULT_TILE_TURN[UNITS] = {1, 1, 3, 3};
inline uint8_t tilePlace[UNITS] = {0, 1, 3, 2}, tileTurn[UNITS] = {1, 1, 3, 3};
static const char *const CORNER_NAMES[] = {"Top left", "Top right", "Bottom left", "Bottom right"};
static const char *const SHAPE_NAMES[] = {"Row of 4", "Square, 2 by 2"};
// A tile being set in the settings: its dark lights glow faintly, on the chain itself (not through the layout), so the
// tile is found whatever the layout says. -1 for none.
inline volatile int markUnit = -1;
inline bool squareAsked = false;   // loadLayout was told this host draws squares: only then is the shape kept

inline int widthOf(uint8_t s) { return s == SQUARE ? 16 : 8 * UNITS; }
inline int heightOf(uint8_t s) { return s == SQUARE ? 16 : 8; }
inline bool square() { return shapeSet == SQUARE; }
inline void setShape(uint8_t s) {
  shapeSet = (UNITS == 4 && s % SHAPE_COUNT == SQUARE) ? SQUARE : ROW;
  SW = widthOf(shapeSet); SH = heightOf(shapeSet);
}
inline uint8_t packTiles(const uint8_t *v) { uint8_t p = 0; for (int k = 0; k < UNITS; k++) p |= (v[k] & 3) << (2 * k); return p; }
inline void unpackTiles(uint8_t p, uint8_t *v) { for (int k = 0; k < UNITS; k++) v[k] = (p >> (2 * k)) & 3; }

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

// The layout settings, from the shared names (a host that never chose them gets the defaults above). The shape is read
// only for a host that draws squares (squareOk); any other stays a row whatever is kept.
inline void loadLayout(Preferences &p, bool squareOk = false) {
  turnSet = p.getUChar("turn", DEFAULT_TURN) % 8;
  orderSet = p.getUChar("order", 0) % 2;
  zigzagSet = p.getUChar("zigzag", 0) % 2;
  squareAsked = squareOk;
  setShape(squareOk ? p.getUChar("shape", ROW) : ROW);
  unpackTiles(p.getUChar("tplace", packTiles(DEFAULT_PLACE)), tilePlace);
  unpackTiles(p.getUChar("tturn", packTiles(DEFAULT_TILE_TURN)), tileTurn);
}
// Only what differs from what is kept (or, with nothing kept, from the default) is written. Both sketches save every
// setting on the way out of their menus, so writing all three each time pinned whatever was showing, the old default
// included, and a better default (DEFAULT_TURN, above) could then never reach that host. Caught 2026-12-26 by the
// "light tiles" session: a Dial that had only visited its sign settings kept Turn 0 for good.
inline void saveLayout(Preferences &p) {
  if (turnSet != p.getUChar("turn", DEFAULT_TURN) % 8) p.putUChar("turn", turnSet);
  if (orderSet != p.getUChar("order", 0) % 2) p.putUChar("order", orderSet);
  if (zigzagSet != p.getUChar("zigzag", 0) % 2) p.putUChar("zigzag", zigzagSet);
  if (squareAsked && shapeSet != p.getUChar("shape", ROW) % SHAPE_COUNT) p.putUChar("shape", shapeSet);
  const uint8_t places = packTiles(tilePlace), turns = packTiles(tileTurn);
  if (places != p.getUChar("tplace", packTiles(DEFAULT_PLACE))) p.putUChar("tplace", places);
  if (turns != p.getUChar("tturn", packTiles(DEFAULT_TILE_TURN))) p.putUChar("tturn", turns);
}

// ---------- THE ONE MAPPING: each LED on the chain to its place on the sign ----------
// LED i is on unit i / 64 (the cable's order), at row cy and column cx as that unit's data runs (M5Stack's picture: rows
// from the IN edge, each left to right). Undone in turn: the zigzag, the unit's quarter turns, the mirror; then where the
// unit sits. Written 2026-12-27 as the exact inverse of the ledIndex() it replaces, so a row looks as it did (checked for
// all 32 Turn, Order and Zigzag settings against the old function, every LED). Going from the LED, a square with two
// tiles set to one corner shows that corner twice, and the empty corner is not shown, which is plain to see.
inline void canvasOf(int i, uint8_t shape, int &X, int &Y) {
  const int u = i / 64;
  const int cy = (i % 64) / 8, cx = (zigzagSet && (cy & 1)) ? 7 - i % 8 : i % 8;
  int a, b;   // the unit's own column and row, upright
  switch (shape == SQUARE ? tileTurn[u] & 3 : turnSet & 3) {
    case 0: a = cx; b = cy; break;
    case 1: a = cy; b = 7 - cx; break;
    case 2: a = 7 - cx; b = 7 - cy; break;
    default: a = 7 - cy; b = cx; break;
  }
  const int lx = (turnSet & 4) ? 7 - a : a;
  if (shape == SQUARE) { const int c = tilePlace[u] & 3; X = (c % 2) * 8 + lx; Y = (c / 2) * 8 + b; }
  else { X = (orderSet ? UNITS - 1 - u : u) * 8 + lx; Y = b; }
}
inline void showFb() {
  const uint8_t shape = shapeSet;   // one shape for the whole frame, whatever the settings do meanwhile
  const int mark = markUnit;
  for (int i = 0; i < N; i++) {
    int X, Y;
    canvasOf(i, shape, X, Y);
    CRGB c = fb[X][Y];
    if (i / 64 == mark && !(c.r | c.g | c.b)) c = CRGB(40, 40, 40);
    leds[i] = c;
  }
  FastLED.show();
}
inline void clearFb() { for (int x = 0; x < FB_W; x++) for (int y = 0; y < FB_H; y++) fb[x][y] = CRGB::Black; }
inline void fadeFb(uint8_t keep) { for (int x = 0; x < FB_W; x++) for (int y = 0; y < FB_H; y++) fb[x][y].nscale8(keep); }
inline void spx(int x, int y, CRGB c) { if (x >= 0 && x < SW && y >= 0 && y < SH && x < FB_W && y < FB_H) fb[x][y] = c; }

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
  textCanvas.createSprite(textW > 0 ? textW : 1, 8);   // the font's height, in either shape
  textCanvas.fillSprite(0);
  textCanvas.setFont(&fonts::Font0);
  textCanvas.setTextColor(0xFFFF);
  textCanvas.drawString(s, 0, 0);
}
// The row the words' top is on: 0 on a row, the middle eight rows (4 to 11) on a square.
inline int textTop() { return (SH - 8) / 2; }
inline void drawText(int left, uint8_t hue, bool rainbow, CRGB solid = CRGB::White) {
  const int top = textTop();
  for (int x = 0; x < SW; x++) {
    int sx = x - left;
    if (sx < 0 || sx >= textW) continue;
    for (int y = 0; y < 8; y++)
      if (textCanvas.readPixel(sx, y)) spx(x, y + top, rainbow ? CRGB(CHSV(hue + x * 6, 220, 255)) : solid);
  }
}
// Two short lines, one over the other, centred: on a square a clock is its hours over its minutes ("11:12" is 30 lights,
// a square 16). Its own canvas, so the words' canvas is not made again twice a frame.
inline M5Canvas twoCanvas;
inline String twoNow;
inline void drawTwoLines(const String &a, const String &b, CRGB c) {
  const String both = a + "\n" + b;
  if (both != twoNow || !twoCanvas.width()) {
    twoNow = both;
    twoCanvas.deleteSprite();
    twoCanvas.setColorDepth(8);
    twoCanvas.createSprite(16, 16);
    twoCanvas.fillSprite(0);
    twoCanvas.setFont(&fonts::Font0);
    twoCanvas.setTextColor(0xFFFF);
    twoCanvas.drawString(a, (16 - (int)a.length() * 6 + 1) / 2, 0);   // a letter is 5 lights and a space
    twoCanvas.drawString(b, (16 - (int)b.length() * 6 + 1) / 2, 8);
  }
  for (int x = 0; x < 16; x++) for (int y = 0; y < 16; y++) if (twoCanvas.readPixel(x, y)) spx(x, y, c);
}
inline float scrollPos = SW;
// Moves the text left by `speed` LEDs a second; true when it has gone off the left (and starts again at the right).
inline bool scrollStep(float dt, float speed = 12) {
  scrollPos -= speed * dt;
  if (scrollPos < -textW) { scrollPos = SW; return true; }
  return false;
}
// The layout test: 1 2 3 4, one number in the middle of each place, upright when the layout is right: left to right on a
// row, 1 2 over 3 4 on a square.
inline M5Canvas numCanvas;
inline uint8_t numShape = SHAPE_COUNT;   // the shape numCanvas was drawn for
inline int placeAt(uint8_t s, int x, int y) { return s == SQUARE ? (y / 8) * 2 + x / 8 : x / 8; }
inline void drawUnitNumbers() {
  const uint8_t s = shapeSet;
  const int w = widthOf(s), h = heightOf(s);
  if (numShape != s) {
    numShape = s;
    numCanvas.deleteSprite();
    numCanvas.setColorDepth(8);
    numCanvas.createSprite(w, h);
    numCanvas.fillSprite(0);
    numCanvas.setFont(&fonts::Font0);
    numCanvas.setTextColor(0xFFFF);
    for (int k = 0; k < UNITS; k++)
      numCanvas.drawString(String(k + 1), (s == SQUARE ? k % 2 : k) * 8 + 2, s == SQUARE ? (k / 2) * 8 : 0);
  }
  static const CRGB cols[] = {CRGB::Red, CRGB::Green, CRGB(0, 80, 255), CRGB::Yellow};
  for (int x = 0; x < w; x++) for (int y = 0; y < h; y++) if (numCanvas.readPixel(x, y)) spx(x, y, cols[placeAt(s, x, y) % 4]);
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
