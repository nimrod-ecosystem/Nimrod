// on_the_tiles.ino - THE TILE GAMES BY THEMSELVES ON THE DIAL, with a Byte Button or a joystick (or both,
// on a hub) on Port A and the four Puzzle units on Port B.
// Here so GitHub compiles the games for the real chip. NOT RUN ON A DEVICE. The Dial's own program (firmware/dial_wifi) is
// where they are meant to be played; this one is for a Dial that does nothing else, and it replaces the program on it.
// The knob steers and its press acts, as the stick and the buttons do. Hold the knob for the next game.
//   arduino-cli compile -b m5stack:esp32:m5stack_dial --board-options FlashSize=8M,PartitionScheme=default_8MB --library firmware/nimrod_tilegames --library firmware/nimrod_units --library firmware/nimrod_sign firmware/nimrod_tilegames/examples/on_the_tiles
#include <M5Dial.h>
#include <Preferences.h>
#include <NimrodUnits.h>
#include <NimrodSign.h>
#include <NimrodTileGames.h>

const int32_t STEPS_PER_CLICK = 4;   // as dial_wifi
const uint32_t FRAME_MS = 25;        // as dial_wifi's sign
Preferences prefs;
int32_t knobAt = 0;
int shownScore = -1;

void face() {
  auto &d = M5Dial.Display;
  d.fillScreen(TFT_BLACK);
  d.setTextDatum(middle_center);
  d.setTextColor(TFT_WHITE);
  d.drawString(tilegames::gameName(tilegames::game()), 120, 90, &fonts::FreeSansBold12pt7b);
  d.drawString(String(tilegames::score()), 120, 140, &fonts::FreeSansBold12pt7b);
}

void setup() {
  auto cfg = M5.config();
  M5Dial.begin(cfg, true, false);
  prefs.begin("puzzleboard", true);   // the sign's own layout and wire, read and left alone
  nsign::loadLayout(prefs);
  nsign::begin(nsign::LED_PINS[prefs.getUChar("wire", 0) % nsign::WIRE_COUNT], nsign::BRIGHT_LEVELS[prefs.getUChar("bright", 1) % 4]);
  units::begin(M5.Ex_I2C.begin());
  knobAt = M5Dial.Encoder.read();
  tilegames::start(0, esp_random());
}

void loop() {
  static uint32_t last = millis();
  M5Dial.update();
  units::poll();
  static bool pressed = false;         // a press shorter than a picture still counts
  static uint8_t tapped = 0;
  pressed |= M5Dial.BtnA.wasPressed();
  tapped |= units::now.bbDown & ~units::before.bbDown;
  if (M5Dial.BtnA.wasHold()) {
    tilegames::start((tilegames::game() + 1) % tilegames::GAME_COUNT, esp_random());
    shownScore = -1;
  }
  const uint32_t now = millis();
  if (now - last < FRAME_MS) { delay(1); return; }
  tilegames::Input in;
  in.x = units::now.jx; in.y = units::now.jy; in.down = units::now.joyDown || M5Dial.BtnA.isPressed() || pressed;
  in.lanes = units::now.bbDown | tapped;
  const int32_t count = M5Dial.Encoder.read();
  in.turn = (float)(count - knobAt) / STEPS_PER_CLICK;
  knobAt = count;
  pressed = false; tapped = 0;
  tilegames::step((now - last) / 1000.0f, in);
  last = now;
  for (int a = 0; a < tilegames::width(); a++) for (int t = 0; t < tilegames::height(); t++) {
    const tilegames::Rgb c = tilegames::at(a, t);
    nsign::spx(tilegames::signX(a, t), tilegames::signY(a, t), CRGB(c.r, c.g, c.b));
  }
  nsign::showFb();
  static uint32_t lit[8], setups = 0;  // each button's own light, sent when it changes
  if (setups != units::bbSetups) { setups = units::bbSetups; for (uint32_t &l : lit) l = 0xFFFFFFFF; }
  for (int n = 0; n < 8; n++) {
    const tilegames::Rgb c = tilegames::laneLight(n);
    const uint32_t v = (uint32_t)c.r << 16 | c.g << 8 | c.b;
    if (v != lit[n] && units::bbColour(n, c.r, c.g, c.b)) lit[n] = v;
  }
  if (tilegames::score() != shownScore) { shownScore = tilegames::score(); face(); }
}
