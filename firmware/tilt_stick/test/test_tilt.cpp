// test_tilt.cpp - the tilt as the Dial would read it. g++ -std=c++17 -Wall -Wextra -Werror test_tilt.cpp && ./a.out
#include "../TiltStick.h"
#include <cstdio>
#include <cstdlib>
using namespace tilt;

static int bad = 0;
static void check(bool ok, const char *what) { printf("%s  %s\n", ok ? "PASS" : "FAIL", what); if (!ok) bad++; }

// The Dial's own sum (nimrod_units norm(): DEAD 12, SPAN 110), with 128 taken as the middle.
static float dial(uint8_t b) {
  const int d = (int)b - 128;
  if (abs(d) <= 12) return 0;
  float v = (abs(d) - 12) / 110.0f;
  if (v > 1) v = 1;
  return d < 0 ? -v : v;
}
static Stick held(float x, float y, float z) { Stick s; s.read(x, y, z, 10); s.setLevel(); return s; }
static void lean(Stick &s, float x, float y, float z) { for (int k = 0; k < 200; k++) s.read(x, y, z, 10); }

int main() {
  const float R = 0.0174533f;
  check(toByte(0) == 128 && toByte(LEVEL_DEG) == 128 && toByte(-LEVEL_DEG) == 128, "level, and nearly level, is exactly the middle");
  check(toByte(NAN) == 128, "a reading that is not a number is the middle");
  check(dial(toByte(LEVEL_DEG + 0.1f)) > 0 && dial(toByte(-LEVEL_DEG - 0.1f)) < 0, "just past level already moves on the Dial, both ways");
  check(dial(toByte(FULL_DEG)) == 1 && dial(toByte(-FULL_DEG)) == -1 && toByte(90) == toByte(FULL_DEG), "a full tilt is a full push, and more is no more");
  bool rising = true, even = true;
  for (int d = 0; d < 90; d++) { if (toByte(d + 1) < toByte(d)) rising = false; if (toByte(d) - 128 != 128 - toByte(-d)) even = false; }
  check(rising, "more tilt is never less push");
  check(even, "left is as far as right");

  Stick n; check(n.x() == 128 && n.y() == 128, "before any reading, the middle");
  Stick a = held(0, 0, 1);
  check(a.x() == 128 && a.y() == 128, "flat as it starts is level");
  lean(a, sinf(30 * R), 0, cosf(30 * R));
  check(dial(a.x()) == 1 && a.y() == 128, "leaned across, it goes across only");
  lean(a, 0, -sinf(30 * R), cosf(30 * R));
  check(a.x() == 128 && dial(a.y()) == -1, "leaned the other way along, it goes up only");
  Stick b = held(0, sinf(40 * R), cosf(40 * R));
  check(b.x() == 128 && b.y() == 128, "held at 40 degrees as it starts, that is level");
  lean(b, 0, sinf(50 * R), cosf(50 * R));
  check(dial(b.y()) > 0.1f && dial(b.y()) < 0.5f, "and ten more is a small push");
  b.setLevel(); check(b.x() == 128 && b.y() == 128, "level set again where it is");
  Stick c = held(0, 0, 1);
  c.read(sinf(40 * R), 0, cosf(40 * R), 10);
  check(dial(c.x()) < 0.5f, "one jolt is not a full push");
  lean(c, sinf(40 * R), 0, cosf(40 * R));
  check(dial(c.x()) == 1, "a tilt that is held is");

  check(answer(0x10, 7, 9, false) == 7 && answer(0x11, 7, 9, false) == 9, "the Joystick 2's two registers");
  check(answer(0x20, 7, 9, true) == 0 && answer(0x20, 7, 9, false) == 1, "its button is 0 when pressed");
  if (bad) printf("%d FAILED\n", bad); else printf("ALL PASS\n");
  return bad ? 1 : 0;
}
