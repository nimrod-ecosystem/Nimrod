// core2_buttons.ino - THE MINI DUAL BUTTON ON A CORE2: Yes, No and Other, sent to a person's screens (rows 2.413, 2.424;
// notes HQ 1 and HR 5).
//
// Mike, 2026-12-04: "Blue button (farther from cable) = Yes (spoken out loud and shown on screen). Red = No. It's okay if
// code has to guess at which is which and then swap them later. If possible, I'd like pressing both buttons to say
// other." Then (HR 5): the buttons act on the module that is selected on the screen. That part is the screen's
// (web/client/buttons_host.js); this device only says which word: yes, no or other (web/server/drive.py DEVICE_WORDS).
//
// COMPILED, NOT YET RUN (2026-12-04; M5Stack board package 3.3.10, M5Unified 0.3.1). Nobody has flashed it. From the
// public repo's root:
//   arduino-cli compile -b m5stack:esp32:m5stack_core2 --library firmware/nimrod_device firmware/core2_buttons
//   arduino-cli upload  -p COMn -b m5stack:esp32:m5stack_core2 firmware/core2_buttons
// (Its default layout already has a 6.5 MB app, so no layout option is needed, unlike the Dial.)
//
// WHY WI-FI, argued (Code's call, on Mike's list). The Core2 is a classic ESP32 with no USB of its own (a USB-serial
// chip), so it cannot be a USB keyboard like the Dial's first firmware. FOR a Bluetooth keyboard: nothing to pair with
// the site. AGAINST, and it wins: a keyboard sends keys, while "act on the selected module" is decided on the screen,
// and Wi-Fi with the site's pairing is the same road the wireless Dial takes, so the two share one library
// (firmware/nimrod_device).
//
// THE WIRING (M5Stack's Unit Dual Button page, 2026-12-04): Port B; yellow = the red button, white = the blue one. On the
// Core2's Port B yellow is G26 and white is G36 (M5Stack's Core2 page). G36 is input-only with no pull-up of its own, and
// M5Stack's page does not say whether the unit has one, so the firmware does not assume a level: it reads each button's
// resting level when it starts (nobody pressing) and calls the other level "pressed". If the colours turn out the other
// way round, a long press on the Core2's left touch button swaps them, and it is remembered.
//
// THE CORE2'S OWN TOUCH BUTTONS (below its screen): left held 2 s swaps which is Yes; middle held FORGET_MS forgets the
// pairing; middle held while it starts forgets the Wi-Fi too. Choosing whose screens: left and right move, middle picks.
//
// THE NUMBERS HERE (Rule 1, argued; each belongs in a setting once a device reads its settings from the site):
//   BOTH_MS 250    how close together the two presses must start to be "Other". FOR shorter: a single press is sent
//                  sooner (it waits this long to know it is single). FOR longer: a hand that is not quick still makes
//                  "both". A quarter of a second is about how far apart two fingers land when they mean "together".
//   DEBOUNCE_MS 30 a press shorter than this is contact bounce, not a person.
//   SWAP_MS 2000, FORGET_MS 8000  long enough that a hand resting on the screen does not do them.

#include <M5Unified.h>
#include <NimrodDevice.h>
#include <Preferences.h>

const int PIN_RED = 26;    // yellow wire
const int PIN_BLUE = 36;   // white wire
const uint32_t BOTH_MS = 250;
const uint32_t DEBOUNCE_MS = 30;
const uint32_t SWAP_MS = 2000;
const uint32_t FORGET_MS = 8000;

Preferences local;
bool swapped = false;
int idleRed = HIGH, idleBlue = HIGH;

int chooseByTouch(const String *names, int n) {
  int i = 0;
  nimrod::face("Whose screens?", names[0], "Left / right, then middle", String(1) + " of " + n);
  while (true) {
    M5.update();
    int ni = i;
    if (M5.BtnA.wasClicked()) ni = (i + n - 1) % n;
    if (M5.BtnC.wasClicked()) ni = (i + 1) % n;
    if (M5.BtnB.wasClicked()) return i;
    if (ni != i) { i = ni; nimrod::face("Whose screens?", names[i], "Left / right, then middle", String(i + 1) + " of " + n); }
    delay(10);
  }
}

int idleLevel(int pin) {
  int hi = 0;
  for (int k = 0; k < 40; k++) { hi += digitalRead(pin) == HIGH; delay(2); }
  return hi >= 20 ? HIGH : LOW;
}
bool down(int pin, int idle) { return digitalRead(pin) != idle; }
// Which physical button is Yes: the blue, unless swapped.
bool yesDown() { return swapped ? down(PIN_RED, idleRed) : down(PIN_BLUE, idleBlue); }
bool noDown() { return swapped ? down(PIN_BLUE, idleBlue) : down(PIN_RED, idleRed); }

void showWord(const char *w) {
  auto &d = M5.Display;
  d.fillScreen(TFT_BLACK);
  d.setTextDatum(middle_center);
  d.setTextColor(TFT_WHITE, TFT_BLACK);
  d.setFont(&fonts::FreeSansBold24pt7b);
  d.drawString(w, d.width() / 2, d.height() / 2 - 20);
}
void ready() {
  nimrod::face(nimrod::personName().length() ? nimrod::personName() : String("Ready"),
               swapped ? "Red is Yes, blue is No" : "Blue is Yes, red is No", "Both together: Other", "");
}
void send(const char *word, const char *said) {
  showWord(said);
  nimrod::Sent s = nimrod::press("buttons", word);
  delay(250);
  nimrod::showSent(String(said), s);
}

void setup() {
  auto cfg = M5.config();
  M5.begin(cfg);
  pinMode(PIN_RED, INPUT_PULLUP);
  pinMode(PIN_BLUE, INPUT);       // G36: input only, no pull-up on the chip
  M5.update();
  local.begin("buttons", false);
  swapped = local.getBool("swapped", false);
  nimrod::begin({ "Nimrod buttons", "Nimrod buttons setup", "https://nimrodecosystem.com", M5.BtnB.isPressed() });
  nimrod::ensureReady(chooseByTouch);
  idleRed = idleLevel(PIN_RED);
  idleBlue = idleLevel(PIN_BLUE);
  ready();
}

uint32_t bDownAt = 0, aDownAt = 0;
bool bDone = false, aDone = false;

void loop() {
  M5.update();
  if (!nimrod::online()) { nimrod::rejoin(); ready(); }
  // The Core2's own touch buttons: swap, and forget.
  if (M5.BtnA.wasPressed()) { aDownAt = millis(); aDone = false; }
  if (M5.BtnA.isPressed() && !aDone && millis() - aDownAt >= SWAP_MS) {
    aDone = true;
    swapped = !swapped;
    local.putBool("swapped", swapped);
    ready();
  }
  if (M5.BtnB.wasPressed()) { bDownAt = millis(); bDone = false; }
  if (M5.BtnB.isPressed() && !bDone && millis() - bDownAt >= FORGET_MS) { bDone = true; nimrod::forgetPairing(); }
  // The dual button. A press must still be down after the bounce time (a blip on a pin with no pull-up is not a person);
  // then the other one down within BOTH_MS of the first makes it Other.
  bool y = yesDown(), n = noDown();
  if (!y && !n) { delay(5); return; }
  uint32_t t0 = millis();
  delay(DEBOUNCE_MS);
  bool y2 = yesDown(), n2 = noDown();
  if (!y2 && !n2) return;
  bool firstYes = y2 && (y || !n2);
  bool other = y2 && n2;
  while (!other && millis() - t0 < BOTH_MS) {
    if (firstYes ? noDown() : yesDown()) other = true;
    delay(2);
  }  if (other) send("other", "Other");
  else if (firstYes) send("yes", "Yes");
  else send("no", "No");
  while (yesDown() || noDown()) delay(5);   // one word per press: wait for both to be let go
  delay(DEBOUNCE_MS);
}
