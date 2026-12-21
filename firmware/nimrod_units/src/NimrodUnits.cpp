// NimrodUnits.cpp - see NimrodUnits.h.
#include "NimrodUnits.h"

namespace units {

static const int DEAD = 12;
static const float SPAN = 110.0f;
static const uint32_t LOOK_MS = 4000;

State now, before;
uint8_t turn = 0;
uint32_t bbSetups = 0;
static bool allowedHere = false;
static int restX = 128, restY = 128;
static uint8_t bbUp = 0;
static uint32_t lookedAt = 0;

bool read(uint8_t addr, uint8_t reg, uint8_t *out, size_t n) {
  auto &b = M5.Ex_I2C;
  if (b.start(addr, false, HZ) && b.write(reg) && b.stop()) {
    delayMicroseconds(200);
    if (b.start(addr, true, HZ) && b.read(out, n, true) && b.stop()) return true;
  }
  b.stop();
  return b.readRegister(addr, reg, out, n, HZ);
}

bool write(uint8_t addr, uint8_t reg, const uint8_t *d, size_t n) { return M5.Ex_I2C.writeRegister(addr, reg, d, n, HZ); }

bool raw(uint8_t addr, uint8_t *out) {
  auto &b = M5.Ex_I2C;
  bool ok = b.start(addr, true, HZ) && b.read(out, 1, true);
  b.stop();
  return ok;
}

static void bbSetup() {
  uint8_t mode = 0;
  write(BB, 0x19, &mode, 1);
  for (uint8_t i = 0; i < 9; i++) { uint8_t br = 120; write(BB, 0x10 + i, &br, 1); }
  read(BB, 0x00, &bbUp, 1);
  bbSetups++;
}

void look() {
  if (!allowedHere) return;
  lookedAt = millis();
  if (!now.joy && M5.Ex_I2C.scanID(JOY, HZ)) {
    uint8_t x = 128, y = 128;
    if (read(JOY, 0x10, &x, 1) && read(JOY, 0x11, &y, 1)) { now.joy = true; restX = x; restY = y; }
  }
  if (!now.kb && M5.Ex_I2C.scanID(KB, HZ)) {
    now.kb = true;
    uint8_t c;
    for (int i = 0; i < 8 && raw(KB, &c) && c; i++) {}   // keys pressed before it was found are not typed
  }
  if (!now.bb && M5.Ex_I2C.scanID(BB, HZ)) { now.bb = true; bbSetup(); }
}

void begin(bool allowed) {
  allowedHere = allowed;
  now = State();
  before = State();
  look();
}

static float norm(int d) {
  if (abs(d) <= DEAD) return 0.0f;
  float v = (abs(d) - DEAD) / SPAN;
  if (v > 1) v = 1;
  return d < 0 ? -v : v;
}

void poll() {
  before = now;
  now.key = 0;
  if (!allowedHere) return;
  if (now.joy) {
    uint8_t x, y, btn;
    if (read(JOY, 0x10, &x, 1) && read(JOY, 0x11, &y, 1) && read(JOY, 0x20, &btn, 1)) {
      int dx = (int)x - restX, dy = (int)y - restY;
      for (int k = 0; k < (turn & 3); k++) { int t = dx; dx = -dy; dy = t; }
      now.jx = norm(dx);
      now.jy = norm(dy);
      now.joyDown = btn == 0;
    } else { now.joy = false; now.jx = now.jy = 0; now.joyDown = false; }
  }
  if (now.kb) {
    uint8_t c = 0;
    if (raw(KB, &c)) {
      if (c == 0x0D) c = 0x0A;
      if (c == 0x08 || c == 0x09 || c == 0x0A || c == 0x1B || (c >= 0x20 && c <= 0x7E)) now.key = (char)c;
    } else now.kb = false;
  }
  if (now.bb) {
    uint8_t v;
    if (read(BB, 0x00, &v, 1)) now.bbDown = v ^ bbUp; else { now.bb = false; now.bbDown = 0; }
  }
  if (millis() - lookedAt > LOOK_MS && !(now.joy && now.kb && now.bb)) look();
}

bool bbColour(int i, uint8_t r, uint8_t g, uint8_t b) {
  if (!now.bb || i < 0 || i > 8) return false;
  uint8_t d[4] = {b, g, r, 0};
  return write(BB, 0x20 + 4 * i, d, 4);
}

}  // namespace units
