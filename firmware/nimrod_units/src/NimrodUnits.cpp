// NimrodUnits.cpp - see NimrodUnits.h.
#include "NimrodUnits.h"
#include "ButtonRest.h"
#include "StickRest.h"

namespace units {

static const int DEAD = 12;
static const float SPAN = 110.0f;
static const uint32_t LOOK_MS = 4000;

State now, before;
uint8_t turn = 0;
uint32_t bbSetups = 0;
static bool allowedHere = false;
static StickRest stickRest;                  // the stick's middle, kept when it is lost and found (StickRest.h)
static bool stickHeld = false;               // its button at the last good read, kept through a missed one
static ButtonRest bbRest;                    // kept when the unit goes away: the level does not change
static uint32_t lookedAt = 0;
static bool stickOther = false;              // (2026-12-27) the joystick is another task's (stick())
static bool stickFound = false;              // ...and whether that task has found it
static uint32_t stickLookedAt = 0;
static SemaphoreHandle_t bus = nullptr;      // one transfer at a time on the port (made in begin())

// Held for as long as it lives; recursive, so look() can hold it around reads that take it too.
struct Hold {
  Hold() { if (bus) xSemaphoreTakeRecursive(bus, portMAX_DELAY); }
  ~Hold() { if (bus) xSemaphoreGiveRecursive(bus); }
};

bool read(uint8_t addr, uint8_t reg, uint8_t *out, size_t n) {
  Hold h;
  auto &b = M5.Ex_I2C;
  if (b.start(addr, false, HZ) && b.write(reg) && b.stop()) {
    delayMicroseconds(200);
    if (b.start(addr, true, HZ) && b.read(out, n, true) && b.stop()) return true;
  }
  b.stop();
  return b.readRegister(addr, reg, out, n, HZ);
}

bool write(uint8_t addr, uint8_t reg, const uint8_t *d, size_t n) { Hold h; return M5.Ex_I2C.writeRegister(addr, reg, d, n, HZ); }

bool raw(uint8_t addr, uint8_t *out) {
  Hold h;
  auto &b = M5.Ex_I2C;
  bool ok = b.start(addr, true, HZ) && b.read(out, 1, true);
  b.stop();
  return ok;
}

// False when it cannot yet be told which level is a press (ButtonRest.h): look() then finds it again on its next pass.
static bool bbSetup() {
  uint8_t v;
  if (read(BB, 0x00, &v, 1)) bbRest.learn(v);
  if (!bbRest.known) return false;
  uint8_t mode = 0;
  write(BB, 0x19, &mode, 1);
  for (uint8_t i = 0; i < 9; i++) { uint8_t br = 120; write(BB, 0x10 + i, &br, 1); }
  bbSetups++;
  return true;
}

// Found, with its middle taken or kept (StickRest.h: a push held as it is found again is not the middle).
static bool findStick() {
  Hold h;
  if (!M5.Ex_I2C.scanID(JOY, HZ)) return false;
  uint8_t x = 128, y = 128;
  if (!(read(JOY, 0x10, &x, 1) && read(JOY, 0x11, &y, 1))) return false;
  stickRest.found(x, y);
  return true;
}

static float norm(int d);

// One reading, after `turn`; false when it did not answer (unplugged).
static bool readStick(float &jx, float &jy, bool &down) {
  Hold h;
  uint8_t x, y, btn;
  if (!(read(JOY, 0x10, &x, 1) && read(JOY, 0x11, &y, 1) && read(JOY, 0x20, &btn, 1))) return false;
  int dx = (int)x - stickRest.x, dy = (int)y - stickRest.y;
  for (int k = 0; k < (turn & 3); k++) { int t = dx; dx = -dy; dy = t; }
  jx = norm(dx);
  jy = norm(dy);
  down = btn == 0;
  return true;
}

void stickElsewhere(bool on) { stickOther = on; }

Stick stick() {
  Stick s;
  if (!allowedHere || !stickOther) return s;
  if (!stickFound) {
    if (stickLookedAt && millis() - stickLookedAt < LOOK_MS) return s;
    stickLookedAt = millis();
    if (!findStick()) return s;
    stickFound = true;
  }
  if (readStick(s.jx, s.jy, s.down)) { s.here = true; stickHeld = s.down; stickRest.answered(); }
  else if (!stickRest.missed()) { s = Stick(); s.here = true; s.down = stickHeld; }   // a hiccup: no move, button as it was
  else { stickFound = false; stickLookedAt = millis(); stickHeld = false; s = Stick(); }
  return s;
}

void look() {
  if (!allowedHere) return;
  Hold h;   // the whole scan, the Byte Button's setup included (2026-12-27)
  lookedAt = millis();
  if (!stickOther && !now.joy && findStick()) now.joy = true;
  if (!now.kb && M5.Ex_I2C.scanID(KB, HZ)) {
    now.kb = true;
    uint8_t c;
    for (int i = 0; i < 8 && raw(KB, &c) && c; i++) {}   // keys pressed before it was found are not typed
  }
  if (!now.bb && M5.Ex_I2C.scanID(BB, HZ)) now.bb = bbSetup();
}

void begin(bool allowed) {
  if (!bus) bus = xSemaphoreCreateRecursiveMutex();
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
  if (now.joy && !stickOther) {
    if (readStick(now.jx, now.jy, now.joyDown)) stickRest.answered();
    else if (!stickRest.missed()) now.jx = now.jy = 0;   // a hiccup (StickRest.h): no move, joyDown as it was
    else { now.joy = false; now.jx = now.jy = 0; now.joyDown = false; }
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
    // A failed read lets go of every button, so one still held when the unit is found again is a new press, and its word
    // goes to the screen twice. Accepted: a word said twice is much better than a call for help that was lost.
    if (read(BB, 0x00, &v, 1)) now.bbDown = bbRest.down(v); else { now.bb = false; now.bbDown = 0; }
  }
  if (millis() - lookedAt > LOOK_MS && !((now.joy || stickOther) && now.kb && now.bb)) look();
}

bool bbColour(int i, uint8_t r, uint8_t g, uint8_t b) {
  if (!now.bb || i < 0 || i > 8) return false;
  uint8_t d[4] = {b, g, r, 0};
  return write(BB, 0x20 + 4 * i, d, 4);
}

}  // namespace units
