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

namespace nimrod {

// Choose one of `n` names; returns its index. The sketch's own input (the Dial's knob, the Core2's touch buttons).
typedef int (*Chooser)(const String *names, int n);

struct Config {
  const char *label;        // how the device is named on the account's list of screens ("Nimrod Dial")
  const char *setupSsid;    // its own network while it is being set up ("Nimrod Dial setup")
  const char *defaultBase;  // the site
  bool forgetWifi;          // the sketch saw the "forget everything" hold at start-up
};

// The words a press answered: how many of the person's screens heard it, or why not.
struct Sent {
  int http;      // the status code, or a negative number when nothing reached the site
  int screens;   // how many screens heard it (200 only)
};

void begin(const Config &cfg);
// Join Wi-Fi (or run the setup page), pair, and choose whose screens. Returns when it is ready to press.
void ensureReady(Chooser choose);
bool online();
void rejoin();
Sent press(const char *device, const char *word);
void forgetPairing();                 // forget the key and whose screens, and start again
const String &personName();
// The face: a title and up to three lines, centred.
void face(const String &title, const String &l1 = "", const String &l2 = "", const String &l3 = "");
// A press, said back on the face: "Yes: sent", "No: no screen is on", "Not allowed: pair again".
void showSent(const String &said, const Sent &s);

}  // namespace nimrod
