// NimrodTileGames.h - GAMES ON A ROW OF PUZZLE UNITS HELD UPRIGHT (row 2.859, 2026-12-27). Mike: "you would hold it
// vertical and play ... It's just kind of like the bottom being the left now ... So you can use the joystick and then even
// just push the button on the joystick."
//
// THE SHAPE (Mike, 2026-12-27: "a 2x2 mode ... so the grid is wider instead of just so long"): TALL, four tiles in a row held
// upright, 8 across and 32 down; or SQUARE, two by two, 16 by 16. A setting of the whole set, not of a game: setShape()
// before start(). SQUARE is only drawn on a page so far: the sign's own layout (nimrod_sign) does not know it yet.
//
// THE PICTURE is width() x height() lights, `a` across (0 left) and `t` down (0 top). TALL ON THE SIGN: the sign (firmware/nimrod_sign)
// is 32 across by 8 down, X from the left: its left end is this picture's bottom, so light (a, t) is the sign's
// (X, Y) = (31 - t, a). signX() and signY() below are that, kept here so no host writes it again.
//
// NOTHING HERE KNOWS THE BOARD: no Arduino, no FastLED, no clock, no C library. A host calls start(), then step() with the
// time gone by and what is pressed, and reads at(). So the SAME file runs on the Dial, in test/test_tilegames.cpp on a
// computer, and in a web page (sim/), and a game tried on a screen is the game that goes on the tiles.
//
// FOUND BEFORE WRITING THIS: firmware/puzzle_board has Star Patrol, Gem Roll and Beat Line inside its sketch. Star Patrol
// is written again here with waves; the other two stay there. The site's own brick breaker (web/client/breakout.js) is made
// for a 100-wide field with a sweeping paddle; at 8 lights across nothing of its numbers fits, so it was not shared.
//
// THE GAMES. All of them: the stick moves, its button acts, the knob also moves across. Three lives, or three houses.
//   Star Patrol   a wave sways at the top and one after another swoops at you. Holding the button goes on firing.
//   Wall Breaker  bat a ball up at a wall. The button lets the ball go (it goes by itself after SERVE_S). The one game where a part
//                 click of the knob moves too, and turning it steers the ball (KNOB_SLOW); in the others a click is a light.
//   Sky Shield    rocks fall on three houses. Move the mark, press, and a burst opens there and stops what touches it.
//   Roof Run      run and jump, with no end. The roofs come by themselves, so one button is enough.
//   Beat Rain     eight lanes for eight buttons (Mike: "a 8-button rhythm game"): press each note as it crosses the line.
//                 puzzle_board's Beat Line has four lanes, by pairs of buttons, and random notes; here they are tunes.
//
// WITHOUT A STICK (Mike's own set, 2026-12-27: a Dial and a Byte Button): the knob goes across, and its press acts. THE EIGHT
// BUTTONS (2026-12-29, ButtonPad.h): 3 up, 4 down, 5 left, 6 right, 7 and 8 act; 1 and 2 are the host's, and do nothing in here.
// In Star Patrol a button is not held: one press fires until the next, so that a button held for seconds is free to mean
// something else to the host (HeldButton.h). Beat Rain is the one that uses all eight itself.
//
// SAFE LIGHT. A game never fills the picture, and show() also holds how fast the whole picture may get brighter (RISE).
// The host's own limits (nimrod_sign's MAX_MILLIAMPS and its brightness setting) apply after that.
//
// THE NUMBERS (Rule 1, argued). Speeds are in lights a second, and are FIRST GUESSES until somebody has played them on the
// tiles; each is named at its game. The shapes are the hardware.
//   RISE 60      how much the whole picture's average light (0 to 255) may grow in a second. A flash worth avoiding is a
//                change of a tenth of full light (25), there and back, more than three times a second: at 60 a second one
//                rise of 25 takes over 0.4 s.
//   MAX_DT 0.05  a step is never longer than this, so a pause in the host is a slow moment, not a jump through a wall.
//   OVER_S 1.0   after the end, a press starts again only after this, so the last shot does not skip the score.
#pragma once
#include <stdint.h>

namespace tilegames {

enum Shape : uint8_t { TALL, SQUARE, SHAPE_COUNT };
const int LIGHTS = 256;
const float MAX_DT = 0.05f, OVER_S = 1.0f, RISE = 60.0f;

struct Rgb { uint8_t r, g, b; };
struct Input {
  float x = 0, y = 0;   // the stick, -1..1: x + right, y + toward you
  bool down = false;    // the button is held
  uint8_t lanes = 0;    // eight buttons (a Byte Button), bit 0 the left one, set while held
  float turn = 0;       // the knob: clicks turned since the last step, + clockwise, with the part clicks (a Dial counts four in one)
  int knob = 0;         // whole lights to move by, as a keyboard's key gives: no speed in it
};
// A note to press: when, which of eight lanes, its sound, and for a long one when it may be let go (0: a short one).
struct Beat { uint32_t ms; uint8_t lane; uint16_t hz; uint32_t end = 0; };
struct Sound { uint16_t hz, ms; };   // hz 0: nothing

enum Game : uint8_t { STAR_PATROL, WALL_BREAKER, SKY_SHIELD, ROOF_RUN, BEAT_RAIN, GAME_COUNT };
const char *gameName(int game);
const char *gameHint(int game);      // one short line for the host's own screen

void setShape(int shape);             // then start(): a game under way does not fit the other shape
int width();                         // after start(): Roof Run turns a TALL row on its side, 32 across and 8 down
int height();
bool sideways();                     // that is so now
void start(int game, uint32_t seed);
void step(float dt, const Input &in);

// A level of the host's own for Beat Rain, in time order (the site's rhythm game folds any level to eight buttons), instead of
// the tunes here. Before start(). It is read where it is, so it has to stay there; count 0 goes back to the tunes.
void setChart(const Beat *beats, int count);
Rgb laneLight(int lane);             // the light for button `lane` itself (a Byte Button has one in each): only those that do something

Rgb at(int a, int t);                // the picture as it may be shown
int signX(int a, int t);             // light (a, t) on the 32 by 8 sign, for four tiles in a row (not SQUARE)
int signY(int a, int t);

int game();
int score();
int lives();                         // lives, or houses standing
int level();                         // the wave or wall, from 1
bool over();
Sound takeSound();                   // the newest sound since the last call
unsigned stateBytes();               // the memory all the games share

}  // namespace tilegames
