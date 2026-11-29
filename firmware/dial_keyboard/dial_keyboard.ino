// dial_keyboard.ino - THE M5STACK DIAL AS A USB KEYBOARD: turn, press, hold. Step 1 of the Dial (rows 2.347, 2.368).
//
// COMPILED AND UPLOADED 2026-11-29 (M5Stack board package 3.3.10, M5Dial 1.0.3, M5Unified 0.3.1, M5GFX 0.3.1): 47% of
// program space; Windows then listed the Dial as a "HID Keyboard Device" with its serial port kept. NOT YET CHECKED BY
// HAND: the turns, the press and the hold (nobody had turned it yet). From a terminal:
//   arduino-cli compile -b m5stack:esp32:m5stack_dial --board-options USBMode=default,CDCOnBoot=cdc firmware/dial_keyboard
//   arduino-cli upload  -p COMn -b m5stack:esp32:m5stack_dial --board-options USBMode=default,CDCOnBoot=cdc firmware/dial_keyboard
// Checked against M5Stack's own pages the same
// day (docs.m5stack.com/en/arduino/m5dial/encoder): `M5Dial.begin(cfg, true, false)` (encoder on, RFID off),
// `M5Dial.update()` first in loop, `M5Dial.Encoder.read()`, `M5Dial.BtnA`. BtnA is M5Unified's button, which also has
// isPressed and wasReleased. NOT stated by M5Stack: which way the count goes when turned clockwise (TURN below flips it).
//
// WHY A KEYBOARD FIRST, argued. The plan in web/client/dial_menu.js is the Dial on Wi-Fi: it sends next, previous and
// select, and shows screens the site draws (dial_screens.js). That needs a way for the Dial to sign in to a screen, which
// is not built. A USB keyboard needs nothing: it is the AtomS3R tilt mouse's pattern (Cici/devices/atoms3r_tiltmouse),
// already proven, and every Nimrod page already answers the arrow keys and Enter. AGAINST: it is one way only (the Dial's
// screen cannot show the site's screens yet) and it needs the cable. It is the step that works today, and the Wi-Fi
// version keeps the same three words.
//
// WHAT IT SENDS (the keys are the constants below; the Devices tab can bind a key to any verb):
//   turn clockwise, one click        -> Right arrow   (next)
//   turn anticlockwise, one click    -> Left arrow    (previous)
//   press                            -> Enter         (select)
//   press and hold                   -> Escape        (back)
// The round screen says, large, what the last turn or press sent, so it is never blank or unexplained.
//
// THE ONE TIMING HERE (Rule 1, argued): HOLD_MS, how long a press must last to be "back". 600 ms: long enough that an
// ordinary press is never read as a hold, short enough not to feel like waiting. It belongs in the screen's settings once
// the Dial talks to the site (step 2); on a keyboard there is nowhere to put the setting but here.
//
// ARDUINO IDE SETTINGS (as for the AtomS3R):
//   Board package: M5Stack, version 3.2.2 or later, from
//     https://static-cdn.m5stack.com/resource/arduino/package_m5stack_index.json  (File > Preferences > Additional Boards
//     Manager URLs; M5Stack's Board Manager page, 2026-11-29. The older oss-cn-shenzhen address may be stale.)
//   Library: "M5Dial" (Library Manager), with the libraries it asks for (M5Unified, M5GFX)
//   Board:  Tools > Board > M5Stack > M5Dial  - an ESP32-S3, which has native USB
//   Tools -> USB Mode:        USB-OTG (TinyUSB)    <- required for a keyboard
//   Tools -> USB CDC On Boot: Enabled              <- keeps a COM port for the next upload
// After every upload: unplug it and plug it in again (the AtomS3R's lesson: the keyboard stays halted until it does).
// Plug it straight into the computer, not through a hub (the AtomS3R lost its button reports through one).

#include <M5Dial.h>
#include "USB.h"
#include "USBHIDKeyboard.h"

USBHIDKeyboard Keyboard;

const uint8_t KEY_NEXT = KEY_RIGHT_ARROW;
const uint8_t KEY_PREV = KEY_LEFT_ARROW;
const uint8_t KEY_SELECT = KEY_RETURN;
const uint8_t KEY_BACK = KEY_ESC;
const uint32_t HOLD_MS = 600;
// The Dial's encoder: 16 clicks and 64 pulses a turn (M5Stack's M5Dial spec table), so 4 pulses per click.
const int32_t STEPS_PER_CLICK = 4;
// 1 or -1: if turning clockwise sends Previous, make this -1 (M5Stack does not say which way the count goes).
const int8_t TURN = 1;

int32_t lastPulses = 0;
int32_t owed = 0;
uint32_t pressedAt = 0;
bool holdSent = false;

void show(const char *word, uint16_t colour) {
  M5Dial.Display.fillScreen(TFT_BLACK);
  M5Dial.Display.setTextDatum(middle_center);
  M5Dial.Display.setTextColor(colour, TFT_BLACK);
  M5Dial.Display.setTextSize(2);
  M5Dial.Display.drawString(word, 120, 120);
  M5Dial.Display.setTextSize(1);
  M5Dial.Display.setTextColor(TFT_DARKGREY, TFT_BLACK);
  M5Dial.Display.drawString("Turn, press, or hold for back", 120, 200);
}

void send(uint8_t key, const char *word, uint16_t colour) {
  Keyboard.press(key);
  delay(8);
  Keyboard.release(key);
  show(word, colour);
}

void setup() {
  auto cfg = M5.config();
  M5Dial.begin(cfg, true, false);   // encoder on, the RFID reader off
  Keyboard.begin();
  USB.begin();
  lastPulses = M5Dial.Encoder.read();
  show("Ready", TFT_WHITE);
}

void loop() {
  M5Dial.update();

  // Count what moved since last time, not where the count is (dividing the count itself rounds toward zero, which would
  // swallow a turn back and forth across zero).
  int32_t now = M5Dial.Encoder.read();
  owed += TURN * (now - lastPulses);
  lastPulses = now;
  while (owed >= STEPS_PER_CLICK) { send(KEY_NEXT, "Next", TFT_GREEN); owed -= STEPS_PER_CLICK; }
  while (owed <= -STEPS_PER_CLICK) { send(KEY_PREV, "Previous", TFT_CYAN); owed += STEPS_PER_CLICK; }

  if (M5Dial.BtnA.wasPressed()) { pressedAt = millis(); holdSent = false; }
  if (M5Dial.BtnA.isPressed() && !holdSent && millis() - pressedAt >= HOLD_MS) {
    send(KEY_BACK, "Back", TFT_ORANGE);
    holdSent = true;                 // a hold is one Back, however long it lasts
  }
  if (M5Dial.BtnA.wasReleased() && !holdSent) send(KEY_SELECT, "Select", TFT_YELLOW);

  delay(5);
}
