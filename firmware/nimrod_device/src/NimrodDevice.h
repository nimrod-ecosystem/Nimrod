// NimrodDevice.h - AN M5STACK CONTROLLER ON WI-FI, SHARED BY THE DIAL AND THE CORE2 BUTTONS (rows 2.413, 2.420; notes HQ, HR).
//
// What every Nimrod controller needs, once, so the Dial and the Core2 cannot drift apart:
//   1. Wi-Fi from a phone: no saved network (or the saved one will not join), it makes its own network and a one-page
//      form asks for the home Wi-Fi's name and password. Typed by the person into the device; never sent to the site.
//   2. Pairing: the site's screen pairing (/api/screen-pair): a six-character code shown on the device, typed by a
//      signed-in person at nimrodecosystem.com/pair; the device's poll (with a secret only it holds) gets the account's key.
//   3. Whose screens: the account's people, one chosen on the device (the sketch's own chooser: a knob, or buttons).
//   4. Pressing: POST /api/device/press/<person> with one of the site's device words (web/server/drive.py DEVICE_WORDS).
// HTTPS with the ESP32's own libraries and its built-in certificate bundle, so the site's certificate is checked.
//
// The drawing is M5Unified's (M5.Display), the same on the Dial's round 240 x 240 and the Core2's 320 x 240.

#pragma once
#include <Arduino.h>

#define NIMROD_AS_TEXT_(x) #x
#define NIMROD_AS_TEXT(x) NIMROD_AS_TEXT_(x)

namespace nimrod {

// Choose one of `n` names; returns its index. The sketch's own input (the Dial's knob, the Core2's touch buttons).
typedef int (*Chooser)(const String *names, int n);

struct Config {
  const char *label;        // how the device is named on the account's list of screens ("Nimrod Dial")
  const char *setupSsid;    // its own network while it is being set up ("Nimrod Dial setup")
  const char *defaultBase;  // the site
  bool forgetWifi;          // the sketch saw the "forget everything" hold at start-up
  // (2026-12-27) While the start-up hold goes on: is it still held? Given, the hold only forgets after FORGET_HOLD_MS more
  // with a countdown on the face, and letting go keeps everything. Not given, a hold forgets at once, as before.
  // Either way it is ignored after a software restart (an update, the setup page's own restart): a knob being used
  // as the device restarts is not somebody asking to forget.
  bool (*stillHeld)() = nullptr;
  // Told to the site's "Add a device" page (Improv's device information). A release says its own (NIMROD_VERSION, from
  // firmware/tools/release_firmware.py, 2026-12-27); a build by hand says this.
#ifdef NIMROD_VERSION
  const char *version = NIMROD_AS_TEXT(NIMROD_VERSION);
#else
  const char *version = "0.3.17";
#endif
};

// The words a press answered: how many of the person's screens heard it, or why not.
struct Sent {
  int http;      // the status code, or a negative number when nothing reached the site
  int screens;   // how many screens heard it (200 only)
  String to;     // (2026-12-27) which: the one screen's name, "unnamed screen", or "2 screens" (200 only)
};

// True when the person wants out of a setup step (the sketch's own "back": a button held, say).
typedef bool (*Cancel)();

void begin(const Config &cfg);
// Join Wi-Fi (or run the setup page), pair, and choose whose screens. Returns when it is ready to press. For a device
// that means nothing without the site (the Dial).
void ensureReady(Chooser choose);

// (row 2.443) A DEVICE THAT WORKS WITHOUT THE SITE (the dual buttons: "a portable yes/no device for doctor visits").
// Nothing here waits: the saved Wi-Fi is joined in the background, and the site is used only once it is paired.
void startWiFi();                     // join the saved Wi-Fi in the background, if there is one, and keep rejoining
void pauseWiFi();                     // standby: the radio off (a light sleep cannot keep a connection)
bool resumeWiFi();                    // out of standby: join the saved Wi-Fi again; true when there is one
bool paired();                        // a key and whose screens are both saved
bool resumeSetup();                   // the setup page saved a network just before this start: carry on to pairing
// Deliberate, from the sketch's menu: the Wi-Fi (the setup page if it will not join), pairing, whose screens. Every
// wait in it ends when `cancel` says so, and the setup page restarts the device once a network is saved (resumeSetup
// is then true). Returns true when paired.
bool connect(Chooser choose, Cancel cancel);
void forgetAll();                     // Wi-Fi, pairing and whose screens, then start again
// (row 2.443) Set up over the USB cable from the site's "Add a device" page (Improv Wi-Fi Serial: the Wi-Fi, then the
// claim link for a new pairing code). Call it often from loop(). True when it did something, so the sketch redraws.
bool serveUsb(Chooser choose, Cancel cancel);

bool online();
void rejoin();
// `waitMs`: how long to wait for the site. A press on a device people carry should not hang for long when the Wi-Fi is
// there but the site is not.
Sent press(const char *device, const char *word, uint32_t waitMs = 8000);
void forgetPairing();                 // forget the key and whose screens, and start again

// The device's own voice (NimrodVoice.h, made by firmware/tools/make_device_voice.py): a host with a speaker (the
// Core2) says the word itself. `volume` 0-255. False when there is no speaker or no recording of that word.
bool canSpeak();
bool say(const char *word, uint8_t volume);
const String &personName();
String personId();   // (2026-12-27) whose screens, as the site's person id (the sign asks for its status); a copy,
                     // safe from another task (the ids are changed under a lock, below in the .cpp)
// (2026-12-09) Any other request to the site with the device's key (POST with a JSON body, or GET). The HTTP status, or
// -2 with no key yet, -3 with no Wi-Fi, another negative number when nothing reached the site.
int call(const char *method, const String &path, const String &json, String &answer, uint32_t waitMs = 8000);
// (2026-12-27) A GET on a SECOND connection of its own, for one task of the sketch's that is not the loop (the Dial's
// sign asking for its person's status). The same answers as `call`. Its own connection costs one more TLS session of
// memory, kept open between questions while memory allows (ASIDE_FLOOR in the .cpp). It waits its turn
// when the updater is asking on it (serveUpdate).
int callAside(const String &path, String &answer, uint32_t waitMs = 5000);
// (2026-12-27) Both connections are now kept open between requests (a new TLS handshake for every press made the Dial's
// joystick lag). `press`, `call` and the setup steps share the main one under a lock, so the sketch may press from a
// task of its own while its loop runs the USB page. How the main connection's requests went, since the last time this
// was asked: for a summary on the USB line. False when there were none.
struct Timing {
  uint32_t requests;    // requests made
  uint32_t reused;      // of them, sent on a connection kept open from before (no handshake)
  uint32_t totalMs;     // their time, all together: totalMs / requests is the average
  uint32_t longestMs;   // the longest one
  uint32_t closedForMemory;   // callAside's only: closed after a question because memory was short (ASIDE_FLOOR)
  uint32_t cutOff;      // (2026-12-31) an answer that began and then stopped coming
};
bool takeTiming(Timing &t);
bool takeAsideTiming(Timing &t);   // the same for callAside's connection (the Dial's sign)
bool hasKey();                        // the site gave it a key (pairing's first half), whoever's screens it presses for
// (2026-12-27) A NEW PROGRAM OVER WI-FI (NimrodUpdate.cpp): call it from loop() when nothing is being pressed. It asks
// the site now and then, on a task of its own, and installs what a signed-in person chose there. Nearly always it
// returns at once. An install holds the loop for a minute or so with the face saying so, and ends in a restart; if it did
// not work, this returns true, so the sketch redraws.
// `installing(true)` comes just before and `installing(false)` after one that did not work: anything the sketch runs
// beside the loop has to rest in between, because writing flash stops both cores for moments at a time.
bool serveUpdate(void (*installing)(bool) = nullptr);
// The face: a title and up to three lines, centred.
void face(const String &title, const String &l1 = "", const String &l2 = "", const String &l3 = "");
// A press, said back on the face: "Yes: sent", "No: no screen is on", "Not allowed: pair again".
void showSent(const String &said, const Sent &s);

}  // namespace nimrod
