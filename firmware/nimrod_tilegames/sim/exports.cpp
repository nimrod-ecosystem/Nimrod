// exports.cpp - the games' own code (src/), handed to a web page as WebAssembly. Nothing about a game is written here.
#include "../src/NimrodTileGames.h"
#include <stddef.h>
#define OUT(name) extern "C" __attribute__((export_name(#name)))
// The compiler may turn a plain loop into one of these, and there is no C library here to have them.
extern "C" void *memset(void *d, int v, size_t n) { volatile char *p = (volatile char *)d; while (n--) *p++ = (char)v; return d; }
extern "C" void *memcpy(void *d, const void *s, size_t n) {
  volatile char *p = (volatile char *)d; const char *q = (const char *)s; while (n--) *p++ = *q++; return d;
}
static uint8_t pixels[tilegames::LIGHTS * 3];   // row by row, top first
static tilegames::Sound heard;
OUT(games) int games() { return tilegames::GAME_COUNT; }
OUT(name) const char *name(int g) { return tilegames::gameName(g); }
OUT(hint) const char *hint(int g) { return tilegames::gameHint(g); }
OUT(shape) void shape(int s) { tilegames::setShape(s); }
OUT(width) int width() { return tilegames::width(); }
OUT(height) int height() { return tilegames::height(); }
OUT(begin) void begin(int g, uint32_t seed) { tilegames::start(g, seed); }
OUT(tick) void tick(float dt, float x, float y, int down, int knob, int lanes, float turn) {
  tilegames::Input in;
  in.x = x; in.y = y; in.down = down != 0; in.knob = knob; in.turn = turn; in.lanes = (uint8_t)lanes;
  tilegames::step(dt, in);
  heard = tilegames::takeSound();
}
OUT(picture) const uint8_t *picture() {
  uint8_t *p = pixels;
  for (int t = 0; t < tilegames::height(); t++) for (int a = 0; a < tilegames::width(); a++) {
    const tilegames::Rgb c = tilegames::at(a, t);
    *p++ = c.r; *p++ = c.g; *p++ = c.b;
  }
  return pixels;
}
OUT(light) int light(int lane) { const tilegames::Rgb c = tilegames::laneLight(lane); return c.r << 16 | c.g << 8 | c.b; }
OUT(score) int score() { return tilegames::score(); }
OUT(lives) int lives() { return tilegames::lives(); }
OUT(level) int level() { return tilegames::level(); }
OUT(over) int over() { return tilegames::over(); }
OUT(hz) int hz() { return heard.hz; }
OUT(ms) int ms() { return heard.ms; }
