// test_tilt_bricks.cpp - plays TiltBricks.h on a computer: which way it goes, what a tap does, and that a game ends.
//   c++ -std=c++17 -O2 -Wall -Wextra -Werror -fsanitize=address,undefined test/test_tilt_bricks.cpp -o t && ./t
#include "../TiltBricks.h"
#include <cstdio>
#include <cstdlib>
using namespace tiltbricks;
static int failed = 0, ran = 0;
static void check(bool ok, const char *what) { ran++; if (!ok) { failed++; printf("FAIL %s\n", what); } }
static const float DT = 1 / 60.0f;
static void hold(Game &g, float right, float s) { for (float t = 0; t < s; t += DT) step(g, DT, right); }

int main() {
  Game g;
  begin(g, 0, 0, DOWNHILL);
  hold(g, 0.15f, 1); check(g.px > W / 2 + 20, "downhill: right side down takes the paddle right");
  check(g.state == RESTING && g.bx == g.px, "the ball rests on the paddle until a tap");
  hold(g, 0, 1); check(fabsf(g.px - W / 2) < 2, "held level again, the paddle is back in the middle");
  hold(g, -0.15f, 1); check(g.px < W / 2 - 20, "downhill: left side down takes it left");
  hold(g, 1, 1); check(g.px <= W - PADDLE_W / 2, "it stops at the wall");

  begin(g, 0, 0, BUBBLE);
  hold(g, 0.15f, 1); check(g.px < W / 2 - 20, "bubble: right side down takes it left, to the high side");

  begin(g, 0.5f, 0, DOWNHILL);
  hold(g, 0.5f, 1); check(fabsf(g.px - W / 2) < 2, "however it was held at the start is level");

  begin(g, 0, 0, DOWNHILL);
  step(g, DT, 0, 40); check(fabsf(g.px - W / 2 - 40) < 1, "a wheel moves it too");
  for (int i = 0; i < 20; i++) step(g, DT, 0, 40);
  step(g, DT, 0, -40); check(g.px < W - PADDLE_W / 2 - 30, "turned past the end, it comes back at the first turn back");

  begin(g, 0, 0, DOWNHILL);
  launch(g); check(g.state == FLYING && g.vy < 0, "a tap sends the ball up");
  const float vx = g.vx; launch(g); check(g.vx == vx, "a tap while it flies changes nothing");

  begin(g, 0, 2, DOWNHILL);   // nobody moves: three balls, then it is over, and nothing goes on after
  for (int i = 0; i < 60 * 600 && g.state != LOST && g.state != WON; i++) { launch(g); step(g, DT, 0.34f); }
  check(g.state == LOST && g.lives == 0, "with the paddle left at one end the game ends");

  for (int speed = 0; speed < 3; speed++) for (int seed = 1; seed <= 20; seed++) {   // a player who follows the ball, a bit off
    srand(seed);
    begin(g, 0, speed, DOWNHILL);
    float off = 0;
    int frames = 0;
    const int most = 60 * 60 * 15;
    bool inside = true, steady = true;
    for (; frames < most && g.state != WON && g.state != LOST; frames++) {
      launch(g);
      if (frames % 40 == 0) off = (rand() % 60) - 30;
      const float want = (g.bx + off - W / 2.0f) / (W / 2.0f - PADDLE_W / 2.0f) * REACH;
      step(g, (1 + rand() % 3) / 60.0f, held(want, -1, 1));
      inside = inside && g.bx >= R && g.bx <= W - R && g.by >= CEIL + R;
      if (g.state == FLYING) steady = steady && fabsf(sqrtf(g.vx * g.vx + g.vy * g.vy) - g.speed) < 1;
    }
    check(frames < most, "a played game comes to an end");
    check(inside, "the ball stays on the screen");
    check(steady, "the ball keeps its speed");
    int n = 0;
    for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) n += g.brick[r][c];
    check(n == g.left && g.score == (ROWS * COLS - n) * 10, "the score is the bricks gone");
  }
  printf("tilt bricks: %d checks, %d failed\n", ran, failed);
  return failed ? 1 : 0;
}
