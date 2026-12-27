// usb_mouse.h - THE JOYSTICK AS A REAL USB MOUSE, on the computer the Dial is plugged into (2026-12-27; the light-tiles
// session's list, after the lag fix had run an hour on Mike's Dial). The knob, the keys, the Byte Button and the sign stay
// on Wi-Fi as they are; only the stick changes, and only when somebody picks it.
//
// WHERE THE STICK GOES is a setting kept on the Dial ("dialusb" / "joy"): this screen's cursor (0, the default: the site's
// cursor, as before) or USB mouse (1). Changed in the Dial's settings (hold the knob 3 s, let go: "Joystick"); picking the
// other one restarts the Dial, because its USB cannot change while it runs. ONE PLACE AT A TIME: in USB mouse the sketch
// never sends the site a move or a click, and in this screen's cursor the USB mouse is never started, so the pointer can
// never move twice. Starting as the screen's cursor means a Dial plugged into a desktop does not take its pointer unasked.
//
// WHY THE SAME BUILD, NOT USBMode=default (agreed with the light-tiles and devices sessions, 2026-12-27). The firmware is
// still built in "Hardware CDC and JTAG" mode, so every Dial that never picks USB mouse keeps exactly the USB port the
// "Add a device" page and the uploads know. In board package 3.3.10, USB.cpp and USBHIDMouse are built whatever the USB
// mode (guarded only by SOC_USB_OTG_SUPPORTED and CONFIG_TINYUSB_ENABLED), and USB.begin() moves the chip's one USB
// connection over to TinyUSB itself (esp32-hal-tinyusb.c, tinyusb_init). So in USB mouse the Dial is a mouse and nothing
// else: NO SERIAL PORT, so no install and no USB setup page until it is set back (from its settings, or the way out below).
// AGAINST: the setup page cannot reach it while it is a mouse. A TinyUSB serial port beside the mouse could fix that, but
// esptool-js resets through one into a download mode that comes back as a different port, which Web Serial cannot follow
// (dial_keyboard's "No serial data received"); not added until somebody needs it.
//
// THE WAY OUT WITHOUT THE MENU: hold the knob in while the Dial starts (plugged in again). In USB mouse that sets the
// stick back to this screen's cursor before the USB is started, and says so; letting go then keeps the Wi-Fi and pairing,
// and holding on goes into the usual 5-second countdown to forget them. So a Dial whose menu cannot be reached (no
// Wi-Fi at start, a hang) always comes back without its boot button.
//
// ORDER AT START (dial_wifi setup()): the way out is read first; the mouse starts after nimrod::begin() (whose
// Serial.begin() sets the USB back to the serial port: HWCDC::begin writes the PHY select, so USB.begin() must come
// after it) and BEFORE ensureReady(), so the mouse works while the Dial joins the Wi-Fi, and with none at all.
// NO PRINTS IN USB MOUSE: Serial's transmit wait is set to 0 (HWCDC::setTxTimeoutMs), because a write waits up to that
// long for a host that will never come; with 0 every print is dropped at once.
//
// THE MOUSE ITSELF is firmware/joystick_mouse's (written 2026-12-04, never run): a step every STEP_MS, each axis's push
// squared (CURVE) up to SPEED pixels, at least one pixel past the dead zone; the dead zone and the stick's turn are
// nimrod_units' own, so it feels as it does on the site. A click is a press and a release, so dragging works, each with a
// one-pixel move there and back (that sketch's note: a press with no movement may send no report). The button is let go
// when the stick is unplugged, before the restart that changes the setting, and the host is taken to have let go when
// the USB is suspended or stopped; after that, only a fresh press clicks, so a stick held through a sleep does not grab.
// IT IS A TASK OF ITS OWN (core 1, above the sign's drawing), reading the stick itself (nimrod_units stick(), under the
// port's lock), so a Wi-Fi rejoin, which holds the sketch's loop up to 20 s, never stops it.
//
// THE NUMBERS (Rule 1, argued; each becomes a setting once the Dial reads its settings from the site):
//   STEP_MS 10, SPEED 6, CURVE 2   joystick_mouse's, argued there: a full push crosses a 1080-pixel screen in about
//                                  1.8 s; squared, so a little push is fine aim and a full one is fast.
//   MOUSE_PRIORITY 3               one above the sign's drawing (2), which is above the loop (1): a step on time matters
//                                  more than a frame; it sleeps between steps.
//   STOP_WAIT_MS 100               how long the restart waits for the task to let go of the button: ten steps.
#pragma once
#include <Preferences.h>
#include <NimrodUnits.h>
#include "USB.h"
#include "USBHIDMouse.h"

namespace usbmouse {

const uint32_t STEP_MS = 10;
const float SPEED = 6.0f;
const float CURVE = 2.0f;
const UBaseType_t MOUSE_PRIORITY = 3;
const uint32_t STOP_WAIT_MS = 100;

USBHIDMouse Mouse;
bool chosen = false;                 // the saved setting, read once at start (and changed only by a restart)
volatile bool running = false;       // the USB mouse was started this time
volatile bool here = false;          // the stick answers (for the face: the loop's units::now.joy stays false)
volatile bool usbUp = false;         // a host has the USB and it is not asleep
volatile bool quitting = false, letGo = false;

bool load() {
  Preferences p;
  p.begin("dialusb", false);
  chosen = p.getUChar("joy", 0) == 1;
  p.end();
  return chosen;
}
void save(bool on) {
  Preferences p;
  p.begin("dialusb", false);
  if (p.getUChar("joy", 0) != (on ? 1 : 0)) p.putUChar("joy", on ? 1 : 0);
  p.end();
}

int step(float v) {
  if (v == 0) return 0;
  int n = (int)(powf(fabsf(v), CURVE) * SPEED + 0.5f);
  if (n == 0) n = 1;   // past the dead zone always moves
  return v < 0 ? -n : n;
}
void nudge() { Mouse.move(1, 0); Mouse.move(-1, 0); }

void task(void *) {
  bool down = false, waitUp = false;
  TickType_t last = xTaskGetTickCount();
  for (;;) {
    vTaskDelayUntil(&last, pdMS_TO_TICKS(STEP_MS));
    if (quitting) {
      if (down && usbUp) { Mouse.release(MOUSE_LEFT); nudge(); }
      down = false; letGo = true;
      continue;
    }
    units::Stick s = units::stick();
    here = s.here;
    if (!usbUp) { down = false; waitUp = true; continue; }   // the host has let go of it already
    if (!s.here) {
      if (down) { Mouse.release(MOUSE_LEFT); nudge(); down = false; }
      continue;
    }
    if (waitUp && !s.down) waitUp = false;
    const int dx = step(s.jx), dy = step(s.jy);   // jy: + toward you = down the screen, as the site's cursor
    if (dx || dy) Mouse.move(dx, dy);
    const bool press = s.down && !waitUp;
    if (press && !down) { Mouse.press(MOUSE_LEFT); nudge(); down = true; }
    if (!press && down) { Mouse.release(MOUSE_LEFT); nudge(); down = false; }
  }
}

void usbEvent(void *, esp_event_base_t, int32_t id, void *) {
  if (id == ARDUINO_USB_STARTED_EVENT || id == ARDUINO_USB_RESUME_EVENT) usbUp = true;
  else if (id == ARDUINO_USB_STOPPED_EVENT || id == ARDUINO_USB_SUSPEND_EVENT) usbUp = false;
}

// Reads the setting, first thing at start. The way out: true (and the setting put back) when the knob was held in at start
// while it was a USB mouse.
bool wayOut(bool heldAtStart) {
  load();
  if (!heldAtStart || !chosen) return false;
  save(false);
  chosen = false;
  return true;
}

// After nimrod::begin() (its Serial.begin) and before ensureReady(); after units::begin(), with stickElsewhere set.
void begin() {
  if (!chosen) return;
  Serial.setTxTimeoutMs(0);
  USB.onEvent(usbEvent);
  Mouse.begin();
  USB.begin();
  running = true;
  xTaskCreatePinnedToCore(task, "usbmouse", 4096, nullptr, MOUSE_PRIORITY, nullptr, 1);
}

// The settings menu's pick: kept, the button let go, and a restart (the USB changes only at start).
void choose(bool on) {
  save(on);
  if (running) {
    quitting = true;
    for (uint32_t w = 0; w < STOP_WAIT_MS && !letGo; w += 5) delay(5);
  }
  delay(800);
  ESP.restart();
}

}  // namespace usbmouse
