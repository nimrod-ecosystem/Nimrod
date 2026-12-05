// joystick_mouse.ino - THE I2C JOYSTICK 2 AS A MOUSE, on an ESP32-S3 host (the AtomS3R; row 2.414, note HQ 2).
//
// Mike, 2026-12-04: "I'd also like to use the joystick like a mouse to move the cursor and press the joystick in for left
// click." On an ESP32-S3 host (the AtomS3R, the Dial) this is a USB mouse, the AtomS3R tilt mouse's proven pattern
// (Cici/devices/atoms3r_tiltmouse), so every page answers it with no change on the site. (A Core2 has no USB of its own;
// there it would be Bluetooth, not built.)
//
// COMPILED, NOT YET RUN (2026-12-04; M5Stack board package 3.3.10, M5Unified 0.3.1). From the public repo's root:
//   arduino-cli compile -b m5stack:esp32:m5stack_atoms3r --board-options USBMode=default,CDCOnBoot=cdc firmware/joystick_mouse
//   arduino-cli upload  -p COMn -b m5stack:esp32:m5stack_atoms3r --board-options USBMode=default,CDCOnBoot=cdc firmware/joystick_mouse
// After an upload: unplug it and plug it in again, and not through a hub (the AtomS3R's lessons).
//
// THE UNIT (I2C, the Joystick 2 on the AtomS3R's Grove port): address 0x63 (M5Stack's docs). The registers are NOT
// published by M5Stack; two community drivers agree on these and are used here: 0x10 and 0x11 the X and Y as one byte each
// (about 128 at rest), 0x20 the button (0 = pressed). They disagree on the 16-bit registers, so those are not used. 100 kHz,
// because one of them found 400 kHz timed out. TO CHECK with the unit in hand: which way is up (FLIP_X, FLIP_Y below).
//
// THE NUMBERS HERE (Rule 1, argued; "Speed and dead zone are settings", chat's note HQ 2: they become settings once the
// device reads its settings from the site, as the Dial's will):
//   DEAD 10       out of 128: the stick at rest is never quite centred, and a cursor that creeps on its own is worse
//                 than a small dead middle.
//   SPEED 6       the most pixels a step at full tilt; steps every 10 ms, so a full push crosses a 1080-pixel screen in
//                 about 1.8 s. FOR faster: big screens. FOR slower: somebody whose hand is not steady. A middle.
//   CURVE 2       squared, so a little push is fine movement and a full push is fast.

#include <M5Unified.h>
#include <Wire.h>
#include "USB.h"
#include "USBHIDMouse.h"

USBHIDMouse Mouse;

const uint8_t ADDR = 0x63;
const uint8_t REG_X = 0x10, REG_Y = 0x11, REG_BTN = 0x20;
const int DEAD = 10;
const float SPEED = 6.0f;
const float CURVE = 2.0f;
const bool FLIP_X = false, FLIP_Y = false;
const uint32_t STEP_MS = 10;

int restX = 128, restY = 128;
bool down = false;
bool found = false;

// The register written, a STOP, then the read: M5Stack's own drivers' way. A repeated start (endTransmission(false)) is
// what left the Scroll unit answering its scan and never its reads (dual_buttons, 2026-12-04; fixed there, confirmed by
// Mike turning the wheel).
int readReg(uint8_t reg) {
  Wire.beginTransmission(ADDR);
  Wire.write(reg);
  if (Wire.endTransmission() != 0) return -1;
  delayMicroseconds(200);
  if (Wire.requestFrom((int)ADDR, 1) != 1) return -1;
  return Wire.read();
}

int axis(int raw, int rest, bool flip) {
  int d = raw - rest;
  if (abs(d) <= DEAD) return 0;
  float n = (float)(abs(d) - DEAD) / (float)(128 - DEAD);   // 0..1 past the dead zone
  if (n > 1) n = 1;
  int v = (int)(powf(n, CURVE) * SPEED + 0.5f);
  if (v == 0) v = 1;                                          // past the dead zone always moves
  return (d < 0 ? -v : v) * (flip ? -1 : 1);
}

void show(const char *l1, const char *l2 = "") {
  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setTextDatum(middle_center);
  M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
  M5.Display.setFont(&fonts::FreeSans9pt7b);
  M5.Display.drawString(l1, M5.Display.width() / 2, M5.Display.height() / 2 - 12);
  M5.Display.drawString(l2, M5.Display.width() / 2, M5.Display.height() / 2 + 12);
}

void setup() {
  auto cfg = M5.config();
  M5.begin(cfg);
  Mouse.begin();
  USB.begin();
  // The Grove port's pins, as M5Unified knows them for this board.
  Wire.begin(M5.Ex_I2C.getSDA(), M5.Ex_I2C.getSCL(), 100000);
  delay(200);
  int x = readReg(REG_X), y = readReg(REG_Y);
  found = x >= 0 && y >= 0;
  if (found) { restX = x; restY = y; show("Joystick mouse", "ready"); }
  else show("No joystick", "plug it into the port");
}

void loop() {
  static uint32_t last = 0;
  if (millis() - last < STEP_MS) return;
  last = millis();
  int x = readReg(REG_X), y = readReg(REG_Y), b = readReg(REG_BTN);
  if (x < 0 || y < 0 || b < 0) {
    if (found) { found = false; show("No joystick", "plug it into the port"); }
    if (down) { Mouse.release(MOUSE_LEFT); down = false; }
    // Plugged in again: look for it (hot-swap, row 2.415), and take its new rest as the middle.
    delay(500);
    int x2 = readReg(REG_X), y2 = readReg(REG_Y);
    if (x2 >= 0 && y2 >= 0) { found = true; restX = x2; restY = y2; show("Joystick mouse", "ready"); }
    return;
  }
  int dx = axis(x, restX, FLIP_X), dy = axis(y, restY, FLIP_Y);
  if (dx || dy) Mouse.move(dx, dy);
  bool pressed = (b == 0);
  // A press is sent with a tiny move each way: a stationary press may not emit a report (the tilt mouse's note).
  if (pressed && !down) { Mouse.press(MOUSE_LEFT); Mouse.move(1, 0); Mouse.move(-1, 0); down = true; }
  if (!pressed && down) { Mouse.release(MOUSE_LEFT); Mouse.move(1, 0); Mouse.move(-1, 0); down = false; }
}
