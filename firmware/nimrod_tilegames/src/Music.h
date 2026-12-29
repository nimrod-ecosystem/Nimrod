// Music.h - A TUNE BEHIND A GAME, ONE NOTE AT A TIME (2026-12-29): the site's own songs (Tunes.h) for a host with one buzzer.
// It keeps time and says which note starts now; the host makes the sound. It makes none itself, and it knows no board, so
// test/test_tilegames.cpp plays every song through.
//
// THE GAME'S SOUNDS COME FIRST: the host tells it of one (hush), and no note starts until that is over. The tune goes on
// underneath, so it comes back where it would have been.
//
// THE NUMBERS (Rule 1, argued):
//   GAP_MS 2000    between two songs: long enough to hear that one has ended.
//   LATE_MS 500    asked later than this after a note was due (the host was busy), the tune waits for the host and does not
//                  hurry through what was missed.
//   SOUNDED 0.9    of a note's time it sounds, as on the site, so the same note twice is heard as two.
#pragma once
#include "NimrodTileGames.h"
#include "Tunes.h"

namespace tilegames {

const uint32_t GAP_MS = 2000, LATE_MS = 500;
const float SOUNDED = 0.9f;

struct Music {
  int song = 0, part = 0, at = 0;
  uint32_t next = 0, hushFrom = 0, hushMs = 0;
  void start(int which, uint32_t now) { song = (which % SONG_COUNT + SONG_COUNT) % SONG_COUNT; part = at = 0; next = now; hushMs = 0; }
  void hush(uint32_t now, uint32_t ms) { hushFrom = now; hushMs = ms; }
  // The note that starts now, or hz 0. Ask often: a note is as late as the asking.
  Sound look(uint32_t now) {
    Sound out = {0, 0};
    if ((int32_t)(now - next) < 0) return out;
    if (now - next > LATE_MS) next = now;
    const Song &s = SONGS[song];
    const uint32_t stepMs = 30000u / s.bpm;
    const char *bars = s.parts[s.order[part] - '0'];
    const char c = bars[at++];
    if (c >= 'A' && c <= 'Z') {
      int steps = 1;
      while (bars[at] == '-') { at++; steps++; }
      if (now - hushFrom >= hushMs) out = {LETTER_HZ[c - 'A'], (uint16_t)((float)(stepMs * (uint32_t)steps) * SOUNDED)};
      next += stepMs * (uint32_t)steps;
    } else next += stepMs;
    if (!bars[at]) {
      at = 0; part++;
      if (!s.order[part]) { part = 0; song = (song + 1) % SONG_COUNT; next += GAP_MS; }
    }
    return out;
  }
};

}  // namespace tilegames
