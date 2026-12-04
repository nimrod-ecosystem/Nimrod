// dial_wifi.ino - THE M5STACK DIAL ON WI-FI: turn, press and hold, sent to a person's screens (rows 2.420, 2.422;
// chat's note HR 1). Step 2 of the Dial. Step 1 (firmware/dial_keyboard) is a USB keyboard and stays as it is.
//
// COMPILED, NOT YET RUN ON THE DIAL (2026-12-04; M5Stack board package 3.3.10, M5Dial 1.0.3). Nobody has flashed it. The
// default 4 MB layout is too small for HTTPS, and the Dial's StampS3 has 8 MB (from memory of M5Stack's spec), so the
// 8 MB layout. From the public repo's root:
//   arduino-cli compile -b m5stack:esp32:m5stack_dial --board-options FlashSize=8M,PartitionScheme=default_8MB --library firmware/nimrod_device firmware/dial_wifi
//   arduino-cli upload  -p COMn -b m5stack:esp32:m5stack_dial --board-options FlashSize=8M,PartitionScheme=default_8MB firmware/dial_wifi
// (Over the keyboard firmware's own port the first upload may need UploadMode=cdc, as dial_keyboard's notes say.)
//
// WHAT IT DOES, in the order somebody meets it (the shared steps are NimrodDevice's, firmware/nimrod_device):
//   1. NO WI-FI YET: its own network, "Nimrod Dial setup"; join it on a phone and type the home Wi-Fi's name and password.
//   2. NO KEY YET: a six-character code on its screen, typed by a signed-in person at nimrodecosystem.com/pair.
//   3. WHOSE SCREENS: turn to a person, press. With one person, that one.
//   4. READY: a turn sends next or prev, a press select, a hold back (drive.py DEVICE_WORDS). The person's screens' Dial
//      brain (web/client/dial_host.js) does the rest: Scenes, the module rings, Back and Home. The round screen says
//      what was sent and whether a screen heard it.
//   Hold the knob in for FORGET_MS: it forgets the key and whose screens (pairs again). Hold it in while it starts up:
//   it forgets the Wi-Fi too.
//
// NOT YET: the site's own faces on this screen (dial_screens.js draws them; sending them here is the next step).
//
// THE NUMBERS HERE (Rule 1, argued; each belongs in a setting once the Dial reads its settings from the site):
//   HOLD_MS 600     a press that long is Back, as dial_keyboard's HOLD_MS (its argument stands).
//   FORGET_MS 8000  long enough that nobody does it by leaning on the knob, short enough that somebody told to does not
//                   give up first.

#include <M5Dial.h>
#include <NimrodDevice.h>

const uint32_t HOLD_MS = 600;
const uint32_t FORGET_MS = 8000;
const int32_t STEPS_PER_CLICK = 4;     // 16 clicks, 64 pulses a turn (M5Stack's M5Dial table), as dial_keyboard
const int8_t TURN = 1;                 // -1 if clockwise sends prev

int32_t lastCount = 0;
uint32_t downAt = 0;
bool held = false;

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

void ready() { nimrod::face(nimrod::personName().length() ? nimrod::personName() : String("Ready"), "Turn or press", "", "Hold 8 s to pair again"); }

void send(const char *word) { nimrod::showSent(String(word), nimrod::press("dial", word)); }

void setup() {
  auto cfg = M5.config();
  M5Dial.begin(cfg, true, false);
  M5Dial.update();
  nimrod::begin({ "Nimrod Dial", "Nimrod Dial setup", "https://nimrodecosystem.com", M5Dial.BtnA.isPressed() });
  nimrod::ensureReady(chooseByKnob);
  lastCount = M5Dial.Encoder.read();
  ready();
}

void loop() {
  M5Dial.update();
  if (!nimrod::online()) { nimrod::rejoin(); ready(); }
  int32_t clicks = (M5Dial.Encoder.read() - lastCount) / STEPS_PER_CLICK;
  if (clicks != 0) {
    lastCount += clicks * STEPS_PER_CLICK;
    int32_t dir = clicks * TURN;
    for (int32_t k = 0; k < abs(dir); k++) send(dir > 0 ? "next" : "prev");
  }
  if (M5Dial.BtnA.wasPressed()) { downAt = millis(); held = false; }
  if (M5Dial.BtnA.isPressed() && !held && millis() - downAt >= FORGET_MS) { held = true; nimrod::forgetPairing(); }
  if (M5Dial.BtnA.wasReleased() && !held) send(millis() - downAt >= HOLD_MS ? "back" : "select");
  delay(5);
}
