// button_pad.h - THE BYTE BUTTON WHILE A MENU OR A GAME IS OPEN ON THE DIAL (2026-12-29): the layout and its rules are
// firmware/nimrod_tilegames/src/ButtonPad.h, tested there; this file gives it this Dial's buttons, their lights, and the sending.
// There is ONE pad for all the menus and games, so a hold goes on counting when a press of the Dial changes the menu under it.
#pragma once
#include <ButtonPad.h>
#include <NimrodUnits.h>
#include "sender.h"

namespace buttonpad {

tilegames::ButtonPad pad;
uint32_t litFor = 0;             // units::bbSetups when the lights were last set: a unit found again needs them again
uint32_t lit[8];

void open() { pad.open(units::now.bb ? units::now.bbDown : 0, millis()); }
tilegames::ButtonPad::Did look() { return pad.look(units::now.bb, units::now.bbDown, millis()); }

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
void firstScreen() { again(); for (int n = 0; n < 8; n++) light(n, 0, 0, 40); again(); }

// A button's own word, exactly as the sketch's byteButton() sends it. The face says how it went either way: whoever held it
// is waiting to know.
void send(int n) {
  char w[4];
  snprintf(w, sizeof w, "b%d", n + 1);
  sender::post("bytebutton", w, String("Button ") + (n + 1), true, 3000);
}

}  // namespace buttonpad
