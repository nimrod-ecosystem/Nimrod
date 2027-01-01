// NimrodTileGames.cpp - see NimrodTileGames.h. No virtual functions, no allocation, no C library: every game's state sits
// in one union, so the memory is the largest game's, not the sum.
#include "NimrodTileGames.h"
#include "ButtonPad.h"

namespace tilegames {
namespace {

// ---------- small maths ----------
inline float absf(float v) { return v < 0 ? -v : v; }
inline float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }
inline int roundi(float v) { return (int)(v < 0 ? v - 0.5f : v + 0.5f); }
// A smooth wave, -1..1, once around for each whole number (a parabola each half; close enough to a sine to look at).
float wave(float turns) {
  float p = turns - (float)(int)turns;
  if (p < 0) p += 1;
  return p < 0.5f ? 16 * p * (0.5f - p) : -16 * (p - 0.5f) * (1 - p);
}

uint32_t rng = 1;
uint32_t next32() { rng ^= rng << 13; rng ^= rng >> 17; rng ^= rng << 5; return rng; }
int pick(int n) { return (int)(next32() % (uint32_t)n); }
float unit() { return (float)(next32() & 0xFFFF) / 65536.0f; }

// ---------- what every game shares ----------
struct Spark { float a, t, va, vt, life; Rgb c; };
struct Shared {
  uint8_t game, lives, level;
  uint8_t lanesHeld;
  bool over, held, press;
  float overFor, clock, hurt;   // hurt: how long since a life went, for the soft blink of what you steer
  float turning, partTurn;      // the knob: how fast, in clicks a second with its sign (TURN_S), and the part click not yet a whole one
  int score;
  Sound sound;
  Spark sparks[24];
} S;

// The shape: how many lights across and down (setShape). A speed down the picture is
// written for 32 lights and times `drop`, so a fall over 16 is quicker than half as long; one across is times `wide`.
int W = 8, H = 32;
bool square = false, onSide = false;
float drop = 1, wide = 1;
Rgb pic[LIGHTS];   // one after another, `a` by `a`
Rgb out[LIGHTS];
inline Rgb &pix(int a, int t) { return pic[a * H + t]; }
float shown = 0;   // the average light last shown

uint8_t addTo(uint8_t a, uint8_t b) { int v = a + b; return (uint8_t)(v > 255 ? 255 : v); }
Rgb dim(Rgb c, float k) {
  k = clampf(k, 0, 1);
  return {(uint8_t)(c.r * k), (uint8_t)(c.g * k), (uint8_t)(c.b * k)};
}
void put(int a, int t, Rgb c) { if (a >= 0 && a < W && t >= 0 && t < H) pix(a, t) = c; }
void add(int a, int t, Rgb c) {
  if (a < 0 || a >= W || t < 0 || t >= H) return;
  Rgb &p = pix(a, t);
  p = {addTo(p.r, c.r), addTo(p.g, c.g), addTo(p.b, c.b)};
}
void clear() { for (Rgb &p : pic) p = {0, 0, 0}; }

void say(int hz, int ms) { S.sound = {(uint16_t)hz, (uint16_t)ms}; }
void burst(float a, float t, Rgb c, int n) {
  for (Spark &s : S.sparks) {
    if (n <= 0) return;
    if (s.life > 0) continue;
    const float turn = unit(), v = 4 + 7 * unit();
    s = {a, t, wave(turn) * v, wave(turn + 0.25f) * v, 1, c};
    n--;
  }
}
void sparks(float dt) {
  for (Spark &s : S.sparks) {
    if (s.life <= 0) continue;
    s.a += s.va * dt; s.t += s.vt * dt; s.life -= 2.2f * dt;
    if (s.life > 0) add(roundi(s.a), roundi(s.t), dim(s.c, s.life * 0.8f));
  }
}
void loseLife() { if (S.lives) S.lives--; S.hurt = 0; if (!S.lives) { S.over = true; S.overFor = 0; } }

const Rgb WHITE = {200, 200, 200}, AMBER = {255, 130, 0}, CYAN = {0, 200, 255}, ROSE = {255, 0, 90}, GREEN = {0, 200, 60};
const Rgb ROWS[] = {{255, 0, 90}, {255, 130, 0}, {240, 200, 0}, {0, 200, 60}, {0, 70, 255}, {150, 40, 255}};

// ---------- STAR PATROL ----------
//   SHIP 13        a full push crosses the picture in about half a second.
//   SHOT 34        a shot reaches the top in just under a second; two at once, FIRE_S apart, so aim matters.
//   DIVE 9 + level the swoop: about three seconds from the top on wave 1. FOE_SHOT 11, from wave 2.
const float SHIP = 13, SHOT = 34, FIRE_S = 0.28f, DIVE = 9, FOE_SHOT = 11;
inline float shipT() { return (float)(H - 2); }
struct Foe { float a, t, from; uint8_t state; };   // state 0 gone, 1 in its place, 2 swooping
struct Bolt { float a, t; bool on; };
struct Patrol {
  float ship, reload, nextDive, slide;
  bool steady;   // firing by itself: a press of button 7 or 8 turns it on, and the next one off (HeldButton.h says why)
  Foe foes[12];
  Bolt shots[2], theirs[2];
};
// Twelve in three rows of four, or two rows of six on a square.
int across() { return square ? 6 : 4; }
float homeA(int i) { return (float)(i % across()) * (square ? 2.6f : 2) + 0.5f * wide + 0.5f * wide * wave(S.clock * 0.25f); }
// The swoop's sway at height t: none at your own height, so a swoop comes down to where it was leaning.
float sway(float t) { return 2 * wide * wave((t - shipT()) / (13 * drop)); }
float homeT(int i, float slide) { return 2 + (float)(i / across()) * 3 - slide; }
void patrolWave(Patrol &g) {
  for (Foe &f : g.foes) f = {0, 0, 0, 1};
  for (Bolt &b : g.theirs) b.on = false;
  g.slide = 10; g.nextDive = 2.5f;
}
void patrolStart(Patrol &g) {
  g.ship = (float)(W - 1) / 2; g.reload = 0; g.steady = false;
  for (Bolt &b : g.shots) b.on = false;
  patrolWave(g);
}
void patrolStep(Patrol &g, float dt, const Input &in) {
  g.ship = clampf(g.ship + in.x * SHIP * wide * dt + in.knob, 0, W - 1);
  g.reload -= dt;
  if ((S.press || in.down || g.steady) && g.reload <= 0) for (Bolt &b : g.shots) if (!b.on) {
    b = {(float)roundi(g.ship), shipT() - 1, true}; g.reload = FIRE_S; say(1500, 20); break;
  }
  if (g.slide > 0) g.slide = clampf(g.slide - 6 * dt, 0, 10);
  const float quick = 1 + 0.12f * (float)(S.level > 10 ? 10 : S.level - 1);
  // who swoops next
  g.nextDive -= dt;
  if (g.nextDive <= 0) {
    g.nextDive = 2.2f / quick;
    const int first = pick(12);
    for (int k = 0; k < 12; k++) {
      Foe &f = g.foes[(first + k) % 12];
      if (f.state != 1) continue;
      const int i = (first + k) % 12;
      f = {homeA(i), homeT(i, g.slide), homeA(i) - sway(homeT(i, g.slide)), 2};
      break;
    }
  }
  int left = 0;
  for (int i = 0; i < 12; i++) {
    Foe &f = g.foes[i];
    if (!f.state) continue;
    left++;
    if (f.state == 1) { f.a = homeA(i); f.t = homeT(i, g.slide); }
    else {
      const float was = f.t;
      f.t += DIVE * drop * quick * dt;
      f.from += clampf(g.ship - f.from, -1, 1) * 1.6f * wide / drop * dt;               // leans toward you, slowly enough to step aside
      f.a = clampf(f.from + sway(f.t), 0, W - 1);
      if (S.level > 1 && was < (float)H * 0.375f && f.t >= (float)H * 0.375f) for (Bolt &b : g.theirs) if (!b.on) { b = {f.a, f.t, true}; break; }
      if (f.t > H) f.state = 1;                                             // past you: back to its place, no life lost
    }
    for (Bolt &b : g.shots) if (b.on && f.state && absf(b.a - f.a) < 1 && absf(b.t - f.t) < 1.3f) {
      S.score += f.state == 2 ? 2 : 1;
      burst(f.a, f.t, f.state == 2 ? AMBER : ROSE, 7); say(620, 50);
      f.state = 0; b.on = false;
    }
    if (f.state == 2 && absf(f.t - shipT()) < 1 && absf(f.a - g.ship) < 1.3f) {
      f.state = 0; burst(g.ship, shipT(), CYAN, 9); say(170, 200); loseLife();
    }
  }
  for (Bolt &b : g.shots) if (b.on) { b.t -= SHOT * drop * dt; if (b.t < 0) b.on = false; }
  for (Bolt &b : g.theirs) if (b.on) {
    b.t += FOE_SHOT * drop * dt;
    if (absf(b.t - shipT()) < 0.8f && absf(b.a - g.ship) < 1) { b.on = false; burst(g.ship, shipT(), CYAN, 9); say(170, 200); loseLife(); }
    else if (b.t > H) b.on = false;
  }
  if (!left && !S.over) { S.level++; say(1050, 120); patrolWave(g); }
  // the picture
  for (int i = 0; i < 12; i++) {
    const Foe &f = g.foes[i];
    if (!f.state) continue;
    const Rgb c = f.state == 2 ? AMBER : ROWS[i / across() * 2 % 6];
    put(roundi(f.a), roundi(f.t), c); put(roundi(f.a), roundi(f.t) - 1, dim(c, 0.3f));
  }
  for (const Bolt &b : g.shots) if (b.on) { put(roundi(b.a), roundi(b.t), {220, 220, 140}); put(roundi(b.a), roundi(b.t) + 1, {70, 70, 40}); }
  for (const Bolt &b : g.theirs) if (b.on) put(roundi(b.a), roundi(b.t), ROSE);
  const float k = S.hurt < 1.2f ? 0.65f + 0.35f * wave(S.hurt * 1.6f) : 1;   // a soft pulse after a hit, under two a second
  const int s = roundi(g.ship);
  put(s, (int)shipT(), dim(WHITE, k)); put(s, H - 1, dim(CYAN, k)); put(s - 1, H - 1, dim(CYAN, 0.5f * k)); put(s + 1, H - 1, dim(CYAN, 0.5f * k));
}

// ---------- WALL BREAKER ----------
//   BAT 15, three lights wide. BALL 11 a second, faster by 0.12 a brick up to 19 (a wall is 26 to 48 bricks): up and down in about five seconds at first.
//   SERVE_S 4      the ball goes by itself after this, so nothing waits for a press for good.
const float BAT = 15, BALL = 11, BALL_MAX = 19, SERVE_S = 4;
// THE KNOB (2027-01-01). Mike found it "a bit finicky" here beside the stick. A click was a whole light, and the bat has only
// five to go; a turn did not steer the ball as a push does; and the bat started between two lights. FIRST GUESSES, until tried in a hand:
//   KNOB_SLOW 0.5  lights a click when turned slowly, so there are ten places across and not five. KNOB_FAST 1.5 in a quick
//                  spin: four quick clicks still cross most of the way, as they did.
//   KNOB_FROM 5    clicks a second where it starts to grow, by 1 for each KNOB_MORE 10 more. One click by itself counts as under 4.
//   KNOB_FULL 8    clicks a second, half a turn, that steer as a stick pushed all the way does.
//   TURN_S 0.25    how long a turn is remembered. A click's four parts come in a burst, so a shorter time would take one slow
//                  click for a spin. Turning back slows it first, so putting right a move that went too far is fine work.
const float KNOB_SLOW = 0.5f, KNOB_FAST = 1.5f, KNOB_FROM = 5, KNOB_MORE = 10, KNOB_FULL = 8, TURN_S = 0.25f;
float knobLights() { return clampf(KNOB_SLOW + (absf(S.turning) - KNOB_FROM) / KNOB_MORE, KNOB_SLOW, KNOB_FAST); }
inline float batT() { return (float)(H - 2); }
inline int batHalf() { return square ? 2 : 1; }   // lights either side of the middle: three wide, or five on a square
//   BRICK_ROWS 13  the walls reach down through the top two tiles (Mike, 2026-12-27: "2 of the grids could have walls on them"),
//                  t 3 to 15: three rows free above, so the ball can get over a wall, and fourteen below to see it coming.
const int BRICK_ROWS = 13, WALL_T = 3;
inline int bricksAcross() { return W / 2; }
inline int brickRows() { return square ? 5 : BRICK_ROWS; }   // on a square, the top two tiles are t 0 to 7
struct Breaker {
  float bat, a, t, va, vt, speed, wait;
  bool held;
  uint8_t bricks[BRICK_ROWS];   // bit n: brick n of the row, two lights wide
};
Rgb colourOf(int row) { return ROWS[row / 2 % 6]; }   // two rows of each colour
void wall(Breaker &g) {
  // Five walls in turn, each row a pattern of its four bricks. All of them reach the second tile, and the fullest is last.
  static const uint8_t WALLS[5][BRICK_ROWS] = {
    {0, 15, 15, 0, 15, 15, 0, 15, 15, 0, 15, 15, 0},        // four bands
    {15, 9, 15, 9, 15, 0, 0, 15, 9, 15, 9, 15, 0},          // two hollow boxes, one on each tile
    {5, 10, 5, 10, 5, 10, 5, 10, 5, 10, 5, 10, 5},          // a checkerboard
    {6, 15, 15, 6, 0, 9, 15, 9, 0, 6, 15, 15, 6},           // rounds, and a gap between
    {15, 15, 15, 15, 15, 15, 0, 15, 15, 15, 15, 15, 15}};   // two solid blocks
  for (int r = 0; r < BRICK_ROWS; r++) {
    const uint8_t row = r < brickRows() ? WALLS[(S.level - 1) % 5][r] : 0;
    g.bricks[r] = square ? (uint8_t)(row | row << 4) : row;   // a square is two of the pattern side by side
  }
}
void serve(Breaker &g) { g.held = true; g.wait = 0; }
float slowest() { return square ? BALL * 0.8f : BALL; }   // half as far to come down, so a little slower
void breakerStart(Breaker &g) { g.bat = (float)(W / 2); g.speed = slowest(); g.va = g.vt = 0; g.a = g.bat; g.t = batT() - 1; wall(g); serve(g); }
// The direction (x, y) at this speed. y is never flat, or the ball would take for ever to come down.
void aim(Breaker &g, float x, float y) {
  if (absf(y) < 0.45f) y = y < 0 ? -0.45f : 0.45f;
  const float n = __builtin_sqrtf(x * x + y * y);
  g.va = x / n * g.speed; g.vt = y / n * g.speed;
}
bool brickAt(const Breaker &g, float a, float t) {
  const int r = roundi(t) - WALL_T, c = roundi(a) / 2;
  return r >= 0 && r < BRICK_ROWS && c >= 0 && c < bricksAcross() && (g.bricks[r] >> c & 1);
}
void hitBrick(Breaker &g, float a, float t) {
  const int r = roundi(t) - WALL_T, c = roundi(a) / 2;
  g.bricks[r] &= (uint8_t)~(1 << c);
  S.score++;
  g.speed = clampf(g.speed + 0.12f, 1, BALL_MAX);
  burst((float)c * 2 + 0.5f, (float)(r + WALL_T), colourOf(r), 5); say(700 + 30 * (BRICK_ROWS - r), 35);
}
void breakerStep(Breaker &g, float dt, const Input &in) {
  g.bat = clampf(g.bat + in.x * BAT * wide * dt + ((float)in.knob + in.turn * knobLights()) * (square ? 2 : 1), (float)batHalf(), (float)(W - 1 - batHalf()));
  const float push = clampf(in.x + S.turning / KNOB_FULL, -1, 1);   // with no knob turned, the stick's own
  if (g.held) {
    g.a = g.bat; g.t = batT() - 1; g.wait += dt;
    if (S.press || g.wait > SERVE_S) { g.held = false; aim(g, unit() < 0.5f ? -0.5f : 0.5f, -1); say(900, 30); }
  } else {
    // Two half steps: at BALL_MAX and MAX_DT each is under half a light, so nothing is jumped over.
    for (int half = 0; half < 2 && !g.held; half++) {
      const float d = dt / 2;
      float na = g.a + g.va * d;
      if (na < 0) { na = 0; g.va = absf(g.va); } else if (na > W - 1) { na = W - 1; g.va = -absf(g.va); }
      if (brickAt(g, na, g.t)) { hitBrick(g, na, g.t); g.va = -g.va; na = g.a; }
      g.a = na;
      float nt = g.t + g.vt * d;
      if (nt < 0) { nt = 0; g.vt = absf(g.vt); }
      if (brickAt(g, g.a, nt)) { hitBrick(g, g.a, nt); g.vt = -g.vt; nt = g.t; }
      if (g.vt > 0 && g.t < batT() - 0.5f && nt >= batT() - 0.5f && absf(g.a - g.bat) <= (float)batHalf() + 1) {   // a little wider than it looks
        nt = batT() - 0.5f;
        aim(g, (g.a - g.bat) * 0.6f / (float)batHalf() + push * 0.25f + (unit() - 0.5f) * 0.1f, -1);   // where it lands on the bat steers it
        say(440, 25);
      }
      g.t = nt;
      if (g.t > H) { say(170, 200); burst(g.a, (float)(H - 1), CYAN, 6); g.speed = slowest(); loseLife(); serve(g); }
    }
    bool any = false;
    for (uint8_t r : g.bricks) any |= r != 0;
    if (!any) { S.level++; say(1050, 120); wall(g); g.speed = clampf(slowest() + 0.8f * (float)(S.level - 1), 1, BALL_MAX); serve(g); }
  }
  for (int r = 0; r < BRICK_ROWS; r++) for (int c = 0; c < bricksAcross(); c++) if (g.bricks[r] >> c & 1) {
    put(c * 2, r + WALL_T, dim(colourOf(r), 0.6f)); put(c * 2 + 1, r + WALL_T, dim(colourOf(r), 0.35f));   // two tones: each brick shows
  }
  // Between two lights it is drawn on both, each by how much of it is there, so that half a light can be seen.
  for (int a = 0; a < W; a++) put(a, (int)batT(), dim(CYAN, clampf((float)batHalf() + 1 - absf((float)a - g.bat), 0, 1)));
  if (!S.over) put(roundi(g.a), roundi(g.t), WHITE);
}

// ---------- SKY SHIELD ----------
//   MARK 13 across, 28 along: a full push takes the mark from end to end in about a second.
//   ROCK 4.2, up by 0.5 a level to 10: about seven seconds to think at first. Three bursts of your own at once.
//   REACH 2.8      a burst at its widest covers about five lights across. It opens in under a sixth of BURST_S.
//   CHAIN 2        a rock that is caught bursts too, this wide, and a rock caught by that one is worth two.
// Quicker, wider, and with the chains since Mike played it (2026-12-27: "the shield game wasn't as much fun as the others");
// it was ROCK 3.2, REACH 2.4 and BURST_S 1.3. The mark is brighter too, and goes white when a burst there would catch a rock.
const float MARK = 13, MARK_T = 28, ROCK = 4.2f, ROCK_MAX = 10, REACH = 2.8f, CHAIN = 2, BURST_S = 1;
const int MINE = 3;
struct Rock { float a, t, va, vt; bool on; };
struct Bloom { float a, t, age, size; bool on, mine; };
struct Shield {
  float ma, mt, nextRock;
  uint8_t toCome, houses;       // houses: bit n standing
  Rock rocks[6];
  Bloom blooms[8];               // yours, and the ones that caught rocks open
};
float houseA(int n) { return (float)n * (float)(W - 2) / 2 + 0.5f; }     // two lights wide: 0-1, 3-4, 6-7, or 0-1, 7-8, 14-15
void shieldWave(Shield &g) { const int n = 5 + S.level * 2; g.toCome = (uint8_t)(n > 24 ? 24 : n); g.nextRock = 1.5f; }
void shieldStart(Shield &g) {
  g.ma = (float)(W - 1) / 2; g.mt = (float)H * 0.45f; g.houses = 7;
  for (Rock &r : g.rocks) r.on = false;
  for (Bloom &b : g.blooms) b.on = false;
  shieldWave(g);
}
float reachOf(const Bloom &b) {   // opens at once, stays, and closes over the last half
  const float p = b.age / BURST_S;
  return b.size * (p < 0.15f ? p / 0.15f : p < 0.5f ? 1 : (1 - p) * 2);
}
void open(Shield &g, float a, float t, float size, bool mine) {
  for (Bloom &b : g.blooms) if (!b.on) { b = {a, t, 0, size, true, mine}; return; }
}
void shieldStep(Shield &g, float dt, const Input &in) {
  g.ma = clampf(g.ma + in.x * MARK * wide * dt + in.knob, 0, W - 1);
  g.mt = clampf(g.mt + in.y * MARK_T * drop * dt, 0, H - 4);
  int mine = 0;
  for (const Bloom &b : g.blooms) mine += b.on && b.mine;
  if (S.press && mine < MINE) { open(g, g.ma, g.mt, REACH, true); say(520, 60); }
  g.nextRock -= dt;
  if (g.toCome && g.nextRock <= 0) for (Rock &r : g.rocks) if (!r.on) {
    const float v = drop * clampf(ROCK + 0.5f * (float)(S.level - 1), ROCK, ROCK_MAX), from = unit() * (W - 1), to = houseA(pick(3));
    r = {from, 0, (to - from) * v / (float)(H - 2), v, true};
    g.toCome--; g.nextRock = pick(3) ? 9 * drop / v * (0.6f + 0.6f * unit()) : 0.3f;   // now and then two together, for a chain
    break;
  }
  bool falling = false, ready = false;
  for (Bloom &b : g.blooms) if (b.on) { b.age += dt; if (b.age >= BURST_S) b.on = false; }
  for (Rock &r : g.rocks) {
    if (!r.on) continue;
    r.a += r.va * dt; r.t += r.vt * dt;
    for (const Bloom &b : g.blooms) if (b.on && r.on) {
      const float da = b.a - r.a, d = b.t - r.t, reach = reachOf(b) + 0.4f;
      if (da * da + d * d <= reach * reach) {
        r.on = false; S.score += b.mine ? 1 : 2; say(b.mine ? 760 : 980, 45); burst(r.a, r.t, AMBER, 4);
        open(g, r.a, r.t, CHAIN, false);
        break;
      }
    }
    if (r.on) { const float da = g.ma - r.a, d = g.mt - r.t; ready |= da * da + d * d <= REACH * REACH; }
    if (r.on && r.t >= (float)(H - 2)) {
      r.on = false; burst(r.a, (float)(H - 2), ROSE, 8); say(170, 200);
      for (int n = 0; n < 3; n++) if (absf(houseA(n) - r.a) < 1 && (g.houses >> n & 1)) {
        g.houses &= (uint8_t)~(1 << n); S.hurt = 0;
      }
    }
    falling |= r.on;
  }
  S.lives = (uint8_t)((g.houses & 1) + (g.houses >> 1 & 1) + (g.houses >> 2 & 1));
  if (!S.lives) { S.over = true; S.overFor = 0; }
  else if (!g.toCome && !falling) {
    S.score += S.lives; S.level++; say(1050, 120);             // a point for each house still up, and one is built again
    for (int n = 0; n < 3; n++) if (!(g.houses >> n & 1)) { g.houses |= (uint8_t)(1 << n); break; }
    shieldWave(g);
  }
  for (int n = 0; n < 3; n++) {
    const bool up = g.houses >> n & 1;
    for (int k = 0; k < 2; k++) { const int at = (int)houseA(n) + k; put(at, H - 1, up ? GREEN : Rgb{30, 12, 0}); if (up) put(at, H - 2, dim(GREEN, 0.45f)); }
  }
  for (const Bloom &b : g.blooms) if (b.on) {
    const float reach = reachOf(b);
    for (int a = 0; a < W; a++) for (int t = roundi(b.t) - 3; t <= roundi(b.t) + 3; t++) {
      const float da = (float)a - b.a, d = (float)t - b.t;
      if (da * da + d * d <= reach * reach) add(a, t, {90, 45, 0});
    }
  }
  for (const Rock &r : g.rocks) if (r.on) {
    const int t = roundi(r.t);
    put(roundi(r.a), t, ROSE);
    for (int k = 1; k <= 3; k++) put(roundi(r.a - r.va / r.vt * (float)k), t - k, dim(ROSE, 0.3f - 0.08f * (float)k));
  }
  const int a = roundi(g.ma), t = roundi(g.mt);   // the mark: a small cross with an open middle
  const Rgb m = ready ? WHITE : CYAN;
  add(a - 1, t, m); add(a + 1, t, m); add(a, t - 1, m); add(a, t + 1, m);
}

// ---------- ROOF RUN ----------
// An endless run: the roofs come at you by themselves, and the button (or the stick pushed away) jumps. In TALL the row is
// turned on its side for this one, 32 across and 8 down, so there is time to see what is coming (start()).
//   PACE 9, up by 1 a level (LEVEL_S) to 17: at 9 the far end of the row is three seconds away, of a square a second and a half.
//   HOP 17, FALL 45     a jump is about three lights high and three quarters of a second long; HELD_FALL 32 while the button is
//                       held on the way up makes it higher. A crate is one or two high, a gap two to four across.
//   GRACE_S 1.5         after a bump nothing hurts for this long. BUFFER_S 0.12: a press just before landing still jumps.
const float PACE = 9, PACE_MAX = 17, LEVEL_S = 15, HOP = 17, FALL = 45, HELD_FALL = 32, GRACE_S = 1.5f, BUFFER_S = 0.12f;
struct Strip { uint8_t roof, crate, coin; };   // roof 0 is a gap; crate how high; coin how high above the roof, 0 none
struct Run {
  float along, y, vy, grace, wanted, levelFor;
  int laid;                    // columns made so far, for the pattern on the roofs
  uint8_t plain, gap;          // plain roof still to come, and gap
  Strip strips[33];
};
inline int runnerA() { return square ? 3 : 5; }
Strip nextStrip(Run &g, float pace) {
  g.laid++;
  if (g.gap) { g.gap--; return {0, 0, 0}; }
  if (g.plain) { g.plain--; return {1, 0, (uint8_t)(g.plain % 5 == 2 && pick(3) == 0 ? 2 + pick(3) : 0)}; }
  g.plain = (uint8_t)(pace * 0.95f + 3 + (float)pick(6));   // room to land and to see the next one
  if (pick(2)) return {1, (uint8_t)(1 + pick(2)), 0};
  g.gap = (uint8_t)(1 + pick(S.level > 2 ? 3 : 2));
  return {0, 0, 0};
}
void runStart(Run &g) {
  g.along = g.y = g.vy = g.grace = g.wanted = g.levelFor = 0; g.laid = 0; g.gap = 0; g.plain = 40;
  for (Strip &c : g.strips) c = nextStrip(g, PACE);
  g.plain = 6;
}
void runStep(Run &g, float dt, const Input &in) {
  const float pace = clampf(PACE + (float)(S.level - 1), PACE, PACE_MAX) * (square ? 0.8f : 1);
  g.levelFor += dt;
  if (g.levelFor >= LEVEL_S) { g.levelFor = 0; S.level++; say(1050, 120); }
  g.wanted = S.press || in.y < -0.6f ? BUFFER_S : g.wanted - dt;
  g.grace -= dt;
  if (g.wanted > 0 && g.y <= 0) { g.vy = HOP; g.y = 0.01f; g.wanted = 0; say(700, 30); }
  const int me = runnerA();
  g.along += pace * dt;
  while (g.along >= 1) {
    g.along -= 1;
    const Strip gone = g.strips[me];
    if (gone.crate || (!gone.roof && g.strips[me + 1].roof)) S.score++;   // one for each thing got past
    for (int i = 0; i < 32; i++) g.strips[i] = g.strips[i + 1];
    g.strips[32] = nextStrip(g, pace);
  }
  if (g.y > 0) {
    g.vy -= (g.vy > 0 && (in.down || in.y < -0.6f) ? HELD_FALL : FALL) * dt;
    g.y += g.vy * dt;
    if (g.y <= 0) { g.y = 0; g.vy = 0; }
  }
  Strip &here = g.strips[me];
  if (here.coin && absf(g.y + 0.5f - (float)here.coin) < 1.3f) { here.coin = 0; S.score += 2; say(1320, 40); burst((float)me, (float)(H - 2) - g.y, ROWS[2], 4); }
  const bool hit = here.crate && g.y < (float)here.crate - 0.3f, fell = !here.roof && g.y <= 0;
  if ((hit || fell) && g.grace <= 0) {
    if (hit) here.crate = 0;
    g.vy = HOP * 0.8f; g.y = 0.01f; g.grace = GRACE_S;   // thrown clear, and on
    burst((float)me, (float)(H - 2), ROSE, 8); say(170, 200); loseLife();
  }
  for (int a = 0; a < W; a++) {
    const Strip &c = g.strips[a];
    if (c.roof) put(a, H - 1, dim(ROWS[4], (g.laid + a) % 4 ? 0.4f : 0.9f));
    for (int k = 1; k <= c.crate; k++) put(a, H - 1 - k, ROSE);
    if (c.coin) put(a, H - 1 - c.coin, dim(ROWS[2], 0.8f));
  }
  const float k = g.grace > 0 ? 0.65f + 0.35f * wave(g.grace * 1.6f) : 1;
  const int up = roundi(g.y);
  put(me, H - 2 - up, dim(CYAN, k)); put(me, H - 3 - up, dim(WHITE, k));
}

// ---------- BEAT RAIN ----------
// Eight lanes, one for each button of a Byte Button. A note falls down its lane; press the lane as it crosses the line. The lanes
// are the eight notes of a scale, low to high, and a press sounds its own, so pressing in time plays the tune.
// The stick's one button plays too: it takes the nearest note, whatever its lane, for one point.
//   FALL_S 2       a note is in sight for two seconds. GOOD_S 0.15 either side of the line counts, and NEAT_S 0.07 is worth two:
//                  the picture moves every 25 ms, so tighter would ask for more than it shows.
//   A LONG NOTE is held to its end for HOLD_POINTS more; letting go early only loses those. LET_GO_S 0.2 before the end is enough.
//   ENERGY 12      a miss takes one and a hit gives one back; none left is the end. Three lives is four each.
//   BPM 84, up by 8 a song to 148, two steps a beat. Each tune is LINES of 16 steps, in ORDER.
const float FALL_S = 2, GOOD_S = 0.15f, NEAT_S = 0.07f, LET_GO_S = 0.2f;
const int HOLD_POINTS = 2;
const int ENERGY = 12, BPM = 84, BPM_MAX = 148, LINES = 4, STEPS = 16, ORDER_LEN = 8, NOTES_MAX = 2048;
const uint16_t SCALE[8] = {523, 587, 659, 698, 784, 880, 988, 1047};   // C to C
const Rgb LANES[8] = {{255, 0, 60}, {255, 80, 0}, {230, 180, 0}, {60, 220, 0}, {0, 200, 120}, {0, 130, 255}, {90, 50, 255}, {220, 0, 200}};
// 1 to 8 are the lanes, a dot is a rest, and a dash holds the note before it. Written here, for this.
const char *const TUNES[3][LINES] = {
  {"1...3...5...3...", "4...6...5-----..", "8...6...5...3...", "2...4...1-----.."},
  {"5.5.8...6.5.3...", "2.3.4...6...5...", "8.7.6.5.4.3.2...", "1...5...8-----.."},
  {"1.5.3.5.1.6.4.6.", "8.7.8.5.6.4.2...", "3.4.5.8.7.5.6.4.", "2.2.5.7.8---1..."}};
const uint8_t ORDER[ORDER_LEN] = {0, 1, 0, 3, 2, 1, 2, 3};
const Beat *given = nullptr;   // a host's own level (setChart), or none
int givenCount = 0;
struct Rain {
  float now, lit[8];           // seconds into the song, and since each lane was last pressed
  int first, combo;            // the first note not yet gone past
  float until[8];              // a long note being held in this lane ends then, 0 for none
  uint8_t energy, held, byPress;   // byPress: the lanes held with the one button
  uint8_t done[NOTES_MAX / 8];
};
inline int beats() { return given ? givenCount : ORDER_LEN * STEPS; }
float stepS() { const int bpm = BPM + 8 * (S.level - 1); return 30.0f / (float)(bpm < BPM_MAX ? bpm : BPM_MAX); }
Beat beatAt(int i) {            // lane 8: a rest
  if (given) return given[i];
  const char c = TUNES[(S.level - 1) % 3][ORDER[i / STEPS]][i % STEPS];
  const uint8_t lane = c == '.' || c == '-' ? 8 : (uint8_t)(c - '1');
  int on = i % STEPS + 1;
  while (lane < 8 && on < STEPS && TUNES[(S.level - 1) % 3][ORDER[i / STEPS]][on] == '-') on++;
  on -= i % STEPS;
  return {(uint32_t)((float)i * stepS() * 1000), lane, lane < 8 ? SCALE[lane] : (uint16_t)0, on > 1 ? (uint32_t)((float)(i + on) * stepS() * 1000) : 0};
}
inline float beatS(const Beat &b) { return (float)b.ms / 1000; }
inline bool isDone(const Rain &g, int i) { return g.done[i / 8] >> (i % 8) & 1; }
inline float lineT() { return (float)(H - 3); }
inline int laneW() { return W / 8; }
void song(Rain &g) {
  g.now = -FALL_S - 0.5f; g.first = 0;
  for (uint8_t &d : g.done) d = 0;
  for (float &u : g.until) u = 0;
  g.byPress = 0;
}
void rainStart(Rain &g) {
  g.combo = 0; g.energy = ENERGY; g.held = 255;   // buttons still down are not presses
  for (float &l : g.lit) l = 9;
  song(g);
}
void strike(Rain &g, int lane) {   // lane 8: the nearest note in any lane
  int best = -1; float off = GOOD_S;
  for (int i = g.first; i < beats(); i++) {
    const Beat b = beatAt(i); const float d = beatS(b) - g.now;
    if (d > GOOD_S) break;
    if (b.lane < 8 && !isDone(g, i) && (lane == 8 || b.lane == lane) && absf(d) <= off) { best = i; off = absf(d); }
  }
  if (lane < 8) g.lit[lane] = 0;
  if (best < 0) { g.combo = 0; say(lane < 8 ? (uint16_t)(SCALE[lane] / 4) : (uint16_t)130, 40); return; }
  const Beat b = beatAt(best);
  g.done[best / 8] |= (uint8_t)(1 << best % 8);
  g.lit[b.lane] = 0; g.combo++;
  S.score += (lane < 8 && off <= NEAT_S ? 2 : 1) + (g.combo >= 30 ? 3 : g.combo / 10);
  if (g.energy < ENERGY) g.energy++;
  if (b.end > b.ms) {
    g.until[b.lane] = (float)b.end / 1000;
    if (lane == 8) g.byPress |= (uint8_t)(1 << b.lane); else g.byPress &= (uint8_t)~(1 << b.lane);
  }
  say(b.hz, b.end > b.ms ? (b.end - b.ms < 600 ? (int)(b.end - b.ms) : 600) : 110);
  burst((float)(b.lane * laneW()), lineT(), LANES[b.lane], 3);
}
void rainStep(Rain &g, float dt, const Input &in) {
  g.now += dt;
  for (float &l : g.lit) l += dt;
  const uint8_t fresh = (uint8_t)(in.lanes & ~g.held);
  g.held = in.lanes;
  for (int n = 0; n < 8; n++) if (fresh >> n & 1) strike(g, n);
  if (S.press) strike(g, 8);
  for (int n = 0; n < 8; n++) if (g.until[n] > 0) {
    const bool on = g.byPress >> n & 1 ? in.down : in.lanes >> n & 1;
    if (on && g.now < g.until[n]) continue;
    if (g.now >= g.until[n] - LET_GO_S) { S.score += HOLD_POINTS; burst((float)(n * laneW()), lineT(), LANES[n], 3); }
    g.until[n] = 0;
  }
  while (g.first < beats()) {
    const Beat b = beatAt(g.first);
    if (beatS(b) >= g.now - GOOD_S) break;
    if (b.lane < 8 && !isDone(g, g.first)) { g.combo = 0; if (g.energy) g.energy--; say(170, 60); }
    g.first++;
  }
  S.lives = (uint8_t)((g.energy + ENERGY / 3 - 1) / (ENERGY / 3));
  if (!g.energy) { S.over = true; S.overFor = 0; }
  else if (g.first >= beats()) { S.level++; g.energy = ENERGY; say(1050, 120); song(g); }
  const int w = laneW(), line = (int)lineT();
  for (int n = 0; n < 8; n++) for (int k = 0; k < w; k++) put(n * w + k, line, g.lit[n] < 0.12f ? WHITE : dim(LANES[n], 0.22f));
  for (int i = g.first; i < beats(); i++) {
    const Beat b = beatAt(i); const float d = beatS(b) - g.now;
    if (d > FALL_S) break;
    if (b.lane > 7 || isDone(g, i)) continue;
    const int t = roundi(lineT() * (1 - d / FALL_S));
    if (b.end > b.ms) {
      const float e = (float)b.end / 1000 - g.now;
      for (int u = roundi(lineT() * (1 - (e < FALL_S ? e : FALL_S) / FALL_S)); u < t - 1; u++) for (int k = 0; k < w; k++) add(b.lane * w + k, u, dim(LANES[b.lane], 0.3f));
    }
    for (int k = 0; k < w; k++) { put(b.lane * w + k, t, LANES[b.lane]); add(b.lane * w + k, t - 1, dim(LANES[b.lane], 0.2f)); }
  }
  for (int n = 0; n < 8; n++) if (g.until[n] > g.now) {   // what is left of a note being held
    const int from = roundi(lineT() * (1 - clampf((g.until[n] - g.now) / FALL_S, 0, 1)));
    for (int u = from; u <= line; u++) for (int k = 0; k < w; k++) put(n * w + k, u, u == line ? LANES[n] : dim(LANES[n], 0.5f));
  }
  for (int a = 0; a < W * g.energy / ENERGY; a++) put(a, H - 1, dim(GREEN, 0.4f));
}
Rgb rainLight(const Rain &g, int lane) {   // for the light in the button itself: brighter as its next note comes down
  if (g.lit[lane] < 0.12f) return WHITE;
  for (int i = g.first; i < beats(); i++) {
    const Beat b = beatAt(i); const float d = beatS(b) - g.now;
    if (d > 0.6f) break;
    if (b.lane == lane && !isDone(g, i)) return dim(LANES[lane], 1 - 0.8f * clampf(d / 0.6f, 0, 1));
  }
  return dim(LANES[lane], 0.12f);
}

union State {
  Patrol patrol; Breaker breaker; Shield shield; Run run; Rain rain;
  State() {}
} G;

// ---------- the end: the score, one digit under another on a tall row ----------
void drawScore() {
  static const uint8_t DIGITS[10][5] = {{7, 5, 5, 5, 7}, {2, 6, 2, 2, 7}, {7, 1, 7, 4, 7}, {7, 1, 7, 1, 7}, {5, 5, 7, 1, 1},
                                        {7, 4, 7, 1, 7}, {7, 4, 7, 5, 7}, {7, 1, 1, 1, 1}, {7, 5, 7, 5, 7}, {7, 5, 7, 1, 7}};
  int v = S.score > 9999 ? 9999 : S.score, digits[4], n = 0;
  do { digits[n++] = v % 10; v /= 10; } while (v);
  const bool row = square || onSide;
  int a = row ? (W - (n * 4 - 1)) / 2 : 3, t = row ? (H - 5) / 2 : (H - (n * 6 - 1)) / 2;   // side by side where there is room
  for (int k = n - 1; k >= 0; k--) {
    for (int r = 0; r < 5; r++) for (int c = 0; c < 3; c++) if (DIGITS[digits[k]][r] >> (2 - c) & 1) put(a + c, t + r, AMBER);
    if (row) a += 4; else t += 6;
  }
}

// The picture as it may be shown: when it would get brighter faster than RISE, all of it is dimmed to what it may be.
void show(float dt) {
  uint32_t sum = 0;
  for (const Rgb &p : pic) sum += (uint32_t)p.r + p.g + p.b;
  const float mean = (float)sum / (LIGHTS * 3), most = shown + RISE * dt;
  const float k = mean > most && mean > 0 ? most / mean : 1;
  shown = mean * k;
  for (int i = 0; i < LIGHTS; i++) out[i] = k < 1 ? dim(pic[i], k) : pic[i];
}

}  // namespace

const char *gameName(int g) {
  switch (g) { case STAR_PATROL: return "Star Patrol"; case WALL_BREAKER: return "Wall Breaker"; case SKY_SHIELD: return "Sky Shield"; case ROOF_RUN: return "Roof Run"; case BEAT_RAIN: return "Beat Rain"; }
  return "";
}
const char *gameHint(int g) {
  switch (g) { case STAR_PATROL: return "Hold to fire. 7, 8: on, off"; case WALL_BREAKER: return "Press: let the ball go"; case SKY_SHIELD: return "Press: a burst"; case ROOF_RUN: return "Press: jump"; case BEAT_RAIN: return "Press on the line"; }
  return "";
}

void setShape(int shape) {
  square = shape == SQUARE;
  onSide = false; W = square ? 16 : 8; H = square ? 16 : 32;
  drop = square ? 0.6f : 1; wide = square ? 1.5f : 1;
}
int width() { return W; }
int height() { return H; }
bool sideways() { return onSide; }
int signX(int a, int t) { return onSide ? a : 31 - t; }
int signY(int a, int t) { return onSide ? t : a; }

void start(int which, uint32_t seed) {
  rng = seed ? seed : 1;
  for (int k = 0; k < 8; k++) next32();   // a small seed's first numbers are small too
  for (Spark &s : S.sparks) s.life = 0;
  S.game = (uint8_t)(which >= 0 && which < GAME_COUNT ? which : 0);
  if (!square) { onSide = S.game == ROOF_RUN; W = onSide ? 32 : 8; H = onSide ? 8 : 32; }
  S.lives = 3; S.level = 1; S.score = 0; S.over = false; S.press = false; S.held = true; S.lanesHeld = 0xFF;   // a button still down is not a press
  S.overFor = 0; S.clock = 0; S.hurt = 9; S.sound = {0, 0}; S.turning = S.partTurn = 0;
  clear();
  switch (S.game) {
    case STAR_PATROL: patrolStart(G.patrol); break;
    case WALL_BREAKER: breakerStart(G.breaker); break;
    case ROOF_RUN: runStart(G.run); break;
    case BEAT_RAIN: rainStart(G.rain); break;
    default: shieldStart(G.shield); break;
  }
}

void step(float dt, const Input &from) {
  Input in = from;
  in.x = clampf(in.x, -1, 1); in.y = clampf(in.y, -1, 1);
  dt = dt > 0 ? (dt < MAX_DT ? dt : MAX_DT) : 0;
  // The knob. Wall Breaker takes every part of a click; the others, whole ones.
  in.turn = clampf(in.turn, -64, 64);   // four times round in one step is no hand
  S.turning += (in.turn - S.turning * dt) / (TURN_S + dt);
  if (S.game != WALL_BREAKER) { S.partTurn += in.turn; const int whole = (int)S.partTurn; S.partTurn -= (float)whole; in.knob += whole; }
  // The eight buttons, by ButtonPad.h's layout; the first two are the host's. In Beat Rain all eight are lanes (rainStep), and
  // any of them plays again.
  if (S.game == BEAT_RAIN) in.down |= S.over && in.lanes;
  else {
    const uint8_t fresh = (uint8_t)(in.lanes & ~S.lanesHeld);
    if (in.lanes & (KEY_LEFT | KEY_RIGHT)) in.x = (float)((in.lanes & KEY_RIGHT) != 0) - (float)((in.lanes & KEY_LEFT) != 0);
    // In Roof Run, up is a jump for each press. As the stick pushed away it would hop for as long as it was held, and a hold
    // of three seconds is a call.
    if (S.game == ROOF_RUN) in.down |= (in.lanes & KEY_UP) != 0;
    else if (in.lanes & (KEY_UP | KEY_DOWN)) in.y = (float)((in.lanes & KEY_DOWN) != 0) - (float)((in.lanes & KEY_UP) != 0);
    if (S.game == STAR_PATROL && !S.over) { if (fresh & KEY_ACT) G.patrol.steady = !G.patrol.steady; }   // no long holds on the buttons
    else in.down |= (in.lanes & KEY_ACT) != 0;
  }
  S.press = in.down && !S.held;
  S.held = in.down;
  S.clock += dt; S.hurt += dt;
  if (S.over && S.overFor >= OVER_S && S.press) { start(S.game, next32()); }
  clear();
  if (S.over) { S.overFor += dt; drawScore(); }
  else switch (S.game) {
    case STAR_PATROL: patrolStep(G.patrol, dt, in); break;
    case WALL_BREAKER: breakerStep(G.breaker, dt, in); break;
    case ROOF_RUN: runStep(G.run, dt, in); break;
    case BEAT_RAIN: rainStep(G.rain, dt, in); break;
    default: shieldStep(G.shield, dt, in); break;
  }
  S.lanesHeld = in.lanes;
  sparks(dt);
  show(dt);
}

Rgb at(int a, int t) { return a >= 0 && a < W && t >= 0 && t < H ? out[a * H + t] : Rgb{0, 0, 0}; }
void setChart(const Beat *beats, int count) {
  given = count > 0 ? beats : nullptr;
  givenCount = count < NOTES_MAX ? count : NOTES_MAX;
}
Rgb laneLight(int lane) {
  if (lane < 0 || lane > 7) return {0, 0, 0};
  if (S.game == BEAT_RAIN) return S.over ? dim(AMBER, 0.15f) : rainLight(G.rain, lane);
  const uint8_t bit = (uint8_t)(1 << lane);
  if (bit & KEY_ACT) return dim(AMBER, S.game == STAR_PATROL && !S.over && G.patrol.steady ? 0.4f : 0.15f);
  if (S.over) return {0, 0, 0};
  if (bit & (KEY_LEFT | KEY_RIGHT) && S.game != ROOF_RUN) return dim(CYAN, 0.15f);
  if ((bit & KEY_UP && (S.game == SKY_SHIELD || S.game == ROOF_RUN)) || (bit & KEY_DOWN && S.game == SKY_SHIELD)) return dim(GREEN, 0.15f);
  return {0, 0, 0};
}
int game() { return S.game; }
int score() { return S.score; }
int lives() { return S.lives; }
int level() { return S.level; }
bool over() { return S.over; }
Sound takeSound() { const Sound s = S.sound; S.sound = {0, 0}; return s; }
unsigned stateBytes() { return sizeof S + sizeof G + sizeof pic + sizeof out + sizeof shown + sizeof rng; }

}  // namespace tilegames
