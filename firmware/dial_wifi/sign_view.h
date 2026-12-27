// sign_view.h - THE PUZZLE SIGN ON THE DIAL ON WI-FI (2026-12-26). Mike: "I'd like the sign, you know, the puzzle pieces
// to work as a scrolling sign. I'd like to see that." The row of four Puzzle units plugged into Port B scrolls a message
// (and the time between passes, when somebody turns the clock on), while the knob and the units on Port A go on
// driving the person's screens.
// The sign itself (the LEDs, the layout, the text, the power cap) is firmware/nimrod_sign, the same one the Puzzle board
// draws, and its settings are kept under the same names, so the layout picked by eye on one is kept by the other.
//
// IT IS A TASK OF ITS OWN. Every press here is an HTTPS request that can take a few seconds; drawn from the sketch's loop
// the sign would stop dead each time. So the drawing is a task, and the loop only changes what it shows: plain numbers,
// and the message under a mutex. CORRECTED 2026-12-26: the task first ran on core 0, beside the Wi-Fi, and Mike saw
// "random colors flash". FastLED (3.10.3) sends the LEDs through the RMT, without DMA on this chip, from a small buffer
// an interrupt must refill within microseconds; the interrupt sits on the core that made the channel, and a busy Wi-Fi
// on that core can make it late, so wrong bits go out (the light-tiles session's reading of FastLED's source; not
// measured). Now the channel is made by setup() on core 1 (nsign::begin shows one dark frame) and the task runs there
// too, above the loop's priority: the loop's HTTPS waits on the network, so the sign still gets its turns. If flashes
// come back, the next steps are a bigger RMT buffer (LED_STRIP_RMT_DEFAULT_MEM_BLOCK_SYMBOLS_MULTIPLIER, a compiler
// flag) or FastLED's SPI driver, which has DMA.
//
// ITS SETTINGS: hold the knob in SIGN_HOLD_MS (the face says when to let go), then turn to an item and press; in an item
// turn to change it and press to keep it. "Done", or SETTINGS_IDLE_MS untouched, goes back.
//   Sign         on or off. On by default: with nothing on Port B the data wire goes nowhere, and somebody who plugs a
//                sign in should not have to find a menu first.
//   Site status  Anyone (the default), This person, or Not shown. Mike, 2026-12-26: "if there's a notification, like you
//                can go to Do Not Disturb or whatever and scroll that instead." The Dial asks the site
//                (GET /api/device/sign/<person>?who=..., web/server/sign_status.py) every SIGN_POLL_MS; while a Do not
//                disturb is on (anybody's on the account, as the screens show it, or only this person's), the sign
//                scrolls DO NOT DISTURB in one steady colour instead of the message, which comes back when it ends.
//                Anyone or This person is not ruled by Mike yet (asked 2026-12-27): Anyone keeps the sign agreeing with
//                the screen beside it. "signnote" 1 (the first build's "Shown") is Anyone, 2 This person, 0 off.
//                THE ASKING IS A TASK OF ITS OWN on core 0, on a second connection (nimrod::callAside): asked from the
//                loop, a slow answer held up the knob, so a press let go during it was read as a hold (Back), and with
//                the site down the knob was dead most of the time (the light-tiles session's reading, 2026-12-27).
//                After a failure it waits longer each time (SIGN_POLL_MS doubling, up to SIGN_BACKOFF_MAX_MS).
//                Only the kind of thing, never a name: anybody in the room can read a sign. A call and an emergency are
//                not on the site yet, so not here yet. The sign is an extra place a status shows, never the only one.
//   Cable side   the plain choice for a row of units on their sides: the cable going in at the left (the default,
//                Mike's row) or at the right. It sets Turn and Order together (nsign::setCableSide).
//   Turn, Order, Zigzag   the layout for any other build, by eye: the sign shows 1 2 3 4 while any of these four is
//                chosen, which must stand up and read left to right.
//   Brightness   5, 10, 20 or 30% (default 10%, M5Stack's advice).
//   Clock        off, 12-hour or 24-hour. OFF BY DEFAULT (Mike, 2026-12-26: "I don't know that I necessarily want the
//                time on it. You know, maybe that's an option, but I would just have it scroll whatever you type").
//                Kept under a new name, "signclock", so every Dial starts at off: the first build saved its clock
//                style on every visit to the menu, so Mike's would otherwise keep a 12-hour clock he never chose.
//                The time comes from the internet (NTP) once the Wi-Fi is on.
//   Time zone    a short list (TIME_ZONES), default Eastern: the account this was built for. A person elsewhere picks
//                theirs once; the site does not yet tell a device its person's zone (the next step, so it is set once).
//   Message      typed on the keyboard (the CardKB2 on Port A) while this item is open: Enter keeps it, Esc leaves it.
//                Only here: anywhere else the keys go to the screen.
//   LED wire     Port B's yellow (G2) or white (G1) wire; it restarts the Dial.
//   Joystick     (2026-12-27) Screen's cursor (the default) or USB mouse: where the stick on Port A goes (usb_mouse.h).
//                It restarts the Dial. The menu's title is "Settings" from then on: it is the Dial's only menu.
//
// THE NUMBERS (Rule 1, argued):
//   SIGN_HOLD_MS 3000   between Back (HOLD_MS, 0.6 s) and pairing again (FORGET_MS, 8 s), far enough from both that
//                       neither is hit by a slow hand; the face says when it is reached.
//   SETTINGS_IDLE_MS 30000  as the Puzzle board's: a menu is never left open by itself.
//   SCROLL_SPEED 10 LEDs a second, CLOCK_SHOW_MS 5000: the Puzzle board's own, already watched on the units.
//   FRAME_MS 25         40 frames a second: smooth at that speed, and most of core 1 left to the loop.
//   SIGN_PRIORITY 2     one above the loop's (1), so a frame is drawn on time; it sleeps between frames.
//   SIGN_POLL_MS 5000   how often the site is asked: a status shows within about five seconds of being turned on, and
//                       twelve small requests a minute is well inside what one device may send.
//   SIGN_STALE_MS 30000 with no answer for this long (the Wi-Fi gone, the site down), a status is dropped rather than
//                       left showing: an old DO NOT DISTURB is worse than none.
//   SIGN_BACKOFF_MAX_MS 60000  the longest wait between tries while the site does not answer: a site back up is seen
//                       within a minute, and a site that is down is not asked twelve times a minute for nothing.
//   SIGN_ASK_WAIT_MS 5000  how long one question may wait: on its own task it holds up nothing but the next question.
//   HEAP_REPORT_MS 600000  (2026-12-27, for 0.3.8's hour on Mike's Dial) how often the free-memory line is printed again
//                       after the first: one line at start shows the memory then, not memory slowly running down with two
//                       TLS sessions open. Ten minutes is about six readings in an hour, and almost nothing on the cable.
#pragma once
#include <FastLED.h>
#include <NimrodSign.h>
#include <Preferences.h>
#include <time.h>
#include "usb_mouse.h"   // the Joystick item (2026-12-27)

namespace signview {

const uint32_t SIGN_HOLD_MS = 3000;
const uint32_t SETTINGS_IDLE_MS = 30000;
const float SCROLL_SPEED = 10;
const uint32_t CLOCK_SHOW_MS = 5000;
const uint32_t FRAME_MS = 25;
const UBaseType_t SIGN_PRIORITY = 2;
const uint32_t SIGN_POLL_MS = 5000;
const uint32_t SIGN_STALE_MS = 30000;
const uint32_t SIGN_BACKOFF_MAX_MS = 60000;
const uint32_t SIGN_ASK_WAIT_MS = 5000;
const uint32_t HEAP_REPORT_MS = 600000;
const char *const DND_WORDS = "DO NOT DISTURB";
const int MESSAGE_MAX = 60;

struct Zone { const char *name, *posix; };
const Zone TIME_ZONES[] = {
  {"Eastern (US)", "EST5EDT,M3.2.0,M11.1.0"},   {"Central (US)", "CST6CDT,M3.2.0,M11.1.0"},
  {"Mountain (US)", "MST7MDT,M3.2.0,M11.1.0"},  {"Arizona", "MST7"},
  {"Pacific (US)", "PST8PDT,M3.2.0,M11.1.0"},   {"Alaska", "AKST9AKDT,M3.2.0,M11.1.0"},
  {"Hawaii", "HST10"},                          {"UK and Ireland", "GMT0BST,M3.5.0/1,M10.5.0"},
  {"Central Europe", "CET-1CEST,M3.5.0,M10.5.0/3"}, {"UTC", "UTC0"},
};
const int ZONE_COUNT = sizeof(TIME_ZONES) / sizeof(TIME_ZONES[0]);
const char *const CLOCK_NAMES[] = {"Off", "12-hour", "24-hour"};

Preferences prefs;
// What the sign shows. Set by the loop, read by the drawing task: single bytes, so no lock is needed for them.
volatile uint8_t on = 1, notices = 1, brightIdx = 1, clockStyle = 0, zoneIdx = 0, wireSet = 0;
volatile bool test = false;          // the layout test (1 2 3 4) instead of the message
volatile uint8_t status = 0;         // the site's word for the person: 0 none, 1 Do not disturb
volatile uint32_t answeredAt = 0;    // when the site last answered (askTask); drawTask drops a status older than SIGN_STALE_MS
volatile bool typingNow = false;     // the message being typed: its last few letters, still
SemaphoreHandle_t textLock;
String message = nsign::DEFAULT_MESSAGE, typed;
bool timeStarted = false;

// Written only when it differs from what is kept (or the default), as nsign::saveLayout: saving everything on the way out
// pinned values nobody chose, so a better default could never reach them.
void keep(const char *key, uint8_t v, uint8_t dflt) { if (prefs.getUChar(key, dflt) != v) prefs.putUChar(key, v); }
void saveAll() {
  nsign::saveLayout(prefs);
  keep("signon", on, 1); keep("signnote", notices, 1); keep("bright", brightIdx, 1); keep("signclock", clockStyle, 0); keep("tz", zoneIdx, 0);
}

bool clockReady(struct tm &t) { return clockStyle != 0 && getLocalTime(&t, 0) && t.tm_year + 1900 >= 2025; }
String clockText(const struct tm &t) {
  int h = t.tm_hour;
  if (clockStyle == 1) { h %= 12; if (!h) h = 12; }
  char b[8];
  snprintf(b, sizeof b, clockStyle == 2 ? "%02d:%02d" : "%d:%02d", h, t.tm_min);
  return String(b);
}

// ---- the drawing task (core 1, above the loop) ----
void drawTask(void *) {
  bool showingClock = false, wasOff = false;
  uint32_t clockUntil = 0, last = millis();
  uint8_t hue = 0, brightShown = 255, statusShown = 0;
  String msg, tail;
  for (;;) {
    uint32_t now = millis();
    float dt = (now - last) / 1000.0f;
    if (dt > 0.1f) dt = 0.1f;
    last = now;
    if (brightShown != brightIdx) { brightShown = brightIdx; FastLED.setBrightness(nsign::BRIGHT_LEVELS[brightShown % 4]); }
    // Here, so a backoff cannot keep it up longer. Signed, so an answeredAt set on the other core a moment after this
    // millis() reads as "just now", not as fifty days ago.
    if (status && (int32_t)(millis() - answeredAt) > (int32_t)SIGN_STALE_MS) status = 0;
    nsign::clearFb();
    if (!on) {
      if (!wasOff) { nsign::showFb(); wasOff = true; }   // dark once, then left alone
      vTaskDelay(pdMS_TO_TICKS(200));
      continue;
    }
    wasOff = false;
    xSemaphoreTake(textLock, portMAX_DELAY);
    msg = message;
    tail = typed.length() > 4 ? typed.substring(typed.length() - 4) : typed;
    xSemaphoreGive(textLock);
    struct tm t;
    if (test) {
      nsign::drawUnitNumbers();
      showingClock = false;
    } else if (typingNow) {
      nsign::setText(tail);
      nsign::drawText(0, 0, false, CRGB(255, 200, 80));
      if ((now / 400) % 2) for (int y = 0; y < nsign::SH; y++) nsign::spx(min(nsign::textW + 1, nsign::SW - 1), y, CRGB(80, 80, 80));
      nsign::scrollPos = nsign::SW;
    } else if (status && notices) {   // (status is cleared when notices go off, below)
      // A status from the site, in place of the message: one steady colour (no rainbow, no blinking), from the right.
      if (statusShown != status) { statusShown = status; nsign::scrollPos = nsign::SW; showingClock = false; }
      nsign::setText(DND_WORDS);
      nsign::scrollStep(dt, SCROLL_SPEED);
      nsign::drawText(lroundf(nsign::scrollPos), 0, false, CRGB(255, 140, 0));
    } else if (showingClock && clockReady(t)) {
      nsign::setText(clockText(t));
      nsign::drawText((nsign::SW - nsign::textW) / 2, 0, false, CRGB::White);
      if (now >= clockUntil) { showingClock = false; nsign::scrollPos = nsign::SW; }
    } else {
      if (statusShown) { statusShown = 0; nsign::scrollPos = nsign::SW; }   // the message comes back from the right
      showingClock = false;
      nsign::setText(msg);
      bool done = nsign::scrollStep(dt, SCROLL_SPEED);
      nsign::drawText(lroundf(nsign::scrollPos), hue++, true);
      if (done && clockReady(t)) { showingClock = true; clockUntil = now + CLOCK_SHOW_MS; }
    }
    nsign::showFb();
    uint32_t spent = millis() - now;
    vTaskDelay(pdMS_TO_TICKS(spent < FRAME_MS ? FRAME_MS - spent : 1));
  }
}

void startClock() {
  if (timeStarted || clockStyle == 0) return;
  configTzTime(TIME_ZONES[zoneIdx % ZONE_COUNT].posix, "pool.ntp.org", "time.google.com");
  timeStarted = true;
}

// The site's word, asked by a task of its own (core 0, its own connection), never from the loop.
void askTask(void *) {
  uint32_t wait = SIGN_POLL_MS;
  uint32_t toldAt = 0;
  bool told = false;
  for (;;) {
    if (!on || !notices || !nimrod::online() || !nimrod::personId().length()) {
      status = 0; wait = SIGN_POLL_MS;
      vTaskDelay(pdMS_TO_TICKS(1000));
      continue;
    }
    String ans;
    const String path = "/api/device/sign/" + nimrod::personId() + (notices == 2 ? "?who=person" : "?who=anyone");
    const int code = nimrod::callAside(path, ans, SIGN_ASK_WAIT_MS);
    // The free memory with both connections open, on the USB serial line: first after the site's first answer of any
    // kind (a 404 too), then every HEAP_REPORT_MS. Two TLS sessions on a board with no PSRAM is the one cost of asking on
    // a connection of its own; "least ever" is the number that shows a slow leak. Only the memory numbers: nothing about
    // the Wi-Fi, the account or the answer.
    if (code > 0 && (!told || millis() - toldAt >= HEAP_REPORT_MS)) {
      told = true;
      toldAt = millis();
      Serial.printf("sign: free heap %u, least ever %u, largest block %u\n", ESP.getFreeHeap(), ESP.getMinFreeHeap(),
                    heap_caps_get_largest_free_block(MALLOC_CAP_8BIT));
      // (2026-12-27) And how its own connection did since the last line: a sign closing it for memory goes back to a
      // whole handshake every few seconds, on the core the Dial's words are sent from, which the stick would feel.
      nimrod::Timing a;
      if (nimrod::takeAsideTiming(a))
        Serial.printf("sign: %u questions, %u on the open connection, %u ms on average, closed %u times for memory\n",
                      a.requests, a.reused, a.totalMs / a.requests, a.closedForMemory);
    }
    if (code == 200) {
      answeredAt = millis();   // the time first, then the status: drawTask must never see a new status with an old time
      status = ans.indexOf("\"dnd\"") >= 0 ? 1 : 0; wait = SIGN_POLL_MS;
    }
    else if (code == 403 || code == 404) { answeredAt = millis(); status = 0; wait = SIGN_POLL_MS; }   // not ours, or not on the site yet
    else wait = min(wait * 2, SIGN_BACKOFF_MAX_MS);
    vTaskDelay(pdMS_TO_TICKS(wait));
  }
}

void begin() {
  prefs.begin("puzzleboard", false);   // the Puzzle board's names (firmware/puzzle_board), so the layout carries over
  nsign::loadLayout(prefs);
  on = prefs.getUChar("signon", 1) % 2;
  notices = prefs.getUChar("signnote", 1) % 3;
  brightIdx = prefs.getUChar("bright", 1) % 4;
  clockStyle = prefs.getUChar("signclock", 0) % 3;
  zoneIdx = prefs.getUChar("tz", 0) % ZONE_COUNT;
  wireSet = prefs.getUChar("wire", 0) % nsign::WIRE_COUNT;
  message = prefs.getString("message", nsign::DEFAULT_MESSAGE);
  textLock = xSemaphoreCreateMutex();
  nsign::begin(nsign::LED_PINS[wireSet], nsign::BRIGHT_LEVELS[brightIdx]);
  xTaskCreatePinnedToCore(drawTask, "sign", 6144, nullptr, SIGN_PRIORITY, nullptr, 1);
  xTaskCreatePinnedToCore(askTask, "signask", 12288, nullptr, 1, nullptr, 0);   // a TLS handshake wants a deep stack
}

// ---- the settings, on the Dial's own screen (core 1, the sketch's loop waits here) ----
enum Item { I_ON, I_NOTICES, I_CABLE, I_TURN, I_ORDER, I_ZIGZAG, I_BRIGHT, I_CLOCK, I_ZONE, I_MESSAGE, I_WIRE, I_JOY, I_DONE, ITEM_COUNT };
const char *const ITEM_NAMES[] = {"Sign", "Site status", "Cable side", "Turn", "Order", "Zigzag", "Brightness", "Clock", "Time zone", "Message",
                                  "LED wire", "Joystick", "Done"};
// (2026-12-27) Not the sign's, but this is the Dial's one settings menu, so its title is "Settings" now. Joystick: this
// screen's cursor or a USB mouse (usb_mouse.h); a change is kept and restarts the Dial, as LED wire does.
bool joyPick = false;

String valueOf(int it, uint8_t wirePick) {
  switch (it) {
    case I_ON: return on ? "On" : "Off";
    case I_NOTICES: return notices == 1 ? "Anyone's" : notices == 2 ? "This person's" : "Not shown";
    case I_CABLE: return nsign::CABLE_NAMES[nsign::cableSide()];
    case I_TURN: return String(nsign::turnSet + 1) + " of 8";
    case I_ORDER: return nsign::orderSet ? "Reversed" : "Normal";
    case I_ZIGZAG: return nsign::zigzagSet ? "On" : "Off";
    case I_BRIGHT: return nsign::BRIGHT_NAMES[brightIdx % 4];
    case I_CLOCK: return CLOCK_NAMES[clockStyle % 3];
    case I_ZONE: return TIME_ZONES[zoneIdx % ZONE_COUNT].name;
    case I_MESSAGE: return message.length() > 14 ? message.substring(0, 14) + "..." : message;
    case I_WIRE: return nsign::LED_PIN_NAMES[wirePick];
    case I_JOY: return joyPick ? "USB mouse" : "Screen's cursor";
    default: return "";
  }
}

void change(int it, int d, uint8_t &wirePick) {
  auto step = [d](int v, int n) { return (uint8_t)(((v + d) % n + n) % n); };
  switch (it) {
    case I_ON: on ^= 1; break;
    case I_NOTICES: notices = step(notices, 3); break;
    case I_CABLE: nsign::setCableSide(nsign::cableSide() == 0 ? 1 : 0); break;
    case I_TURN: nsign::turnSet = step(nsign::turnSet, 8); break;
    case I_ORDER: nsign::orderSet ^= 1; break;
    case I_ZIGZAG: nsign::zigzagSet ^= 1; break;
    case I_BRIGHT: brightIdx = step(brightIdx, 4); break;
    case I_CLOCK: clockStyle = step(clockStyle, 3); break;
    case I_ZONE: zoneIdx = step(zoneIdx, ZONE_COUNT); break;
    case I_WIRE: wirePick = step(wirePick, nsign::WIRE_COUNT); break;
    case I_JOY: joyPick = !joyPick; break;
  }
}

// Typing the message: the keyboard's keys, until Enter (kept) or Esc (left as it was). The sign shows what is typed.
void typeMessage(int32_t &knobAt) {
  if (!units::now.kb) { nimrod::face("Message", "Plug the keyboard", "into Port A to type one", "Press: back"); }
  xSemaphoreTake(textLock, portMAX_DELAY); typed = ""; xSemaphoreGive(textLock);
  typingNow = units::now.kb;
  uint32_t touched = millis();
  String shown = "\x01";
  while (millis() - touched < SETTINGS_IDLE_MS) {
    M5Dial.update();
    units::poll();
    if (M5Dial.BtnA.wasClicked()) break;
    char c = units::now.key;
    if (c) {
      touched = millis();
      typingNow = true;
      xSemaphoreTake(textLock, portMAX_DELAY);
      if (c == 0x0A) { message = typed.length() ? typed : String(nsign::DEFAULT_MESSAGE); prefs.putString("message", message); }
      else if (c == 0x08) { if (typed.length()) typed.remove(typed.length() - 1); }
      else if (c >= 0x20 && c <= 0x7E && (int)typed.length() < MESSAGE_MAX) typed += c;
      String now = typed;
      xSemaphoreGive(textLock);
      if (c == 0x0A || c == 0x1B) break;
      if (now != shown) { shown = now; nimrod::face("Message", now.length() > 16 ? "..." + now.substring(now.length() - 16) : now, "Enter: keep it", "Esc: leave it"); }
    } else if (units::now.kb && shown == "\x01") {
      shown = "";
      nimrod::face("Message", "Type on the keyboard", "Enter: keep it", "Esc: leave it");
    }
    delay(10);
  }
  typingNow = false;
  nsign::scrollPos = nsign::SW;
  knobAt = M5Dial.Encoder.read();
}

// Returns when the person is done (or SETTINGS_IDLE_MS untouched). `knobAt` is the sketch's own knob count, kept in step
// so leaving does not send the turns made in here.
void settings(int32_t &knobAt, int32_t stepsPerClick) {
  int item = 0;
  bool inItem = false;
  uint8_t wirePick = wireSet;
  joyPick = usbmouse::chosen;
  uint32_t touched = millis();
  int32_t start = M5Dial.Encoder.read();
  String last = "\x01";
  while (millis() - touched < SETTINGS_IDLE_MS) {
    M5Dial.update();
    units::poll();
    int32_t clicks = (M5Dial.Encoder.read() - start) / stepsPerClick;
    if (clicks) {
      start += clicks * stepsPerClick;
      touched = millis();
      if (!inItem) item = ((item + clicks) % ITEM_COUNT + ITEM_COUNT) % ITEM_COUNT;
      else for (int k = 0; k < abs(clicks); k++) change(item, clicks > 0 ? 1 : -1, wirePick);
    }
    if (M5Dial.BtnA.wasClicked()) {
      touched = millis();
      if (!inItem) {
        if (item == I_DONE) break;
        if (item == I_MESSAGE) { typeMessage(start); last = "\x01"; continue; }
        inItem = true;
      } else {
        inItem = false;
        if (item == I_WIRE && wirePick != wireSet) {
          prefs.putUChar("wire", wirePick);
          nimrod::face("LED wire", nsign::LED_PIN_NAMES[wirePick], "Restarting...");
          delay(800);
          ESP.restart();
        }
        if (item == I_JOY && joyPick != usbmouse::chosen) {
          nimrod::face("Joystick", joyPick ? "USB mouse" : "Screen's cursor", "Restarting...",
                       joyPick ? "Hold the knob as it starts: undo" : "No USB port? Unplug, plug in");
          usbmouse::choose(joyPick);   // kept, the button let go, and a restart
        }
        if (item == I_CLOCK || item == I_ZONE) { timeStarted = false; startClock(); }
        saveAll();
      }
    }
    test = item == I_CABLE || item == I_TURN || item == I_ORDER || item == I_ZIGZAG;
    String said = String(item) + (inItem ? "+" : "-") + valueOf(item, wirePick);
    if (said != last) {
      last = said;
      if (!inItem) nimrod::face("Settings", String("> ") + ITEM_NAMES[item], valueOf(item, wirePick), "Turn: next. Press: choose");
      else if (test) nimrod::face(ITEM_NAMES[item], valueOf(item, wirePick), "Sign: 1 2 3 4, standing up", "Turn: change. Press: keep");
      else nimrod::face(ITEM_NAMES[item], valueOf(item, wirePick), "Turn: change", "Press: keep");
    }
    delay(10);
  }
  test = false;
  saveAll();
  knobAt = M5Dial.Encoder.read();
}

}  // namespace signview
