// dual_buttons.ino - THE MINI DUAL BUTTON ON ANY M5STACK HOST: Yes, No and Other, said and shown by the device itself, and
// sent to a person's screens when it is connected (rows 2.413, 2.415, 2.424, 2.441, 2.443; notes HQ, HR 5, HU). The same
// firmware runs on the Core2, the AtomS3R and the Dial: Mike wants to "mix and match all these M5 units" (row 2.415).
//
// Mike, 2026-12-04: "Blue button (farther from cable) = Yes (spoken out loud and shown on screen). Red = No. ... pressing both
// buttons to say other." And (row 2.443) "I'd like it to be able to do yes no with the buttons now. Even without the site.
// It would be good to have a portable yes/no device for doctor visits and such." So:
//   * IT WORKS FROM THE MOMENT IT IS ON, WITH NO WI-FI AND NO ACCOUNT. A press fills the screen with the word, in the colour
//     of the button that means it, and a host with a speaker (the Core2) says it (firmware/tools/make_device_voice.py: the
//     recordings are in the firmware, so no microSD card is needed).
//   * WHEN IT IS CONNECTED (Wi-Fi saved and paired), each word is also sent to the person's screens, where what it DOES is
//     the screen's (web/client/buttons_host.js): on the AAC board Yes, No and Other; on music play or pause, next,
//     previous; in the Dial's menus Select, Back, Home. Joining the Wi-Fi happens in the background and never holds a
//     press up; away from that Wi-Fi it is simply the portable one.
//
// COMPILED (M5Stack board package 3.3.10, M5Unified 0.3.1). From the public repo's root, for the host the button is on:
//   Core2:   arduino-cli compile -b m5stack:esp32:m5stack_core2 --library firmware/nimrod_device firmware/dual_buttons
//   AtomS3R: arduino-cli compile -b m5stack:esp32:m5stack_atoms3r --board-options FlashSize=8M,PartitionScheme=default_8MB --library firmware/nimrod_device firmware/dual_buttons
//   Dial:    arduino-cli compile -b m5stack:esp32:m5stack_dial --board-options FlashSize=8M,PartitionScheme=default_8MB --library firmware/nimrod_device firmware/dual_buttons
// and `upload -p COMn` with the same board and options.
//
// SETTINGS: HOLD THE HOST'S OWN BUTTON (the AtomS3R's screen, the Dial's
// knob) for MENU_MS. Then red shows the next setting and blue chooses it: Speak (always / only when no screen hears it /
// never), Loudness, Brightness, Screen off, Pressing the screen, Swap colours, Connect to Nimrod, Forget Wi-Fi and pairing, Done. With no press for MENU_IDLE_MS it
// closes by itself, so it is never left open on somebody who cannot close it. ON THE CORE2 (2027-01-01) no single press and
// no hold opens them, the power button's included: they take five short presses of the power button (KnockCode.h), and a
// very long hold of anything inside them goes back to Yes and No (LEAVE_HOLD_MS).
//
// CONNECT TO NIMROD (the shared steps are NimrodDevice's): join "Nimrod buttons setup" on a phone and give it the home
// Wi-Fi; it starts again and goes on to show a code: type it at nimrodecosystem.com/pair, signed in; then choose whose
// screens WITH THE DUAL BUTTON: red shows the next name, blue chooses. Holding the host's button stops any of the steps.
//
// WHERE THE BUTTON IS PLUGGED: Port B when the host has one (the Core2, the Dial), else its only port (the AtomS3R's).
// WHICH BUTTON IS ON WHICH PIN, MEASURED (2026-12-04): on Mike's Core2, Port A, the red button is the port's pin 2 and
// the blue its pin 1. (The first version followed a wire-colour note and had Port A the other way round: Mike, "they're
// backwards. Red is yes and blue is no.") So red = pin 2 and blue = pin 1 on every port. Whether the unit has pull-ups
// M5Stack does not say, so each button's resting level is read at start-up and the other level is "pressed". If the colours are the wrong way round on some host: Swap colours.
//
// THE NUMBERS HERE (Rule 1, argued; each belongs in a setting once a device reads its settings from the site):
//   BOTH_MS 250     how close together the two presses must start to be "Other". FOR shorter: a single press is sent
//                   sooner (it waits this long to know it is single). FOR longer: a hand that is not quick still makes
//                   "both". A quarter of a second is about how far apart two fingers land when they mean "together".
//   DEBOUNCE_MS 30  a press shorter than this is contact bounce, not a person.
//   MENU_MS 2000    long enough that a hand resting on the host does not open the settings.
//   MENU_IDLE_MS 30 s  the settings close by themselves: long enough to read a line, short enough not to be left open.
//   SEND_WAIT_MS 3000  how long a press waits for the site. The word is already on the screen and said; this only bounds
//                   how long the next press might wait behind a Wi-Fi that is there while the site is not.
//   THE SCREEN'S LIGHT (Mike, 2026-12-05: "The screens on the Cores need to turn off when they're idle. It drains the
//   battery. Also, please make them less bright."). Two settings, so neither number is fixed:
//   BRIGHTNESS Low 32 / Medium 64 / High 128 on M5Unified's 0-255; default Medium, half of what it was (High, 128, is the
//                   old brightness). FOR brighter: a sunny room. FOR dimmer: a dark room at night and a longer battery.
//   SCREEN OFF after 30 s / 1 min (the default) / 5 min / never, with no press. The device still works with the screen
//                   off: a press (the screen, a button, the wheel) lights it AND says its word, so no press is spent
//                   waking it. FOR longer: a doctor glancing back later still sees the word. FOR shorter: the battery.
//                   "Never" is for somebody using it on a cable.
//   DIM_MS 20 s     before it goes off it dims to a quarter (the word stays readable), as it did before at 60 s.
//   LOUDNESS 96 / 160 / 255  quiet, medium (the default), loud, on M5Unified's 0-255. The Core2's speaker is a small one:
//                   medium is a room's conversation, loud is for across a room. Each is a setting, so none is fixed.
//   SPEAK default "always": the device says the word even when it also reaches a screen. AGAINST: two voices when the
//                   screen is in the same room. FOR (why it is the default): "only when no screen hears it" goes quiet
//                   whenever a screen is on ANYWHERE, e.g. her room's screen while she is in therapy down the hall, and
//                   then the person next to her hears nothing. A second voice is a smaller failure than none.
//   COLOURS: the word fills the screen in the colour of the button that means it (blue, red; purple, the two together,
//                   for Other), so the person pressing sees the link; white text on all three.
//
// THE SCROLL UNIT AND THE JOYSTICK (2026-12-04). Mike: "Can we try the scroll unit up for yes and down for no. Same thing
// with the joystick but that could also have left for other and right for problem." Either one plugged into the host's
// I2C port (Port A; the AtomS3R's only port) WHEN THE HOST IS TURNED ON is found and gives the same words:
//   Scroll unit (0x40):  wheel up Yes, wheel down No, its press Other (Code's guess: Mike gave the wheel two words, and
//                        Other is the dual button's third).
//   Joystick 2 (0x63):   up Yes, down No, left Other, right Problem (a fourth word, sent to the screens as
//                        buttons/problem and said by the device). Its press does nothing yet.
// Found at start-up only: looking for a unit means driving the port as I2C, and on a host whose dual button is on that
// port it would stop the button from working. So the port with a unit on it is not watched for the dual button; the
// dual button still works on another port (the Core2's B or C). In the settings a unit's up chooses and down goes on
// (as blue and red do). Which way is up on each is not known until a unit is in hand: the settings have "Swap the wheel"
// and "Joystick turned" (a quarter turn at a time), so neither needs new firmware.
// THE UNITS' REGISTERS are M5Stack's (Scroll: 0x10 the count, two bytes, 0x20 the button) and two community drivers'
// for the Joystick 2 (0x10 X and 0x11 Y, one byte each, about 128 at rest; 0x20 the button). Every resting value - the
// stick's middle, each button's "not pressed" - is READ at start-up, not assumed, as the dual button's pins are.
// THE NUMBERS (Rule 1, argued):
//   WHEEL_QUIET_MS 300  one flick of the wheel is one word: after it moves, it must be still this long before it can
//                   say another. FOR shorter: two quick words. FOR longer: a slow hand's one long turn stays one word.
//   JOY_TILT 80 / JOY_BACK 30  out of about 128: a word when the stick is pushed well past half-way, and the next only
//                   after it has come back near the middle, so a stick held over is one word, not a stream.
//   UNIT_POLL_MS 10  how often the units are read: a press is never later than that, and the port is not kept busy.

#include <M5Unified.h>
#include <NimrodDevice.h>
#include <Preferences.h>
#include "KnockCode.h"   // (2027-01-01) the Core2's way into the game and the settings

const uint32_t BOTH_MS = 250;
const uint32_t DEBOUNCE_MS = 30;
const uint32_t MENU_MS = 2000;
const uint32_t MENU_IDLE_MS = 30000;
const uint32_t SEND_WAIT_MS = 3000;
const uint32_t DIM_MS = 20000;
const uint8_t BRIGHT[] = { 32, 64, 128 };
const char *BRIGHT_NAME[] = { "Low", "Medium", "High" };
const uint32_t OFF_MS[] = { 30000, 60000, 300000, 0 };   // 0: never
const char *OFF_NAME[] = { "after 30 seconds", "after 1 minute", "after 5 minutes", "never" };
const uint8_t LOUDNESS[] = { 96, 160, 255 };
const char *LOUDNESS_NAME[] = { "Quiet", "Medium", "Loud" };
enum Speak { SPEAK_ALWAYS = 0, SPEAK_NO_SCREEN = 1, SPEAK_NEVER = 2 };
enum Item { I_PLAY, I_WAY, I_BALL, I_SPEAK, I_LOUD, I_BRIGHT, I_OFF, I_SCREEN, I_SWAP, I_WHEEL, I_JOY, I_CONNECT, I_FORGET, I_TURNOFF, I_DONE };
const char *SPEAK_NAME[] = { "Always", "Only with no screen", "Never" };
// Orange for Problem: white words on it at about 5 to 1 (dark enough to read), and not the red of No.
const uint16_t COL_BLUE = 0x1A9F, COL_RED = 0xC8A3, COL_PURPLE = 0x780F, COL_ORANGE = 0xB280;   // RGB565
const uint8_t SCROLL_ADDR = 0x40, SCROLL_REG_COUNT = 0x10, SCROLL_REG_BTN = 0x20;
const uint8_t JOY_ADDR = 0x63, JOY_REG_X = 0x10, JOY_REG_Y = 0x11, JOY_REG_BTN = 0x20;
const uint32_t UNIT_FREQ = 100000;
const uint32_t UNIT_POLL_MS = 10;
const uint32_t WHEEL_QUIET_MS = 300;
const int JOY_TILT = 80, JOY_BACK = 30;

Preferences local;
bool swapped = false;
int speakMode = SPEAK_ALWAYS, loud = 1;
int pinRed = -1, pinBlue = -1;
int idleRed = HIGH, idleBlue = HIGH;
int brightStep = 1, offStep = 1;
uint32_t lastPress = 0;
enum Lit { LIT_FULL, LIT_DIM, LIT_OFF };
int lit = LIT_FULL;

// ---- the buttons ---------------------------------------------------------------------------------------------------------
// WHICH PORT: FOUND, NOT ASSUMED (2026-12-04). The first version took Port B whenever M5Unified listed one, and on Mike's
// Core2 the buttons did nothing: M5Unified lists Port B for every Core2 (pins 36/26), but the button was not on it. So
// every port the host lists is watched, and the first press on one makes it THE port (remembered; a press on another
// port later moves it there). Only a pin with a pull-up can find the port: an input-only pin (34-39, the Core2's G36)
// floats when nothing is plugged into it, and a floating pin that could choose the port could also say "Yes" by itself.
// So on Port B it is the red button that finds it; on Ports A and C either one.
// WHICH PIN IS WHICH: red = the port's pin 2, blue = its pin 1, on every port (measured on the Core2's Port A; see the
// top of this file). If the colours come out the wrong way round on some other host, Swap colours in the settings, and
// say so, so the rule here can be corrected rather than left to a setting.
struct Port { const char *name; int red, blue, idleRed, idleBlue; };
Port ports[3];
int nports = 0, active = -1;

bool pullable(int pin) { return pin >= 0 && !(pin >= 34 && pin <= 39); }

// ---- the Scroll unit and the Joystick 2, on the I2C port ------------------------------------------------------------------
enum Dir { D_NONE = 0, D_UP, D_DOWN, D_LEFT, D_RIGHT };
bool hasScroll = false, hasJoy = false;
int i2cSda = -1, i2cScl = -1;            // the port the units are on: not watched for the dual button
bool wheelFlip = false;                  // settings: "Swap the wheel"
int joyTurn = 0;                         // settings: "Joystick turned", in quarter turns
int16_t wheelLast = 0;
int wheelBtnRest = -1, joyBtnRest = -1, joyRestX = 128, joyRestY = 128;
int wheelDir = D_NONE, joyDir = D_NONE;
bool wheelPress = false;
uint32_t wheelMovedAt = 0, unitPolledAt = 0;

// A register read: the register written, a STOP, then the read (as M5Stack's own unit drivers do with Wire), and if that
// fails the repeated-start read. (2026-12-04: on Mike's Core2 the Scroll unit answered the scan but the wheel gave nothing;
// some of these STM32 units do not answer a repeated start.)
bool unitRead(uint8_t addr, uint8_t reg, uint8_t *out, size_t n) {
  auto &b = M5.Ex_I2C;
  if (b.start(addr, false, UNIT_FREQ) && b.write(reg) && b.stop()) {
    delayMicroseconds(200);
    if (b.start(addr, true, UNIT_FREQ) && b.read(out, n, true) && b.stop()) return true;
  }
  b.stop();
  return b.readRegister(addr, reg, out, n, UNIT_FREQ);
}
int unitByte(uint8_t addr, uint8_t reg) { uint8_t b = 0; return unitRead(addr, reg, &b, 1) ? b : -1; }
bool wheelCount(int16_t &v) {
  uint8_t b[2];
  if (!unitRead(SCROLL_ADDR, SCROLL_REG_COUNT, b, 2)) return false;
  v = (int16_t)(b[0] | (b[1] << 8));
  return true;
}
bool onUnitPort(int pin) { return pin >= 0 && (pin == i2cSda || pin == i2cScl); }

void findUnits() {
  if (!M5.Ex_I2C.begin()) return;
  hasScroll = M5.Ex_I2C.scanID(SCROLL_ADDR, UNIT_FREQ);
  hasJoy = M5.Ex_I2C.scanID(JOY_ADDR, UNIT_FREQ);
  if (!hasScroll && !hasJoy) { M5.Ex_I2C.release(); return; }   // the port is the dual button's again
  i2cSda = M5.Ex_I2C.getSDA();
  i2cScl = M5.Ex_I2C.getSCL();
  if (hasScroll) {
    const bool ok = wheelCount(wheelLast);
    wheelBtnRest = unitByte(SCROLL_ADDR, SCROLL_REG_BTN);
    Serial.printf("Nimrod buttons: Scroll unit count %s %d, button %d, firmware %d\n", ok ? "read" : "NOT read", wheelLast,
                  wheelBtnRest, unitByte(SCROLL_ADDR, 0xFE));
  }
  if (hasJoy) {
    const int x = unitByte(JOY_ADDR, JOY_REG_X), y = unitByte(JOY_ADDR, JOY_REG_Y);
    if (x >= 0) joyRestX = x;
    if (y >= 0) joyRestY = y;
    joyBtnRest = unitByte(JOY_ADDR, JOY_REG_BTN);
  }
}

// The stick's push as a direction, after the "Joystick turned" setting.
int joyDirection(int dx, int dy) {
  for (int k = 0; k < joyTurn; k++) { const int t = dx; dx = -dy; dy = t; }
  if (abs(dx) >= abs(dy)) return dx > 0 ? D_RIGHT : D_LEFT;
  return dy > 0 ? D_UP : D_DOWN;
}

void pollUnits() {
  if ((!hasScroll && !hasJoy) || millis() - unitPolledAt < UNIT_POLL_MS) return;
  unitPolledAt = millis();
  if (hasScroll) {
    int16_t v;
    const bool got = wheelCount(v);
    // Over USB only, every 5 s: the count and how many reads failed, so a wheel that does nothing can be told apart from
    // one nobody turned (2026-12-04).
    static uint32_t beatAt = 0, misses = 0;
    if (!got) misses++;
    if (millis() - beatAt >= 5000) { beatAt = millis(); Serial.printf("Nimrod buttons: wheel at %d, %u reads failed\n", wheelLast, misses); }
    if (got) {
      const int16_t d = (int16_t)(v - wheelLast);
      wheelLast = v;
      if (d != 0) Serial.printf("Nimrod buttons: wheel %d (%+d)\n", v, d);
      if (d != 0) {
        if (wheelDir == D_NONE) wheelDir = ((d > 0) != wheelFlip) ? D_UP : D_DOWN;   // a flick keeps its first way
        wheelMovedAt = millis();
      } else if (wheelDir != D_NONE && millis() - wheelMovedAt >= WHEEL_QUIET_MS) {
        wheelDir = D_NONE;
      }
    }
    const int b = unitByte(SCROLL_ADDR, SCROLL_REG_BTN);
    if (b >= 0) {
      const bool p = b != wheelBtnRest;
      if (p != wheelPress) Serial.printf("Nimrod buttons: wheel button %d\n", b);
      wheelPress = p;
    }
  }
  if (hasJoy) {
    const int x = unitByte(JOY_ADDR, JOY_REG_X), y = unitByte(JOY_ADDR, JOY_REG_Y);
    if (x >= 0 && y >= 0) {
      const int dx = x - joyRestX, dy = joyRestY - y;
      const int far = max(abs(dx), abs(dy));
      if (joyDir == D_NONE && far >= JOY_TILT) joyDir = joyDirection(dx, dy);
      else if (joyDir != D_NONE && far <= JOY_BACK) joyDir = D_NONE;
    }
  }
}

// The word the units are giving now, or nullptr.
const char *unitWord() {
  pollUnits();
  if (joyDir == D_UP || wheelDir == D_UP) return "yes";
  if (joyDir == D_DOWN || wheelDir == D_DOWN) return "no";
  if (joyDir == D_LEFT || wheelPress) return "other";
  if (joyDir == D_RIGHT) return "problem";
  return nullptr;
}
bool unitSays(const char *w) { const char *u = unitWord(); return u && strcmp(u, w) == 0; }

int idleLevel(int pin) {
  int hi = 0;
  for (int k = 0; k < 40; k++) { hi += digitalRead(pin) == HIGH; delay(2); }
  return hi >= 20 ? HIGH : LOW;
}

void addPort(const char *name, m5::pin_name_t redPin, m5::pin_name_t bluePin) {
  int r = M5.getPin(redPin), b = M5.getPin(bluePin);
  if (r < 0 || b < 0 || r == b) return;
  if (onUnitPort(r) || onUnitPort(b)) return;   // a Scroll unit or joystick is on this port (findUnits)
  for (int i = 0; i < nports; i++) if (ports[i].red == r || ports[i].blue == r || ports[i].red == b || ports[i].blue == b) return;
  pinMode(r, pullable(r) ? INPUT_PULLUP : INPUT);
  pinMode(b, pullable(b) ? INPUT_PULLUP : INPUT);
  ports[nports++] = { name, r, b, HIGH, HIGH };
}

void usePort(int i) {
  active = i;
  pinRed = ports[i].red; pinBlue = ports[i].blue;
  idleRed = ports[i].idleRed; idleBlue = ports[i].idleBlue;
}

void findPorts() {
  addPort("A", m5::pin_name_t::port_a_pin2, m5::pin_name_t::port_a_pin1);
  addPort("B", m5::pin_name_t::port_b_pin2, m5::pin_name_t::port_b_pin1);
  addPort("C", m5::pin_name_t::port_c_pin2, m5::pin_name_t::port_c_pin1);
  delay(50);
  for (int i = 0; i < nports; i++) { ports[i].idleRed = idleLevel(ports[i].red); ports[i].idleBlue = idleLevel(ports[i].blue); }
}

// A press on a port that is not the active one, held past the bounce time: that port is where the button is.
bool lookForPort() {
  for (int i = 0; i < nports; i++) {
    if (i == active) continue;
    const Port &p = ports[i];
    const bool r = pullable(p.red) && digitalRead(p.red) != p.idleRed;
    const bool b = pullable(p.blue) && digitalRead(p.blue) != p.idleBlue;
    if (!r && !b) continue;
    delay(DEBOUNCE_MS);
    const bool r2 = pullable(p.red) && digitalRead(p.red) != p.idleRed;
    const bool b2 = pullable(p.blue) && digitalRead(p.blue) != p.idleBlue;
    if ((r && r2) || (b && b2)) {
      usePort(i);
      local.putString("port", p.name);
      Serial.printf("Nimrod buttons: the button is on Port %s\n", p.name);
      return true;
    }
  }
  return false;
}

// (2026-12-06) A UNIT PLUGGED IN AFTER START-UP. Mike: "The scroll wheel doesn't seem to work now." The units were looked for
// at start-up only, so a wheel plugged in (or its cable pushed back in) after the host was on was never found. Now, while
// no unit is found, the I2C port is looked at again every UNIT_SCAN_MS - but only while the dual button is NOT in use on
// that port (driving it as I2C would stop the button), so a host with its dual button there is left as it was.
//   UNIT_SCAN_MS 3000  soon enough that plugging one in feels like it just works; a look takes about a millisecond.
const uint32_t UNIT_SCAN_MS = 3000;
uint32_t unitScanAt = 0;
void ready();
void rescanUnits() {
  if (hasScroll || hasJoy || millis() - unitScanAt < UNIT_SCAN_MS) return;
  unitScanAt = millis();
  const int a1 = M5.getPin(m5::pin_name_t::port_a_pin1), a2 = M5.getPin(m5::pin_name_t::port_a_pin2);
  if (active >= 0) {
    const Port &p = ports[active];
    if (p.red == a1 || p.red == a2 || p.blue == a1 || p.blue == a2) return;
  }
  findUnits();
  if (!hasScroll && !hasJoy) {
    // Nothing there: the port's pins back as the dual button's (with their pull-ups), as findPorts left them.
    for (int i = 0; i < nports; i++) {
      if (ports[i].red == a1 || ports[i].red == a2) pinMode(ports[i].red, pullable(ports[i].red) ? INPUT_PULLUP : INPUT);
      if (ports[i].blue == a1 || ports[i].blue == a2) pinMode(ports[i].blue, pullable(ports[i].blue) ? INPUT_PULLUP : INPUT);
    }
    return;
  }
  // Found: that port is the unit's now, not watched for the dual button.
  for (int i = 0; i < nports;) {
    if (onUnitPort(ports[i].red) || onUnitPort(ports[i].blue)) {
      for (int j = i; j < nports - 1; j++) ports[j] = ports[j + 1];
      nports--;
      if (active > i) active--;
    } else i++;
  }
  Serial.printf("Nimrod buttons: %s%s plugged in\n", hasScroll ? "a Scroll unit " : "", hasJoy ? "a Joystick 2 " : "");
  if (lit == LIT_FULL) ready();   // the screen is on: say what the wheel does now
}

bool down(int pin, int idle) { return pin >= 0 && digitalRead(pin) != idle; }

// ---- THE SCREEN AS THE RED BUTTON (2026-12-04) ---------------------------------------------------------------------------
// Mike: "pressing the screen can function exactly like the red button. So hitting it and the blue button says other."
// (She pushes the Core2's screen with her palm, maybe from when it was a button before, and often gets stuck using one
// button.) So a press anywhere on the host's front - the Core2's or Dial's touch screen, the AtomS3R's screen-button, the
// Dial's knob - is the red button: No (Yes if the colours are swapped), and with blue, Other. It needs no dual button at
// all. A setting ("Pressing the screen"), on by default, as Mike asked.
// WITH IT ON, A HELD SCREEN MUST NOT OPEN THE SETTINGS: a palm resting there would, and in the settings a held press
// chooses, so a resting palm could choose "Forget Wi-Fi and pairing". So the settings open from the Core2's POWER button
// (five short presses, KnockCode.h; held 4 s it starts again, holdRestarts below), and on a host with no power button by holding the screen for
// SCREEN_MENU_MS (argued: far longer than a press that means "No"; the AtomS3R and the Dial are not the Core2 she uses).
// In the settings and the chooser, with no dual button, the screen alone works them: tap = next, hold = choose.
//   SCREEN_MENU_MS 8000  CHOOSE_HOLD_MS 800 (a deliberate hold, longer than a tap, short enough not to feel stuck)
//   SCREEN_POLL_MS 5     how often the touch panel is read (it is on I2C; every loop pass would keep it busy)
const uint32_t SCREEN_MENU_MS = 8000;
const uint32_t CHOOSE_HOLD_MS = 800;
const uint32_t SCREEN_POLL_MS = 5;
// WHICH BUTTON THE SCREEN IS (Mike, later the same day: "make it so that if the core's screen is pressed it says yes. That
// way she can press one core for yes and the other for no and have the button and scroll wheel as alternative methods").
// So a setting with three answers, per unit: the red button, the blue button, or nothing. A unit with no answer saved
// takes SCREEN_DEFAULT (the red button, the first ask) and saves it, so a later install from the page keeps each unit's
// own. A build for one unit can start it as the blue button: -DSCREEN_DEFAULT=2.
enum ScreenAs { SCREEN_NOTHING = 0, SCREEN_RED = 1, SCREEN_BLUE = 2 };
#ifndef SCREEN_DEFAULT
#define SCREEN_DEFAULT SCREEN_RED
#endif
int screenAs = SCREEN_DEFAULT;
bool screenOn() { return screenAs != SCREEN_NOTHING; }
bool screenWas = false;
bool powerClicked = false;   // latched: M5.update() is called from more than one place, and a click lasts one update
KnockCode knock;             // the Core2's way into the game and the settings
//   LEAVE_HOLD_MS 3000   on the Core2, anything held this long in the settings closes them, and is then said as its word.
//                        Well past the 0.8 s that chooses, so a deliberate choice is not taken for it.
const uint32_t LEAVE_HOLD_MS = 3000;
uint32_t screenReadAt = 0, screenDownAt = 0;

void update() {
  M5.update();
  if (M5.BtnPWR.wasClicked()) { powerClicked = true; knock.press(millis()); }
  else if (M5.BtnPWR.wasHold()) knock.spoil(millis());
}

bool screenDown() {
  if (millis() - screenReadAt >= SCREEN_POLL_MS) {
    screenReadAt = millis();
    update();
    const bool now = (M5.Touch.isEnabled() && M5.Touch.getCount() > 0) || M5.BtnA.isPressed();
    if (now && !screenWas) screenDownAt = millis();
    screenWas = now;
  }
  return screenWas;
}
bool hasPowerButton() { return M5.getBoard() == m5::board_t::board_M5StackCore2; }

// Until a press has found the port, every check for a press looks for it (so the settings and the chooser find it too).
bool blueDown() { if (active < 0) lookForPort(); return down(pinBlue, idleBlue) || (screenAs == SCREEN_BLUE && screenDown()); }
bool redDown() { if (active < 0) lookForPort(); return down(pinRed, idleRed) || (screenAs == SCREEN_RED && screenDown()); }
// Which physical button is Yes: the blue, unless swapped.
bool yesDown() { return swapped ? redDown() : blueDown(); }
bool noDown() { return swapped ? blueDown() : redDown(); }
uint16_t yesColour() { return swapped ? COL_RED : COL_BLUE; }
uint16_t noColour() { return swapped ? COL_BLUE : COL_RED; }

void waitLetGo() { while (blueDown() || redDown() || unitWord()) delay(5); delay(DEBOUNCE_MS); }

// After a word, in the main loop only: wait for every button to be let go; a screen held for SCREEN_MENU_MS on a host
// with no power button asks for the settings (true).
bool waitLetGoOrMenu() {
  while (blueDown() || redDown() || unitWord()) {
    if (screenOn() && !hasPowerButton() && screenDown() && millis() - screenDownAt >= SCREEN_MENU_MS) return true;
    delay(5);
  }
  delay(DEBOUNCE_MS);
  return false;
}

// In the settings and the chooser: 0 nothing, 1 next, 2 choose, 3 leave (the Core2
// only: held for LEAVE_HOLD_MS, still held). Blue (or a unit's up) chooses, red (or a unit's down)
// goes on; the screen, as the red button, goes on with a tap and chooses with a hold (so it works them with nothing else).
int menuPress() {
  if (screenOn() && screenDown()) {
    while (screenDown()) {
      if (millis() - screenDownAt >= CHOOSE_HOLD_MS) {
        while (screenDown()) {
          if (hasPowerButton() && millis() - screenDownAt >= LEAVE_HOLD_MS) return 3;
          delay(5);
        }
        return 2;
      }
      delay(5);
    }
    return 1;
  }
  const int p = blueDown() || unitSays("yes") ? 2 : redDown() || unitSays("no") ? 1 : 0;
  if (hasPowerButton() && (p || unitWord())) {   // chosen when it is let go, so a very long hold can be told apart
    const uint32_t from = millis();
    while (blueDown() || redDown() || unitWord()) {
      if (millis() - from >= LEAVE_HOLD_MS) return 3;
      delay(5);
    }
  }
  return p;
}
// The words for that, for the buttons there are.
String menuHint(const char *choose) {
  if (active < 0 && (hasScroll || hasJoy)) return String("Down: next.  Up: ") + choose;
  if (active < 0 && screenOn()) return String("Tap: next.  Hold: ") + choose;
  return String("Red: next.  Blue: ") + choose;
}

// The host's own button held: "stop" for a setup step (NimrodDevice's Cancel).
bool hostHeld() { update(); return M5.BtnA.isPressed(); }

// Whose screens, with the Dual Button (or a unit): red the next name, blue chooses.
int chooseByButtons(const String *names, int n) {
  int i = 0;
  nimrod::face("Whose screens?", names[0], menuHint("this one"), String(1) + " of " + n);
  waitLetGo();
  while (true) {
    const int p = menuPress();
    if (p == 1) {
      i = (i + 1) % n;
      nimrod::face("Whose screens?", names[i], menuHint("this one"), String(i + 1) + " of " + n);
      waitLetGo();
    }
    if (p == 2) { waitLetGo(); return i; }
    delay(10);
  }
}

// ---- the screen ----------------------------------------------------------------------------------------------------------
const char *hostButtonName() {
  switch (M5.getBoard()) {
    case m5::board_t::board_M5StackCore2: return "the left button";
    case m5::board_t::board_M5Dial: return "the knob";
    default: return "the screen";
  }
}

// How to open the settings, as the ready screen says it.
String menuGesture() {
  if (!screenOn()) return String("hold ") + hostButtonName();
  return String("hold ") + hostButtonName() + " for " + (SCREEN_MENU_MS / 1000) + " s";
}

String status() {
  String s;
  if (nimrod::paired()) s = nimrod::online() ? nimrod::personName() + ": connected" : "On its own (no Wi-Fi)";
  else s = "On its own";
  int bat = M5.Power.getBatteryLevel();
  if (bat >= 0 && bat <= 100) s += String("   ") + bat + "%";
  return s;
}

// The light, and a line over USB each time it changes with what the battery is giving (mA, negative while it drains;
// the Core2's power chip measures it), so what each step saves is measured, not guessed.
void litLog(const char *what) {
  Serial.printf("Nimrod buttons: screen %s, battery %d mA, %d%%\n", what, (int)M5.Power.getBatteryCurrent(),
                (int)M5.Power.getBatteryLevel());
}
// ---- STANDBY (2026-12-06) -------------------------------------------------------------------------------------------------
// Mike: "Can they go into standby without needing the power switch to restart them. I'd like them to be something she
// could keep with her and use whenever she wants. Battery life is an issue. She also won't be able to use the power
// button." So once the screen is off AND it is on its battery, it sleeps (the ESP32's light sleep: everything kept, so it
// carries on exactly where it was), waking at once on a touch of the screen and every STANDBY_POLL_MS to look at the
// buttons and the wheel. Nothing is ever needed to wake it but the press that means a word, and it is never powered off:
// the power button is not part of using it. The Wi-Fi is off in standby (a light sleep cannot keep a connection, and
// looking for a network it is away from is most of a carried battery); a connected one joins again on waking, and that
// first press waits up to WAKE_JOIN_MS to be sent. ON A CABLE there is no standby: there is no battery to save, and the
// setup over USB needs it awake. A host whose cable cannot be told (no power chip) never stands by.
//   STANDBY_POLL_MS 100  a quick tap on the dual button is about a tenth of a second; longer would miss some. The wheel
//                   counts by itself, so no turn is missed either way. FOR longer: a little less battery.
//   WAKE_JOIN_MS 6000    a saved network usually comes back in 2 to 4 s. FOR shorter: the next press is never held up.
// What it uses is measured on the battery (the power chip's current, every USE_SAMPLE_MS, averaged for each of: screen on,
// dim, off, standby) and told over USB every 30 s once it is on a cable again, so the battery life is a number, not a guess.
const uint32_t STANDBY_POLL_MS = 100;
const uint32_t WAKE_JOIN_MS = 6000;
const uint32_t USE_SAMPLE_MS = 2000;
bool standby = false;
uint32_t wifiResumedAt = 0;
bool battery = false;
uint32_t batteryAt = 0;
bool onBattery() {
  if (!batteryAt || millis() - batteryAt >= 1000) {
    batteryAt = millis() | 1;
    const int v = M5.Power.getVBUSVoltage();
    const bool b = v >= 0 && v < 4000 && M5.Power.getBatteryLevel() >= 0;
    if (b != battery) { battery = b; Serial.printf("Nimrod buttons: %s (cable %d mV)\n", b ? "on its battery" : "on a cable", v); }
  }
#ifdef STANDBY_ON_CABLE
  return true;   // a test build only: stands by on the cable too, so the sleep can be watched over USB
#endif
  return battery;
}
void leaveStandby() {
  if (!standby) return;
  standby = false;
  if (nimrod::resumeWiFi()) wifiResumedAt = millis();
  litLog("out of standby");
}
void standbyStep() {
  if (lit == LIT_OFF && onBattery()) {
    if (!standby) { standby = true; litLog("standby"); nimrod::pauseWiFi(); }
    Serial.flush();
#ifdef STANDBY_ON_CABLE
    static uint64_t slept = 0, since = 0;
    static uint32_t naps = 0, touches = 0;
    if (!since) since = esp_timer_get_time();
    const uint64_t t0 = esp_timer_get_time();
#endif
    M5.Power.lightSleep((uint64_t)STANDBY_POLL_MS * 1000, true);
#ifdef STANDBY_ON_CABLE
    slept += esp_timer_get_time() - t0; naps++;
    if (esp_sleep_get_wakeup_cause() != ESP_SLEEP_WAKEUP_TIMER) touches++;
    if (esp_timer_get_time() - since >= 10000000) {
      Serial.printf("Nimrod buttons: standby test: asleep %d%% of 10 s, %u naps, %u woken by touch\n",
                    (int)(slept * 100 / (esp_timer_get_time() - since)), naps, touches);
      slept = 0; naps = 0; touches = 0; since = esp_timer_get_time();
    }
#endif
  } else leaveStandby();
}
// *** KEPT IN FLASH, NOT ONLY IN MEMORY (0.3.6, 2026-12-09). *** The first battery run was lost: on a Core2 (and any host
// whose USB chip drives the reset line) opening the USB port to read the numbers restarts the board, and memory went with
// them. So one battery run is saved (namespace "use") every USE_SAVE_MS while on the battery and when the cable goes in,
// and told at start-up as well as every 30 s on a cable. A NEW RUN starts when the cable comes out after the last run was
// told, so each number is one trip on the battery, not a mix of every trip since the board was made.
// Also kept: how long it was on the battery and its charge at the start and at the end, so the life can be worked out
// from the charge itself, not only from the power chip's current (which some hosts do not measure at all).
//   USE_SAVE_MS 300000  five minutes: at most five minutes of a run lost to a flat battery; about 100 small writes in a
//                       long day, far inside what the flash's wear-levelled storage is made for. FOR shorter: less lost.
const uint32_t USE_SAVE_MS = 300000;
const char *USE_NAME[] = { "screen on", "dim", "screen off", "standby" };
int32_t useSum[4] = { 0 };
uint32_t useN[4] = { 0 };
uint32_t useAt = 0, useToldAt = 0, useSavedAt = 0;
uint32_t useMs = 0;             // time on the battery in this run
int useFrom = -1, useTo = -1;   // charge (%) at the run's start and at its last reading
bool useTold = false;           // this run has been told on a cable: the next trip on the battery starts a new one
bool useWasBattery = false;
Preferences usePrefs;
void useSave() {
  usePrefs.putBytes("sum", useSum, sizeof useSum);
  usePrefs.putBytes("n", useN, sizeof useN);
  usePrefs.putUInt("ms", useMs);
  usePrefs.putInt("from", useFrom);
  usePrefs.putInt("to", useTo);
  usePrefs.putBool("told", useTold);
}
void useLoad() {
  usePrefs.begin("use", false);
  if (usePrefs.getBytesLength("sum") == sizeof useSum) usePrefs.getBytes("sum", useSum, sizeof useSum);
  if (usePrefs.getBytesLength("n") == sizeof useN) usePrefs.getBytes("n", useN, sizeof useN);
  useMs = usePrefs.getUInt("ms", 0);
  useFrom = usePrefs.getInt("from", -1);
  useTo = usePrefs.getInt("to", -1);
  useTold = usePrefs.getBool("told", false);
}
void useTell(const char *when) {
  if (!useN[0] && !useN[1] && !useN[2] && !useN[3]) return;
  Serial.printf("Nimrod buttons: %s battery run: %u min on its battery, charge %d%% to %d%%; it used", when,
                (unsigned)(useMs / 60000), useFrom, useTo);
  for (int i = 0; i < 4; i++) if (useN[i]) Serial.printf("  %s %d mA (%u readings)", USE_NAME[i], (int)(useSum[i] / (int32_t)useN[i]), useN[i]);
  Serial.println();
}
void measureUse() {
  if (millis() - useAt < USE_SAMPLE_MS) return;
  const uint32_t step = useAt ? millis() - useAt : 0;
  useAt = millis();
  if (onBattery()) {
    if (!useWasBattery && useTold) {   // off the cable after the last run was told: a new run
      memset(useSum, 0, sizeof useSum); memset(useN, 0, sizeof useN);
      useMs = 0; useFrom = -1; useTo = -1; useTold = false;
    }
    useWasBattery = true;
    const int s = standby ? 3 : lit;
    useSum[s] += abs((int)M5.Power.getBatteryCurrent());
    useN[s]++;
    useMs += step;
    const int lvl = M5.Power.getBatteryLevel();
    if (lvl >= 0) { if (useFrom < 0) useFrom = lvl; useTo = lvl; }
    if (millis() - useSavedAt >= USE_SAVE_MS) { useSavedAt = millis(); useSave(); }
    return;
  }
  if (useWasBattery) { useWasBattery = false; useSave(); }   // the cable went in: keep the run as it ended
  if (millis() - useToldAt < 30000) return;
  useToldAt = millis();
  if (!useN[0] && !useN[1] && !useN[2] && !useN[3]) return;
  useTell("last");
  if (!useTold) { useTold = true; useSave(); }
}

void bright() {
  leaveStandby();
  if (lit == LIT_OFF) M5.Display.wakeup();
  if (lit != LIT_FULL) { M5.Display.setBrightness(BRIGHT[brightStep]); lit = LIT_FULL; litLog("on"); }
  lastPress = millis();
}
// With no press: dimmed after DIM_MS, off after the setting's time (never, if it says never).
void idleLight() {
  const uint32_t idle = millis() - lastPress;
  if (lit == LIT_FULL && idle >= DIM_MS) { M5.Display.setBrightness(BRIGHT[brightStep] / 4); lit = LIT_DIM; litLog("dim"); }
  if (lit != LIT_OFF && OFF_MS[offStep] && idle >= OFF_MS[offStep]) { M5.Display.sleep(); lit = LIT_OFF; litLog("off"); }
}

void ready() {
  bright();
  powerClicked = false;   // a click made inside the settings does not open them again
  auto &d = M5.Display;
  const int w = d.width(), h = d.height(), cx = w / 2;
  const bool small = w < 200;
  d.fillScreen(TFT_BLACK);
  d.setTextDatum(middle_center);
  // What each move says: the joystick's four, else the wheel's three, else the dual button's three.
  String text[4];
  uint16_t col[4];
  int lines = 0;
  // The screen says Yes when it is the button that is Yes (blue, or red with the colours swapped).
  const bool screenYes = (screenAs == SCREEN_BLUE) != swapped;
  const bool screenNo = screenOn() && !screenYes;
  const char *yesName = swapped ? "red" : "blue", *noName = swapped ? "blue" : "red";
  if (hasJoy) {
    text[0] = "Up: Yes"; text[1] = "Down: No"; text[2] = "Left: Other"; text[3] = "Right: Problem";
    col[0] = yesColour(); col[1] = noColour(); col[2] = TFT_WHITE; col[3] = 0xFD20;   // a lighter orange: words on black
    lines = 4;
  } else if (hasScroll) {
    // The screen, where she presses, said with the wheel's word it shares.
    text[0] = screenYes ? "Screen or wheel up: Yes" : "Wheel up: Yes";
    text[1] = screenNo ? "Screen or wheel down: No" : "Wheel down: No";
    text[2] = "Wheel press: Other";
    col[0] = yesColour(); col[1] = noColour(); col[2] = TFT_WHITE;
    lines = 3;
  } else if (screenOn()) {
    // The screen is one of the buttons: say so where she presses.
    text[0] = screenYes ? String("Screen or ") + yesName + ": Yes" : String(swapped ? "Red" : "Blue") + ": Yes";
    text[1] = screenNo ? String("Screen or ") + noName + ": No" : String(swapped ? "Blue" : "Red") + ": No";
    text[2] = String("Screen and ") + (screenYes ? noName : yesName) + ": Other";
    col[0] = yesColour(); col[1] = noColour(); col[2] = TFT_WHITE;
    lines = 3;
  } else {
    text[0] = swapped ? "Red: Yes" : "Blue: Yes"; text[1] = swapped ? "Blue: No" : "Red: No"; text[2] = "Both: Other";
    col[0] = yesColour(); col[1] = noColour(); col[2] = TFT_WHITE;
    lines = 3;
  }
  const bool longLines = lines > 3 || (screenOn() && !hasJoy);
  d.setFont(small ? &fonts::FreeSansBold9pt7b : longLines ? &fonts::FreeSansBold12pt7b : &fonts::FreeSansBold18pt7b);
  for (int i = 0; i < lines; i++) {
    d.setTextColor(col[i], TFT_BLACK);
    d.drawString(text[i], cx, h * (lines > 3 ? 40 + i * 40 : 60 + i * 50) / 240);
  }
  d.setFont(small ? (const lgfx::IFont *)&fonts::Font0 : (const lgfx::IFont *)&fonts::FreeSans9pt7b);
  d.setTextColor(0xAD55, TFT_BLACK);
  d.drawString(active < 0 && !hasJoy && !hasScroll && !screenOn() ? String("Press the red button once to begin") : status(), cx, h * 205 / 240);
  // Not said on the Core2: the presses are for whoever sets it up (KnockCode.h).
  if (!small && !hasPowerButton()) d.drawString(String("Settings: ") + menuGesture(), cx, h * 228 / 240);
}

// The word, filling the screen, and a line under it saying where it went.
void showWord(const char *said, uint16_t colour, const String &line) {
  auto &d = M5.Display;
  const int w = d.width(), h = d.height(), cx = w / 2;
  d.fillScreen(colour);
  d.setTextDatum(middle_center);
  d.setTextColor(TFT_WHITE, colour);
  d.setFont(&fonts::FreeSansBold24pt7b);
  float scale = w < 200 ? 1.0f : 2.0f;
  d.setTextSize(scale);
  // A longer word ("Problem") at the size "Yes" gets would run off the screen: as big as fits.
  while (scale > 1.0f && d.textWidth(said) > w - 16) { scale -= 0.25f; d.setTextSize(scale); }
  if (w < 200 && d.textWidth(said) > w - 4) d.setFont(&fonts::FreeSansBold12pt7b);
  d.drawString(said, cx, h * 105 / 240);
  d.setTextSize(1);
  if (line.length()) {
    d.setFont(w < 200 ? (const lgfx::IFont *)&fonts::Font0 : (const lgfx::IFont *)&fonts::FreeSans9pt7b);
    d.drawString(line, cx, h * 205 / 240);
  }
}

// ---- a press -------------------------------------------------------------------------------------------------------------
String sentLine(const nimrod::Sent &s) {
  if (s.http == 200) return s.screens > 0 ? String("Sent to ") + s.screens + (s.screens == 1 ? " screen" : " screens") : "No screen is on";
  if (s.http == 403) return "Not allowed: connect again";
  if (s.http == 429) return "Slower, please";
  return "Not sent";
}

void act(const char *word, const char *said, uint16_t colour) {
  Serial.printf("Nimrod buttons: %s\n", word);
  knock.spoil(millis());   // a word in between: the count starts over
  bright();
  bool sending = nimrod::paired() && nimrod::online();
  // Just out of standby, the Wi-Fi is joining again: the word now, and sent once it is back (up to WAKE_JOIN_MS).
  const bool joining = !sending && nimrod::paired() && wifiResumedAt && millis() - wifiResumedAt < WAKE_JOIN_MS;
  showWord(said, colour, sending || joining ? "Sending..." : "");
  bool spoke = false;
  if (speakMode == SPEAK_ALWAYS || (speakMode == SPEAK_NO_SCREEN && !sending && !joining)) { nimrod::say(word, LOUDNESS[loud]); spoke = true; }
  if (joining) {
    while (!nimrod::online() && millis() - wifiResumedAt < WAKE_JOIN_MS) delay(50);
    sending = nimrod::online();
    if (!sending) {   // away from its Wi-Fi: the portable one, as it always is there
      if (!spoke && speakMode == SPEAK_NO_SCREEN) nimrod::say(word, LOUDNESS[loud]);
      showWord(said, colour, "");
      return;
    }
  }
  if (!sending) return;
  nimrod::Sent s = nimrod::press("buttons", word, SEND_WAIT_MS);
  if (!spoke && speakMode == SPEAK_NO_SCREEN && !(s.http == 200 && s.screens > 0)) nimrod::say(word, LOUDNESS[loud]);
  showWord(said, colour, sentLine(s));
}

#include "play_view.h"   // (2027-01-01) Brick breaker

// ---- THE POWER BUTTON HELD (2027-01-01) ------------------------------------------------------------------------------------
// Held about 4 seconds, the Core2's power chip switched the box off by itself, and a button held by accident is ordinary
// use. Mike was asked whether it should start the box again instead, and said to go ahead. The Core2 v1.1's chip (AXP2101)
// does either: register 0x22, bit 1 is "the held power key counts", bit 0 is "start again" (1) or "switch off" (0), as
// XPowersLib's enableLongPressShutdown and setLongPressRestart have it. Then "Turn off" in the settings is the way to
// switch it off. The older Core2's chip (AXP192) has no such choice, so there it stays off, and the item is not shown.
bool holdRestarts = false;
void setHoldRestarts() {
  if (!hasPowerButton() || M5.Power.getType() != m5::Power_Class::pmic_t::pmic_axp2101) return;
  const uint8_t reg = 0x22, bits = 0x03;
  holdRestarts = M5.Power.Axp2101.bitOn(reg, bits) && (M5.Power.Axp2101.readRegister8(reg) & bits) == bits;
  Serial.printf("Nimrod buttons: the power button held %s\n", holdRestarts ? "starts it again" : "switches it off");
}

// ---- the settings --------------------------------------------------------------------------------------------------------
void saveSettings() {
  local.putBool("swapped", swapped);
  local.putInt("speak", speakMode);
  local.putInt("loud", loud);
  local.putBool("wheelFlip", wheelFlip);
  local.putInt("joyTurn", joyTurn);
  local.putInt("screenAs", screenAs);
  local.putInt("bright", brightStep);
  local.putInt("off", offStep);
  local.putInt("playWay", playWay);
  local.putInt("playSpeed", playSpeed);
}

String itemLine(int it) {
  switch (it) {
    case I_PLAY: return "Play Brick breaker";
    case I_WAY: return String("Paddle rolls: ") + WAY_NAME[playWay];
    case I_BALL: return String("Ball: ") + BALL_NAME[playSpeed];
    case I_SPEAK: return String("Speak: ") + SPEAK_NAME[speakMode];
    case I_LOUD: return String("Loudness: ") + LOUDNESS_NAME[loud];
    case I_BRIGHT: return String("Brightness: ") + BRIGHT_NAME[brightStep];
    case I_OFF: return String("Screen off: ") + OFF_NAME[offStep];
    case I_SCREEN: {
      if (screenAs == SCREEN_NOTHING) return "Pressing the screen: nothing";
      const bool yes = (screenAs == SCREEN_BLUE) != swapped;
      return String("Pressing the screen: the ") + (screenAs == SCREEN_BLUE ? "blue" : "red") + " button (" + (yes ? "Yes" : "No") + ")";
    }
    case I_SWAP: return swapped ? "Colours: red is Yes" : "Colours: blue is Yes";
    case I_WHEEL: return wheelFlip ? "Swap the wheel: swapped" : "Swap the wheel: as it came";
    case I_JOY: return String("Joystick turned: ") + (joyTurn * 90) + " degrees";
    case I_CONNECT: return nimrod::paired() ? String("Connected: ") + nimrod::personName() : "Connect to Nimrod";
    case I_FORGET: return "Forget Wi-Fi and pairing";
    case I_TURNOFF: return "Turn off";
    default: return "Done";
  }
}

void connectNow() {
  nimrod::face("Connect to Nimrod", "Hold " + String(hostButtonName()), "to stop");
  delay(1200);
  bool ok = nimrod::connect(chooseByButtons, hostHeld);
  while (hostHeld()) delay(10);
  nimrod::face(ok ? "Connected" : "Not connected", ok ? nimrod::personName() : "It still works", ok ? "" : "on its own");
  delay(1500);
}

void settings() {
  int items[I_DONE + 1];
  int n = 0;
  if (nimrod::canSpeak()) { items[n++] = I_SPEAK; items[n++] = I_LOUD; }
  items[n++] = I_BRIGHT; items[n++] = I_OFF;
  items[n++] = I_SCREEN;
  if (nports) items[n++] = I_SWAP;
  if (hasScroll) items[n++] = I_WHEEL;
  if (hasJoy) items[n++] = I_JOY;
  if (canPlay()) { items[n++] = I_PLAY; items[n++] = I_WAY; items[n++] = I_BALL; }
  items[n++] = I_CONNECT; items[n++] = I_FORGET;
  if (holdRestarts) items[n++] = I_TURNOFF;
  items[n++] = I_DONE;
  int i = 0;
  while (hostHeld() || screenDown()) delay(10);
  waitLetGo();
  uint32_t idleFrom = millis();
  while (millis() - idleFrom < MENU_IDLE_MS) {
    nimrod::face("Settings", itemLine(items[i]), menuHint("choose"), String(i + 1) + " of " + n);
    int p = 0;
    while (!(p = menuPress()) && millis() - idleFrom < MENU_IDLE_MS) delay(10);
    if (!p || p == 3) break;   // 3: held very long; the loop says it as its word
    idleFrom = millis();
    if (p == 1) { waitLetGo(); i = (i + 1) % n; continue; }
    waitLetGo();
    switch (items[i]) {
      // red, then blue, then nothing: one press away from either word, two from nothing.
      case I_SCREEN: screenAs = screenAs == SCREEN_RED ? SCREEN_BLUE : screenAs == SCREEN_BLUE ? SCREEN_NOTHING : SCREEN_RED; saveSettings(); break;
      case I_PLAY: playBricks(); ready(); return;
      case I_WAY: playWay = 1 - playWay; saveSettings(); break;
      case I_BALL: playSpeed = (playSpeed + 1) % 3; saveSettings(); break;
      case I_SPEAK: speakMode = (speakMode + 1) % 3; saveSettings(); break;
      case I_LOUD: loud = (loud + 1) % 3; saveSettings(); nimrod::say("yes", LOUDNESS[loud]); break;
      // Shown at once, so the choice is made by looking.
      case I_BRIGHT: brightStep = (brightStep + 1) % 3; saveSettings(); M5.Display.setBrightness(BRIGHT[brightStep]); break;
      case I_OFF: offStep = (offStep + 1) % 4; saveSettings(); break;
      case I_SWAP: swapped = !swapped; saveSettings(); break;
      case I_WHEEL: wheelFlip = !wheelFlip; saveSettings(); break;
      case I_JOY: joyTurn = (joyTurn + 1) % 4; saveSettings(); break;
      case I_CONNECT: if (!nimrod::paired()) connectNow(); break;
      case I_FORGET: nimrod::forgetAll(); break;   // starts again
      case I_TURNOFF: nimrod::face("Turning off", "Press the power button", "to turn it on"); delay(1500); useSave(); M5.Power.powerOff(); break;
      default: ready(); return;
    }
  }
  ready();
}

// ---- start and loop ------------------------------------------------------------------------------------------------------
void setup() {
  auto cfg = M5.config();
  cfg.serial_baudrate = 115200;   // the USB setup (Improv) talks at this rate; M5Unified does not open it unasked
  M5.begin(cfg);
  setHoldRestarts();
  findUnits();   // before the ports: a port with a unit on it is the unit's
  findPorts();
  local.begin("buttons", false);
  brightStep = constrain(local.getInt("bright", 1), 0, 2);
  offStep = constrain(local.getInt("off", 1), 0, 3);
  M5.Display.setBrightness(BRIGHT[brightStep]);
  swapped = local.getBool("swapped", false);
  speakMode = constrain(local.getInt("speak", SPEAK_ALWAYS), 0, 2);
  loud = constrain(local.getInt("loud", 1), 0, 2);
  playWay = constrain(local.getInt("playWay", 0), 0, 1);
  playSpeed = constrain(local.getInt("playSpeed", 0), 0, 2);
  wheelFlip = local.getBool("wheelFlip", false);
  joyTurn = constrain(local.getInt("joyTurn", 0), 0, 3);
  // A unit's own answer, kept across installs: saved the first time it starts (the older on/off setting read as red/nothing).
  if (local.isKey("screenAs")) screenAs = constrain(local.getInt("screenAs", SCREEN_DEFAULT), 0, 2);
  else {
    screenAs = local.isKey("screenRed") ? (local.getBool("screenRed", true) ? SCREEN_RED : SCREEN_NOTHING) : SCREEN_DEFAULT;
    local.putInt("screenAs", screenAs);
  }
  nimrod::begin({ "Nimrod buttons", "Nimrod buttons setup", "https://nimrodecosystem.com", false });
  if (!nports && !hasScroll && !hasJoy) { nimrod::face("No button port", "This host has no", "port for the button"); while (true) delay(1000); }
  if (hasScroll || hasJoy) Serial.printf("Nimrod buttons: %s%s on the I2C port (pins %d, %d)\n", hasScroll ? "a Scroll unit " : "",
                                         hasJoy ? "a Joystick 2 " : "", i2cSda, i2cScl);
  String saved = local.getString("port", "");
  for (int i = 0; i < nports; i++) if (saved == ports[i].name) usePort(i);
  // One line over USB, for whoever is looking: each port's pins and how they rest, and which one is in use.
  for (int i = 0; i < nports; i++)
    Serial.printf("Nimrod buttons: Port %s red pin %d rests %s, blue pin %d rests %s%s\n", ports[i].name, ports[i].red, ports[i].idleRed ? "high" : "low",
                  ports[i].blue, ports[i].idleBlue ? "high" : "low", i == active ? " (in use)" : "");
  // The last battery run, kept in flash (0.3.6): told now, so a restart from opening the USB port does not lose it.
  useLoad();
  useTell("saved");
  nimrod::startWiFi();
  if (nimrod::resumeSetup()) connectNow();   // the setup page saved a network: on to pairing
  ready();
}

uint32_t aDownAt = 0;

void loop() {
  update();
  // The site's "Add a device" page, over the USB cable: the Wi-Fi, then the link that pairs it.
  if (nimrod::serveUsb(chooseByButtons, hostHeld)) { ready(); return; }
  // The settings. Another host: its own button held.
  // The Core2: three short presses of its power button for the game, five for the settings. One only lights the screen.
  if (hasPowerButton()) {
    if (powerClicked) { powerClicked = false; bright(); }
    const int k = knock.opened(millis());
    if (k == KnockCode::GAME && canPlay()) { playBricks(); ready(); knock.clear(); return; }
    if (k == KnockCode::SETTINGS) { settings(); knock.clear(); return; }
  } else if (!screenOn()) {
    if (M5.BtnA.wasPressed()) aDownAt = millis();
    if (M5.BtnA.isPressed() && aDownAt && millis() - aDownAt >= MENU_MS) { aDownAt = 0; bright(); settings(); return; }
  }
  idleLight();
  measureUse();
  rescanUnits();
  standbyStep();   // asleep here until a touch or the next look at the buttons, when on its battery with the screen off
  // A Scroll unit or joystick: its word, once per push (it must come back, or the wheel be still, before the next).
  const char *u = unitWord();
  if (u) {
    if (!strcmp(u, "yes")) act("yes", "Yes", yesColour());
    else if (!strcmp(u, "no")) act("no", "No", noColour());
    else if (!strcmp(u, "other")) act("other", "Other", COL_PURPLE);
    else act("problem", "Problem", COL_ORANGE);
    waitLetGo();
    return;
  }
  // The dual button. A press must still be down after the bounce time (a blip on a pin with no pull-up is not a person);
  // then the other one down within BOTH_MS of the first makes it Other.
  if (active >= 0) lookForPort();   // the cable moved to another port
  bool y = yesDown(), n = noDown();
  if (!y && !n) {
    if (!M5.BtnA.isPressed() && nimrod::serveUpdate()) ready();   // (2026-12-27) a new program over Wi-Fi
    delay(5);
    return;
  }
  uint32_t t0 = millis();
  delay(DEBOUNCE_MS);
  bool y2 = yesDown(), n2 = noDown();
  if (!y2 && !n2) return;
  bool firstYes = y2 && (y || !n2);
  bool other = y2 && n2;
  while (!other && millis() - t0 < BOTH_MS) {
    if (firstYes ? noDown() : yesDown()) other = true;
    delay(2);
  }
  if (other) act("other", "Other", COL_PURPLE);
  else if (firstYes) act("yes", "Yes", yesColour());
  else act("no", "No", noColour());
  // One word per press: wait for both to be let go (a screen held very long, with no power button: the settings).
  if (waitLetGoOrMenu()) { bright(); settings(); }
}
