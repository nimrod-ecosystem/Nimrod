// test_tilegames.cpp - plays every tile game on a computer, with nobody there, with a simple player, and with wild input.
//   c++ -std=c++17 -O2 -Wall -Wextra -Werror -fsanitize=address,undefined src/NimrodTileGames.cpp test/test_tilegames.cpp -o t && ./t
#include "../src/NimrodTileGames.h"
#include "../src/HeldButton.h"
#include "../src/Music.h"
#include "../src/ButtonPad.h"
#include "../../nimrod_sign/src/SignAnswer.h"
#include "../../nimrod_units/src/MenuHold.h"
#include "../src/WayOut.h"
#include "../../nimrod_units/src/ButtonRest.h"   // here because this is the test that runs on GitHub
#include "../../nimrod_units/src/StickRest.h"    // the same
#include <cmath>
#include <cstdio>
#include <cstring>
#include <vector>
using namespace tilegames;

static int W = 8, H = 32;   // the shape being played
static const int N = LIGHTS;
static int failed = 0;
static void check(bool ok, const char *what, const char *where = "") { if (!ok) { failed++; printf("FAIL %s %s\n", where, what); } }
static bool lit(Rgb c) { return c.r || c.g || c.b; }
static const float DT = 0.025f;   // the Dial draws every 25 ms

// THE FLASH RULE, measured on what is shown: how many times a second a quarter of the lights go up by a tenth of full
// light and come back down (or the other way round) together. Three is the usual limit; this asks for none over it.
// "Together" is within TOGETHER, not in one picture: RISE spreads a rise over several pictures.
static const float TOGETHER = 0.2f;
typedef Rgb (*Picture)(int, int);
struct Flashes {
  float low[N], high[N], turned[N]; int way[N]; std::vector<float> turns; int most = 0; float now = 0;
  bool begun = false; int lastWay = 0;
  void look(Picture shown = at) {
    now += DT;
    int up = 0, down = 0;
    for (int i = 0; i < N; i++) {
      const Rgb c = shown(i % W, i / W);
      const float v = std::fmax(c.r, std::fmax(c.g, c.b)) / 255.0f;
      if (!begun) { low[i] = high[i] = v; way[i] = 0; turned[i] = -9; continue; }
      if (v < low[i]) low[i] = v;
      if (v > high[i]) high[i] = v;
      if (way[i] != 1 && v - low[i] >= 0.1f) { way[i] = 1; turned[i] = now; high[i] = v; }
      else if (way[i] != -1 && high[i] - v >= 0.1f) { way[i] = -1; turned[i] = now; low[i] = v; }
      if (way[i] == 1) low[i] = v < high[i] ? low[i] : v;      // still going up: the next turn is measured from the top
      if (way[i] == -1) high[i] = v > low[i] ? high[i] : v;
      if (now - turned[i] < TOGETHER) { up += way[i] == 1; down += way[i] == -1; }
    }
    begun = true;
    const int w = up >= N / 4 ? 1 : down >= N / 4 ? -1 : 0;
    if (w && w != lastWay) { lastWay = w; turns.push_back(now); }
    int n = 0;
    for (float t : turns) if (t > now - 1) n++;
    if (n > most) most = n;
  }
};
// Pictures that DO flash, so a zero from the games means something: all of it, and a third of it, on and off.
static int tickNow = 0;
static Rgb blinks(int, int) { const uint8_t v = tickNow / 4 % 2 ? 200 : 0; return {v, v, v}; }
static Rgb ramps(int, int t) { const int p = tickNow % 8, u = p < 4 ? p : 8 - p; const uint8_t v = (uint8_t)(t < H / 3 + 1 ? u * 40 : 0); return {v, v, v}; }
static Rgb fewer(int, int t) { const uint8_t v = t < H / 6 && tickNow / 4 % 2 ? 200 : 0; return {v, v, v}; }
static int flashesOf(Picture p) { Flashes f; for (tickNow = 0; tickNow < 200; tickNow++) f.look(p); return f.most; }

// A simple player, which sees only the picture, as a person does.
static Input player(int g, int frame) {
  Input in;
  if (g == STAR_PATROL) { in.x = std::sin(frame * 0.03f); in.down = true; }
  if (g == WALL_BREAKER) {
    float ball = -1; float bat = 0; int n = 0;
    for (int a = 0; a < W; a++) {
      const Rgb b = at(a, H - 2);
      if (!b.r && b.g > 100 && b.b > 100) { bat += a; n++; }
      for (int t = 0; t < H - 2; t++) { const Rgb c = at(a, t); if (c.r == c.g && c.g == c.b && c.r > 100) ball = (float)a; }
    }
    if (n && ball >= 0) { const float d = ball - bat / n; in.x = d > 0.5f ? 1 : d < -0.5f ? -1 : 0; }
    in.down = frame % 40 == 0;
  }
  if (g == ROOF_RUN) {
    const int me = W == 32 ? 5 : 3;
    for (int a = me + 1; a <= me + 3; a++) { const Rgb c = at(a, H - 2); in.down |= !lit(at(a, H - 1)) || (c.r == 255 && c.g == 0); }
  }
  if (g == BEAT_RAIN) for (int n = 0; n < 8; n++) {   // a note is bright on the line
    const Rgb c = at(n * (W / 8), H - 3);
    if (std::fmax(c.r, std::fmax(c.g, c.b)) > 120) in.lanes |= (uint8_t)(1 << n);
  }
  if (g == SKY_SHIELD) {
    // The lowest rock, and the middle of the mark (the only thing with green under blue and no red on black).
    float ra = -1, rt = -1, ma = 0, mt = 0; int n = 0;
    for (int t = 0; t < H - 2; t++) for (int a = 0; a < W; a++) {
      const Rgb c = at(a, t);
      if (c.r == 255 && c.g == 0) { ra = (float)a; rt = (float)t; }
      if (c.g >= 105 && c.b >= 135) { ma += a; mt += t; n++; }
    }
    if (n) { ma /= n; mt /= n; }
    if (ra >= 0 && n) {
      const float da = ra - ma, d = rt + 2 - mt;
      in.x = da > 0.6f ? 0.6f : da < -0.6f ? -0.6f : 0; in.y = d > 0.8f ? 0.6f : d < -0.8f ? -0.6f : 0;
      in.down = std::fabs(da) < 1.5f && std::fabs(d) < 1.5f && frame % 20 < 3;
    }
  }
  return in;
}

// The same player with a knob and eight buttons, and no stick (a push is clicks saved up).
static Input knobPlayer(int g, int frame, float &owed) {
  const Input p = player(g, frame);
  Input in; in.lanes = p.lanes;
  owed += p.x * 0.4f;
  in.turn = (float)(int)(owed * 4) / 4; owed -= in.turn;   // in the four parts a Dial counts
  if (g == SKY_SHIELD) { if (p.y < 0) in.lanes |= KEY_UP; if (p.y > 0) in.lanes |= KEY_DOWN; }
  if (g == STAR_PATROL) { if (frame >= 8 && frame < 12) in.lanes |= 128; }   // one press, and it fires by itself
  else if (p.down) in.lanes |= 128;
  return in;
}

// And with the eight buttons alone: neither knob nor stick.
static Input buttonPlayer(int g, int frame) {
  const Input p = player(g, frame);
  Input in; in.lanes = p.lanes;
  if (g == BEAT_RAIN) return in;
  if (p.x < -0.5f) in.lanes |= KEY_LEFT;
  if (p.x > 0.5f) in.lanes |= KEY_RIGHT;
  if (g == SKY_SHIELD) { if (p.y < 0) in.lanes |= KEY_UP; if (p.y > 0) in.lanes |= KEY_DOWN; }
  if (g == STAR_PATROL) { if (frame >= 8 && frame < 12) in.lanes |= 64; }
  else if (p.down) in.lanes |= g == ROOF_RUN ? KEY_UP : 64;
  return in;
}

// One button held alone is a call; anything else is not.
static int callsIn(HeldButton &b, uint8_t down, uint32_t from, uint32_t to, int *which = nullptr) {
  int n = 0;
  for (uint32_t t = from; t < to; t += 5) { const int c = b.look(down, t); if (c >= 0) { n++; if (which) *which = c; } }
  return n;
}
static void heldButtons() {
  int which = -1;
  HeldButton a; check(callsIn(a, 4, 0, CALL_MS - 5) == 0, "a hold just under the time is no call");
  HeldButton b; check(callsIn(b, 4, 0, CALL_MS * 3, &which) == 1 && which == 2, "one button held calls once, by its own number");
  callsIn(b, 0, CALL_MS * 3, CALL_MS * 3 + 100);
  check(callsIn(b, 128, CALL_MS * 3 + 100, CALL_MS * 5, &which) == 1 && which == 7, "let go and held again, it calls again");
  HeldButton c; check(callsIn(c, 6, 0, CALL_MS * 3) == 0, "two held together are no call");
  check(callsIn(c, 2, CALL_MS * 3, CALL_MS * 4 - 5) == 0, "and the time starts when one is left alone");
  check(callsIn(c, 2, CALL_MS * 4 - 5, CALL_MS * 4 + 10) == 1, "which then is one");
  HeldButton d; check(callsIn(d, 0, 0, CALL_MS * 3) == 0, "nothing held is no call");
  HeldButton f; callsIn(f, 4, 0, CALL_MS - 5); f.look(0, CALL_MS - 5);   // one failed read: every button reads as let go
  check(callsIn(f, 4, CALL_MS, CALL_MS * 2 - 5) == 0 && callsIn(f, 4, CALL_MS * 2 - 5, CALL_MS * 2 + 10) == 1, "after a failed read the hold starts again");
  const uint32_t late = 0xFFFFFFFFu - CALL_MS / 2;   // the clock starts over halfway through the hold
  HeldButton e; check(callsIn(e, 1, late, 0xFFFFFFFFu - 10) == 0 && e.look(1, late + CALL_MS - 1) == -1 && e.look(1, late + CALL_MS) == 0, "the clock starting over does not matter");
}
// What the eight buttons do in a menu, and that none of it gets in the way of a call (ButtonPad.h).
static void buttonPad() {
  int calls = 0, steps = 0, moved = 0; uint8_t let = 0; uint32_t now = 1000;
  auto run = [&](ButtonPad &p, uint8_t down, uint32_t ms, bool here = true) {
    calls = steps = moved = 0; let = 0;
    for (const uint32_t end = now + ms; now != end; now += 5) {
      const auto d = p.look(here, down, now);
      calls += d.call >= 0; steps += d.step; moved += d.step != 0; let |= d.let;
    }
  };
  ButtonPad p; p.open(0, now);
  for (int n = 0; n < 8; n++) {
    const uint8_t bit = (uint8_t)(1 << n);
    run(p, bit, 200); check(!let && !calls, "a press does nothing until it is let go");
    run(p, 0, 50); check(let == bit && !calls, "and then it counts, once");
    run(p, bit, CALL_MS + 200); check(calls == 1 && !let, "any one of the eight held is a call");
    run(p, 0, 50); check(!let && !calls, "and letting go of a call is not a press");
    p.open(0, now); run(p, bit, CALL_MS - 5); run(p, 0, 50); check(!calls && let == bit, "just short of a call is still a press");
    p.open(bit, now); run(p, bit, CALL_MS * 2); check(!calls && !steps, "one held from before is no call"); run(p, 0, 50); check(!let, "and no press");
    run(p, bit, 1000); run(p, 0, 20, false); check(!let, "a failed read is not letting go");
    run(p, bit, CALL_MS + 10); check(calls == 1, "and the hold after it is still a call"); run(p, 0, 50);
  }
  run(p, KEY_RIGHT, 200); check(steps == 1, "a tap moves by one"); run(p, 0, 50);
  run(p, KEY_LEFT, 200); check(steps == -1, "and back"); run(p, 0, 50);
  run(p, KEY_RIGHT, CALL_MS + 5); check(steps > 5 && steps == moved && calls == 1, "held, it goes on, and is still a call");
  run(p, KEY_RIGHT, 2000); check(!steps, "after which it stops"); run(p, 0, 50);
  run(p, KEY_LEFT | KEY_RIGHT, 2000); check(moved <= 1, "both at once stay where they are"); run(p, 0, 50);
  run(p, KEY_BACK, 100); run(p, KEY_BACK | KEY_ACT, 100); run(p, KEY_BACK, 100); run(p, 0, 50); check(!(let & KEY_BACK), "back only when it was alone");
  now = 0xFFFFFFFFu - 304; ButtonPad w; w.open(0, now); run(w, KEY_RIGHT, 480); check(steps == 1, "the clock starting over is no repeat");
}
// What the site says a sign shows, and what the Dial sends back (firmware/nimrod_sign/src/SignAnswer.h).
static void signAnswer() {
  using namespace nsign;
  SignAnswer a = readSignAnswer("{\"status\":\"\"}");
  check(!a.dnd && !a.hasWords && a.colors == -1, "a site from before this: no words, so the Dial keeps its own");
  a = readSignAnswer("{\"status\":\"dnd\",\"words\":null,\"colors\":\"\"}");
  check(a.dnd && !a.hasWords && a.colors == 0, "Do not disturb, and nobody has chosen any words");
  a = readSignAnswer("{\"status\": \"\", \"words\": \"say \\\"dnd\\\", \\\"status\\\":\\\"dnd\\\" \\\\ {ok}\", \"colors\": \"against\"}");
  check(!a.dnd && a.hasWords && !strcmp(a.words, "say \"dnd\", \"status\":\"dnd\" \\ {ok}") && a.colors == 2, "a message with dnd in it is only a message");
  a = readSignAnswer("{\"status\":\"\",\"words\":\"\",\"colors\":\"loud\"}");
  check(a.hasWords && !a.words[0] && a.colors == -1, "words set to nothing are chosen, and a color it does not know is left");
  char longer[400] = "{\"words\":\""; memset(longer + 10, 'x', 300); strcpy(longer + 310, "\"}");
  a = readSignAnswer(longer); check(strlen(a.words) == (size_t)WORDS_MAX, "no longer than a sign takes");
  for (const char *cut : {"", "{", "{\"words\":", "{\"words\":\"a\\", "{\"words\":\"\\u00", "{\"wor"}) readSignAnswer(cut);
  char out[2 * WORDS_MAX + 48];
  writeSignSays(out, sizeof out, "a \"b\" \\c", 1); check(!strcmp(out, "{\"words\":\"a \\\"b\\\" \\\\c\",\"colors\":\"still\"}"), "both are sent, with marks a message may have");
  check(!strcmp(readSignAnswer(out).words, "a \"b\" \\c"), "and read back the same");
  writeSignSays(out, sizeof out, nullptr, 0); check(!strcmp(out, "{\"colors\":\"\"}"), "the colors alone");
  char marks[WORDS_MAX + 1]; memset(marks, '"', WORDS_MAX); marks[WORDS_MAX] = 0;
  writeSignSays(out, sizeof out, marks, 2); check(!strcmp(readSignAnswer(out).words, marks) && readSignAnswer(out).colors == 2, "the longest message, every letter escaped, fits");
}
// A CALL FROM EVERYWHERE (WayOut.h): any of the eight, at every level, whatever the Dial itself is doing, and it goes to the
// first screen. Then the same inside every game, while it is played and after it is over.
static void callFromAnywhere() {
  using namespace menus;
  uint32_t now = 5000;
  for (Level at : {Level::Main, Level::Item, Level::Typing, Level::Games, Level::Game}) {
    check(after(at, Leave::Called) == Level::First, "a call goes to the first screen");
    for (int n = 0; n < 8; n++) for (int dial = 0; dial < 5; dial++) for (int lanes = 0; lanes < (at == Level::Game ? 2 : 1); lanes++) {
      // The Dial: 0 let be, 1 held in from before, 2 "Let go now" showing already, 3 pressed with the button, 4 let go halfway.
      ButtonPad pad; WayOut way; pad.open(0, now);
      int calls = 0, first = -1, ups = 0;
      auto run = [&](bool in, uint8_t down, uint32_t ms) {
        for (const uint32_t end = now + ms, from = now; now != end; now += 10) {
          const auto what = way.look(pad, in, true, down, now, lanes != 0);
          ups += what == WayOut::UP;
          if (what == WayOut::CALL) { calls++; if (first < 0) first = (int)(now - from); check(way.did.call == n, "the button that was held"); }
        }
      };
      if (dial != 1) run(false, 0, 100);
      if (dial == 1) run(true, 0, 500);
      if (dial == 2) { run(true, 0, UP_MS + 500); check(way.hold.told, "Let go now is showing"); }
      const uint8_t bit = (uint8_t)(1 << n);
      if (dial == 4) { run(true, bit, CALL_MS / 2); run(false, bit, CALL_MS / 2 + 100); check(calls == 1, "a call, the Dial let go halfway"); }
      else { run(dial != 0, bit, CALL_MS + 100); check(calls == 1 && first == (int)CALL_MS, "a call, on time"); }
      check(!ups, "and nothing left the menu before it");
      check(!pad.owed(), "sent once, not again on the first screen");
    }
  }
  ButtonPad pad; pad.open(1, now); pad.look(true, 1 | 16, now + 10);
  check(pad.owed() == 16, "one still down as the menus close is owed to the first screen, and one from before them is not");
  for (int g = 0; g < GAME_COUNT; g++) for (int ended = 0; ended < 2; ended++) for (int n = 0; n < 8; n++) {
    start(g, 2);
    Input none;
    for (int k = 0; ended && !over() && k < 40000; k++) step(DT, none);
    if (ended) check(over(), "left to itself it ends", gameName(g));
    ButtonPad p; WayOut way; p.open(0, now); int calls = 0;
    for (int k = 0; k < 130; k++, now += 25) {
      Input in; in.lanes = (uint8_t)(1 << n);
      calls += way.look(p, false, true, in.lanes, now, g == BEAT_RAIN) == WayOut::CALL;
      step(DT, in);
    }
    check(calls == 1, ended ? "a call after a game is over" : "a call from a game", gameName(g));
  }
}
// The buttons inside the games.
static void gameKeys() {
  auto lights = [] { uint8_t on = 0; for (int n = 0; n < 8; n++) { const Rgb c = laneLight(n); if (c.r | c.g | c.b) on |= (uint8_t)(1 << n); } return on; };
  start(STAR_PATROL, 1); check(lights() == (KEY_LEFT | KEY_RIGHT | KEY_ACT), "Star Patrol's lit buttons");
  start(WALL_BREAKER, 1); check(lights() == (KEY_LEFT | KEY_RIGHT | KEY_ACT), "Wall Breaker's");
  start(SKY_SHIELD, 1); check(lights() == (KEY_UP | KEY_DOWN | KEY_LEFT | KEY_RIGHT | KEY_ACT), "Sky Shield's");
  start(ROOF_RUN, 1); check(lights() == (KEY_UP | KEY_ACT), "Roof Run's");
  start(BEAT_RAIN, 1); check(lights() == 255, "Beat Rain's, all eight");
  auto jumps = [](uint8_t lanes, int frames) { int n = 0; for (int k = 0; k < frames; k++) { Input in; in.lanes = lanes; step(DT, in); n += takeSound().hz == 700; } return n; };
  start(ROOF_RUN, 1); jumps(0, 4);
  check(jumps(KEY_UP, 80) == 1, "up held in Roof Run is one jump");
  for (int g : {(int)STAR_PATROL, (int)WALL_BREAKER, (int)SKY_SHIELD, (int)ROOF_RUN}) {   // 1 and 2 are the host's
    uint32_t sums[2] = {0, 0};
    for (int go = 0; go < 2; go++) {
      start(g, 3);
      for (int k = 0; k < 400; k++) { Input in; if (go && k % 40 < 20) in.lanes = k % 80 < 40 ? KEY_BACK : KEY_MUSIC; step(DT, in);
        if (k >= 100) for (int a = 0; a < width(); a++) for (int t = 0; t < height(); t++) sums[go] = sums[go] * 31 + at(a, t).r + at(a, t).g * 3 + at(a, t).b * 7; }
    }
    check(sums[0] == sums[1], "buttons 1 and 2 do nothing in", gameName(g));
  }
}
// Every song from end to end, and a game's sound over it (Music.h, Tunes.h).
static void music() {
  Music m; uint32_t now = 0xFFFFFFFFu - 30000;   // the clock starts over in the first song
  m.start(0, now);
  for (int s = 0; s < SONG_COUNT; s++) {
    int notes = 0; uint32_t until = now; const uint32_t from = now;
    check(m.song == s, "the songs follow each other", SONGS[s].title);
    while (m.song == s && now - from < 200000) {
      const Sound n = m.look(now);
      if (n.hz) {
        notes++;
        check(n.hz >= 500 && n.hz <= 2500 && n.ms >= 100 && n.ms < 3000, "a note a buzzer can play", SONGS[s].title);
        check((int32_t)(now - until) >= 0, "one note at a time", SONGS[s].title);
        until = now + n.ms;
      }
      now += 5;
    }
    check(notes == SONGS[s].notes, "every note of it, once", SONGS[s].title);
    check(now - from > 60000 && now - from < 110000, "as long as it is on the site", SONGS[s].title);
  }
  check(m.song == 0, "and round again");
  auto heard = [&](uint32_t ms) { int n = 0; for (uint32_t t = 0; t < ms; t += 5, now += 5) n += m.look(now).hz != 0; return n; };
  m.start(1, now); m.hush(now, 3000);
  check(heard(3000) == 0 && heard(3000) > 3, "a game's sound is not talked over, and the tune comes back");
  m.start(1, now); heard(100); now += 60000;
  check(heard(100) <= 1, "after a long wait it does not hurry");
}
// The hold that goes up one level (MenuHold.h).
static void menuHold() {
  using menus::Level; using menus::Leave; using menus::MenuHold; using menus::UP_MS; using menus::after;
  check(after(Level::Game, Leave::Held) == Level::Games && after(Level::Games, Leave::Held) == Level::Main
        && after(Level::Item, Leave::Held) == Level::Main && after(Level::Typing, Leave::Held) == Level::Main
        && after(Level::Main, Leave::Held) == Level::First, "a hold goes up one level");
  for (Level l : {Level::Main, Level::Games, Level::Item, Level::Typing}) check(after(l, Leave::Alone) == Level::First, "a menu left alone goes to the first screen");
  check(after(Level::Game, Leave::Called) == Level::First && after(Level::Games, Leave::Called) == Level::First, "a sent button goes all the way");
  check(after(Level::Game, Leave::Alone) == Level::Games, "a game left alone goes to its list");
  // From `from` to `to`, a look every 5 ms: how many times it said let go, and up.
  int lets = 0, ups = 0;
  auto run = [&](MenuHold &h, bool down, uint32_t from, uint32_t ms) {
    lets = ups = 0;
    for (uint32_t t = 0; t < ms; t += 5) { const auto s = h.look(down, from + t); lets += s == MenuHold::LET_GO; ups += s == MenuHold::UP; }
  };
  MenuHold a; run(a, false, 0, 100);
  run(a, true, 100, UP_MS); check(!lets && !ups, "a hold just under the time does nothing");
  run(a, false, 100 + UP_MS, 50); check(!lets && !ups, "and neither does letting it go");
  run(a, true, 10000, UP_MS * 4); check(lets == 1 && !ups && a.told, "held long enough, it says let go once, and waits");
  run(a, false, 10000 + UP_MS * 4, 100); check(!lets && ups == 1 && !a.told, "let go, it goes up once");
  run(a, true, 40000, UP_MS + 10); check(lets == 1, "and the next hold counts from its own start");
  MenuHold b; run(b, true, 0, UP_MS * 3); check(!lets && !ups, "a hold from before the menu does not count");
  run(b, false, UP_MS * 3, 10); check(!ups, "nor does letting go of it");
  run(b, true, UP_MS * 3 + 10, UP_MS + 10); check(lets == 1, "but the next one does");
  const uint32_t late = 0xFFFFFFFFu - UP_MS / 2;
  MenuHold c; run(c, false, late - 100, 100); run(c, true, late, UP_MS); check(!lets, "the clock starting over is no hold");
  run(c, true, late + UP_MS, 10); check(lets == 1, "and does not stop one");
}
// Which level is a press, whichever way round the unit is and whatever is held as it is found.
static void buttonRest() {
  for (int way = 0; way < 2; way++) for (int held = 0; held < 256; held++) {
    const uint8_t up = way ? 0xFF : 0x00;
    int n = 0; for (int i = 0; i < 8; i++) n += held >> i & 1;
    units::ButtonRest r; r.learn((uint8_t)(up ^ held));
    if (n < 4) check(r.known && r.up == up && r.down((uint8_t)(up ^ held)) == held && r.down(up) == 0, "found with up to three held, none reads backward");
    if (n == 4) check(!r.known, "four and four is no answer");
    if (n > 4) { r.learn(up); check(r.up == up, "a wrong first answer is put right when nothing is held"); }
    units::ButtonRest k; k.learn(up); k.learn((uint8_t)(up ^ held));
    if (n < 8) check(k.up == up, "a known answer stands with any seven held as it is found again");
  }
}
// Where the joystick rests (StickRest.h): a push held as it is found again is not taken as the middle.
static void stickRest() {
  units::StickRest a; a.found(140, 117);
  check(a.x == 140 && a.y == 117, "the first reading is the middle, even off 128");
  a.found(250, 117); check(a.x == 140 && a.y == 117, "found again during a full push, the old middle stands");
  a.found(160, 117); check(a.x == 140, "and during a small push past the dead zone");
  a.found(143, 120); check(a.x == 143 && a.y == 120, "found again at rest, the middle is looked at afresh");
  units::StickRest b; b.found(255, 128);
  b.found(129, 127); check(b.x == 129 && b.y == 127, "a push held as it was first found is put right at rest");
  units::StickRest c; c.found(200, 200);
  c.found(255, 255); check(c.x == 200, "far from both the old middle and 128, the old middle stands");
  units::StickRest m; m.found(128, 128);
  check(!m.missed() && !m.missed(), "one or two failed reads are not lost");
  m.answered(); check(!m.missed() && !m.missed() && m.missed(), "a good read starts the count again; three in a row are lost");
  m.found(128, 128); check(!m.missed(), "found again, the count starts again");
}
// Star Patrol's steady fire: a press turns it on, letting go does not turn it off, the next press does.
static int shotsIn(uint8_t lanes, int frames) { int n = 0; for (int k = 0; k < frames; k++) { Input in; in.lanes = lanes; step(DT, in); n += takeSound().hz == 1500; } return n; }
static void steadyFire() {
  start(STAR_PATROL, 1);
  check(shotsIn(64, 40) == 0, "a button down from the start does not fire");
  shotsIn(0, 4);
  check(shotsIn(64, 4) + shotsIn(0, 80) >= 2, "a press fires until the next");
  shotsIn(128, 4);
  check(shotsIn(0, 40) == 0, "and the next press stops it");
}

// The bat's middle, from how bright each light of its row is.
static float batAt() { float sum = 0, all = 0; for (int a = 0; a < width(); a++) { const float v = at(a, height() - 2).g; sum += v * (float)a; all += v; } return all > 0 ? sum / all : -1; }
static void pushed(float x, float turn, int frames) { Input in; in.x = x; in.turn = turn; for (int k = 0; k < frames; k++) step(DT, in); }
static std::vector<int> shownNow() { std::vector<int> v; for (int a = 0; a < width(); a++) for (int t = 0; t < height(); t++) { const Rgb c = at(a, t); v.push_back(c.r << 16 | c.g << 8 | c.b); } return v; }
// WALL BREAKER WITH THE KNOB (2027-01-01): part clicks, slow and quick, and a turn that steers as the stick does.
static void wallKnob() {
  for (int shape = 0; shape < SHAPE_COUNT; shape++) {
    const char *who = shape == SQUARE ? "Wall Breaker 2x2" : "Wall Breaker";
    const float wide = shape == SQUARE ? 2 : 1;   // a click goes twice as far on a square
    setShape(shape);
    start(WALL_BREAKER, 1); pushed(0, 0, 60);     // a new game's picture brightens first (RISE)
    int whole = 0, part = 0;
    for (int a = 0; a < width(); a++) { const int g = at(a, height() - 2).g; whole += g == 200; part += g > 0 && g < 200; }
    check(whole == (shape == SQUARE ? 5 : 3) && !part, "the bat starts on whole lights", who);
    const float from = batAt();
    pushed(0, 0.25f, 1); const float quarter = batAt() - from;
    check(quarter > 0.05f * wide && quarter < 0.2f * wide, "a quarter of a click shows", who);
    pushed(0, 0.25f, 3); pushed(0, 0, 40);
    const float click = batAt() - from;
    check(std::fabs(click - 0.5f * wide) < 0.03f * wide, "one slow click is half a light", who);
    pushed(0, -0.25f, 4); pushed(0, 0, 40);
    check(std::fabs(batAt() - from) < 0.03f * wide, "and one back is where it was", who);
    start(WALL_BREAKER, 1); pushed(0, 0, 60); pushed(1, 0, 60); pushed(0, 0, 10);   // before the ball goes by itself
    const float edge = batAt(); pushed(0, -1, 4);
    const float quick = edge - batAt();
    check(quick > 2.8f * wide && quick < 4.5f * wide, "four quick clicks go most of the way", who);
    printf("%-17s knob: a quarter click %.2f lights, a slow click %.2f, four quick ones %.2f\n", who, quarter, click, quick);
    // The bat against the edge, where neither a turn nor a push moves it: then only the steering is left to differ. 10 clicks a
    // second is over KNOB_FULL, so it has to be the same game as a stick pushed all the way, and not the one with hands off.
    int landed = 0, steered = 0;
    for (int seed = 1; seed <= 40; seed++) {
      std::vector<int> end[3]; int hits = 0;
      for (int go = 0; go < 3; go++) {
        start(WALL_BREAKER, seed); pushed(1, 0, 60); pushed(0, 0, 40);
        Input in; in.x = go == 1 ? 1 : 0; in.turn = go == 2 ? 0.25f : 0;
        for (int k = 0; k < 400 && lives() == 3; k++) { in.down = k == 40; step(DT, in); if (takeSound().hz == 440) hits++; if (k > 60) for (int v : shownNow()) end[go].push_back(v); }
      }
      check(end[1] == end[2], "a turn steers as the stick does", who);
      landed += hits > 0; steered += end[0] != end[2];
    }
    check(landed > 0 && steered > 0, "and not as with hands off", who);
    printf("%-17s steering: the ball landed in %d games of 40, and a turn changed %d\n", who, landed, steered);
  }
  setShape(TALL);
  // In the other games four quarters are a click, and a click is a light, as before.
  for (int g : {STAR_PATROL, SKY_SHIELD}) {
    std::vector<int> end[2];
    for (int go = 0; go < 2; go++) {
      start(g, 3); pushed(0, 0, 100);
      for (int k = 0; k < 12; k++) { Input in; if (go) in.turn = 0.25f; else in.knob = k % 4 == 3; step(DT, in); for (int v : shownNow()) end[go].push_back(v); }
    }
    check(end[0] == end[1], "four parts of a click are a click", gameName(g));
  }
}

int main() {
  heldButtons();
  buttonPad(); signAnswer();
  callFromAnywhere();
  gameKeys();
  wallKnob();
  menuHold();
  music();
  buttonRest();
  stickRest();
  steadyFire();
  printf("the games' state: %u bytes\n", stateBytes());
  check(stateBytes() < 4096, "the state is under 4 KB");
  check(signX(0, 31) == 0 && signX(0, 0) == 31 && signY(7, 0) == 7 && !sideways(), "the bottom is the sign's left end");
  check(flashesOf(blinks) >= 9, "the flash count sees the whole picture blink");
  check(flashesOf(ramps) >= 9, "the flash count sees a third of it blink softly");
  check(flashesOf(fewer) == 0, "the flash count leaves a small part alone");
  start(ROOF_RUN, 1);
  check(sideways() && width() == 32 && signX(0, 7) == 0 && signY(0, 7) == 7, "Roof Run lies as the sign does");
  start(STAR_PATROL, 1);
  check(!sideways() && width() == 8, "and the next game stands up again");
  // a level a host hands over: three notes, pressed in time and not
  const Beat three[] = {{500, 0, 440}, {1000, 7, 880, 1400}, {1500, 3, 660}};
  setChart(three, 3);
  start(BEAT_RAIN, 1);
  int heard = 0;
  for (int k = 0; k < 40 * 8 && level() == 1; k++) {
    Input in; const float now = (k + 1) * DT - 2.5f;   // the song starts 2.5 s in
    for (const Beat &b : three) if (b.lane != 3 && now > b.ms / 1000.0f - 0.02f && now < (b.end ? b.end : b.ms) / 1000.0f + 0.02f) in.lanes |= (uint8_t)(1 << b.lane);
    step(DT, in);
    const Sound s = takeSound(); heard += s.hz == 440 || s.hz == 880;
  }
  check(heard == 2 && score() == 6 && level() == 2, "a host's level plays: two pressed in time, one of them held, one missed, and on");
  check(lit(laneLight(0)) && !lit(laneLight(8)), "a button has its light, and there are eight");
  setChart(nullptr, 0);
  printf("flash changes in a second, on pictures that flash: %d and %d\n", flashesOf(blinks), flashesOf(ramps));
  for (int turn = 0; turn < SHAPE_COUNT * GAME_COUNT; turn++) {
    const int g = turn % GAME_COUNT, shape = turn / GAME_COUNT;
    setShape(shape); start(g, 1); W = width(); H = height();
    check(W * H == LIGHTS, "the shape has every light");
    char who[40]; snprintf(who, sizeof who, "%s%s", gameName(g), shape == SQUARE ? " 2x2" : "");
    check(strlen(who) > 0 && strlen(gameHint(g)) > 0, "has a name and a hint", who);
    int best = 0, topLevel = 0, flashes = 0; long total = 0; float shortest = 1e9f;
    const int SEEDS = 30;
    for (int seed = 1; seed <= SEEDS; seed++) {
      // the player, up to four minutes
      start(g, seed);
      Flashes f; int frame = 0; bool any = false;
      for (; frame < 9600 && !over(); frame++) {
        step(DT, player(g, frame)); f.look();
        for (int a = 0; a < W; a++) any |= lit(at(a, H - 2)) || lit(at(a, H - 1));
      }
      check(any, "something is drawn at the near end", who);
      if (frame * DT < shortest) shortest = frame * DT;
      total += score(); if (score() > best) best = score();
      if (level() > topLevel) topLevel = level();
      if (f.most > flashes) flashes = f.most;
      // nobody there: it ends by itself, shows the score, and a press starts again, but not at once
      start(g, seed);
      Input none, press; press.down = true;
      int idle = 0;
      for (; idle < 40 * 600 && !over(); idle++) step(DT, none);
      check(over(), "with nobody there it ends inside ten minutes", who);
      step(DT, none);
      int lights = 0;
      for (int k = 0; k < 40 && !lights; k++) { if (k == 5) step(DT, press); else step(DT, none); for (int a = 0; a < W; a++) for (int t = 0; t < H; t++) lights += lit(at(a, t)); }
      check(lights > 0, "the score is drawn at the end", who);
      check(over(), "a press right after the end does nothing", who);
      for (int k = 0; k < 80; k++) step(DT, none);
      step(DT, press);
      check(!over() && score() == 0 && lives() == 3, "a press starts it again", who);
      // wild input: every push there is, and steps of no time, less than none, and far too long
      start(g, seed * 77);
      uint32_t r = seed * 7919 + 1;
      for (int k = 0; k < 6000; k++) {
        r = r * 1103515245u + 12345u;
        Input in; in.x = (float)((r >> 8) % 9) - 4; in.y = (float)((r >> 12) % 9) - 4; in.down = r >> 16 & 1; in.lanes = (uint8_t)(r >> 18); in.knob = (int)(r >> 20) % 41 - 20; in.turn = (float)((r >> 9) % 401) - 200;
        step(k % 50 == 0 ? 0 : k % 51 == 0 ? -1 : k % 7 == 0 ? 5 : DT, in);
        check(lives() >= 0 && lives() <= 3 && score() >= 0 && level() >= 1, "the numbers stay sensible", who);
      }
      // the same start and the same input give the same game
      uint32_t sums[2] = {0, 0};
      for (int go = 0; go < 2; go++) {
        start(g, seed);
        for (int k = 0; k < 1500; k++) { Input in; in.x = std::sin(k * 0.05f); in.down = k % 30 == 0; step(DT, in);
          sums[go] = sums[go] * 31 + (uint32_t)(score() * 9 + lives());
          // The picture from 2.5 s on: a new game brightens from however light the picture before it was (show(), RISE).
          if (k >= 100) for (int a = 0; a < W; a++) for (int t = 0; t < H; t++) sums[go] = sums[go] * 31 + at(a, t).r + at(a, t).g * 3 + at(a, t).b * 7; }
      }
      check(sums[0] == sums[1], "a game can be played again exactly", who);
    }
    printf("%-17s player: average %ld, best %d, furthest level %d, shortest game %.0f s, most flash changes in a second %d\n",
           who, total / SEEDS, best, topLevel, shortest, flashes);
    check(best > 0, "the player scores", who);
    check(topLevel >= 2, "the player gets past the first level", who);
    check(flashes <= 6, "no more than three flashes a second", who);   // a flash is two changes, up and down
    int knobBest = 0, knobLevel = 0; long knobTotal = 0;
    for (int seed = 1; seed <= SEEDS; seed++) {
      start(g, seed);
      float owed = 0; HeldButton hold; int calls = 0;
      for (int frame = 0; frame < 4800 && !over(); frame++) { const Input in = knobPlayer(g, frame, owed); calls += hold.look(in.lanes, frame * 25) >= 0; step(DT, in); }
      check(calls == 0, "playing it is never taken for a call", who);
      knobTotal += score(); if (score() > knobBest) knobBest = score(); if (level() > knobLevel) knobLevel = level();
    }
    // The eight buttons alone. The longest any of them is held by itself, and how far that is from a call.
    int most = 0, longest = 0;
    for (int seed = 1; seed <= SEEDS; seed++) {
      start(g, seed);
      HeldButton hold; int calls = 0, run = 0; uint8_t was = 0;
      for (int frame = 0; frame < 4800 && !over(); frame++) {
        const Input in = buttonPlayer(g, frame);
        calls += hold.look(in.lanes, frame * 25) >= 0;
        run = in.lanes && in.lanes == was && !(in.lanes & (in.lanes - 1)) ? run + 25 : 0; was = in.lanes;
        if (run > longest) longest = run;
        step(DT, in);
      }
      check(calls == 0, "playing with the buttons alone is never taken for a call", who);
      if (score() > most) most = score();
    }
    check(most > 0, "it can be played with the buttons alone", who);
    printf("%-17s knob, two minutes: average %ld, best %d, level %d; buttons: best %d, longest hold %d ms\n", who, knobTotal / SEEDS, knobBest, knobLevel, most, longest);
    check(knobBest > 0 && knobLevel >= 2, "it can be played with a knob and buttons", who);
    // all of its buttons, held through the start: no press is made of it
    Input held; held.down = true;
    start(g, 5);
    if (g != STAR_PATROL) { step(DT, held); check(takeSound().hz == 0, "a button already down is not a press", who); }
  }
  if (failed) printf("%d FAILED\n", failed); else printf("all passed\n");
  return failed ? 1 : 0;
}
