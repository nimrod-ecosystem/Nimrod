// games_view.h - THE LIGHT TILE GAMES ON THE DIAL ON WI-FI (row 2.859, 2026-12-27). Mike: "you would hold it vertical and
// play ... So you can use the joystick and then even just push the button on the joystick." The games themselves are
// firmware/nimrod_tilegames, the same code the web page plays; this file only gives them this Dial's controls and lights.
//
// WHERE IT RUNS: in the sketch's loop, which waits here as it does in the main menu. No task and no picture buffer of its
// own: it draws into the sign's (nsign::fb) while the sign's drawing task stands aside (borrow(), below). So it needs the
// games' own state (about 2.5 KB, always there) and a few settings, and nothing is asked for while a game runs.
//   While it runs nothing is sent to a screen: the knob, the keys and the buttons are the game's. The Wi-Fi is left as it
//   is, and the task that asks the site for Do not disturb goes on, so that shows on the Dial's round face during a game.
//
// THE CONTROLS, whichever are plugged in (Mike's own set has no stick):
//   the knob       moves across. Its press acts. Held in menus::UP_MS, it goes to the games list, and
//                  held in again there, to the main menu (the face says when to let go, and where to).
//   Byte Button    any button acts; Beat Rain's eight lanes; in Sky Shield 1-2 up, 3-4 down, 5-8 a burst. Lit to match.
//                  ONE HELD ON ITS OWN FOR 3 SECONDS is not the game's: its usual word goes to the screen, as from the
//                  sketch's byteButton(), and the game ends, so every button works as usual again. Somebody may use them
//                  to ask for help and not know a game is open (HeldButton.h). In the list a press is sent at once.
//   the stick      moves, and its button acts. SET AS A USB MOUSE it stays the computer's (only the mouse's task reads it,
//                  units::stickElsewhere), and the face says so. FOR lending it to the game: a stick is nicer to play with.
//                  AGAINST, and it decides it: the computer's pointer would move with the game, or two tasks would read it.
//   the keyboard   A and D across, W and S up and down, Space or Enter acts, 1 to 8 the lanes, Esc leaves. It says a key
//                  once and not when it is let go, so a key counts as held for KEY_MS.
//
// THE NUMBERS (Rule 1, argued):
//   CALL_MS 3000       a button held that long is sent: argued in firmware/nimrod_tilegames/src/HeldButton.h, beside its test.
//   FOOT_MS 4000       the face's last line takes turns, how to leave and how to send: long enough to read, not a flicker.
//   GAME_IDLE_MS 120000 untouched for two minutes, the sign comes back. LIST_IDLE_MS 30000 as the main menu's.
//   FACE_MS 500        the round face is redrawn at most twice a second: a redraw takes the loop's time from the game.
//   QUIET_MS 50        the speaker's task is cleared away by the system when it is next idle, so a moment for that before the
//                      memory is read. Too short to notice on leaving a game.
//   KEY_MS 150         long enough to be seen by a few pictures, shorter than two presses in a row.
#pragma once
#include <HeldButton.h>
#include <NimrodTileGames.h>
#include "sender.h"
#include "sign_view.h"

namespace gamesview {

const uint32_t GAME_IDLE_MS = 120000, LIST_IDLE_MS = 30000, FACE_MS = 500, KEY_MS = 150, FOOT_MS = 4000;
const uint32_t QUIET_MS = 50;
const uint8_t SOUND_LEVELS[] = {0, 70, 180};                    // the Puzzle board's own
const char *const SOUND_NAMES[] = {"Off", "Quiet", "Loud"};

Preferences prefs;
uint8_t sound = 1;

// The sign's lights, lent: its task finishes the picture it is on, says so, and draws nothing until they are given back.
// False when it did not stand aside in a second (five times its longest pause): two tasks must not send to the lights at once.
bool borrow() {
  signview::lend = true;
  const uint32_t since = millis();
  while (!signview::lent && millis() - since < 1000) delay(5);
  if (signview::lent) return true;
  signview::lend = false;
  return false;
}
void giveBack() { nsign::clearFb(); nsign::showFb(); signview::lend = false; }

String bestKey(int g) { return String("best") + g + (tilegames::width() == 16 ? "s" : ""); }

void draw() {
  const bool row = tilegames::width() != 16;
  for (int a = 0; a < tilegames::width(); a++) for (int t = 0; t < tilegames::height(); t++) {
    const tilegames::Rgb c = tilegames::at(a, t);
    if (row) nsign::spx(tilegames::signX(a, t), tilegames::signY(a, t), CRGB(c.r, c.g, c.b));
    else nsign::spx(a, t, CRGB(c.r, c.g, c.b));
  }
  nsign::showFb();
}

void buttonLights(bool again) {
  static uint32_t lit[8], setups = 0;
  if (again || setups != units::bbSetups) { setups = units::bbSetups; for (uint32_t &l : lit) l = 0xFFFFFFFF; }
  if (!units::now.bb) return;
  for (int n = 0; n < 8; n++) {
    const tilegames::Rgb c = tilegames::laneLight(n);
    const uint32_t v = (uint32_t)c.r << 16 | (uint32_t)c.g << 8 | c.b;
    if (v != lit[n] && units::bbColour(n, c.r, c.g, c.b)) lit[n] = v;
  }
}

void waitForKnob() { while (M5Dial.BtnA.isPressed()) { M5Dial.update(); delay(5); } M5Dial.update(); }

// The speaker, put away after a game. The first game on Mike's Dial took 13 KB and kept it (2026-12-28: 117,728 bytes free,
// then 104,632). Read in M5Unified, not measured: the first tone takes 8 KB of sound buffers and 2.5 KB for a task, and only
// end() gives them back; stop() just silences it. Nothing else in this program makes a sound, and the next tone starts it
// again. FOR keeping it: no starting again, which could click (listen for that on a Dial). AGAINST, and it decides it: the
// sign's connection has more use for the memory. The pin is then held low, as M5Unified does after its other kind of
// speaker, so the buzzer is not left switched on.
void quiet() {
  if (!M5Dial.Speaker.isRunning()) return;
  M5Dial.Speaker.end();
  const int pin = M5Dial.Speaker.config().pin_data_out;
  if (pin >= 0) { m5gfx::gpio_lo(pin); m5gfx::pinMode(pin, m5gfx::pin_mode_t::output); }
  delay(QUIET_MS);
}
// For the first hour on a Dial: whether a game costs memory it does not give back. Only the numbers, on the USB line.
void memoryLine(const char *when) {
  Serial.printf("games: %s a game: free heap %u, largest block %u\n", when, (unsigned)ESP.getFreeHeap(), (unsigned)heap_caps_get_largest_free_block(MALLOC_CAP_8BIT));
}
// Kept when a game ends, and when somebody leaves one.
void keepBest(int g, int &best) {
  if (tilegames::score() > best) { best = tilegames::score(); prefs.putInt(bestKey(g).c_str(), best); }
}
// A Byte Button's own word, exactly as the sketch's byteButton() sends it. `say`: the face says how it went either way.
void sendButton(int n, bool say) {
  char w[4];
  snprintf(w, sizeof w, "b%d", n + 1);
  sender::post("bytebutton", w, String("Button ") + (n + 1), say, 3000);
}
const char *const SEND_HINT = "Hold button 3 s: send";   // CALL_MS

// One game, until the person leaves it. True when a button was held and sent, which leaves the games altogether.
bool run(int g, int32_t stepsPerClick, int &best) {
  tilegames::setShape(nsign::square() ? tilegames::SQUARE : tilegames::TALL);   // the sign's own setting; not changed in here
  tilegames::start(g, esp_random());
  best = prefs.getInt(bestKey(g).c_str(), 0);
  int32_t knob = M5Dial.Encoder.read();
  uint32_t last = millis(), touched = last, faceAt = 0, moveUntil = 0, pressUntil = 0;
  float keyY = 0;
  uint32_t laneUntil[8] = {0};
  bool pressed = false, kept = false;
  uint8_t tapped = 0;
  String said;
  tilegames::HeldButton hold;
  menus::MenuHold up;
  buttonLights(true);
  if (sound) M5Dial.Speaker.setVolume(SOUND_LEVELS[sound]);
  for (;;) {
    M5Dial.update();
    units::poll();
    uint32_t now = millis();
    const int call = hold.look(units::now.bb ? units::now.bbDown : 0, now);   // before anything that can wait or leave
    if (call >= 0) { sendButton(call, true); return true; }
    int keyKnob = 0;
    if (const char c = units::now.key) {
      touched = now;
      if (c == 0x1B) return false;
      if (c == 'a' || c == 'A') keyKnob = -1;
      else if (c == 'd' || c == 'D') keyKnob = 1;
      else if (c == 'w' || c == 'W') { keyY = -1; moveUntil = now + KEY_MS; }
      else if (c == 's' || c == 'S') { keyY = 1; moveUntil = now + KEY_MS; }
      else if (c == ' ' || c == 0x0A) pressUntil = now + KEY_MS;
      else if (c >= '1' && c <= '8') { laneUntil[c - '1'] = now + KEY_MS; tapped |= (uint8_t)(1 << (c - '1')); }
    }
    static int keyKnobOwed = 0;
    keyKnobOwed += keyKnob;
    if (M5Dial.BtnA.wasPressed()) pressed = true;
    tapped |= (uint8_t)(units::now.bbDown & ~units::before.bbDown);
    if (M5Dial.BtnA.isPressed() || units::now.bbDown || units::now.joyDown || units::now.jx != 0 || units::now.jy != 0) touched = now;
    const auto held = up.look(M5Dial.BtnA.isPressed(), now);
    if (held == menus::MenuHold::UP) return false;
    if (held == menus::MenuHold::LET_GO) signview::letGoNow(menus::Level::Game);
    if (up.told) { delay(5); continue; }
    if (now - touched > GAME_IDLE_MS) return false;
    if (now - last < signview::FRAME_MS) { delay(2); continue; }

    tilegames::Input in;
    in.x = units::now.jx; in.y = units::now.jy;
    if ((int32_t)(moveUntil - now) > 0 && moveUntil) in.y = keyY;
    in.down = pressed || M5Dial.BtnA.isPressed() || units::now.joyDown || (pressUntil && (int32_t)(pressUntil - now) > 0);
    in.lanes = units::now.bbDown | tapped;
    for (int n = 0; n < 8; n++) if (laneUntil[n] && (int32_t)(laneUntil[n] - now) > 0) in.lanes |= (uint8_t)(1 << n);
    const int32_t clicks = (M5Dial.Encoder.read() - knob) / stepsPerClick;
    if (clicks) { knob += clicks * stepsPerClick; touched = now; }
    in.knob = (int)clicks + keyKnobOwed;
    keyKnobOwed = 0; pressed = false; tapped = 0;
    tilegames::step((float)(now - last) / 1000.0f, in);
    last = now;
    draw();
    buttonLights(false);
    const tilegames::Sound s = tilegames::takeSound();
    if (s.hz && sound) M5Dial.Speaker.tone(s.hz, s.ms);

    if (tilegames::over()) {
      if (!kept) { kept = true; keepBest(g, best); }
    } else kept = false;
    if (now - faceAt >= FACE_MS) {
      const bool dnd = signview::status && signview::notices;
      const String line = tilegames::over() ? String("Best ") + best + ". Press: again" : String(tilegames::gameHint(g));
      const String foot = dnd ? String(signview::DND_WORDS) : units::now.bb && now / FOOT_MS % 2 ? String(SEND_HINT) : usbmouse::here ? String("Stick: a mouse now") : String("Hold 3 s: leave");
      const String all = String(tilegames::score()) + "/" + line + "/" + foot;
      if (all != said) { said = all; faceAt = now; nimrod::face(tilegames::gameName(g), String(tilegames::score()), line, foot); }
    }
  }
}

// The list, then a game, then the list again. True when "Back" or the hold left it, for the main menu (MenuHold.h); false,
// for the first screen, when a held button was sent or nobody touched it for LIST_IDLE_MS. `knobAt` is the sketch's own knob
// count, kept in step so the turns made in here are not sent to a screen.
bool play(int32_t &knobAt, int32_t stepsPerClick) {
  prefs.begin("tilegames", false);
  sound = prefs.getUChar("sound", 1) % 3;
  const int SOUND = tilegames::GAME_COUNT, BACK = SOUND + 1, ITEMS = BACK + 1;
  int item = prefs.getUChar("last", 0) % tilegames::GAME_COUNT;
  int32_t start = M5Dial.Encoder.read();
  uint32_t touched = millis();
  String last;
  waitForKnob();
  menus::MenuHold up;
  menus::Leave how = menus::Leave::Alone;
  while (millis() - touched < LIST_IDLE_MS) {
    M5Dial.update();
    units::poll();
    const auto held = up.look(M5Dial.BtnA.isPressed(), millis());
    if (M5Dial.BtnA.wasPressed()) touched = millis();
    if (held == menus::MenuHold::UP) { how = menus::Leave::Held; break; }
    if (held == menus::MenuHold::LET_GO) signview::letGoNow(menus::Level::Games);
    const int32_t clicks = (M5Dial.Encoder.read() - start) / stepsPerClick;
    if (clicks) { start += clicks * stepsPerClick; touched = millis(); item = (int)(((item + clicks) % ITEMS + ITEMS) % ITEMS); }
    if (units::now.key == 0x1B) { how = menus::Leave::Held; break; }
    for (int n = 0; n < 8; n++) {   // nothing in the list uses them, so they are the screen's, as in the sketch
      if (units::bbPressed(n)) { units::bbColour(n, 120, 120, 120); sendButton(n, false); }
      if (units::bbReleased(n)) units::bbColour(n, 0, 0, 40);
    }
    if (up.told) { delay(10); continue; }   // after the buttons: they are still the screen's
    sender::showHeard();
    if (M5Dial.BtnA.wasClicked() || units::now.key == 0x0A || units::joyPressed()) {
      touched = millis();
      if (item == BACK) { how = menus::Leave::Held; break; }
      if (item == SOUND) { sound = (uint8_t)((sound + 1) % 3); prefs.putUChar("sound", sound); }
      else {
        if (prefs.getUChar("last", 0) != item) prefs.putUChar("last", (uint8_t)item);
        if (!borrow()) {
          nimrod::face(tilegames::gameName(item), "The sign kept the lights", "Try again", "");
          delay(2000);
          start = M5Dial.Encoder.read(); touched = millis(); last = "";
          continue;
        }
        int best = 0;
        memoryLine("before");
        const bool called = run(item, stepsPerClick, best);
        keepBest(item, best);
        quiet();
        memoryLine("after");
        giveBack();
        for (int n = 0; n < 8 && units::now.bb; n++) units::bbColour(n, 0, 0, 40);   // as dial_wifi's byteButton()
        if (called) { how = menus::Leave::Called; break; }   // not waiting for the knob: the sketch does not time that hold
        waitForKnob();
        start = M5Dial.Encoder.read(); touched = millis(); last = "";
      }
    }
    const String name = item == BACK ? String("Back") : item == SOUND ? String("Sound: ") + SOUND_NAMES[sound] : String(tilegames::gameName(item));
    if (name != last) { last = name; nimrod::face("Games", String("> ") + name, units::now.bb ? "Turn, then press" : "Turn: next", units::now.bb ? "In a game, hold: send" : "Press: choose"); }
    delay(10);
  }
  prefs.end();
  knobAt = M5Dial.Encoder.read();
  return menus::after(menus::Level::Games, how) == menus::Level::Main;
}

}  // namespace gamesview
