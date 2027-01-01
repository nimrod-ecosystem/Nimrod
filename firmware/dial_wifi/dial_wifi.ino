// dial_wifi.ino - THE M5STACK DIAL ON WI-FI: turn, press and hold, sent to a person's screens (rows 2.420, 2.422;
// chat's note HR 1). Step 2 of the Dial. Step 1 (firmware/dial_keyboard) is a USB keyboard and stays as it is.
//
// RUNS ON THE DIAL (flashed 2026-12-21; it answers the "Add a device" page over USB; M5Stack board package 3.3.10,
// M5Dial 1.0.3). First compiled 2026-12-04. The
// default 4 MB layout is too small for HTTPS, and the Dial's StampS3 has 8 MB (from memory of M5Stack's spec), so the
// 8 MB layout. From the public repo's root:
//   arduino-cli compile -b m5stack:esp32:m5stack_dial --board-options FlashSize=8M,PartitionScheme=default_8MB --library firmware/nimrod_device --library firmware/nimrod_units --library firmware/nimrod_sign --library firmware/nimrod_tilegames firmware/dial_wifi
//   arduino-cli upload  -p COMn -b m5stack:esp32:m5stack_dial --board-options FlashSize=8M,PartitionScheme=default_8MB firmware/dial_wifi
// (Over the keyboard firmware's own port the first upload may need UploadMode=cdc, as dial_keyboard's notes say.)
//
// WHAT IT DOES, in the order somebody meets it (the shared steps are NimrodDevice's, firmware/nimrod_device):
//   1. NO WI-FI YET: its own network, "Nimrod Dial setup"; join it on a phone and type the home Wi-Fi's name and password.
//      Or, plugged into a computer, the site's "Add a device" page (Chrome or Edge) sets the Wi-Fi and pairs it at once.
//   2. NO KEY YET: a six-character code on its screen, typed by a signed-in person at nimrodecosystem.com/pair.
//   3. WHOSE SCREENS: turn to a person, press. With one person, that one.
//   4. READY: a turn sends next or prev, a press select, a hold back (drive.py DEVICE_WORDS). The person's screens' Dial
//      brain (web/client/dial_host.js) does the rest: Scenes, the module rings, Back and Home. The round screen says
//      what was sent and whether a screen heard it.
//   Hold the knob in for FORGET_MS: it forgets the key and whose screens (pairs again). Hold it in while it starts up:
//   it forgets the Wi-Fi too. Hold it SIGN_HOLD_MS and let go: the Dial's main menu (the games, the sign and the joystick,
//   below). The same hold in any menu goes up one level (firmware/nimrod_units/src/MenuHold.h).
//
//   5. THE MULTI-CONTROLLER (2026-12-21; Mike: "the dial can keep it's original functions and act as a multicontroller.
//      Switch whatever it's connected to in Nimrod and you have a keyboard, joystick, and byte button." and "I'd prefer the
//      joystick to work like a mouse."). Whatever is plugged into Port A (a Grove hub joins them), read with
//      firmware/nimrod_units, is sent to the same screens as the knob (the site's device words, drive.py DEVICE_WORDS):
//        CardKB2      "keyboard": each key typed, as "k" and its ASCII in hex, or enter, backspace, escape, tab. On the
//                     screen it types into what is selected, or acts as that screen's own keyboard (arrows aside).
//        Joystick 2   "joystick": a mouse. Its push as "move_X_Y", X and Y from -4 to 4 (how far, each way), sent when it
//                     changes and again every JOY_AGAIN_MS while held; the screen glides the cursor at that speed. Its
//                     press is "press" and "release": a click where the cursor is, or a drag.
//        Byte Button  "bytebutton": b1 to b8. On the screen: whatever the Devices page binds; unbound, 1 to 4 are Yes, No,
//                     Other and Problem, as the Nimrod buttons.
//      Unplugged and plugged in again: found within a few seconds. The face only speaks up when a press did not arrive.
//
//   6. THE SIGN (2026-12-26; Mike: "I'd like the sign, you know, the puzzle pieces to work as a scrolling sign"). A row
//      of four Puzzle units on Port B scrolls a message and shows the time, while everything above goes on: sign_view.h,
//      drawn with firmware/nimrod_sign (the Puzzle board's own sign, moved there so the two cannot drift apart).
//
//   7. THE JOYSTICK AS A USB MOUSE (2026-12-27, usb_mouse.h). In the main menu, Joystick: Screen's cursor (the default, 5
//      above) or USB mouse, a real mouse on the computer the Dial is plugged into, which goes on working with no Wi-Fi.
//      Never both. As a USB mouse the Dial has no serial port, so to install or use the "Add a device" page, set it back
//      first, or hold the knob in while it starts (that start sets the stick back and forgets nothing: the Wi-Fi and
//      pairing are kept however long the hold; forgetting them takes a second start with the knob held). Built exactly
//      as before: nothing changes for a Dial that never picks it.
//
// NOT YET: the site's own faces on this screen (dial_screens.js draws them; sending them here is the next step); the
// a call and an emergency on the sign (the site keeps them on the screen; Do not disturb is there since 2026-12-27);
// the Puzzle board's games as modes of this firmware.
//
// THE NUMBERS HERE (Rule 1, argued; each belongs in a setting once the Dial reads its settings from the site):
//   HOLD_MS 600     a press that long is Back, as dial_keyboard's HOLD_MS (its argument stands).
//   FORGET_MS 8000  long enough that nobody does it by leaning on the knob, short enough that somebody told to does not
//                   give up first.
//   JOY_GAP_MS 120  the least time between two joystick moves handed over: about 8 a second, inside the site's 20 a
//                   second for one person's screens (drive.py PressRate) with room left for the knob and the keys. A
//                   move not yet sent is replaced by the newer one (sender.h), so a slow answer is never a queue.
//   JOY_AGAIN_MS 400  a held push is sent again this often, because the screen stops the cursor when it hears nothing
//                   for a second (cursor_drive.js GLIDE_STALE_MS): a lost request, or the Wi-Fi gone, must not leave
//                   the cursor sailing on by itself.
//   JOY_LEVELS 4    speeds each way: few enough that a small wobble does not send, enough for a slow aim and a fast sweep.
//   WIFI_SLEEP false (2026-12-27) the radio's power saving, off: with it on (the board package's default on the S3) the
//                   radio sleeps between the router's beacons, and each answer can wait a beacon or more. The Dial is on
//                   USB power; on its battery, power saving would make it last longer, and costs only the lag.

#include <M5Dial.h>
#include <WiFi.h>        // WiFi.setSleep (2026-12-27)
#include <NimrodDevice.h>
#include <NimrodUnits.h>
#include "button_pad.h"   // the Byte Button in the menus and games (firmware/nimrod_tilegames)
#include "games_view.h"   // the tile games on the same lights (firmware/nimrod_tilegames)
#include "sign_view.h"    // the Puzzle sign on Port B (firmware/nimrod_sign)
#include "sender.h"      // the words, sent from a task of their own (2026-12-27: the stick lagged)
#include "usb_mouse.h"   // the stick as a USB mouse, when somebody picks it (2026-12-27)

const uint32_t HOLD_MS = 600;
const uint32_t FORGET_MS = 8000;
const int32_t STEPS_PER_CLICK = 4;     // 16 clicks, 64 pulses a turn (M5Stack's M5Dial table), as dial_keyboard
const int8_t TURN = 1;                 // -1 if clockwise sends prev
const bool WIFI_SLEEP = false;

int32_t lastCount = 0;
uint32_t downAt = 0;
bool held = false;
bool signHint = false;   // the face has said "let go now" for the main menu
bool pressSeen = false;  // the loop has seen the knob go in at least once (a hold from the start is not timed)

// Whose screens: turn to a name, press.
int chooseByKnob(const String *names, int n) {
  int i = 0;
  int32_t start = M5Dial.Encoder.read();
  nimrod::face("Whose screens?", names[0], "Turn, then press", String(1) + " of " + n);
  while (true) {
    M5Dial.update();
    int32_t clicks = (M5Dial.Encoder.read() - start) / STEPS_PER_CLICK * TURN;
    int ni = ((clicks % n) + n) % n;
    if (ni != i) { i = ni; nimrod::face("Whose screens?", names[i], "Turn, then press", String(i + 1) + " of " + n); }
    if (M5Dial.BtnA.wasClicked()) return i;
    delay(10);
  }
}

const uint32_t JOY_GAP_MS = 120;
const uint32_t JOY_AGAIN_MS = 400;
const int JOY_LEVELS = 4;

bool unitsHere = false;
bool lastJoy = false, lastKb = false, lastBb = false;   // what the face last said was plugged in
bool lastUsb = false;                                   // (2026-12-27) and whether a computer had the USB mouse

// The stick is the loop's (units::now) or, as a USB mouse, the mouse task's.
bool stickNow() { return units::now.joy || usbmouse::here; }

String pluggedIn() {
  String s;
  if (units::now.kb) s += "keys ";
  if (units::now.joy) s += "stick ";
  if (units::now.bb) s += "buttons";
  s.trim();
  return s.length() ? s : String("");
}

// (2026-12-27) Worded for the round screen, each line measured against the room at its height. Mike found "Hold 3 s:
// settings. 8 s: pair" unclear (and it ran past the edge): the face says only how to open the menu, and the pairing
// hint comes once somebody has held it that long (the end of loop()). As a USB mouse, the top line says whether a computer
// has taken it, in place of "Turn or press": "keys Mouse: no computer buttons" did not fit on one line.
void ready() {
  nimrod::face(nimrod::personName().length() ? nimrod::personName() : String("Ready"),
               usbmouse::chosen ? usbmouse::state() : String("Turn or press"), pluggedIn(), "Hold in: menu");
  lastJoy = stickNow(); lastKb = units::now.kb; lastBb = units::now.bb; lastUsb = usbmouse::usbUp;
}

// The knob's own words: what the site answered is always said on the face.
void send(const char *word) { sender::post("dial", word, String(word), true, 8000); }

// A unit's press: said on the face only when it did not arrive (a joystick would otherwise redraw it eight times a second).
void sendUnit(const char *device, const char *word, const String &said) { sender::post(device, word, said, false, 3000); }

// ---- the keyboard ----
void keyboard() {
  char c = units::now.key;
  if (!c) return;
  char w[8];
  if (c == 0x0A) strcpy(w, "enter");
  else if (c == 0x08) strcpy(w, "backspace");
  else if (c == 0x1B) strcpy(w, "escape");
  else if (c == 0x09) strcpy(w, "tab");
  else snprintf(w, sizeof w, "k%02x", (unsigned)(uint8_t)c);
  sendUnit("keyboard", w, c >= 0x20 && c <= 0x7E ? String("Key ") + c : String(w));
}

// ---- the joystick, as a mouse ----
int sentX = 0, sentY = 0;
uint32_t joySentAt = 0;
int joyLevel(float v) {
  if (v == 0) return 0;
  int n = (int)ceilf(fabsf(v) * JOY_LEVELS);
  if (n > JOY_LEVELS) n = JOY_LEVELS;
  return v < 0 ? -n : n;
}
void joystick() {
  if (units::joyPressed()) sendUnit("joystick", "press", "Click");
  if (units::joyReleased()) sendUnit("joystick", "release", "Click");
  int x = joyLevel(units::now.jx), y = joyLevel(units::now.jy);   // y: + toward you = down the screen
  uint32_t t = millis();
  bool changed = x != sentX || y != sentY;
  if ((changed && t - joySentAt >= JOY_GAP_MS) || ((x || y) && t - joySentAt >= JOY_AGAIN_MS)) {
    char w[16];
    snprintf(w, sizeof w, "move_%d_%d", x, y);
    sentX = x; sentY = y; joySentAt = t;
    sender::setMove(w);   // the newest replaces one not yet sent
  }
}

// ---- the Byte Button ----
uint32_t bbLitFor = 0;
void byteButton() {
  if (!units::now.bb) return;
  if (bbLitFor != units::bbSetups) {   // just found: every light a dim blue, so it is plain that it is working
    bbLitFor = units::bbSetups;
    for (int i = 0; i < 8; i++) units::bbColour(i, 0, 0, 40);
  }
  for (int i = 0; i < 8; i++) {
    if (units::bbPressed(i)) {
      units::bbColour(i, 120, 120, 120);
      char w[4];
      snprintf(w, sizeof w, "b%d", i + 1);
      sendUnit("bytebutton", w, String("Button ") + (i + 1));
    }
    if (units::bbReleased(i)) units::bbColour(i, 0, 0, 40);
  }
}

// (2026-12-27) A new program is being installed: the sign goes dark and stops asking. Writing flash holds up the interrupt
// that feeds its LEDs, which is what made it flash random colors before. sign_view.h's own Off, put back if it did not work.
void whileInstalling(bool now) {
  static uint8_t was = 1;
  if (now) { was = signview::on; signview::on = 0; delay(300); }   // longer than drawTask's own wait, so it has gone dark
  else signview::on = was;
}

void setup() {
  auto cfg = M5.config();
  M5Dial.begin(cfg, true, false);
  WiFi.setSleep(WIFI_SLEEP);   // kept by the board package and applied each time the radio starts
  M5Dial.update();
  const bool heldAtStart = M5Dial.BtnA.isPressed();
  // (2026-12-27) The USB mouse's way out, read before anything is started: held in at start while it is a USB mouse, the
  // stick goes back to this screen's cursor (usb_mouse.h), and that start forgets nothing.
  const bool backToCursor = usbmouse::wayOut(heldAtStart);
  signview::begin();   // first, so the sign is lit through the Wi-Fi and pairing steps too
  if (backToCursor) {
    // This start forgets nothing (the coordinator, 2026-12-27): the hold that leaves the mouse is not also the countdown
    // to forget the Wi-Fi and pairing. Forgetting them from here takes a second start with the knob held.
    nimrod::face("Joystick", "Screen's cursor again", "Wi-Fi and pairing kept", "");
    delay(1500);
  }
  usbmouse::giveBack();   // as the screen's cursor: the USB back to the serial port, if a USB mouse had it
                          // (before nimrod::begin's Serial.begin; usb_mouse.h, ORDER AT START)
  nimrod::Config dev{ "Nimrod Dial", "Nimrod Dial setup", "https://nimrodecosystem.com", heldAtStart && !backToCursor };
  dev.stillHeld = []() { M5Dial.update(); return M5Dial.BtnA.isPressed(); };   // the start-up hold counts down first
  nimrod::begin(dev);   // its Serial.begin() comes before the USB mouse's USB.begin() (usb_mouse.h, ORDER AT START)
  // Port A (M5Unified's "external" I2C). Left alone if this board has none. (2026-12-27: before the Wi-Fi now, so the
  // USB mouse works while the Dial joins, and with no Wi-Fi at all.)
  const int sda = M5.getPin(m5::pin_name_t::ex_i2c_sda), scl = M5.getPin(m5::pin_name_t::ex_i2c_scl);
  unitsHere = sda >= 0 && scl >= 0 && M5.Ex_I2C.begin();
  units::stickElsewhere(usbmouse::chosen);   // a USB mouse: only its task reads the stick
  units::begin(unitsHere);
  usbmouse::begin();   // nothing unless it is set to USB mouse
  nimrod::ensureReady(chooseByKnob);
  signview::startClock();
  sender::begin();
  lastCount = M5Dial.Encoder.read();
  ready();
}

void loop() {
  M5Dial.update();
  sender::showHeard();   // what the site answered the words sent so far
  // The site's "Add a device" page, over the USB cable: another network, or pairing again (2026-12-21; before this
  // only the phone setup network could set it up).
  if (nimrod::serveUsb(chooseByKnob, nullptr)) { ready(); return; }
  if (!nimrod::online()) { nimrod::rejoin(); ready(); }
  if (!M5Dial.BtnA.isPressed() && nimrod::serveUpdate(whileInstalling)) { lastCount = M5Dial.Encoder.read(); ready(); return; }
  units::poll();
  if (stickNow() != lastJoy || units::now.kb != lastKb || units::now.bb != lastBb || usbmouse::usbUp != lastUsb) ready();   // plugged in or out
  keyboard();
  if (!usbmouse::chosen) joystick();   // one place at a time: a USB mouse never sends the site a move or a click
  byteButton();
  int32_t clicks = (M5Dial.Encoder.read() - lastCount) / STEPS_PER_CLICK;
  if (clicks != 0) {
    lastCount += clicks * STEPS_PER_CLICK;
    int32_t dir = clicks * TURN;
    for (int32_t k = 0; k < abs(dir); k++) send(dir > 0 ? "next" : "prev");
  }
  if (M5Dial.BtnA.wasPressed()) { downAt = millis(); held = false; signHint = false; pressSeen = true; }
  // (2026-12-27) Only a press this loop saw start: a hold carried over from the start (the mouse's way out, which no
  // longer waits for the knob to be let go) would otherwise time from 0 and forget the pairing, or open the menu.
  if (!pressSeen) { delay(5); return; }   // (the loop's own pause, below, kept)
  if (M5Dial.BtnA.isPressed() && !held) {
    const uint32_t d = millis() - downAt;
    if (d >= FORGET_MS) { held = true; nimrod::forgetPairing(); }
    else if (d >= signview::SIGN_HOLD_MS && !signHint) {
      signHint = true;
      nimrod::face("Let go now", "to the main menu", "", "Keep holding: pair again");
    }
  }
  if (M5Dial.BtnA.wasReleased() && !held) {
    const uint32_t d = millis() - downAt;
    if (d >= signview::SIGN_HOLD_MS) {
      // The games are opened from the menu, and their list goes back up to it, until one of the two says the first screen.
      buttonpad::open();
      while (signview::settings(lastCount, STEPS_PER_CLICK) && gamesview::play(lastCount, STEPS_PER_CLICK)) {}
      buttonpad::firstScreen();
      held = true;   // a knob still down from a menu is not timed here: that would pair again (wasPressed clears it)
      ready();
    }
    else send(d >= HOLD_MS ? "back" : "select");
  }
  delay(5);
}
