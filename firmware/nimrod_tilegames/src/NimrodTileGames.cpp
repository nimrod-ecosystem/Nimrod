// NimrodTileGames.cpp - see NimrodTileGames.h. No virtual functions, no allocation, no C library: every game's state sits
// in one union, so the memory is the largest game's, not the sum.
#include "NimrodTileGames.h"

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
  bool over, held, press;
  float overFor, clock, hurt;   // hurt: how long since a life went, for the soft blink of what you steer
  int score;
  Sound sound;
  Spark sparks[24];
} S;

Rgb pic[W][H];
Rgb out[W][H];
float shown = 0;   // the average light last shown

uint8_t addTo(uint8_t a, uint8_t b) { int v = a + b; return (uint8_t)(v > 255 ? 255 : v); }
Rgb dim(Rgb c, float k) {
  k = clampf(k, 0, 1);
  return {(uint8_t)(c.r * k), (uint8_t)(c.g * k), (uint8_t)(c.b * k)};
}
void put(int a, int t, Rgb c) { if (a >= 0 && a < W && t >= 0 && t < H) pic[a][t] = c; }
void add(int a, int t, Rgb c) {
  if (a < 0 || a >= W || t < 0 || t >= H) return;
  Rgb &p = pic[a][t];
  p = {addTo(p.r, c.r), addTo(p.g, c.g), addTo(p.b, c.b)};
}
void clear() { for (int a = 0; a < W; a++) for (int t = 0; t < H; t++) pic[a][t] = {0, 0, 0}; }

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
const float SHIP = 13, SHOT = 34, FIRE_S = 0.28f, DIVE = 9, FOE_SHOT = 11, SHIP_T = 30;
struct Foe { float a, t, from; uint8_t state; };   // state 0 gone, 1 in its place, 2 swooping
struct Bolt { float a, t; bool on; };
struct Patrol {
  float ship, reload, nextDive, slide;
  Foe foes[12];
  Bolt shots[2], theirs[2];
};
float homeA(int i) { return (float)(i % 4) * 2 + 0.5f + 0.5f * wave(S.clock * 0.25f); }
// The swoop's sway at height t: none at your own height, so a swoop comes down to where it was leaning.
float sway(float t) { return 2 * wave((t - SHIP_T) / 13); }
float homeT(int i, float slide) { return 2 + (float)(i / 4) * 3 - slide; }
void patrolWave(Patrol &g) {
  for (Foe &f : g.foes) f = {0, 0, 0, 1};
  for (Bolt &b : g.theirs) b.on = false;
  g.slide = 10; g.nextDive = 2.5f;
}
void patrolStart(Patrol &g) {
  g.ship = 3.5f; g.reload = 0;
  for (Bolt &b : g.shots) b.on = false;
  patrolWave(g);
}
void patrolStep(Patrol &g, float dt, const Input &in) {
  g.ship = clampf(g.ship + in.x * SHIP * dt + in.knob, 0, W - 1);
  g.reload -= dt;
  if ((S.press || in.down) && g.reload <= 0) for (Bolt &b : g.shots) if (!b.on) {
    b = {(float)roundi(g.ship), SHIP_T - 1, true}; g.reload = FIRE_S; say(1500, 20); break;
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
      f.t += DIVE * quick * dt;
      f.from += clampf(g.ship - f.from, -1, 1) * 1.6f * dt;               // leans toward you, slowly enough to step aside
      f.a = clampf(f.from + sway(f.t), 0, W - 1);
      if (S.level > 1 && was < 12 && f.t >= 12) for (Bolt &b : g.theirs) if (!b.on) { b = {f.a, f.t, true}; break; }
      if (f.t > H) f.state = 1;                                             // past you: back to its place, no life lost
    }
    for (Bolt &b : g.shots) if (b.on && f.state && absf(b.a - f.a) < 1 && absf(b.t - f.t) < 1.3f) {
      S.score += f.state == 2 ? 2 : 1;
      burst(f.a, f.t, f.state == 2 ? AMBER : ROSE, 7); say(620, 50);
      f.state = 0; b.on = false;
    }
    if (f.state == 2 && absf(f.t - SHIP_T) < 1 && absf(f.a - g.ship) < 1.3f) {
      f.state = 0; burst(g.ship, SHIP_T, CYAN, 9); say(170, 200); loseLife();
    }
  }
  for (Bolt &b : g.shots) if (b.on) { b.t -= SHOT * dt; if (b.t < 0) b.on = false; }
  for (Bolt &b : g.theirs) if (b.on) {
    b.t += FOE_SHOT * dt;
    if (absf(b.t - SHIP_T) < 0.8f && absf(b.a - g.ship) < 1) { b.on = false; burst(g.ship, SHIP_T, CYAN, 9); say(170, 200); loseLife(); }
    else if (b.t > H) b.on = false;
  }
  if (!left && !S.over) { S.level++; say(1050, 120); patrolWave(g); }
  // the picture
  for (int i = 0; i < 12; i++) {
    const Foe &f = g.foes[i];
    if (!f.state) continue;
    const Rgb c = f.state == 2 ? AMBER : ROWS[i / 4 * 2 % 6];
    put(roundi(f.a), roundi(f.t), c); put(roundi(f.a), roundi(f.t) - 1, dim(c, 0.3f));
  }
  for (const Bolt &b : g.shots) if (b.on) { put(roundi(b.a), roundi(b.t), {220, 220, 140}); put(roundi(b.a), roundi(b.t) + 1, {70, 70, 40}); }
  for (const Bolt &b : g.theirs) if (b.on) put(roundi(b.a), roundi(b.t), ROSE);
  const float k = S.hurt < 1.2f ? 0.65f + 0.35f * wave(S.hurt * 1.6f) : 1;   // a soft pulse after a hit, under two a second
  const int s = roundi(g.ship);
  put(s, (int)SHIP_T, dim(WHITE, k)); put(s, 31, dim(CYAN, k)); put(s - 1, 31, dim(CYAN, 0.5f * k)); put(s + 1, 31, dim(CYAN, 0.5f * k));
}

// ---------- WALL BREAKER ----------
//   BAT 15, three lights wide. BALL 11 a second, faster by 0.12 a brick up to 19 (a wall is 26 to 48 bricks): up and down in about five seconds at first.
//   SERVE_S 4      the ball goes by itself after this, so nothing waits for a press for good.
const float BAT = 15, BALL = 11, BALL_MAX = 19, SERVE_S = 4, BAT_T = 30;
//   BRICK_ROWS 13  the walls reach down through the top two tiles (Mike, 2026-12-27: "2 of the grids could have walls on them"),
//                  t 3 to 15: three rows free above, so the ball can get over a wall, and fourteen below to see it coming.
const int BRICK_ROWS = 13, BRICKS_ACROSS = 4, WALL_T = 3;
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
  for (int r = 0; r < BRICK_ROWS; r++) g.bricks[r] = WALLS[(S.level - 1) % 5][r];
}
void serve(Breaker &g) { g.held = true; g.wait = 0; }
void breakerStart(Breaker &g) { g.bat = 3.5f; g.speed = BALL; g.va = g.vt = 0; g.a = 3.5f; g.t = BAT_T - 1; wall(g); serve(g); }
// The direction (x, y) at this speed. y is never flat, or the ball would take for ever to come down.
void aim(Breaker &g, float x, float y) {
  if (absf(y) < 0.45f) y = y < 0 ? -0.45f : 0.45f;
  const float n = __builtin_sqrtf(x * x + y * y);
  g.va = x / n * g.speed; g.vt = y / n * g.speed;
}
bool brickAt(const Breaker &g, float a, float t) {
  const int r = roundi(t) - WALL_T, c = roundi(a) / 2;
  return r >= 0 && r < BRICK_ROWS && c >= 0 && c < BRICKS_ACROSS && (g.bricks[r] >> c & 1);
}
void hitBrick(Breaker &g, float a, float t) {
  const int r = roundi(t) - WALL_T, c = roundi(a) / 2;
  g.bricks[r] &= (uint8_t)~(1 << c);
  S.score++;
  g.speed = clampf(g.speed + 0.12f, BALL, BALL_MAX);
  burst((float)c * 2 + 0.5f, (float)(r + WALL_T), colourOf(r), 5); say(700 + 30 * (BRICK_ROWS - r), 35);
}
void breakerStep(Breaker &g, float dt, const Input &in) {
  g.bat = clampf(g.bat + in.x * BAT * dt + in.knob, 1, W - 2);
  if (g.held) {
    g.a = g.bat; g.t = BAT_T - 1; g.wait += dt;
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
      if (g.vt > 0 && g.t < BAT_T - 0.5f && nt >= BAT_T - 0.5f && absf(g.a - g.bat) <= 2) {   // a little wider than it looks
        nt = BAT_T - 0.5f;
        aim(g, (g.a - g.bat) * 0.6f + in.x * 0.25f + (unit() - 0.5f) * 0.1f, -1);   // where it lands on the bat steers it
        say(440, 25);
      }
      g.t = nt;
      if (g.t > H) { say(170, 200); burst(g.a, 31, CYAN, 6); g.speed = BALL; loseLife(); serve(g); }
    }
    bool any = false;
    for (uint8_t r : g.bricks) any |= r != 0;
    if (!any) { S.level++; say(1050, 120); wall(g); g.speed = clampf(BALL + 0.8f * (float)(S.level - 1), BALL, BALL_MAX); serve(g); }
  }
  for (int r = 0; r < BRICK_ROWS; r++) for (int c = 0; c < BRICKS_ACROSS; c++) if (g.bricks[r] >> c & 1) {
    put(c * 2, r + WALL_T, dim(colourOf(r), 0.6f)); put(c * 2 + 1, r + WALL_T, dim(colourOf(r), 0.35f));   // two tones: each brick shows
  }
  const int b = roundi(g.bat);
  for (int k = -1; k <= 1; k++) put(b + k, (int)BAT_T, CYAN);
  if (!S.over) put(roundi(g.a), roundi(g.t), WHITE);
}

// ---------- SKY SHIELD ----------
//   MARK 11 across, 24 along: a full push takes the mark from end to end in about a second.
//   ROCK 3.2, up by 0.5 a level to 9: about nine seconds to think at first. Three bursts at once, so they are worth placing.
//   REACH 2.4      a burst at its widest covers about five lights across; it opens, stays and closes in BURST_S.
const float MARK = 11, MARK_T = 24, ROCK = 3.2f, ROCK_MAX = 9, REACH = 2.4f, BURST_S = 1.3f;
struct Rock { float a, t, va, vt; bool on; };
struct Bloom { float a, t, age; bool on; };
struct Shield {
  float ma, mt, nextRock;
  uint8_t toCome, houses;       // houses: bit n standing
  Rock rocks[6];
  Bloom blooms[3];
};
float houseA(int n) { return (float)(n * 3) + 0.5f; }     // two lights wide: 0-1, 3-4, 6-7
void shieldWave(Shield &g) { const int n = 5 + S.level * 2; g.toCome = (uint8_t)(n > 24 ? 24 : n); g.nextRock = 1.5f; }
void shieldStart(Shield &g) {
  g.ma = 3.5f; g.mt = 14; g.houses = 7;
  for (Rock &r : g.rocks) r.on = false;
  for (Bloom &b : g.blooms) b.on = false;
  shieldWave(g);
}
float reachOf(const Bloom &b) {   // opens over a quarter of its time, closes over the last half
  const float p = b.age / BURST_S;
  return REACH * (p < 0.25f ? p * 4 : p < 0.5f ? 1 : (1 - p) * 2);
}
void shieldStep(Shield &g, float dt, const Input &in) {
  g.ma = clampf(g.ma + in.x * MARK * dt + in.knob, 0, W - 1);
  g.mt = clampf(g.mt + in.y * MARK_T * dt, 0, 28);
  if (S.press) for (Bloom &b : g.blooms) if (!b.on) { b = {g.ma, g.mt, 0, true}; say(520, 60); break; }
  g.nextRock -= dt;
  if (g.toCome && g.nextRock <= 0) for (Rock &r : g.rocks) if (!r.on) {
    const float v = clampf(ROCK + 0.5f * (float)(S.level - 1), ROCK, ROCK_MAX), from = unit() * (W - 1), to = houseA(pick(3));
    r = {from, 0, (to - from) * v / 30, v, true};
    g.toCome--; g.nextRock = 9 / v * (0.6f + 0.6f * unit());
    break;
  }
  bool falling = false;
  for (Bloom &b : g.blooms) if (b.on) { b.age += dt; if (b.age >= BURST_S) b.on = false; }
  for (Rock &r : g.rocks) {
    if (!r.on) continue;
    r.a += r.va * dt; r.t += r.vt * dt;
    for (const Bloom &b : g.blooms) if (b.on && r.on) {
      const float da = b.a - r.a, d = b.t - r.t, reach = reachOf(b) + 0.4f;
      if (da * da + d * d <= reach * reach) { r.on = false; S.score++; burst(r.a, r.t, AMBER, 5); say(760, 45); }
    }
    if (r.on && r.t >= 30) {
      r.on = false; burst(r.a, 30, ROSE, 8); say(170, 200);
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
    for (int k = 0; k < 2; k++) { put(n * 3 + k, 31, up ? GREEN : Rgb{30, 12, 0}); if (up) put(n * 3 + k, 30, dim(GREEN, 0.45f)); }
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
  add(a - 1, t, {0, 110, 140}); add(a + 1, t, {0, 110, 140}); add(a, t - 1, {0, 110, 140}); add(a, t + 1, {0, 110, 140});
}

union State {
  Patrol patrol; Breaker breaker; Shield shield;
  State() {}
} G;

// ---------- the end: the score, one digit under another, so it reads with the row upright ----------
void drawScore() {
  static const uint8_t DIGITS[10][5] = {{7, 5, 5, 5, 7}, {2, 6, 2, 2, 7}, {7, 1, 7, 4, 7}, {7, 1, 7, 1, 7}, {5, 5, 7, 1, 1},
                                        {7, 4, 7, 1, 7}, {7, 4, 7, 5, 7}, {7, 1, 1, 1, 1}, {7, 5, 7, 5, 7}, {7, 5, 7, 1, 7}};
  int v = S.score > 9999 ? 9999 : S.score, digits[4], n = 0;
  do { digits[n++] = v % 10; v /= 10; } while (v);
  int t = (H - (n * 6 - 1)) / 2;
  for (int k = n - 1; k >= 0; k--, t += 6)
    for (int r = 0; r < 5; r++) for (int c = 0; c < 3; c++) if (DIGITS[digits[k]][r] >> (2 - c) & 1) put(3 + c, t + r, AMBER);
}

// The picture as it may be shown: when it would get brighter faster than RISE, all of it is dimmed to what it may be.
void show(float dt) {
  uint32_t sum = 0;
  for (int a = 0; a < W; a++) for (int t = 0; t < H; t++) sum += (uint32_t)pic[a][t].r + pic[a][t].g + pic[a][t].b;
  const float mean = (float)sum / (W * H * 3), most = shown + RISE * dt;
  const float k = mean > most && mean > 0 ? most / mean : 1;
  shown = mean * k;
  for (int a = 0; a < W; a++) for (int t = 0; t < H; t++) out[a][t] = k < 1 ? dim(pic[a][t], k) : pic[a][t];
}

}  // namespace

const char *gameName(int g) {
  switch (g) { case STAR_PATROL: return "Star Patrol"; case WALL_BREAKER: return "Wall Breaker"; case SKY_SHIELD: return "Sky Shield"; }
  return "";
}
const char *gameHint(int g) {
  switch (g) { case STAR_PATROL: return "Hold to fire"; case WALL_BREAKER: return "Press: let the ball go"; case SKY_SHIELD: return "Press: a burst"; }
  return "";
}

void start(int which, uint32_t seed) {
  rng = seed ? seed : 1;
  for (int k = 0; k < 8; k++) next32();   // a small seed's first numbers are small too
  for (Spark &s : S.sparks) s.life = 0;
  S.game = (uint8_t)(which >= 0 && which < GAME_COUNT ? which : 0);
  S.lives = 3; S.level = 1; S.score = 0; S.over = false; S.press = false; S.held = true;   // a button still down is not a press
  S.overFor = 0; S.clock = 0; S.hurt = 9; S.sound = {0, 0};
  clear();
  switch (S.game) {
    case STAR_PATROL: patrolStart(G.patrol); break;
    case WALL_BREAKER: breakerStart(G.breaker); break;
    default: shieldStart(G.shield); break;
  }
}

void step(float dt, const Input &given) {
  Input in = given;
  in.x = clampf(in.x, -1, 1); in.y = clampf(in.y, -1, 1);
  dt = dt > 0 ? (dt < MAX_DT ? dt : MAX_DT) : 0;
  S.press = in.down && !S.held;
  S.held = in.down;
  S.clock += dt; S.hurt += dt;
  if (S.over && S.overFor >= OVER_S && S.press) { start(S.game, next32()); }
  clear();
  if (S.over) { S.overFor += dt; drawScore(); }
  else switch (S.game) {
    case STAR_PATROL: patrolStep(G.patrol, dt, in); break;
    case WALL_BREAKER: breakerStep(G.breaker, dt, in); break;
    default: shieldStep(G.shield, dt, in); break;
  }
  sparks(dt);
  show(dt);
}

Rgb at(int a, int t) { return a >= 0 && a < W && t >= 0 && t < H ? out[a][t] : Rgb{0, 0, 0}; }
int game() { return S.game; }
int score() { return S.score; }
int lives() { return S.lives; }
int level() { return S.level; }
bool over() { return S.over; }
Sound takeSound() { const Sound s = S.sound; S.sound = {0, 0}; return s; }
unsigned stateBytes() { return sizeof S + sizeof G + sizeof pic + sizeof out + sizeof shown + sizeof rng; }

}  // namespace tilegames
