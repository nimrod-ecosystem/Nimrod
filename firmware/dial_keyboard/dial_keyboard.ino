// dial_keyboard.ino - THE M5STACK DIAL AS A USB KEYBOARD: turn, press, hold. Step 1 of the Dial (rows 2.347, 2.368).
//
// COMPILED AND UPLOADED 2026-11-29 (M5Stack board package 3.3.10, M5Dial 1.0.3, M5Unified 0.3.1, M5GFX 0.3.1): 47% of
// program space; Windows then listed the Dial as a "HID Keyboard Device" with its serial port kept. NOT YET CHECKED BY
// HAND: the turns, the press and the hold (nobody had turned it yet). Mike tried it that day (below); the second version
// went on the same day. From a terminal:
//   arduino-cli compile -b m5stack:esp32:m5stack_dial --board-options USBMode=default,CDCOnBoot=cdc firmware/dial_keyboard
//   arduino-cli upload  -p COMn -b m5stack:esp32:m5stack_dial --board-options USBMode=default,CDCOnBoot=cdc,UploadMode=cdc firmware/dial_keyboard
// UploadMode=cdc once this firmware is on it (compile with it too): its serial port is then the keyboard's own (TinyUSB),
// and the plain upload fails with "No serial data received" (measured 2026-11-29). The first upload, over the factory
// firmware's port, worked without it.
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
// WHAT IT SENDS, the site's own keyboard defaults (web/client/input_keyboard.js DEFAULT_BINDINGS; the Devices tab can bind
// any key to any verb):
//   turn clockwise, one click            -> Down arrow   next, inside the chosen panel
//   turn anticlockwise, one click        -> Up arrow     previous, inside the chosen panel
//   turn while pressed in                -> Right / Left arrow: the next or previous panel
//   press                                -> Enter        select
//   press and hold, without turning      -> Escape       the menu
// The round screen says, large, what the last turn or press sent, so it is never blank or unexplained.
// FIRST VERSION SENT RIGHT/LEFT FOR A TURN (2026-11-29). Mike, the same day: "they just switch which module is active, they
// don't let you scroll through objects in the module." Right and Left are the site's change-panel keys; Down and Up are
// next and previous inside the panel. A turn is mostly for moving through things, so it is Down/Up now, and changing panel
// is the turn with the knob pressed in, the usual "press and turn" of a knob. ARGUED AGAINST: press-and-turn is a two-handed
// or a firm-fingered move for some people; for them, the site's menu (the hold) also changes panel.
//
// THE ONE TIMING HERE (Rule 1, argued): HOLD_MS, how long a press must last to be the menu. 600 ms: long enough that an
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

const uint8_t SEND_NEXT = KEY_DOWN_ARROW;
const uint8_t SEND_PREV = KEY_UP_ARROW;
const uint8_t SEND_PANEL_NEXT = KEY_RIGHT_ARROW;
const uint8_t SEND_PANEL_PREV = KEY_LEFT_ARROW;
const uint8_t SEND_SELECT = KEY_RETURN;
// (SEND_, not KEY_: the keyboard library already defines KEY_MENU, and a name of ours spelled like its own broke the build.)
const uint8_t SEND_MENU = KEY_ESC;
const uint32_t HOLD_MS = 600;
// The Dial's encoder: 16 clicks and 64 pulses a turn (M5Stack's M5Dial spec table), so 4 pulses per click.
const int32_t STEPS_PER_CLICK = 4;
// 1 or -1: if turning clockwise sends Previous, make this -1 (M5Stack does not say which way the count goes).
const int8_t TURN = 1;

int32_t lastPulses = 0;
int32_t owed = 0;
uint32_t pressedAt = 0;
bool holdSent = false;
bool turnedWhilePressed = false;     // a press that turned is a panel change, not a select and not the menu

void show(const char *word, uint16_t colour) {
  M5Dial.Display.fillScreen(TFT_BLACK);
  M5Dial.Display.setTextDatum(middle_center);
  M5Dial.Display.setTextColor(colour, TFT_BLACK);
  M5Dial.Display.setTextSize(2);
  M5Dial.Display.drawString(word, 120, 120);
  M5Dial.Display.setTextSize(1);
  M5Dial.Display.setTextColor(TFT_DARKGREY, TFT_BLACK);
  M5Dial.Display.drawString("Turn, press, hold for menu", 120, 196);
  M5Dial.Display.drawString("Press and turn: panel", 120, 212);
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
  if (M5Dial.BtnA.wasPressed()) { pressedAt = millis(); holdSent = false; turnedWhilePressed = false; }
  bool in = M5Dial.BtnA.isPressed();
  while (owed >= STEPS_PER_CLICK) {
    if (in) { send(SEND_PANEL_NEXT, "Next panel", TFT_MAGENTA); turnedWhilePressed = true; }
    else send(SEND_NEXT, "Next", TFT_GREEN);
    owed -= STEPS_PER_CLICK;
  }
  while (owed <= -STEPS_PER_CLICK) {
    if (in) { send(SEND_PANEL_PREV, "Previous panel", TFT_MAGENTA); turnedWhilePressed = true; }
    else send(SEND_PREV, "Previous", TFT_CYAN);
    owed += STEPS_PER_CLICK;
  }

  if (in && !holdSent && !turnedWhilePressed && millis() - pressedAt >= HOLD_MS) {
    send(SEND_MENU, "Menu", TFT_ORANGE);
    holdSent = true;                 // a hold is one Menu, however long it lasts
  }
  if (M5Dial.BtnA.wasReleased() && !holdSent && !turnedWhilePressed) send(SEND_SELECT, "Select", TFT_YELLOW);

  delay(5);
}
