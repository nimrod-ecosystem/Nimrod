// MenuHold.h - HOLD THE DIAL IN, AND GO UP ONE LEVEL (2026-12-29). Mike, on the real Dial: "I couldn't get out of the
// games... I tried holding the button down for 3 seconds, thinking that would take me back a level ... Maybe just always
// takes you up a level". The hold worked in a game and on the first screen, and did nothing in the lists between them.
// So it is one rule now, used by every menu (firmware/dial_wifi: sign_view.h, games_view.h), and it is here, with no
// Arduino in it, so that firmware/nimrod_tilegames/test tries it.
//
// THE LEVELS:  the first screen > the main menu > the games list > a game
//                               > the main menu > an item being changed, or a message being typed
// HELD goes up one. CALLED (one Byte Button held alone in a game, HeldButton.h) goes all the way, so every button works as
// usual again. LEFT ALONE goes all the way from a menu; a game left alone goes to its list, which is then left alone too.
//
// The hold is timed here and not with M5Unified's own: that one is for a press of half a second. A press that began before
// the menu opened does not count, so one long hold cannot go up two levels.
//
// THE NUMBER (Rule 1, argued):
//   UP_MS 3000   between Back (0.6 s) and pairing again (8 s) on the first screen, far enough from both that neither is hit
//                by a slow hand, and the same everywhere, so there is one hold to learn. Shorter would end a game in the
//                middle of a long note or a held jump. The face says when it is reached.
#pragma once
#include <stdint.h>

namespace menus {

const uint32_t UP_MS = 3000;

enum class Level : uint8_t { First, Main, Games, Game, Item, Typing };
enum class Leave : uint8_t { Held, Called, Alone };

inline Level after(Level from, Leave how) {
  if (from == Level::Game && how != Leave::Called) return Level::Games;
  if (from == Level::Main || from == Level::First || how != Leave::Held) return Level::First;
  return Level::Main;
}
// The face's line under "Let go now".
inline const char *upTo(Level from) {
  switch (after(from, Leave::Held)) {
    case Level::Games: return "to the games list";
    case Level::Main: return "to the main menu";
    default: return "to the first screen";
  }
}

struct MenuHold {
  enum Step : uint8_t { NONE, LET_GO, UP };
  bool ready = false;    // let go at least once since the menu opened
  bool down = false;
  bool told = false;     // the face says "Let go now", and leaves it at that until the Dial is let go
  uint32_t since = 0;
  // LET_GO once, as the hold gets there; UP once, as it is let go after that.
  Step look(bool pressed, uint32_t now) {
    if (!ready) { ready = !pressed; return NONE; }
    if (pressed && !down) { down = true; since = now; }
    if (pressed && !told && now - since >= UP_MS) { told = true; return LET_GO; }
    if (!pressed && down) {
      down = false;
      if (told) { told = false; return UP; }
    }
    return NONE;
  }
};

}  // namespace menus
