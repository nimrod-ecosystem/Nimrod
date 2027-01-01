// TiltBricks.h - BRICK BREAKER FOR A SMALL SCREEN THAT IS TIPPED: the rules only. No Arduino, no screen, no clock, so the
// same file runs on the Core2 and in test/test_tilt_bricks.cpp on a computer. Mike, 2027-01-01: "I think that's tilt control
// too. That could be cool for Brick Breaker. Do tilt control and tap the screen when you need to launch the ball."
//
// FOUND BEFORE WRITING THIS: the site's brick breaker (web/client/breakout.js; its steepest bounce and its "a ball keeps some
// of its speed each way" are used here), the Core Ink's (a ball that steps, for e-ink) and the light tiles' Wall Breaker
// (8 lights across). None of them is made for a 320 x 240 screen in C++, so the numbers here are its own.
//
// WHICH WAY TO TIP. Two ways, a setting: DOWNHILL (the default), the paddle goes to the low side, as a marble on a tray
// would and as puzzle_board's Gem Roll does; and BUBBLE, it goes to the high side, as the bubble in a level does.
// HOW FAR SAYS WHERE, NOT HOW FAST: the same tip is the same place, so letting the hand come back brings the paddle back.
// (A York University study of tilt games, yorku.ca/mack/ec2017.html: position did better than speed and was preferred.)
// "Level" is however it was held at the tap that began the game: nobody has to hold it flat.
//
// THE NUMBERS (Rule 1, argued). Sizes in pixels, speeds in pixels a second; first guesses until somebody has played it.
//   REACH 0.34    the tip that takes the paddle from the middle to an end, as part of 1 g: about 20 degrees. FOR less: a
//                 small movement of the wrist is enough. FOR more: a hand that shakes moves it less.
//   SMOOTH 0.08   seconds the tip is evened out over: takes a shake out, and is not felt as lag.
//   PADDLE_W 76   about a quarter of the width, as the site's "wide".
//   SPEEDS        slow (the default) crosses from the paddle to the bricks in about a second and a half.
//   LIVES 3       as the other brick breakers here.
#pragma once
#include <math.h>
#include <stdint.h>

namespace tiltbricks {

const int W = 320, H = 240;
const int COLS = 8, ROWS = 4, BRICK_W = W / COLS, BRICK_H = 16, CEIL = 20, TOP = 34;   // above CEIL is the score
const int PADDLE_W = 76, PADDLE_H = 10, PADDLE_Y = H - 20, R = 6;
const int LIVES = 3;
const float REACH = 0.34f, SMOOTH = 0.08f;
const float SPEEDS[] = { 105, 150, 210 };
const float MAX_BOUNCE = 1.0472f;            // 60 degrees from straight up
const float MIN_X = 0.12f, MIN_Y = 0.35f;    // of its speed, each way: it can't go back and forth in a line for good
const float MAX_DT = 0.05f;                  // a pause in the host is a slow moment, not a jump
const float STEP_PX = 3.0f;                  // the ball moves in pieces no longer than this, so it can't pass through a thing

enum Way : uint8_t { DOWNHILL = 0, BUBBLE = 1 };
enum State : uint8_t { RESTING, FLYING, WON, LOST };

struct Game {
  bool brick[ROWS][COLS];
  float level = 0, tip = 0, nudged = 0;   // the tip called level; the evened tip; what a wheel has added, in pixels
  float px = W / 2.0f;                    // the paddle's middle
  float bx = 0, by = 0, vx = 0, vy = 0;
  float speed = SPEEDS[0];
  int lives = LIVES, score = 0, left = 0;
  State state = RESTING;
  Way way = DOWNHILL;
};

inline float held(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }

inline void rest(Game &g) {
  g.state = RESTING;
  g.bx = g.px;
  g.by = PADDLE_Y - R;
  g.vx = g.vy = 0;
}

// `right`: how far the right side is tipped DOWN, as part of 1 g (-1..1). How it is held now is level from here on.
inline void begin(Game &g, float right, int speedStep, Way way) {
  g = Game();
  for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) g.brick[r][c] = true;
  g.left = ROWS * COLS;
  g.level = g.tip = right;
  g.speed = SPEEDS[speedStep < 0 ? 0 : speedStep > 2 ? 2 : speedStep];
  g.way = way;
  rest(g);
}

// The ball goes up, a little toward the side the paddle is on, so that each launch is not the same.
inline void launch(Game &g) {
  if (g.state != RESTING) return;
  const float lean = held((g.px - W / 2.0f) / (W / 2.0f), -1, 1) * 0.5f + (g.px < W / 2.0f ? -0.2f : 0.2f);
  g.vx = g.speed * sinf(lean);
  g.vy = -g.speed * cosf(lean);
  g.state = FLYING;
}

inline void lively(Game &g) {
  const float sx = g.vx < 0 ? -1 : 1, sy = g.vy < 0 ? -1 : 1;
  float x = fabsf(g.vx), y = fabsf(g.vy);
  if (x < MIN_X * g.speed) { x = MIN_X * g.speed; y = sqrtf(g.speed * g.speed - x * x); }
  if (y < MIN_Y * g.speed) { y = MIN_Y * g.speed; x = sqrtf(g.speed * g.speed - y * y); }
  g.vx = sx * x;
  g.vy = sy * y;
}

inline bool hitBrick(Game &g, float x, float y) {
  const int c = (int)floorf(x / BRICK_W), r = (int)floorf((y - TOP) / BRICK_H);
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS || !g.brick[r][c]) return false;
  g.brick[r][c] = false;
  g.score += 10;
  if (--g.left == 0) g.state = WON;
  return true;
}

// One moment of the game: the time gone by, the tip now, and a wheel's movement in pixels (+ right; 0 with no wheel).
inline void step(Game &g, float dt, float right, float wheel = 0) {
  if (g.state == WON || g.state == LOST) return;
  dt = held(dt, 0, MAX_DT);
  g.tip += (right - g.tip) * (dt / (SMOOTH + dt));
  const float lo = PADDLE_W / 2.0f, hi = W - PADDLE_W / 2.0f;
  const float by = (g.tip - g.level) * (g.way == BUBBLE ? -1 : 1) / REACH * (W / 2.0f - lo);
  g.nudged += wheel;
  g.px = held(W / 2.0f + by + g.nudged, lo, hi);
  if (wheel != 0) g.nudged = g.px - W / 2.0f - by;   // a wheel turned past the end does not have to be turned back
  if (g.state == RESTING) { g.bx = g.px; return; }

  const int n = 1 + (int)(g.speed * dt / STEP_PX);
  const float d = dt / n;
  for (int i = 0; i < n && g.state == FLYING; i++) {
    g.bx += g.vx * d;
    if (g.bx < R) { g.bx = R; g.vx = fabsf(g.vx); }
    if (g.bx > W - R) { g.bx = W - R; g.vx = -fabsf(g.vx); }
    if (hitBrick(g, g.bx + (g.vx < 0 ? -R : R), g.by)) { g.bx -= g.vx * d; g.vx = -g.vx; }
    if (g.state != FLYING) break;
    g.by += g.vy * d;
    if (g.by < CEIL + R) { g.by = CEIL + R; g.vy = fabsf(g.vy); }
    if (hitBrick(g, g.bx, g.by + (g.vy < 0 ? -R : R))) { g.by -= g.vy * d; g.vy = -g.vy; }
    if (g.state != FLYING) break;
    if (g.vy > 0 && g.by + R >= PADDLE_Y && g.by < PADDLE_Y + PADDLE_H && fabsf(g.bx - g.px) <= PADDLE_W / 2.0f + R) {
      const float a = held((g.bx - g.px) / (PADDLE_W / 2.0f), -1, 1) * MAX_BOUNCE;   // where on the paddle aims it
      g.by = PADDLE_Y - R;
      g.vx = g.speed * sinf(a);
      g.vy = -g.speed * cosf(a);
      lively(g);
    }
    if (g.by - R > H) {
      if (--g.lives <= 0) g.state = LOST;
      else rest(g);
    }
  }
}

}  // namespace tiltbricks
