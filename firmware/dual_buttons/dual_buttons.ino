// dual_buttons.ino - THE MINI DUAL BUTTON ON ANY M5STACK HOST: Yes, No and Other, sent to a person's screens over Wi-Fi
// (rows 2.413, 2.415, 2.424, 2.441; notes HQ, HR 5, HU). Replaces core2_buttons, which only knew the Core2: Mike wants to
// "mix and match all these M5 units" (row 2.415), so the same firmware runs on the Core2, the AtomS3R and the Dial.
//
// Mike, 2026-12-04: "Blue button (farther from cable) = Yes (spoken out loud and shown on screen). Red = No. ... pressing both
// buttons to say other." What a word then DOES is the screen's (web/client/buttons_host.js): on the AAC board Yes, No and
// Other; on music and the like play or pause, next, previous; in the Dial's menus Select, Back, Home. This device only says
// which word (web/server/drive.py DEVICE_WORDS).
//
// COMPILED, NOT YET RUN (2026-12-04; M5Stack board package 3.3.10, M5Unified 0.3.1). From the public repo's root, for the
// host the button is plugged into:
//   Core2:   arduino-cli compile -b m5stack:esp32:m5stack_core2 --library firmware/nimrod_device firmware/dual_buttons
//   AtomS3R: arduino-cli compile -b m5stack:esp32:m5stack_atoms3r --board-options FlashSize=8M,PartitionScheme=default_8MB --library firmware/nimrod_device firmware/dual_buttons
//   Dial:    arduino-cli compile -b m5stack:esp32:m5stack_dial --board-options FlashSize=8M,PartitionScheme=default_8MB --library firmware/nimrod_device firmware/dual_buttons
// and `upload -p COMn` with the same board and options.
//
// SETTING IT UP (the shared steps are NimrodDevice's): join "Nimrod buttons setup" on a phone and give it the home Wi-Fi;
// type the code it shows at nimrodecosystem.com/pair, signed in; then choose whose screens WITH THE DUAL BUTTON ITSELF:
// red shows the next name, blue chooses it. So it works the same on a host with one button of its own (the AtomS3R, the
// Dial) as on one with three (the Core2).
//
// WHERE THE BUTTON IS PLUGGED: Port B when the host has one (the Core2, the Dial), else its only port (the AtomS3R's).
// M5Stack's Unit Dual Button page: yellow wire = the red button, white = the blue one. M5Unified names a port's pins
// pin 1 (white) and pin 2 (yellow) on every host, so red = pin 2 and blue = pin 1 wherever it is plugged. Whether the unit
// has pull-ups M5Stack does not say (and the Core2's G36 has none of its own), so each button's resting level is read at
// start-up, nobody pressing, and the other level is "pressed". If the colours are the wrong way round anyway: hold the
// host's own button for SWAP_MS, and it is remembered.
//
// THE HOST'S OWN BUTTON (the Core2's left touch button, the AtomS3R's screen, the Dial's knob): held SWAP_MS swaps which
// is Yes; held FORGET_MS forgets the pairing; held while it starts forgets the Wi-Fi too.
//
// THE NUMBERS HERE (Rule 1, argued; each belongs in a setting once a device reads its settings from the site):
//   BOTH_MS 250    how close together the two presses must start to be "Other". FOR shorter: a single press is sent
//                  sooner (it waits this long to know it is single). FOR longer: a hand that is not quick still makes
//                  "both". A quarter of a second is about how far apart two fingers land when they mean "together".
//   DEBOUNCE_MS 30 a press shorter than this is contact bounce, not a person.
//   SWAP_MS 2000, FORGET_MS 8000  long enough that a hand resting on the host does not do them.

#include <M5Unified.h>
#include <NimrodDevice.h>
#include <Preferences.h>

const uint32_t BOTH_MS = 250;
const uint32_t DEBOUNCE_MS = 30;
const uint32_t SWAP_MS = 2000;
const uint32_t FORGET_MS = 8000;

Preferences local;
bool swapped = false;
int pinRed = -1, pinBlue = -1;
int idleRed = HIGH, idleBlue = HIGH;

// Port B if the host has one, else Port A (pin 2 is the yellow wire, pin 1 the white).
void findPins() {
  int b1 = M5.getPin(m5::pin_name_t::port_b_pin1), b2 = M5.getPin(m5::pin_name_t::port_b_pin2);
  if (b1 >= 0 && b2 >= 0) { pinBlue = b1; pinRed = b2; return; }
  pinBlue = M5.getPin(m5::pin_name_t::port_a_pin1);
  pinRed = M5.getPin(m5::pin_name_t::port_a_pin2);
}

int idleLevel(int pin) {
  int hi = 0;
  for (int k = 0; k < 40; k++) { hi += digitalRead(pin) == HIGH; delay(2); }
  return hi >= 20 ? HIGH : LOW;
}
bool down(int pin, int idle) { return pin >= 0 && digitalRead(pin) != idle; }
bool blueDown() { return down(pinBlue, idleBlue); }
bool redDown() { return down(pinRed, idleRed); }
// Which physical button is Yes: the blue, unless swapped.
bool yesDown() { return swapped ? redDown() : blueDown(); }
bool noDown() { return swapped ? blueDown() : redDown(); }

void waitLetGo() { while (blueDown() || redDown()) delay(5); delay(DEBOUNCE_MS); }

// Whose screens, with the Dual Button: red the next name, blue chooses.
int chooseByButtons(const String *names, int n) {
  int i = 0;
  nimrod::face("Whose screens?", names[0], "Red: next.  Blue: this one", String(1) + " of " + n);
  waitLetGo();
  while (true) {
    if (redDown()) {
      i = (i + 1) % n;
      nimrod::face("Whose screens?", names[i], "Red: next.  Blue: this one", String(i + 1) + " of " + n);
      waitLetGo();
    }
    if (blueDown()) { waitLetGo(); return i; }
    delay(10);
  }
}

void showWord(const char *w) {
  auto &d = M5.Display;
  d.fillScreen(TFT_BLACK);
  d.setTextDatum(middle_center);
  d.setTextColor(TFT_WHITE, TFT_BLACK);
  d.setFont(d.width() < 200 ? &fonts::FreeSansBold12pt7b : &fonts::FreeSansBold24pt7b);
  d.drawString(w, d.width() / 2, d.height() / 2);
}
void ready() {
  nimrod::face(nimrod::personName().length() ? nimrod::personName() : String("Ready"),
               swapped ? "Red: Yes. Blue: No" : "Blue: Yes. Red: No", "Both: Other", "");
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
  findPins();
  if (pinRed >= 0) pinMode(pinRed, INPUT_PULLUP);
  if (pinBlue >= 0) pinMode(pinBlue, pinBlue >= 34 && pinBlue <= 39 ? INPUT : INPUT_PULLUP);   // 34-39: input only, no pull-up
  delay(50);
  idleRed = pinRed >= 0 ? idleLevel(pinRed) : HIGH;
  idleBlue = pinBlue >= 0 ? idleLevel(pinBlue) : HIGH;
  M5.update();
  local.begin("buttons", false);
  swapped = local.getBool("swapped", false);
  nimrod::begin({ "Nimrod buttons", "Nimrod buttons setup", "https://nimrodecosystem.com", M5.BtnA.isPressed() });
  if (pinRed < 0 || pinBlue < 0) { nimrod::face("No button port", "This host has no", "port for the button"); while (true) delay(1000); }
  nimrod::ensureReady(chooseByButtons);
  ready();
}

uint32_t aDownAt = 0;
bool aSwapped = false, aForgot = false;

void loop() {
  M5.update();
  if (!nimrod::online()) { nimrod::rejoin(); ready(); }
  // The host's own button: swap (held SWAP_MS), forget the pairing (held FORGET_MS).
  if (M5.BtnA.wasPressed()) { aDownAt = millis(); aSwapped = aForgot = false; }
  if (M5.BtnA.isPressed()) {
    uint32_t held = millis() - aDownAt;
    if (!aForgot && held >= FORGET_MS) { aForgot = true; nimrod::forgetPairing(); }
    else if (!aSwapped && held >= SWAP_MS) { aSwapped = true; swapped = !swapped; local.putBool("swapped", swapped); ready(); }
  }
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
  }
  if (other) send("other", "Other");
  else if (firstYes) send("yes", "Yes");
  else send("no", "No");
  waitLetGo();   // one word per press: wait for both to be let go
}
