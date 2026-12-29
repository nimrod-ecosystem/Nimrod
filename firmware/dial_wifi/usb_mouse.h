// usb_mouse.h - THE JOYSTICK AS A REAL USB MOUSE, on the computer the Dial is plugged into (2026-12-27; the light-tiles
// session's list, after the lag fix had run an hour on Mike's Dial). The knob, the keys, the Byte Button and the sign stay
// on Wi-Fi as they are; only the stick changes, and only when somebody picks it.
//
// WHERE THE STICK GOES is a setting kept on the Dial ("dialusb" / "joy"): this screen's cursor (0, the default: the site's
// cursor, as before) or USB mouse (1). Changed in the Dial's main menu (hold the knob 3 s, let go: "Joystick"); picking the
// other one restarts the Dial, because its USB cannot change while it runs. ONE PLACE AT A TIME: in USB mouse the sketch
// never sends the site a move or a click, and in this screen's cursor the USB mouse is never started, so the pointer can
// never move twice. Starting as the screen's cursor means a Dial plugged into a desktop does not take its pointer unasked.
//
// WHY THE SAME BUILD, NOT USBMode=default (agreed with the light-tiles and devices sessions, 2026-12-27). The firmware is
// still built in "Hardware CDC and JTAG" mode, so every Dial that never picks USB mouse keeps exactly the USB port the
// "Add a device" page and the uploads know. In board package 3.3.10, USB.cpp and USBHIDMouse are built whatever the USB
// mode (guarded only by SOC_USB_OTG_SUPPORTED and CONFIG_TINYUSB_ENABLED), and USB.begin() moves the chip's one USB
// connection over to TinyUSB itself (esp32-hal-tinyusb.c, tinyusb_init). So in USB mouse the Dial is a mouse and nothing
// else: NO SERIAL PORT, so no install and no USB setup page until it is set back (from its main menu, or the way out below).
// AGAINST: the setup page cannot reach it while it is a mouse. A TinyUSB serial port beside the mouse could fix that, but
// esptool-js resets through one into a download mode that comes back as a different port, which Web Serial cannot follow
// (dial_keyboard's "No serial data received"); not added until somebody needs it.
//
// THE WAY OUT WITHOUT THE MENU: hold the knob in while the Dial starts (plugged in again). In USB mouse that sets the
// stick back to this screen's cursor before the USB is started, and says so ("Wi-Fi and pairing kept"). That start
// forgets nothing, however long the hold (the coordinator, 2026-12-27: leaving the mouse must not risk the Wi-Fi and
// pairing; it first ran on into the 5-second countdown to forget them); forgetting them takes a second start with the
// knob held, which gets the usual countdown. So a Dial whose menu cannot be reached (no Wi-Fi at start, a hang) always
// comes back without its boot button.
//
// ORDER AT START (dial_wifi setup()): the way out is read first; then, as the screen's cursor, giveBack() (below); the
// mouse starts after nimrod::begin() and BEFORE ensureReady(), so it works while the Dial joins the Wi-Fi, and with none.
// After nimrod::begin() because its Serial.begin() (HWCDC::begin) writes the serial block's own PHY select and pad
// enable, which would take back the pads TinyUSB has just taken. CORRECTED 2026-12-27 (the light-tiles and devices
// sessions, reading 3.3.10): that does NOT give the USB back by itself. Starting the mouse also sets RTC_CNTL_USB_CONF's
// software PHY selection (usb_wrap_ll.h), which HWCDC::begin never touches and which most likely survives ESP.restart().
// GIVING IT BACK: so, as the screen's cursor and BEFORE nimrod::begin(), giveBack() clears those bits the way the board
// package's own usb_switch_to_cdc_jtag() does (esp32-hal-tinyusb.c), and holds both data lines low for DISCONNECT_MS so
// the computer sees the Dial leave and looks at it again. Only when the software selection bit is set: a Dial that has
// never been a mouse runs nothing new. NOT TRIED: the screen says to unplug it and plug it in again if no port comes back.
// NO PRINTS IN USB MOUSE: Serial's transmit wait is set to 0 (HWCDC::setTxTimeoutMs), because a write waits up to that
// long for a host that will never come; with 0 every print is dropped at once.
//
// THE MOUSE ITSELF is firmware/joystick_mouse's (written 2026-12-04, never run): a step every STEP_MS, each axis's push
// squared (CURVE) up to SPEED pixels, at least one pixel past the dead zone; the dead zone and the stick's turn are
// nimrod_units' own, so it feels as it does on the site. A click is a press and a release, so dragging works. (No
// one-pixel nudge, which that sketch had: the library's press() and release() send a report themselves, buttons() calling
// move(0, 0), and a nudge can shift the pointer at a screen's edge. The light-tiles session's reading.) The button is let go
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
//   DISCONNECT_MS 100              how long giveBack() holds the data lines low: well over the 2.5 us a host needs to
//                                  call it a disconnect, short enough not to be noticed at start. A guess until tried.
#pragma once
#include <Preferences.h>
#include <NimrodUnits.h>
#include "USB.h"
#include "USBHIDMouse.h"
#include "soc/rtc_cntl_reg.h"
#include "soc/usb_serial_jtag_reg.h"
#include "soc/io_mux_reg.h"

namespace usbmouse {

const uint32_t STEP_MS = 10;
const float SPEED = 6.0f;
const float CURVE = 2.0f;
const UBaseType_t MOUSE_PRIORITY = 3;
const uint32_t STOP_WAIT_MS = 100;
const uint32_t DISCONNECT_MS = 100;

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
void task(void *) {
  bool down = false, waitUp = false;
  TickType_t last = xTaskGetTickCount();
  for (;;) {
    vTaskDelayUntil(&last, pdMS_TO_TICKS(STEP_MS));
    if (quitting) {
      if (down && usbUp) Mouse.release(MOUSE_LEFT);
      down = false; letGo = true;
      continue;
    }
    units::Stick s = units::stick();
    here = s.here;
    // The host has let go of it already; the library's own copy of the buttons is cleared too, or its first move after
    // waking would send the button still down (a drag nobody made). Not sent while the USB is down; that is fine.
    if (!usbUp) { if (down) Mouse.release(MOUSE_LEFT); down = false; waitUp = true; continue; }
    if (!s.here) {
      if (down) { Mouse.release(MOUSE_LEFT); down = false; }
      continue;
    }
    if (waitUp && !s.down) waitUp = false;
    const int dx = step(s.jx), dy = step(s.jy);   // jy: + toward you = down the screen, as the site's cursor
    if (dx || dy) Mouse.move(dx, dy);
    const bool press = s.down && !waitUp;
    if (press && !down) { Mouse.press(MOUSE_LEFT); down = true; }
    if (!press && down) { Mouse.release(MOUSE_LEFT); down = false; }
  }
}

// As the screen's cursor, before nimrod::begin(): the USB given back to the serial port if a USB mouse had it (ORDER AT
// START, above). True when it did anything. The steps are usb_switch_to_cdc_jtag()'s (esp32-hal-tinyusb.c, 3.3.10),
// without the USB-OTG teardown (nothing started it this time) and without waiting on the bus reset (HWCDC::begin, in
// nimrod::begin, turns the pads back on and the computer enumerates it then).
bool giveBack() {
  if (chosen || !(REG_READ(RTC_CNTL_USB_CONF_REG) & RTC_CNTL_SW_HW_USB_PHY_SEL)) return false;
  CLEAR_PERI_REG_MASK(RTC_CNTL_USB_CONF_REG, (RTC_CNTL_SW_HW_USB_PHY_SEL | RTC_CNTL_SW_USB_PHY_SEL | RTC_CNTL_USB_PAD_ENABLE));
  CLEAR_PERI_REG_MASK(USB_SERIAL_JTAG_CONF0_REG, USB_SERIAL_JTAG_PHY_SEL);
  CLEAR_PERI_REG_MASK(USB_SERIAL_JTAG_CONF0_REG, USB_SERIAL_JTAG_USB_PAD_ENABLE);
  pinMode(USB_INT_PHY0_DM_GPIO_NUM, OUTPUT_OPEN_DRAIN);   // both data lines low: the computer sees it leave
  pinMode(USB_INT_PHY0_DP_GPIO_NUM, OUTPUT_OPEN_DRAIN);
  digitalWrite(USB_INT_PHY0_DM_GPIO_NUM, LOW);
  digitalWrite(USB_INT_PHY0_DP_GPIO_NUM, LOW);
  delay(DISCONNECT_MS);
  return true;
}

void usbEvent(void *, esp_event_base_t, int32_t id, void *) {
  if (id == ARDUINO_USB_STARTED_EVENT || id == ARDUINO_USB_RESUME_EVENT) usbUp = true;
  else if (id == ARDUINO_USB_STOPPED_EVENT || id == ARDUINO_USB_SUSPEND_EVENT) usbUp = false;
}

// (2026-12-27, the light-tiles session's ask) What the face says about the mouse, so a try that did not work is plain
// without any tools: whether a computer has taken it (usbUp: the computer set it up, or woke it, and has not stopped or
// put it to sleep since), then whether the stick answers. "" when it is not a mouse. A line of its own on the face (the
// widest, "Mouse: no computer", about 164 px of the top line's 224).
String state() {
  if (!chosen) return "";
  if (!usbUp) return "Mouse: no computer";
  return here ? "Mouse: connected" : "Mouse: no stick";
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
