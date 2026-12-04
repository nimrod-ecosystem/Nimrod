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
// SETTINGS: HOLD THE HOST'S OWN BUTTON (the Core2's left touch button under the screen, the AtomS3R's screen, the Dial's
// knob) for MENU_MS. Then red shows the next setting and blue chooses it: Speak (always / only when no screen hears it /
// never), Loudness, Swap colours, Connect to Nimrod, Forget Wi-Fi and pairing, Done. With no press for MENU_IDLE_MS it
// closes by itself, so it is never left open on somebody who cannot close it.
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
//   DIM_MS 60 s     the screen dims after a minute with no press (the word stays readable), to keep a carried battery;
//                   any press brightens it. FOR longer: a doctor glancing back later sees it brighter.
//   LOUDNESS 96 / 160 / 255  quiet, medium (the default), loud, on M5Unified's 0-255. The Core2's speaker is a small one:
//                   medium is a room's conversation, loud is for across a room. Each is a setting, so none is fixed.
//   SPEAK default "always": the device says the word even when it also reaches a screen. AGAINST: two voices when the
//                   screen is in the same room. FOR (why it is the default): "only when no screen hears it" goes quiet
//                   whenever a screen is on ANYWHERE, e.g. her room's screen while she is in therapy down the hall, and
//                   then the person next to her hears nothing. A second voice is a smaller failure than none.
//   COLOURS: the word fills the screen in the colour of the button that means it (blue, red; purple, the two together,
//                   for Other), so the person pressing sees the link; white text on all three.

#include <M5Unified.h>
#include <NimrodDevice.h>
#include <Preferences.h>

const uint32_t BOTH_MS = 250;
const uint32_t DEBOUNCE_MS = 30;
const uint32_t MENU_MS = 2000;
const uint32_t MENU_IDLE_MS = 30000;
const uint32_t SEND_WAIT_MS = 3000;
const uint32_t DIM_MS = 60000;
const uint8_t LOUDNESS[] = { 96, 160, 255 };
const char *LOUDNESS_NAME[] = { "Quiet", "Medium", "Loud" };
enum Speak { SPEAK_ALWAYS = 0, SPEAK_NO_SCREEN = 1, SPEAK_NEVER = 2 };
enum Item { I_SPEAK, I_LOUD, I_SWAP, I_CONNECT, I_FORGET, I_DONE };
const char *SPEAK_NAME[] = { "Always", "Only with no screen", "Never" };
const uint16_t COL_BLUE = 0x1A9F, COL_RED = 0xC8A3, COL_PURPLE = 0x780F;   // RGB565

Preferences local;
bool swapped = false;
int speakMode = SPEAK_ALWAYS, loud = 1;
int pinRed = -1, pinBlue = -1;
int idleRed = HIGH, idleBlue = HIGH;
uint8_t brightness = 128;
uint32_t lastPress = 0;
bool dimmed = false;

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

int idleLevel(int pin) {
  int hi = 0;
  for (int k = 0; k < 40; k++) { hi += digitalRead(pin) == HIGH; delay(2); }
  return hi >= 20 ? HIGH : LOW;
}

void addPort(const char *name, m5::pin_name_t redPin, m5::pin_name_t bluePin) {
  int r = M5.getPin(redPin), b = M5.getPin(bluePin);
  if (r < 0 || b < 0 || r == b) return;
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
bool down(int pin, int idle) { return pin >= 0 && digitalRead(pin) != idle; }
// Until a press has found the port, every check for a press looks for it (so the settings and the chooser find it too).
bool blueDown() { if (active < 0) lookForPort(); return down(pinBlue, idleBlue); }
bool redDown() { if (active < 0) lookForPort(); return down(pinRed, idleRed); }
// Which physical button is Yes: the blue, unless swapped.
bool yesDown() { return swapped ? redDown() : blueDown(); }
bool noDown() { return swapped ? blueDown() : redDown(); }
uint16_t yesColour() { return swapped ? COL_RED : COL_BLUE; }
uint16_t noColour() { return swapped ? COL_BLUE : COL_RED; }

void waitLetGo() { while (blueDown() || redDown()) delay(5); delay(DEBOUNCE_MS); }

// The host's own button held: "stop" for a setup step (NimrodDevice's Cancel).
bool hostHeld() { M5.update(); return M5.BtnA.isPressed(); }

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

// ---- the screen ----------------------------------------------------------------------------------------------------------
const char *hostButtonName() {
  switch (M5.getBoard()) {
    case m5::board_t::board_M5StackCore2: return "the left button";
    case m5::board_t::board_M5Dial: return "the knob";
    default: return "the screen";
  }
}

String status() {
  String s;
  if (nimrod::paired()) s = nimrod::online() ? nimrod::personName() + ": connected" : "On its own (no Wi-Fi)";
  else s = "On its own";
  int bat = M5.Power.getBatteryLevel();
  if (bat >= 0 && bat <= 100) s += String("   ") + bat + "%";
  return s;
}

void bright() {
  if (dimmed) { M5.Display.setBrightness(brightness); dimmed = false; }
  lastPress = millis();
}

void ready() {
  bright();
  auto &d = M5.Display;
  const int w = d.width(), h = d.height(), cx = w / 2;
  const bool small = w < 200;
  d.fillScreen(TFT_BLACK);
  d.setTextDatum(middle_center);
  d.setFont(small ? &fonts::FreeSansBold9pt7b : &fonts::FreeSansBold18pt7b);
  d.setTextColor(yesColour(), TFT_BLACK);
  d.drawString(swapped ? "Red: Yes" : "Blue: Yes", cx, h * 60 / 240);
  d.setTextColor(noColour(), TFT_BLACK);
  d.drawString(swapped ? "Blue: No" : "Red: No", cx, h * 110 / 240);
  d.setTextColor(TFT_WHITE, TFT_BLACK);
  d.drawString("Both: Other", cx, h * 160 / 240);
  d.setFont(small ? (const lgfx::IFont *)&fonts::Font0 : (const lgfx::IFont *)&fonts::FreeSans9pt7b);
  d.setTextColor(0xAD55, TFT_BLACK);
  d.drawString(active < 0 ? String("Press the red button once to begin") : status(), cx, h * 205 / 240);
  if (!small) d.drawString(String("Settings: hold ") + hostButtonName(), cx, h * 228 / 240);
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
  bright();
  const bool sending = nimrod::paired() && nimrod::online();
  showWord(said, colour, sending ? "Sending..." : "");
  if (speakMode == SPEAK_ALWAYS || (speakMode == SPEAK_NO_SCREEN && !sending)) nimrod::say(word, LOUDNESS[loud]);
  if (!sending) return;
  nimrod::Sent s = nimrod::press("buttons", word, SEND_WAIT_MS);
  if (speakMode == SPEAK_NO_SCREEN && !(s.http == 200 && s.screens > 0)) nimrod::say(word, LOUDNESS[loud]);
  showWord(said, colour, sentLine(s));
}

// ---- the settings --------------------------------------------------------------------------------------------------------
void saveSettings() {
  local.putBool("swapped", swapped);
  local.putInt("speak", speakMode);
  local.putInt("loud", loud);
}

String itemLine(int it) {
  switch (it) {
    case I_SPEAK: return String("Speak: ") + SPEAK_NAME[speakMode];
    case I_LOUD: return String("Loudness: ") + LOUDNESS_NAME[loud];
    case I_SWAP: return swapped ? "Colours: red is Yes" : "Colours: blue is Yes";
    case I_CONNECT: return nimrod::paired() ? String("Connected: ") + nimrod::personName() : "Connect to Nimrod";
    case I_FORGET: return "Forget Wi-Fi and pairing";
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
  int items[6];
  int n = 0;
  if (nimrod::canSpeak()) { items[n++] = I_SPEAK; items[n++] = I_LOUD; }
  items[n++] = I_SWAP; items[n++] = I_CONNECT; items[n++] = I_FORGET; items[n++] = I_DONE;
  int i = 0;
  while (hostHeld()) delay(10);
  waitLetGo();
  uint32_t idleFrom = millis();
  while (millis() - idleFrom < MENU_IDLE_MS) {
    nimrod::face("Settings", itemLine(items[i]), "Red: next.  Blue: choose", String(i + 1) + " of " + n);
    while (!redDown() && !blueDown() && millis() - idleFrom < MENU_IDLE_MS) { M5.update(); delay(10); }
    if (millis() - idleFrom >= MENU_IDLE_MS) break;
    idleFrom = millis();
    if (redDown()) { waitLetGo(); i = (i + 1) % n; continue; }
    waitLetGo();
    switch (items[i]) {
      case I_SPEAK: speakMode = (speakMode + 1) % 3; saveSettings(); break;
      case I_LOUD: loud = (loud + 1) % 3; saveSettings(); nimrod::say("yes", LOUDNESS[loud]); break;
      case I_SWAP: swapped = !swapped; saveSettings(); break;
      case I_CONNECT: if (!nimrod::paired()) connectNow(); break;
      case I_FORGET: nimrod::forgetAll(); break;   // starts again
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
  findPorts();
  brightness = M5.Display.getBrightness();
  if (brightness == 0) brightness = 128;
  local.begin("buttons", false);
  swapped = local.getBool("swapped", false);
  speakMode = constrain(local.getInt("speak", SPEAK_ALWAYS), 0, 2);
  loud = constrain(local.getInt("loud", 1), 0, 2);
  nimrod::begin({ "Nimrod buttons", "Nimrod buttons setup", "https://nimrodecosystem.com", false });
  if (!nports) { nimrod::face("No button port", "This host has no", "port for the button"); while (true) delay(1000); }
  String saved = local.getString("port", "");
  for (int i = 0; i < nports; i++) if (saved == ports[i].name) usePort(i);
  // One line over USB, for whoever is looking: each port's pins and how they rest, and which one is in use.
  for (int i = 0; i < nports; i++)
    Serial.printf("Nimrod buttons: Port %s red pin %d rests %s, blue pin %d rests %s%s\n", ports[i].name, ports[i].red, ports[i].idleRed ? "high" : "low",
                  ports[i].blue, ports[i].idleBlue ? "high" : "low", i == active ? " (in use)" : "");
  nimrod::startWiFi();
  if (nimrod::resumeSetup()) connectNow();   // the setup page saved a network: on to pairing
  ready();
}

uint32_t aDownAt = 0;

void loop() {
  M5.update();
  // The site's "Add a device" page, over the USB cable: the Wi-Fi, then the link that pairs it.
  if (nimrod::serveUsb(chooseByButtons, hostHeld)) { ready(); return; }
  // The host's own button held: the settings.
  if (M5.BtnA.wasPressed()) aDownAt = millis();
  if (M5.BtnA.isPressed() && aDownAt && millis() - aDownAt >= MENU_MS) { aDownAt = 0; bright(); settings(); return; }
  if (!dimmed && millis() - lastPress >= DIM_MS) { M5.Display.setBrightness(brightness / 4); dimmed = true; }
  // The dual button. A press must still be down after the bounce time (a blip on a pin with no pull-up is not a person);
  // then the other one down within BOTH_MS of the first makes it Other.
  if (active >= 0) lookForPort();   // the cable moved to another port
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
  if (other) act("other", "Other", COL_PURPLE);
  else if (firstYes) act("yes", "Yes", yesColour());
  else act("no", "No", noColour());
  waitLetGo();   // one word per press: wait for both to be let go
}
