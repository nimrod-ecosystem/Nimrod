// button_pad.h - THE BYTE BUTTON WHILE A MENU OR A GAME IS OPEN ON THE DIAL (2026-12-29): the layout and its rules are
// firmware/nimrod_tilegames/src/ButtonPad.h, tested there; this file gives it this Dial's buttons, their lights, and the sending.
// There is ONE pad for all the menus and games, so a hold goes on counting when a press of the Dial changes the menu under it.
#pragma once
#include <MenuHold.h>
#include <WayOut.h>
#include <NimrodUnits.h>
#include "sender.h"

namespace buttonpad {

tilegames::ButtonPad pad;
uint32_t litFor = 0;             // units::bbSetups when the lights were last set: a unit found again needs them again
uint32_t lit[8];

void open() { pad.open(units::now.bb ? units::now.bbDown : 0, millis()); }

void light(int n, uint8_t r, uint8_t g, uint8_t b) {
  if (!units::now.bb) return;
  if (litFor != units::bbSetups) { litFor = units::bbSetups; for (uint32_t &l : lit) l = 0xFFFFFFFF; }
  const uint32_t v = (uint32_t)r << 16 | (uint32_t)g << 8 | b;
  if (v != lit[n] && units::bbColour(n, r, g, b)) lit[n] = v;
}
void again() { litFor = units::bbSetups - 1; }   // something else has set the lights since
// Only the ones that do something here. `which`: a bit for each.
void menuLights(uint8_t which) { for (int n = 0; n < 8; n++) light(n, 0, which >> n & 1 ? 40 : 0, which >> n & 1 ? 25 : 0); }
// Every button works on the first screen: the dim blue of the sketch's byteButton().
// A button's own word, exactly as the sketch's byteButton() sends it. The face says how it went either way: whoever held it
// is waiting to know.
void send(int n) {
  char w[4];
  snprintf(w, sizeof w, "b%d", n + 1);
  sender::post("bytebutton", w, String("Button ") + (n + 1), true, 3000);
}

using tilegames::WayOut;
// Asked once each time round by every loop that waits for a person, after units::poll(). A call is sent in here, so no loop
// can forget to: what is left to it is to leave for the first screen.
WayOut::What look(WayOut &way, bool lanes = false) {
  const auto what = way.look(pad, M5Dial.BtnA.isPressed(), units::now.bb, units::now.bbDown, millis(), lanes);
  if (what == WayOut::CALL) send(way.did.call);
  return what;
}
// Until the Dial is let go. True when a button was held through it, and sent.
bool waitForDial() {
  while (M5Dial.BtnA.isPressed()) {
    M5Dial.update();
    units::poll();
    const auto did = pad.look(units::now.bb, units::now.bbDown, millis());
    if (did.call >= 0) { send(did.call); return true; }
    delay(5);
  }
  M5Dial.update();
  return false;
}
// Back on the first screen, where a press is sent at once: so is one that is still down from the menus.
void firstScreen() {
  again();
  for (int n = 0; n < 8; n++) { light(n, 0, 0, 40); if (pad.owed() >> n & 1) send(n); }
  again();
}

}  // namespace buttonpad
