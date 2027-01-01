// play_view.h - Brick breaker on the Core2, opened from the settings ("Play Brick breaker"; 2027-01-01). Included by
// dual_buttons.ino, whose buttons, wheel, light and settings it uses. The rules are TiltBricks.h.
//
// YES AND NO COME FIRST. The game is only reached through the settings, which take a sequence of the power button to open
// (KnockCode.h), and it gives the device back by itself: a press of the dual button ends it and is said as its word, and so
// is the screen or the wheel held for PLAY_HOLD_MS; the power button ends it; and so does PLAY_IDLE_MS with nobody at it.
// A short tap is the game's while it is open. Tipping counts as somebody only while the ball flies: carried about with the
// ball waiting, it is Yes and No again.
//   PLAY_HOLD_MS 1000    a tap that launches is far shorter; a second is soon enough for somebody who means the word.
//   PLAY_IDLE_MS 20000   long enough to read the score and tap again; short enough that a game put down is soon over.
//   PLAY_MOVED 0.06      a change in the tip that counts as somebody holding it, as part of 1 g: a few degrees, over the
//                        sensor's own noise.
//   WHEEL_PX 14          pixels a click of the wheel moves the paddle: about 17 clicks from end to end.
// Each frame redraws only the patch round the ball and the paddle's strip, each put together out of sight first, so nothing
// flickers and the whole screen is never sent.
#pragma once
#include "TiltBricks.h"

const uint32_t PLAY_IDLE_MS = 20000, PLAY_HOLD_MS = 1000;
const float PLAY_MOVED = 0.06f, WHEEL_PX = 14;
const int PATCH = 16;   // the ball is 13 across
const char *WAY_NAME[] = { "downhill", "like a bubble" };
const char *BALL_NAME[] = { "Slow", "Medium", "Fast" };
int playWay = tiltbricks::DOWNHILL, playSpeed = 0;

bool canPlay() { return M5.getBoard() == m5::board_t::board_M5StackCore2 && M5.Imu.isEnabled(); }

// How far the right side is down, as part of 1 g. M5Unified gives every board the same axes (x to the right), and lying
// still the sensor reads what holds it UP: with the right side down that is toward the left, so the sign is turned.
float tipRight() {
  static float last = 0;
  float x, y, z;
  if (M5.Imu.getAccel(&x, &y, &z)) last = constrain(-x, -1.0f, 1.0f);
  return last;
}

void playScene(lgfx::LovyanGFX &d, const tiltbricks::Game &g, int ox, int oy) {
  using namespace tiltbricks;
  static const uint16_t ROW_COL[ROWS] = { 0xFB2C, 0xFD20, 0x4E6C, 0x5D1F };
  d.fillScreen(TFT_BLACK);
  for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++)
    if (g.brick[r][c]) d.fillRoundRect(c * BRICK_W + 1 - ox, TOP + r * BRICK_H + 1 - oy, BRICK_W - 2, BRICK_H - 2, 3, ROW_COL[r]);
  d.fillRoundRect((int)(g.px - PADDLE_W / 2) - ox, PADDLE_Y - oy, PADDLE_W, PADDLE_H, 4, TFT_WHITE);
  d.fillCircle((int)g.bx - ox, (int)g.by - oy, R, TFT_YELLOW);
}

void playTop(const tiltbricks::Game &g) {
  auto &d = M5.Display;
  d.fillRect(0, 0, d.width(), 18, TFT_BLACK);
  d.setFont(&fonts::FreeSans9pt7b);
  d.setTextColor(TFT_WHITE, TFT_BLACK);
  d.setTextDatum(top_left);
  d.drawString(String(g.score), 4, 1);
  d.setTextDatum(top_right);
  d.drawString(String("Balls: ") + g.lives, d.width() - 4, 1);
  d.setTextColor(0xAD55, TFT_BLACK);
  d.setTextDatum(top_center);
  d.drawString("Hold: Yes and No", d.width() / 2, 1);
  d.setTextDatum(middle_center);
}

// Ends when somebody is done with it or has put it down; the caller shows the ready screen.
void playBricks() {
  using namespace tiltbricks;
  M5Canvas patch(&M5.Display), strip(&M5.Display);
  patch.setColorDepth(16);
  strip.setColorDepth(16);
  const int stripY = PADDLE_Y - 1, stripH = PADDLE_H + 2;
  if (!patch.createSprite(PATCH, PATCH) || !strip.createSprite(tiltbricks::W, stripH)) { nimrod::face("Brick breaker", "Not enough", "memory"); delay(1500); return; }
  bright();
  powerClicked = false;
  waitLetGo();
  int16_t wheelAt = 0;
  if (hasScroll) wheelCount(wheelAt);
  Game g;
  bool begun = false, touchWas = false, pressWas = false;
  float tipAt = tipRight();
  uint32_t usedAt = millis(), at = millis(), heldFrom = 0;
  int ox = 0, oy = 0, scoreWas = -1, livesWas = -1;
  nimrod::face("Brick breaker", "Hold it how you like,", "then tap to start", "Hold: back to Yes and No");
  while (millis() - usedAt < PLAY_IDLE_MS) {
    update();
    if (powerClicked) break;
    // The dual button: back to Yes and No. Still down when the loop looks, so it is said there.
    if (down(pinRed, idleRed) || down(pinBlue, idleBlue)) break;
    const bool touch = M5.Touch.getCount() > 0;
    float turned = 0;
    bool press = false;
    if (hasScroll) {
      int16_t v;
      if (wheelCount(v)) { turned = (int16_t)(v - wheelAt) * (wheelFlip ? -WHEEL_PX : WHEEL_PX); wheelAt = v; }
      const int b = unitByte(SCROLL_ADDR, SCROLL_REG_BTN);
      press = b >= 0 && b != wheelBtnRest;
    }
    const bool tap = (touch && !touchWas) || (press && !pressWas);
    touchWas = touch; pressWas = press;
    // Held: back to Yes and No. Still held when the loop looks, so it is said there, as the dual button's is.
    if (!touch && !press) heldFrom = 0;
    else if (!heldFrom) heldFrom = millis() | 1;
    else if (millis() - heldFrom >= PLAY_HOLD_MS) break;
    const float tip = tipRight();
    if (fabsf(tip - tipAt) > PLAY_MOVED) { tipAt = tip; if (begun && g.state == FLYING) usedAt = millis(); }
    if (tap || turned != 0) usedAt = millis();
    const uint32_t now = millis();
    const float dt = (now - at) / 1000.0f;
    at = now;
    if (!begun || g.state == WON || g.state == LOST) {
      if (!tap) { delay(10); continue; }
      begin(g, tip, playSpeed, (Way)playWay);
      begun = true;
      scoreWas = livesWas = -1;
      ox = (int)g.bx - PATCH / 2; oy = (int)g.by - PATCH / 2;
      M5.Display.startWrite();
      playScene(M5.Display, g, 0, 0);
      M5.Display.endWrite();
      continue;
    }
    if (tap) launch(g);
    step(g, dt, tip, turned);
    M5.Display.startWrite();
    // Where the ball was, then where it is: two patches cover any move, a new ball's jump to the paddle included.
    playScene(patch, g, ox, oy);
    patch.pushSprite(ox, oy);
    ox = (int)g.bx - PATCH / 2; oy = (int)g.by - PATCH / 2;
    playScene(patch, g, ox, oy);
    patch.pushSprite(ox, oy);
    playScene(strip, g, 0, stripY);
    strip.pushSprite(0, stripY);
    if (g.score != scoreWas || g.lives != livesWas) { scoreWas = g.score; livesWas = g.lives; playTop(g); }
    M5.Display.endWrite();
    if (g.state == WON || g.state == LOST)
      nimrod::face(g.state == WON ? "Every brick!" : "Good game", String("Score ") + g.score, "Tap: play again", "Hold: back to Yes and No");
    delay(2);
  }
  powerClicked = false;
  // The wheel turned in the game is not a word after it.
  if (hasScroll) { wheelCount(wheelLast); wheelDir = D_NONE; }
}
