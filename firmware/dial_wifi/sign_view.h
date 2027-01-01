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
// ITS SETTINGS, IN THE DIAL'S MAIN MENU: hold the knob in SIGN_HOLD_MS (the face says when to let go), then turn to an item
// and press; in an item turn to change it and press to keep it. "Done", or SETTINGS_IDLE_MS untouched, goes back.
// (2026-12-29) THE SAME HOLD GOES UP ONE LEVEL, everywhere (nimrod_units/src/MenuHold.h, where the levels are). From an item
// it keeps the change, as a press does; but LED wire and Joystick, which restart the Dial, go back unchanged, so that
// nobody restarts it by leaving. From typing a message it leaves the message as it was.
// THE BYTE BUTTON (2026-12-29, ButtonPad.h): 1 goes back as the hold does, 5 and 6 are a turn, 8 is a press; the rest, SHORT CUTS. One held alone for
// three seconds sends its usual word and goes to the first screen from anywhere in here: somebody may be asking for help.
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
//   Shape        (2026-12-27) Row of 4 (the default, 32 x 8) or Square, 2 by 2 (16 x 16): nimrod_sign's THE SHAPE. The
//                tile games take this one too, so there is one setting. Words on a square scroll across its middle.
//   Games        (2026-12-27) the light tile games, on these same lights (games_view.h). First, so it is one press away.
//   Cable side   the plain choice for a row of units on their sides: the cable going in at the left (the default,
//                Mike's row) or at the right. It sets Turn and Order together (nsign::setCableSide). Row only.
//   Turn, Order, Zigzag   the layout for any other build, by eye: the sign shows 1 2 3 4 while any of these is
//                chosen, which must stand up and read left to right. Turn and Order are the row's; on a square,
//                Turn's mirror (5 to 8) and Zigzag still hold, as they are of the units.
//   Tile 1 to 4  (2026-12-27) Square only: for each tile, in the cable's order (1 is the one the cable goes into first),
//                its corner and its turn, sixteen steps of the knob. The tile being set glows faintly where it is dark,
//                on the chain itself, so it is found whatever the layout says; the sign shows 1 2 over 3 4, which must
//                stand up. Two tiles set to one corner both show it, and the empty corner stays dark.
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
//                (2026-12-30) IT IS THE PERSON'S ONE MESSAGE, on the site: kept here at once, then sent, and the concert stage on
//                their screens shows it too; changed there, it changes here (SignAnswer.h, web/client/sign_words.js). Typed with
//                the site away, it is sent when the site is back. Until somebody chooses one, the Dial keeps the one it has.
//   Sign colors  (2026-12-30) with the words, as before; still, so a letter changes color as it goes by; or slowly the other way.
//                The person's too, sent and heard as the message is.
// SHORT CUTS (2026-12-30; Mike: "they take you to the different things in the main menu instead of having to look through"): in the
// menu's list, the buttons that did nothing there go straight to an item, as the knob's press would: 2 Message, 3 Games,
// 4 Sign, 7 Brightness (HOTS). The item's last line on the face says its button. On letting go, as 8 is, so a held one is still a call.
//   LED wire     Port B's yellow (G2) or white (G1) wire; it restarts the Dial.
//   Joystick     (2026-12-27) Screen's cursor (the default) or USB mouse: where the stick on Port A goes (usb_mouse.h).
//                It restarts the Dial. The menu is not only the sign's from then on.
//
// THE NUMBERS (Rule 1, argued):
//   SIGN_HOLD_MS 3000   MenuHold.h's UP_MS, one hold for the way in and the way up: between Back (HOLD_MS, 0.6 s) and
//                       pairing again (FORGET_MS, 8 s), far enough from both that neither is hit by a slow hand; the
//                       face says when it is reached.
//   SETTINGS_IDLE_MS 30000  as the Puzzle board's: a menu is never left open by itself.
//   SCROLL_SPEED 10 LEDs a second, CLOCK_SHOW_MS 5000: the Puzzle board's own, already watched on the units.
//   FRAME_MS 25         40 frames a second: smooth at that speed, and most of core 1 left to the loop.
//   SIGN_PRIORITY 2     one above the loop's (1), so a frame is drawn on time; it sleeps between frames.
//   SIGN_POLL_MS 5000   how often the site is asked: a status shows within about five seconds of being turned on, and
//                       twelve small requests a minute is well inside what one device may send.
//   SIGN_STALE_MS 30000 with no answer for this long (the Wi-Fi gone, the site down), a status is dropped rather than
//                       left showing: an old DO NOT DISTURB is worse than none.
//                       (The site's status, and the person's message with it: a change on a screen is here in about that time.)
//   SIGN_BACKOFF_MAX_MS 60000  the longest wait between tries while the site does not answer: a site back up is seen
//                       within a minute, and a site that is down is not asked twelve times a minute for nothing.
//   SIGN_ASK_WAIT_MS 5000  how long one question may wait: on its own task it holds up nothing but the next question.
//   HEAP_REPORT_MS 600000  (2026-12-27, for 0.3.8's hour on Mike's Dial) how often the free-memory line is printed again
//                       after the first: one line at start shows the memory then, not memory slowly running down with two
//                       TLS sessions open. Ten minutes is about six readings in an hour, and almost nothing on the cable.
#pragma once
#include <FastLED.h>
#include <MenuHold.h>     // nimrod_units: the hold that goes up one level (2026-12-29)
#include <NimrodSign.h>
#include <Preferences.h>
#include <time.h>
#include "button_pad.h"  // the Byte Button in the menus (2026-12-29)
#include "usb_mouse.h"   // the Joystick item (2026-12-27)

namespace signview {

const uint32_t SIGN_HOLD_MS = menus::UP_MS;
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
const int MESSAGE_MAX = nsign::WORDS_MAX;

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
volatile bool lend = false, lent = false;   // a game wants the lights (games_view.h); drawTask has stood aside
volatile bool typingNow = false;     // the message being typed: its last few letters, still
SemaphoreHandle_t textLock;
String message = nsign::DEFAULT_MESSAGE, typed;
bool timeStarted = false;
// The person's message and colors, and whether the site has them yet (askTask). All under textLock. Kept over a restart, with whose they
// are: words typed for one person are not sent to the next one the Dial is paired to.
const uint8_t OWE_WORDS = 1, OWE_COLORS = 2;
volatile uint8_t colors = 0;         // nsign::COLOR_IDS
uint8_t owe = 0;
uint32_t changes = 0;                // counts what was chosen here, so an answer asked for before it does not undo it
TaskHandle_t asker = nullptr;
void oweNow(uint8_t what) {          // with textLock held
  owe |= what; changes++;
  prefs.putUChar("signowe", owe);
  prefs.putString("signfor", nimrod::personId());
}
void sendNow() { if (asker) xTaskNotifyGive(asker); }
String messageNow() { xSemaphoreTake(textLock, portMAX_DELAY); String m = message; xSemaphoreGive(textLock); return m; }

// Written only when it differs from what is kept (or the default), as nsign::saveLayout: saving everything on the way out
// pinned values nobody chose, so a better default could never reach them.
void keep(const char *key, uint8_t v, uint8_t dflt) { if (prefs.getUChar(key, dflt) != v) prefs.putUChar(key, v); }
void saveAll() {
  nsign::saveLayout(prefs);
  keep("signon", on, 1); keep("signnote", notices, 1); keep("bright", brightIdx, 1); keep("signclock", clockStyle, 0); keep("tz", zoneIdx, 0);
  xSemaphoreTake(textLock, portMAX_DELAY);
  const bool changed = prefs.getUChar("signcolors", 0) != colors;
  if (changed) { prefs.putUChar("signcolors", colors); oweNow(OWE_COLORS); }
  xSemaphoreGive(textLock);
  if (changed) sendNow();
}

bool clockReady(struct tm &t) { return clockStyle != 0 && getLocalTime(&t, 0) && t.tm_year + 1900 >= 2025; }
// The hours and the minutes apart (a square shows one over the other), and together.
void clockParts(const struct tm &t, String &hours, String &minutes) {
  int h = t.tm_hour;
  if (clockStyle == 1) { h %= 12; if (!h) h = 12; }
  char b[12];
  snprintf(b, sizeof b, clockStyle == 2 ? "%02d" : "%d", h);
  hours = b;
  snprintf(b, sizeof b, "%02d", t.tm_min);
  minutes = b;
}
String clockText(const struct tm &t) {
  String h, m;
  clockParts(t, h, m);
  return h + ":" + m;
}

// ---- the drawing task (core 1, above the loop) ----
void drawTask(void *) {
  bool showingClock = false, wasOff = false;
  uint32_t clockUntil = 0, last = millis();
  float hue = 0;
  uint8_t brightShown = 255, statusShown = 0;
  String msg, tail;
  for (;;) {
    uint32_t now = millis();
    float dt = (now - last) / 1000.0f;
    if (dt > 0.1f) dt = 0.1f;
    last = now;
    // Here, so a backoff cannot keep it up longer, and before a game is given the lights, since its face shows the status
    // too. Signed, so an answeredAt set on the other core a moment after this millis() reads as "just now", not as fifty
    // days ago.
    if (status && (int32_t)(millis() - answeredAt) > (int32_t)SIGN_STALE_MS) status = 0;
    lent = lend;                         // between two pictures, so the game and this task never send at once
    if (lent) { wasOff = false; vTaskDelay(pdMS_TO_TICKS(20)); continue; }
    if (brightShown != brightIdx) { brightShown = brightIdx; FastLED.setBrightness(nsign::BRIGHT_LEVELS[brightShown % 4]); }
    nsign::clearFb();
    if (!on) {
      if (!wasOff) { nsign::showFb(); wasOff = true; }   // dark once, then left alone
      vTaskDelay(pdMS_TO_TICKS(200));
      continue;
    }
    wasOff = false;
    xSemaphoreTake(textLock, portMAX_DELAY);
    msg = message;
    const unsigned showN = nsign::square() ? 2 : 4;   // the last letters typed that fit, with the cursor after them
    tail = typed.length() > showN ? typed.substring(typed.length() - showN) : typed;
    xSemaphoreGive(textLock);
    struct tm t;
    if (test) {
      nsign::drawUnitNumbers();
      showingClock = false;
    } else if (typingNow) {
      nsign::setText(tail);
      nsign::drawText(0, 0, false, CRGB(255, 200, 80));
      if ((now / 400) % 2) for (int y = 0; y < 8; y++) nsign::spx(min(nsign::textW + 1, nsign::SW - 1), y + nsign::textTop(), CRGB(80, 80, 80));
      nsign::scrollPos = nsign::SW;
    } else if (status && notices) {   // (status is cleared when notices go off, below)
      // A status from the site, in place of the message: one steady colour (no rainbow, no blinking), from the right.
      if (statusShown != status) { statusShown = status; nsign::scrollPos = nsign::SW; showingClock = false; }
      nsign::setText(DND_WORDS);
      nsign::scrollStep(dt, SCROLL_SPEED);
      nsign::drawText(lroundf(nsign::scrollPos), 0, false, CRGB(255, 140, 0));
    } else if (showingClock && clockReady(t)) {
      if (nsign::square()) {
        String h, m;
        clockParts(t, h, m);
        nsign::drawTwoLines(h, m, CRGB::White);
      } else {
        nsign::setText(clockText(t));
        nsign::drawText((nsign::SW - nsign::textW) / 2, 0, false, CRGB::White);
      }
      if (now >= clockUntil) { showingClock = false; nsign::scrollPos = nsign::SW; }
    } else {
      if (statusShown) { statusShown = 0; nsign::scrollPos = nsign::SW; }   // the message comes back from the right
      showingClock = false;
      nsign::setText(msg);
      bool done = nsign::scrollStep(dt, SCROLL_SPEED);
      hue += nsign::COLOR_HUES[colors % nsign::COLOR_COUNT] * dt;
      if (hue < 0) hue += 256; else if (hue >= 256) hue -= 256;
      nsign::drawText(lroundf(nsign::scrollPos), (uint8_t)hue, true);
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

// What the site says the sign shows, taken unless something was chosen here since it was asked, or is still to be sent.
void hear(const nsign::SignAnswer &a, uint32_t asked) {
  xSemaphoreTake(textLock, portMAX_DELAY);
  if (asked == changes) {
    if (a.hasWords && !(owe & OWE_WORDS)) {
      const String says = a.words[0] ? a.words : nsign::DEFAULT_MESSAGE;
      if (says != message) { message = says; prefs.putString("message", says); }
    }
    // One being turned to in the menu differs from what is kept: left alone.
    if (a.colors >= 0 && !(owe & OWE_COLORS) && prefs.getUChar("signcolors", 0) == colors && a.colors != colors) {
      prefs.putUChar("signcolors", a.colors);
      colors = a.colors;
    }
  }
  xSemaphoreGive(textLock);
}
// Sends what was chosen here. True when there is nothing left to try soon. It uses the main connection, which a press would have to
// wait for, so it is called only just after the site has answered a question on the other one: a slow site is not kept waiting on.
bool tell() {
  xSemaphoreTake(textLock, portMAX_DELAY);
  const String who = nimrod::personId();
  const uint8_t what = owe;
  const uint32_t asked = changes;
  static char json[2 * MESSAGE_MAX + 48];   // only this task writes it
  if (what) nsign::writeSignSays(json, sizeof json, what & OWE_WORDS ? (message == nsign::DEFAULT_MESSAGE ? "" : message.c_str()) : nullptr, what & OWE_COLORS ? colors : -1);
  xSemaphoreGive(textLock);
  if (!what) return true;
  String ans;
  const int code = nimrod::call("POST", "/api/device/sign/" + who, json, ans, SIGN_ASK_WAIT_MS);
  const bool kept = code == 200, refused = code == 400 || code == 403 || code == 422;   // refused: asking again changes nothing
  if (!kept && !refused) return false;
  xSemaphoreTake(textLock, portMAX_DELAY);
  if (asked == changes) { owe = 0; prefs.putUChar("signowe", 0); }
  xSemaphoreGive(textLock);
  if (kept) hear(nsign::readSignAnswer(ans.c_str()), asked);
  return true;
}

// Paired to somebody else since: the last person's words, their colors, and anything still to be sent of theirs go.
void whose() {
  const String who = nimrod::personId();
  xSemaphoreTake(textLock, portMAX_DELAY);
  const String was = prefs.getString("signfor", "");
  if (was != who) {
    if (was.length()) {   // not known: a Dial from before this, whose message is its person's
      message = nsign::DEFAULT_MESSAGE; prefs.putString("message", message);
      colors = 0; prefs.putUChar("signcolors", 0);
      owe = 0; prefs.putUChar("signowe", 0);
      changes++;
    }
    prefs.putString("signfor", who);
  }
  xSemaphoreGive(textLock);
}

// The site's word, asked by a task of its own (core 0, its own connection), never from the loop.
void askTask(void *) {
  uint32_t wait = SIGN_POLL_MS;
  uint32_t toldAt = 0;
  bool told = false;
  uint32_t sendWait = 0, triedAt = 0;   // something chosen here that did not go: tried again, less and less often
  for (;;) {
    if (!nimrod::online() || !nimrod::personId().length()) {
      status = 0; wait = SIGN_POLL_MS;
      vTaskDelay(pdMS_TO_TICKS(1000));
      continue;
    }
    whose();
    if (!on && !owe) {
      status = 0; wait = SIGN_POLL_MS;
      if (ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(1000))) sendWait = 0;
      continue;
    }
    xSemaphoreTake(textLock, portMAX_DELAY);
    const uint32_t asked = changes;
    xSemaphoreGive(textLock);
    String ans;
    const String path = "/api/device/sign/" + nimrod::personId() + (notices == 2 ? "?words=1&who=person" : "?words=1&who=anyone");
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
        Serial.printf("sign: %u questions, %u on the open connection, %u ms on average, longest %u ms, %u cut off, closed %u times for memory\n",
                      a.requests, a.reused, a.totalMs / a.requests, a.longestMs, a.cutOff, a.closedForMemory);
    }
    if (code == 200) {
      answeredAt = millis();   // the time first, then the status: drawTask must never see a new status with an old time
      const nsign::SignAnswer a = nsign::readSignAnswer(ans.c_str());
      status = a.dnd && notices ? 1 : 0; wait = SIGN_POLL_MS;
      hear(a, asked);
      if (millis() - triedAt >= sendWait) {
        triedAt = millis();
        sendWait = tell() ? 0 : min(max(sendWait * 2, SIGN_POLL_MS), SIGN_BACKOFF_MAX_MS);
      }
    }
    else if (code == 403 || code == 404) { answeredAt = millis(); status = 0; wait = SIGN_POLL_MS; }   // not ours, or not on the site yet
    else wait = min(wait * 2, SIGN_BACKOFF_MAX_MS);
    if (ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(wait))) sendWait = 0;   // or until something is chosen here
  }
}

void begin() {
  prefs.begin("puzzleboard", false);   // the Puzzle board's names (firmware/puzzle_board), so the layout carries over
  nsign::loadLayout(prefs, true);   // the Dial draws squares too (Shape)
  nsign::scrollPos = nsign::SW;
  on = prefs.getUChar("signon", 1) % 2;
  notices = prefs.getUChar("signnote", 1) % 3;
  brightIdx = prefs.getUChar("bright", 1) % 4;
  clockStyle = prefs.getUChar("signclock", 0) % 3;
  zoneIdx = prefs.getUChar("tz", 0) % ZONE_COUNT;
  wireSet = prefs.getUChar("wire", 0) % nsign::WIRE_COUNT;
  message = prefs.getString("message", nsign::DEFAULT_MESSAGE);
  colors = prefs.getUChar("signcolors", 0) % nsign::COLOR_COUNT;
  owe = prefs.getUChar("signowe", 0);
  textLock = xSemaphoreCreateMutex();
  nsign::begin(nsign::LED_PINS[wireSet], nsign::BRIGHT_LEVELS[brightIdx]);
  xTaskCreatePinnedToCore(drawTask, "sign", 6144, nullptr, SIGN_PRIORITY, nullptr, 1);
  xTaskCreatePinnedToCore(askTask, "signask", 12288, nullptr, 1, &asker, 0);   // a TLS handshake wants a deep stack
}

// ---- the settings, on the Dial's own screen (core 1, the sketch's loop waits here) ----
enum Item { I_GAMES, I_ON, I_MESSAGE, I_COLORS, I_NOTICES, I_SHAPE, I_CABLE, I_TURN, I_ORDER, I_ZIGZAG, I_TILE1, I_TILE2, I_TILE3, I_TILE4, I_BRIGHT,
            I_CLOCK, I_ZONE, I_WIRE, I_JOY, I_DONE, ITEM_COUNT };
const char *const ITEM_NAMES[] = {"Games", "Sign", "Message", "Sign colors", "Site status", "Shape", "Cable side", "Turn", "Order", "Zigzag", "Tile 1", "Tile 2",
                                  "Tile 3", "Tile 4", "Brightness", "Clock", "Time zone", "LED wire", "Joystick", "Done"};
// The short cuts (SHORT CUTS, above): the button's bit and its item.
struct Hot { uint8_t key; int item; };
const Hot HOTS[] = {{tilegames::KEY_MUSIC, I_MESSAGE}, {tilegames::KEY_UP, I_GAMES}, {tilegames::KEY_DOWN, I_ON}, {64, I_BRIGHT}};
const uint8_t HOT_KEYS = tilegames::KEY_MUSIC | tilegames::KEY_UP | tilegames::KEY_DOWN | 64;
int hotFor(uint8_t let) { for (const Hot &h : HOTS) if (let & h.key) return h.item; return -1; }
String hotSaid(int it) {   // "Press, or button 2", under an item with one
  if (units::now.bb) for (const Hot &h : HOTS) if (h.item == it) return String("Press, or button ") + (__builtin_ctz(h.key) + 1);
  return "Turn, then press";
}
// (2026-12-27) The row's layout items on a row, the tiles' on a square; the rest always.
bool shown(int it) {
  if (it == I_CABLE || it == I_TURN || it == I_ORDER) return !nsign::square();
  if (it >= I_TILE1 && it <= I_TILE4) return nsign::square();
  return true;
}
bool layoutItem(int it) { return it == I_SHAPE || (it >= I_CABLE && it <= I_TILE4); }
// (2026-12-27) Not the sign's, but this is the Dial's one settings menu, so its title is "Main menu" (2026-12-29;
// it was "Settings"). Joystick: this screen's cursor or a USB mouse (usb_mouse.h); a change is kept and restarts the Dial, as LED wire does.
bool joyPick = false;

String valueOf(int it, uint8_t wirePick) {
  switch (it) {
    case I_ON: return on ? "On" : "Off";
    case I_NOTICES: return notices == 1 ? "Anyone's" : notices == 2 ? "This person's" : "Not shown";
    case I_SHAPE: return nsign::SHAPE_NAMES[nsign::shapeSet % nsign::SHAPE_COUNT];
    case I_TILE1: case I_TILE2: case I_TILE3: case I_TILE4: {
      const int k = it - I_TILE1;
      return String(nsign::CORNER_NAMES[nsign::tilePlace[k] & 3]) + ", turn " + String((nsign::tileTurn[k] & 3) + 1) + " of 4";
    }
    case I_CABLE: return nsign::CABLE_NAMES[nsign::cableSide()];
    case I_TURN: return String(nsign::turnSet + 1) + " of 8";
    case I_ORDER: return nsign::orderSet ? "Reversed" : "Normal";
    case I_ZIGZAG: return nsign::zigzagSet ? "On" : "Off";
    case I_BRIGHT: return nsign::BRIGHT_NAMES[brightIdx % 4];
    case I_CLOCK: return CLOCK_NAMES[clockStyle % 3];
    case I_ZONE: return TIME_ZONES[zoneIdx % ZONE_COUNT].name;
    case I_MESSAGE: { const String m = messageNow(); return m.length() > 14 ? m.substring(0, 14) + "..." : m; }
    case I_COLORS: return nsign::COLOR_NAMES[colors % nsign::COLOR_COUNT];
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
    case I_SHAPE: nsign::setShape(nsign::square() ? nsign::ROW : nsign::SQUARE); nsign::scrollPos = nsign::SW; break;
    case I_TILE1: case I_TILE2: case I_TILE3: case I_TILE4: {   // corner and turn as one: 4 x 4 steps
      const int k = it - I_TILE1;
      const uint8_t v = step((nsign::tilePlace[k] & 3) * 4 + (nsign::tileTurn[k] & 3), 16);
      nsign::tilePlace[k] = v / 4; nsign::tileTurn[k] = v % 4;
      break;
    }
    case I_CABLE: nsign::setCableSide(nsign::cableSide() == 0 ? 1 : 0); break;
    case I_TURN: nsign::turnSet = step(nsign::turnSet, 8); break;
    case I_ORDER: nsign::orderSet ^= 1; break;
    case I_ZIGZAG: nsign::zigzagSet ^= 1; break;
    case I_BRIGHT: brightIdx = step(brightIdx, 4); break;
    case I_COLORS: colors = step(colors, nsign::COLOR_COUNT); break;
    case I_CLOCK: clockStyle = step(clockStyle, 3); break;
    case I_ZONE: zoneIdx = step(zoneIdx, ZONE_COUNT); break;
    case I_WIRE: wirePick = step(wirePick, nsign::WIRE_COUNT); break;
    case I_JOY: joyPick = !joyPick; break;
  }
}

void letGoNow(menus::Level here, const char *more = "") { nimrod::face("Let go now", menus::upTo(here), more, ""); }

// Typing the message: the keyboard's keys, until Enter (kept) or Esc (left as it was). The sign shows what is typed.
// A press, the hold, or button 1 leaves it as it was too. False when it was left alone, or a held button was sent.
bool typeMessage(int32_t &knobAt) {
  if (!units::now.kb) { nimrod::face("Message", "Plug the keyboard", "into Port A to type one", "Press: back"); }
  xSemaphoreTake(textLock, portMAX_DELAY); typed = ""; xSemaphoreGive(textLock);
  typingNow = units::now.kb;
  uint32_t touched = millis();
  String shown = "\x01";
  buttonpad::WayOut way;
  bool alone = true;
  buttonpad::menuLights(tilegames::KEY_BACK);
  while (millis() - touched < SETTINGS_IDLE_MS) {
    M5Dial.update();
    units::poll();
    const auto what = buttonpad::look(way);
    if (what == way.CALL) break;
    if (M5Dial.BtnA.wasPressed() || way.did.any) touched = millis();
    if (M5Dial.BtnA.wasClicked() || what == way.UP) { alone = false; break; }
    if (what == way.TELL) letGoNow(menus::Level::Typing);
    if (what != way.STAY) { delay(10); continue; }
    char c = units::now.key;
    if (c) {
      touched = millis();
      typingNow = true;
      xSemaphoreTake(textLock, portMAX_DELAY);
      if (c == 0x0A) { message = typed.length() ? typed : String(nsign::DEFAULT_MESSAGE); prefs.putString("message", message); oweNow(OWE_WORDS); }
      else if (c == 0x08) { if (typed.length()) typed.remove(typed.length() - 1); }
      else if (c >= 0x20 && c <= 0x7E && (int)typed.length() < MESSAGE_MAX) typed += c;
      String now = typed;
      xSemaphoreGive(textLock);
      if (c == 0x0A) sendNow();
      if (c == 0x0A || c == 0x1B) { alone = false; break; }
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
  return !alone;
}

// Returns when the person is done (or SETTINGS_IDLE_MS untouched). `knobAt` is the sketch's own knob count, kept in step
// so leaving does not send the turns made in here.
// A held button that was sent leaves too, for the first screen.
// True when Games was chosen: the sketch then opens them (games_view.h, which needs this file, not the other way round).
bool settings(int32_t &knobAt, int32_t stepsPerClick) {
  int item = 0;
  bool games = false;
  bool inItem = false;
  uint8_t wirePick = wireSet;
  joyPick = usbmouse::chosen;
  uint32_t touched = millis();
  int32_t start = M5Dial.Encoder.read();
  String last = "\x01";
  buttonpad::WayOut way;
  const tilegames::ButtonPad::Did &pad = way.did;
  auto keep = [&item]() {
    if (item == I_CLOCK || item == I_ZONE) { timeStarted = false; startClock(); }
    saveAll();
  };
  while (millis() - touched < SETTINGS_IDLE_MS) {
    M5Dial.update();
    units::poll();
    const auto what = buttonpad::look(way);
    if (what == way.CALL) break;
    if (M5Dial.BtnA.wasPressed() || pad.any) touched = millis();
    buttonpad::menuLights(tilegames::MENU_KEYS | (inItem ? 0 : HOT_KEYS));
    const menus::Level here = inItem ? menus::Level::Item : menus::Level::Main;
    if (what == way.TELL) {
      const bool dropped = inItem && ((item == I_WIRE && wirePick != wireSet) || (item == I_JOY && joyPick != usbmouse::chosen));
      letGoNow(here, dropped ? "Not changed" : "");
    }
    if (what == way.UP) {
      if (menus::after(here, menus::Leave::Held) == menus::Level::First) break;
      wirePick = wireSet; joyPick = usbmouse::chosen;   // these two only by a press: they restart the Dial
      keep();
      inItem = false;
      touched = millis(); start = M5Dial.Encoder.read(); last = "\x01";
      continue;
    }
    if (what != way.STAY) { delay(10); continue; }
    int32_t clicks = (M5Dial.Encoder.read() - start) / stepsPerClick;
    if (clicks) {
      start += clicks * stepsPerClick;
      touched = millis();
    }
    // The buttons turn too: through the list at once, and in an item as they are let go, so a call changes nothing (ButtonPad.h).
    clicks += inItem ? ((pad.let & tilegames::KEY_RIGHT) != 0) - ((pad.let & tilegames::KEY_LEFT) != 0) : pad.step;
    if (clicks) {
      if (!inItem) {
        const int dir = clicks > 0 ? 1 : -1;
        for (int k = 0; k < abs(clicks); k++) do item = (item + dir + ITEM_COUNT) % ITEM_COUNT; while (!shown(item));
      } else for (int k = 0; k < abs(clicks); k++) change(item, clicks > 0 ? 1 : -1, wirePick);
    }
    const int hot = inItem ? -1 : hotFor(pad.let);
    if (hot >= 0) item = hot;
    if (hot >= 0 || M5Dial.BtnA.wasClicked() || pad.let & tilegames::KEY_CHOOSE) {
      touched = millis();
      if (!inItem) {
        if (item == I_DONE) break;
        if (item == I_GAMES) { games = true; break; }
        if (item == I_MESSAGE) {
          if (!typeMessage(start)) break;
          touched = millis(); last = "\x01";   // typing may have taken longer than this menu waits
          continue;
        }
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
                       joyPick ? "Undo: hold in at start" : "No port? Plug in again");
          usbmouse::choose(joyPick);   // kept, the button let go, and a restart
        }
        keep();
      }
    }
    test = layoutItem(item);
    nsign::markUnit = (item >= I_TILE1 && item <= I_TILE4) ? item - I_TILE1 : -1;
    String said = String(item) + (inItem ? "+" : "-") + valueOf(item, wirePick);
    if (said != last) {
      last = said;
      if (!inItem) nimrod::face("Main menu", String("> ") + ITEM_NAMES[item], valueOf(item, wirePick), hotSaid(item));
      else if (test) nimrod::face(ITEM_NAMES[item], valueOf(item, wirePick),
                                  nsign::square() ? "Sign: 1 2 over 3 4, upright" : "Sign: 1 2 3 4, standing up",
                                  "Turn, press to keep");
      else nimrod::face(ITEM_NAMES[item], valueOf(item, wirePick), "Turn: change", "Press: keep");
    }
    delay(10);
  }
  test = false;
  nsign::markUnit = -1;
  saveAll();
  knobAt = M5Dial.Encoder.read();
  return games;
}

}  // namespace signview
