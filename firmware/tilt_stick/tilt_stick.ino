// tilt_stick.ino - AN AtomS3R THAT STANDS IN FOR A JOYSTICK 2 (row 2.858, 2026-12-29). Mike has a second set of everything
// for the Dial but the joystick: "The one I was thinking of with the tilt controls. Did you find out if I could hook that
// into the hub and use it mostly for its controls... I would put it basically instead of where the joystick is."
//
// HOW: it answers at the Joystick 2's own address with the Joystick 2's own registers. So the Dial needs no change, and
// neither does anything else here that reads one. Tilt moves; pressing its screen is the stick's button.
//
// NOT TRIED ON A BOARD (2026-12-29). To check with one in hand: that it answers the Dial at all (an ESP32-S3 answering
// instead of asking is the least used half of this library), which way is up (FLIP_X, FLIP_Y), and the feel.
//
// TO USE: plug its Grove port into the plain Grove hub on the Dial's Port A, where the joystick was. It is powered from
// there: M5Stack lists the Grove port as a 5 V supply for it. NOT TOGETHER WITH A JOYSTICK 2 on the same port, since both
// have the same address, and not with its own USB cable in at the same time, which nobody has checked.
// The 1-to-6 hub (PCA9548A) will not do: nothing here switches its channels.
//
// LEVEL is however it is held as it starts. To set it again: hold the screen in for LEVEL_HOLD_MS, then let go.
//   LEVEL_HOLD_MS 5000   FOR shorter: less waiting. FOR longer: the same press is the stick's button, and a drag is a long
//                        one. A drag over five seconds would set the level too; accepted, since it is held about level.
// WHICH WAY: M5Unified turns the sensor's axes to suit the board, and the tilt mouse (the private repo's) moved the
// pointer right for + across and down for + along. The same is used here; which edge faces the hand is not written down.
//
//   arduino-cli compile -b m5stack:esp32:m5stack_atoms3r firmware/tilt_stick
#include <M5Unified.h>
#include <Wire.h>
#include "TiltStick.h"

const uint8_t ADDR = 0x63;             // the Joystick 2's
const bool FLIP_X = false, FLIP_Y = false;
const uint32_t LEVEL_HOLD_MS = 5000;
const uint32_t STEP_MS = 10;           // the Dial asks about that often when the stick is a mouse
const uint32_t DRAW_MS = 50;           // twenty pictures a second look smooth, and leave the time to the answers

tilt::Stick stick;
volatile uint8_t outX = tilt::MIDDLE, outY = tilt::MIDDLE, reg = 0;
volatile bool pressed = false;
volatile uint32_t askedAt = 0;         // the last time anything read it
bool sensor = false, answering = false;

// The Dial writes which register, stops, and reads. Both run in the I2C task, not in an interrupt.
void onWrite(int n) { while (n-- > 0) reg = (uint8_t)Wire.read(); }
void onRead() { Wire.write(tilt::answer(reg, outX, outY, pressed)); askedAt = millis(); }

// A dot in a ring, where the stick would be, and one line on what is going on.
void draw(bool all) {
  static int wasX = -1, wasY = -1;
  static const char *was = nullptr;
  static bool wasIn = false;
  auto &d = M5.Display;
  const int w = d.width(), cx = w / 2, cy = 54, r = 40;
  const char *line = !answering ? "Can't start" : !sensor ? "No tilt sensor" : askedAt && millis() - askedAt < 2000 ? "Connected" : "Plug into hub";
  if (all) { d.fillScreen(TFT_BLACK); was = nullptr; wasX = -1; }
  const int x = cx + (outX - 128) * (r - 8) / tilt::REACH, y = cy + (outY - 128) * (r - 8) / tilt::REACH;
  if (x != wasX || y != wasY || pressed != wasIn) {
    if (wasX >= 0) d.fillCircle(wasX, wasY, 6, TFT_BLACK);
    d.drawCircle(cx, cy, r, TFT_DARKGREY);
    d.fillCircle(x, y, 6, pressed ? TFT_YELLOW : TFT_CYAN);
    wasX = x; wasY = y; wasIn = pressed;
  }
  if (line != was) {
    d.fillRect(0, 102, w, 26, TFT_BLACK);
    d.setTextDatum(middle_center); d.setTextColor(TFT_WHITE, TFT_BLACK); d.setFont(&fonts::FreeSans9pt7b);
    d.drawString(line, cx, 114);
    was = line;
  }
}

void setup() {
  auto cfg = M5.config();
  M5.begin(cfg);
  sensor = M5.Imu.isEnabled();
  // Level is how it is held now: the sensor's first half second, smoothed.
  uint32_t last = millis();
  for (const uint32_t start = last; sensor && millis() - start < 500; delay(STEP_MS)) {
    float x, y, z;
    if (M5.Imu.getAccel(&x, &y, &z)) { const uint32_t t = millis(); stick.read(x, y, z, t - last); last = t; }
  }
  stick.setLevel();
  // The Grove port, as M5Unified knows it for this board; let go of there first, since that asks and this answers.
  const int sda = M5.Ex_I2C.getSDA(), scl = M5.Ex_I2C.getSCL();
  M5.Ex_I2C.release();
  Wire.onReceive(onWrite);
  Wire.onRequest(onRead);
  answering = Wire.begin(ADDR, sda, scl, 100000);
  draw(true);
}

void loop() {
  static uint32_t last = millis(), drawnAt = 0;
  static bool levelHint = false;
  delay(STEP_MS);
  M5.update();
  const uint32_t now = millis();
  pressed = M5.BtnA.isPressed();
  float x, y, z;
  if (sensor && M5.Imu.getAccel(&x, &y, &z)) {
    stick.read(x, y, z, now - last);
    const uint8_t bx = stick.x(), by = stick.y();
    outX = FLIP_X ? 256 - bx : bx;
    outY = FLIP_Y ? 256 - by : by;
  }
  last = now;
  if (!levelHint && M5.BtnA.pressedFor(LEVEL_HOLD_MS)) {
    levelHint = true;
    M5.Display.fillScreen(TFT_BLACK);
    M5.Display.setTextDatum(middle_center); M5.Display.setTextColor(TFT_WHITE, TFT_BLACK); M5.Display.setFont(&fonts::FreeSans9pt7b);
    M5.Display.drawString("Let go:", 64, 50);
    M5.Display.drawString("this is level", 64, 74);
  }
  if (levelHint) {
    if (pressed) return;
    levelHint = false;
    stick.setLevel();
    draw(true);
  }
  if (now - drawnAt >= DRAW_MS) { drawnAt = now; draw(false); }
}
