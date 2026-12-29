// TiltStick.h - A TILT, SAID THE WAY A JOYSTICK 2 SAYS A PUSH (2026-12-29). See tilt_stick.ino for what it is for.
// No Arduino in here, so test/test_tilt.cpp tries it on GitHub.
//
// WHAT THE JOYSTICK 2 ANSWERS, as the Dial reads it (nimrod_units): one byte across and one down, 128 at rest, and a byte
// for the button, 0 when pressed. The Dial takes the first reading as the middle, ignores 12 either side of it, and calls
// 110 past that a full push. So this answers exactly 128 when level (never a creep, whatever the Dial does) and starts at
// 13 past it when tilted, so there is one dead zone to feel, this one, and not two on top of each other.
//
// THE NUMBERS (Rule 1, argued; none tried in a hand yet):
//   LEVEL_DEG 4    how far from level still counts as level. FOR less: quicker to answer. FOR more: a hand is never still,
//                  and a cursor that creeps is worse than a slightly later start.
//   FULL_DEG 25    a full push. A wrist turns that far easily with the screen still readable. FOR less: smaller movements
//                  are enough. FOR more: finer aim. A middle.
//   REACH 122      12 + 110: what the Dial calls a full push, so nothing past it is wasted.
//   SMOOTH_MS 60   how slowly it follows the sensor: takes the shake out, and is under a tenth of a second behind.
#pragma once
#include <math.h>
#include <stdint.h>

namespace tilt {

const float LEVEL_DEG = 4.0f, FULL_DEG = 25.0f, SMOOTH_MS = 60.0f;
const int DIAL_DEAD = 12, REACH = 122, MIDDLE = 128;

// Degrees away from level, to the byte the Dial reads.
inline uint8_t toByte(float deg) {
  const float a = fabsf(deg);
  if (!(a > LEVEL_DEG)) return MIDDLE;   // written this way round so a reading that is not a number is level too
  float t = (a - LEVEL_DEG) / (FULL_DEG - LEVEL_DEG);
  if (t > 1) t = 1;
  int n = DIAL_DEAD + 1 + (int)lroundf(t * (REACH - DIAL_DEAD - 1));
  return (uint8_t)(MIDDLE + (deg < 0 ? -n : n));
}

struct Stick {
  float ax = 0, ay = 0, az = 1;        // which way is down, smoothed
  float zeroX = 0, zeroY = 0;          // what counts as level, in degrees
  bool any = false;

  static float angle(float a, float b, float c) { return atan2f(a, sqrtf(b * b + c * c)) * 57.29578f; }
  float degX() const { return angle(ax, ay, az) - zeroX; }
  float degY() const { return angle(ay, ax, az) - zeroY; }

  // One reading of the sensor, `ms` after the last one.
  void read(float x, float y, float z, uint32_t ms) {
    if (!any) { ax = x; ay = y; az = z; any = true; return; }
    float k = ms / (SMOOTH_MS + ms);
    ax += (x - ax) * k; ay += (y - ay) * k; az += (z - az) * k;
  }
  // However it is held now is level from here on.
  void setLevel() { zeroX += degX(); zeroY += degY(); }

  uint8_t x() const { return any ? toByte(degX()) : (uint8_t)MIDDLE; }
  uint8_t y() const { return any ? toByte(degY()) : (uint8_t)MIDDLE; }
};

// What a Joystick 2 would answer for one of its registers.
inline uint8_t answer(uint8_t reg, uint8_t x, uint8_t y, bool pressed) {
  return reg == 0x10 ? x : reg == 0x11 ? y : reg == 0x20 ? (pressed ? 0 : 1) : 0xFF;
}

}  // namespace tilt
