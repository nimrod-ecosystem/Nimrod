// sender.h - THE DIAL'S WORDS, SENT FROM A TASK OF THEIR OWN (2026-12-27). Mike: the joystick cursor followed a couple of
// seconds late. The loop sent each word itself and waited for the site's answer, so while one request was out the stick
// was not read: a change of direction waited for the request already going and then its own, and a quick click that
// began and ended during a request was never seen (units::joyPressed compares one poll with the next). Now the loop only
// hands words over and goes on reading; this task sends them, one at a time, on the connection NimrodDevice keeps open.
//
//   THE ORDER: knob turns, presses, keys, Byte Button presses and the stick's clicks go in the order they happened, and
//   none is ever dropped to make room for a move. A stick move is not queued: only the newest is held, and a newer one
//   replaces it, because the screen glides the cursor at the last speed it heard (cursor_drive.js) and an older speed is
//   only lag. A move the loop held when it handed over a click goes first, so a click lands after the move before it.
//   THE FACE: only the loop draws. What the site answered comes back to the loop (heard), which says it on the face as
//   before: every knob word, and a unit's word only when it did not arrive.
//   THE USB LINE: once a minute at most, and only after words were sent, a summary: how many requests, how many went out
//   on the open connection (no handshake), the average and the longest, and the free memory.
//
// THE NUMBERS (Rule 1, argued; each belongs in a setting once the Dial reads its settings from the site):
//   QUEUE_LEN 32       ordered words waiting to go. A knob turned hard is about 16 clicks a turn, so two whole turns wait
//                      without the loop stopping. Full, the loop waits FULL_WAIT_MS for room rather than drop a word.
//   FULL_WAIT_MS 1000  that wait: the stick is not read during it, which only happens when the site is slower than the
//                      hand for a long while; then the face says the word was not sent.
//   REPORT_MS 60000    the summary's least gap: often enough to watch while trying the stick, quiet on the cable.
//   STACK 12288        the task's stack, as the sign's ask task: a TLS handshake runs on it.

#pragma once
#include <Arduino.h>
#include <NimrodDevice.h>
#include <esp_heap_caps.h>

namespace sender {

const int QUEUE_LEN = 32;
const uint32_t FULL_WAIT_MS = 1000;
const uint32_t REPORT_MS = 60000;
const uint32_t STACK = 12288;

struct Word {
  char device[12];   // "dial", "joystick", "keyboard", "bytebutton"
  char word[16];
  char said[20];     // what the face says it was
  char before[16];   // the stick move held when this was handed over, sent first ("" when none)
  bool always;       // the face says what the site answered even when it arrived (the knob's own words)
  uint32_t waitMs;
};
struct Heard { char said[20]; int http; int screens; char to[24]; };

static QueueHandle_t words = nullptr, heard = nullptr;
static portMUX_TYPE moveMux = portMUX_INITIALIZER_UNLOCKED;
static char heldMove[16] = "";   // the newest stick move not yet sent

inline void copyIn(char *dst, size_t n, const char *src) { strncpy(dst, src ? src : "", n - 1); dst[n - 1] = 0; }

inline bool takeMove(char *out) {
  portENTER_CRITICAL(&moveMux);
  const bool got = heldMove[0] != 0;
  if (got) { strcpy(out, heldMove); heldMove[0] = 0; }
  else out[0] = 0;
  portEXIT_CRITICAL(&moveMux);
  return got;
}

inline void sendOne(const char *device, const char *word, const char *said, bool always, uint32_t waitMs) {
  // No Wi-Fi: not sent, at once (the loop is joining again), rather than a connect that waits the whole waitMs.
  nimrod::Sent s = nimrod::online() ? nimrod::press(device, word, waitMs) : nimrod::Sent{-3, 0, String()};
  if (!always && s.http == 200 && s.screens > 0) return;
  Heard h;
  copyIn(h.said, sizeof h.said, said);
  h.http = s.http;
  h.screens = s.screens;
  copyIn(h.to, sizeof h.to, s.to.c_str());
  xQueueSend(heard, &h, 0);   // full: the face is behind; the word itself went
}

inline void report(uint32_t &at) {
  if (millis() - at < REPORT_MS) return;
  at = millis();
  nimrod::Timing t;
  if (!nimrod::takeTiming(t)) return;
  Serial.printf("send: %u requests, %u on the open connection, %u ms on average, longest %u ms; free heap %u, least ever %u\n",
                t.requests, t.reused, t.totalMs / t.requests, t.longestMs, ESP.getFreeHeap(), ESP.getMinFreeHeap());
}

inline void task(void *) {
  Word w;
  char m[16];
  uint32_t reportedAt = millis();
  for (;;) {
    if (xQueueReceive(words, &w, pdMS_TO_TICKS(10)) == pdTRUE) {
      if (w.before[0]) sendOne("joystick", w.before, "Stick", false, 3000);
      sendOne(w.device, w.word, w.said, w.always, w.waitMs);
    } else if (takeMove(m)) {
      sendOne("joystick", m, "Stick", false, 3000);
    }
    report(reportedAt);
  }
}

// From setup(), once it is paired. Core 0, with the Wi-Fi and the sign's ask task; the sign's drawing has core 1.
inline void begin() {
  if (words) return;
  words = xQueueCreate(QUEUE_LEN, sizeof(Word));
  heard = xQueueCreate(8, sizeof(Heard));
  xTaskCreatePinnedToCore(task, "send", STACK, nullptr, 1, nullptr, 0);
}

// ---- from the loop ----
// The newest stick move, replacing one not yet sent.
inline void setMove(const char *word) {
  portENTER_CRITICAL(&moveMux);
  copyIn(heldMove, sizeof heldMove, word);
  portEXIT_CRITICAL(&moveMux);
}

// An ordered word. False when it could not be handed over (the face has said so).
inline bool post(const char *device, const char *word, const String &said, bool always, uint32_t waitMs) {
  Word w;
  copyIn(w.device, sizeof w.device, device);
  copyIn(w.word, sizeof w.word, word);
  copyIn(w.said, sizeof w.said, said.c_str());
  w.always = always;
  w.waitMs = waitMs;
  takeMove(w.before);
  if (xQueueSend(words, &w, pdMS_TO_TICKS(FULL_WAIT_MS)) == pdTRUE) return true;
  if (w.before[0]) {   // put the move back, unless a newer one came
    portENTER_CRITICAL(&moveMux);
    if (!heldMove[0]) strcpy(heldMove, w.before);
    portEXIT_CRITICAL(&moveMux);
  }
  nimrod::showSent(said, nimrod::Sent{-4, 0, String()});
  return false;
}

// What the site answered, said on the face. Call it from the loop: only the loop draws.
inline void showHeard() {
  Heard h;
  while (heard && xQueueReceive(heard, &h, 0) == pdTRUE)
    nimrod::showSent(String(h.said), nimrod::Sent{h.http, h.screens, String(h.to)});
}

}  // namespace sender
