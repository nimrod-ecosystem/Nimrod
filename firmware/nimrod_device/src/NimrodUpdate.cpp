// NimrodUpdate.cpp - A NEW PROGRAM OVER WI-FI (2026-12-27).
//
// Mike: "make whatever changes you want from your desktop and not simply go get every device and plug it into the desktop."
//
// The controller asks the site every CHECK_MS what to run (POST /api/device/firmware, web/server/device_updates.py). The
// answer is nothing unless a signed-in person pressed Update for this one. Then:
//   1. THE TICKET: signed by one of UPDATE_KEYS, for this board, not older than what runs, and small enough for the slot.
//   2. THE PROGRAM is written to the second slot while the running one stays as it is. A cut-off download changes nothing.
//   3. Its SHA-256 must be the ticket's before the controller is told to start from it.
//   4. IT IS ON TRIAL until the site has answered it. Restarted before that, for any reason, the bootloader goes back to
//      the old program; so does TRIAL_MS with no answer.
//   5. Kept, it is still watched: CRASHES_MAX crashes in a row, none of them STEADY_MS apart, go back too.
//
// WHERE IT RUNS. Asking is a short task of its own on core 0, made for each question and gone after it: a TLS handshake
// takes about a second, and a Yes pressed during it would be lost if the loop were waiting. INSTALLING is in the loop, on
// purpose: writing flash stops both cores for moments at a time, so half-working buttons would be worse than a screen that
// says what is happening.
//
// ONLY IN A RELEASE. The build has to say what it is (NIMROD_BOARD, NIMROD_TARGET, NIMROD_VERSION:
// firmware/tools/release_firmware.py). A program compiled by hand carries none of this and behaves as before.
//
// NOT TRIED ON A DEVICE YET (2026-12-27).
//
// PROGRAMS THAT FAIL ON PURPOSE (NIMROD_TRY, firmware/tools/desk_try.py): 1 works, 2 crashes as it starts, 3 hangs as it
// starts, 4 is kept and then crashes every TRY_CRASH_MS. For one device at the desk, with shorter waits.
//
// THE NUMBERS (Rule 1, argued):
//   CHECK_MS 5 min       how long somebody may wait after pressing Update. Shorter costs a handshake each time, from every
//                        controller, all day, for something pressed a few times a year.
//   CHECK_MAX_MS 1 hour  the longest wait once the site stops answering; it doubles up to this.
//   FIRST_MS 15 s        after starting: the first press comes before the first question.
//   TRIAL_AGAIN_MS 30 s  a program on trial asks this often, so a site that is restarting does not fail it.
//   TRIAL_MS 10 min      long enough for a router to restart, short enough that nobody goes looking for the cable.
//   QUIET_MS 30 s        nothing pressed for this long before an install starts, so it does not cut into a conversation. Nor
//                        does it ask so soon after a press (2027-01-01): asking takes a 12 KB stack and a handshake of its
//                        own, and the press's connection is still open then. A program on trial asks anyway.
//   STALL_MS 15 s        a download that sends nothing for this long is over.
//   CRASHES_MAX 5, STEADY_MS 5 min   one crash happens to good programs; five without five good minutes does not.
#include "NimrodDevice.h"
#include "NimrodInside.h"

#if defined(NIMROD_BOARD) && defined(NIMROD_TARGET) && defined(NIMROD_VERSION)
#include <HTTPClient.h>
#include <Preferences.h>
#include <Update.h>
#include <atomic>
#include <esp_ota_ops.h>
#include <esp_system.h>
#include <esp_timer.h>
#include <mbedtls/sha256.h>
#include "NimrodTicket.h"
#include "NimrodUpdateKeys.h"

namespace nimrod {

static const char *const BOARD = NIMROD_AS_TEXT(NIMROD_BOARD);
static const char *const TARGET = NIMROD_AS_TEXT(NIMROD_TARGET);
static const char *const VERSION = NIMROD_AS_TEXT(NIMROD_VERSION);
#ifdef NIMROD_TRY   // (somebody is watching: the same steps, sooner)
static const uint32_t CHECK_MS = 20000;
static const uint32_t TRIAL_MS = 2UL * 60UL * 1000UL;
static const uint32_t QUIET_MS = 5000;
static const uint32_t TRY_CRASH_MS = 20000;
#else
static const uint32_t CHECK_MS = 5UL * 60UL * 1000UL;
static const uint32_t TRIAL_MS = 10UL * 60UL * 1000UL;
static const uint32_t QUIET_MS = 30000;
#endif
static const uint32_t CHECK_MAX_MS = 60UL * 60UL * 1000UL;
static const uint32_t FIRST_MS = 15000;
static const uint32_t TRIAL_AGAIN_MS = 30000;
static const uint32_t STALL_MS = 15000;
static const uint32_t CRASHES_MAX = 5;
static const uint32_t STEADY_MS = 5UL * 60UL * 1000UL;

struct Offer { String target, version, sha256, url; uint32_t bytes = 0; };
// The task fills these and then sets `phase`; the loop reads them only after that, and starts the next task only then.
enum Phase { REST, ASKING, ANSWERED };
static std::atomic<int> phase{REST};
static int answer = 0;           // the site's status code
static String told;              // the failure the task was asked to report
static Offer offered;            // empty target: nothing to install
static String refused;           // a ticket this controller will not take: its version

static Preferences kept;         // namespace "nimrodupd": "tried", the last program installed, as "target version"
static String failed;            // a version that did not work, until the site has heard it
static volatile bool onTrial = false;
static uint32_t startedAt = 0, askAt = 0, askWait = CHECK_MS, installAt = 0, installWait = CHECK_MS;
static bool steady = false;

// Crashes in a row, in memory that a crash leaves alone and a power cut clears.
static const uint32_t CRASH_MARK = 0x4E494D52;
static RTC_NOINIT_ATTR uint32_t crashMark, crashes;

static uint32_t slotSize() {
  const esp_partition_t *next = esp_ota_get_next_update_partition(nullptr);
  return next && next != esp_ota_get_running_partition() ? next->size : 0;   // one slot: the "next" is the one in use
}

static void goBack(void *) { if (onTrial) esp_ota_mark_app_invalid_rollback_and_reboot(); }

namespace inside {
void updateBegin() {
  startedAt = millis();
  askAt = startedAt + FIRST_MS;
  kept.begin("nimrodupd", false);
  const String tried = kept.getString("tried", ""), me = String(TARGET) + " " + VERSION;
  // The bootloader's own word that a program was turned down. Without it (a cable install since), "tried" is only old.
  if (tried.length() && tried != me && esp_ota_get_last_invalid_partition()) failed = tried.substring(tried.indexOf(' ') + 1);
  else if (tried.length() && tried != me) kept.remove("tried");
  esp_ota_img_states_t st;
  onTrial = esp_ota_get_state_partition(esp_ota_get_running_partition(), &st) == ESP_OK && st == ESP_OTA_IMG_PENDING_VERIFY;
  if (onTrial) {   // a timer, not the loop: a new program that hangs has to go back too
    static esp_timer_handle_t timer;
    esp_timer_create_args_t a = {};
    a.callback = goBack;
    a.name = "trial";
    if (esp_timer_create(&a, &timer) == ESP_OK) esp_timer_start_once(timer, (uint64_t)TRIAL_MS * 1000);
  }
  Serial.printf("update: %s %s%s, slot %lu, crashes in a row %lu%s%s\n", TARGET, VERSION, onTrial ? " (on trial)" : "",
                (unsigned long)slotSize(), (unsigned long)crashes, failed.length() ? ", did not work: " : "", failed.c_str());
#if defined(NIMROD_TRY) && NIMROD_TRY == 2
  face("Test program", "Crashing on purpose"); delay(3000); abort();
#elif defined(NIMROD_TRY) && NIMROD_TRY == 3
  face("Test program", "Stuck on purpose", "Goes back by itself", "in 2 minutes"); while (true) delay(1000);
#endif
}
}  // namespace inside

static void askTask(void *) {
  {   // the Strings are gone before vTaskDelete, which never returns
    String ans;
    const String json = String("{\"board\":\"") + BOARD + "\",\"target\":\"" + TARGET + "\",\"version\":\"" + VERSION +
                        "\",\"slot\":" + slotSize() + ",\"failed\":\"" + told + "\"}";
    answer = inside::askAside("POST", "/api/device/firmware", json, ans, 8000);
    const String sig = answer == 200 ? inside::jsonText(ans, "sig") : String("");
    if (sig.length()) {
      Offer o;
      const String board = inside::jsonText(ans, "board");
      o.target = inside::jsonText(ans, "target"); o.version = inside::jsonText(ans, "version");
      o.sha256 = inside::jsonText(ans, "sha256"); o.url = inside::jsonText(ans, "url");
      const int at = ans.indexOf("\"bytes\"");
      o.bytes = at < 0 ? 0 : strtoul(ans.c_str() + ans.indexOf(':', at) + 1, nullptr, 10);
      const bool versionOk = ticket::versionOk(o.version.c_str());
      const bool same = o.target == TARGET && o.version == VERSION;
      if (versionOk && !same && board == BOARD && ticket::versionCompare(o.version.c_str(), VERSION) >= 0 &&
          o.bytes > 0 && o.bytes <= slotSize() && o.sha256.length() == 64 && o.url.startsWith("/firmware/") &&
          ticket::signedBy(UPDATE_KEYS, UPDATE_KEY_COUNT, BOARD, o.target.c_str(), o.version.c_str(), o.bytes,
                           o.sha256.c_str(), sig.c_str())) offered = o;
      else if (versionOk && !same) refused = o.version;
    }
  }
  phase = ANSWERED;
  vTaskDelete(nullptr);
}

static void heard() {
  if (answer == 200) {
    askWait = CHECK_MS;
    if (onTrial && esp_ota_mark_app_valid_cancel_rollback() == ESP_OK) onTrial = false;
    if (told.length() && told == failed) { failed = ""; kept.remove("tried"); }
    if (refused.length()) {
      Serial.printf("update: %s was not taken (its signature, board, size or age)\n", refused.c_str());
      failed = refused;
    }
  } else askWait = min(askWait * 2, CHECK_MAX_MS);
  // A failure to tell is told at the next FIRST_MS, not after a whole wait: the page still says it is about to install.
  askAt = millis() + (onTrial ? TRIAL_AGAIN_MS : answer == 200 && failed.length() ? FIRST_MS : askWait);
}

enum Result { DONE, CUT_OFF, BAD };

static Result download(const Offer &o) {
  inside::MainHold hold;   // first, so it is let go after http has closed the connection
  HTTPClient http;
  http.setTimeout(STALL_MS);
  http.setConnectTimeout(STALL_MS);
  if (!http.begin(inside::mainClient(), inside::site() + o.url)) return CUT_OFF;
  if (http.GET() != 200 || http.getSize() != (int)o.bytes) { http.end(); return CUT_OFF; }
  if (!Update.begin(o.bytes, U_FLASH)) { http.end(); return BAD; }
  const size_t ROOM = 2048;
  uint8_t *buf = (uint8_t *)malloc(ROOM);
  if (!buf) { Update.abort(); http.end(); return CUT_OFF; }
  mbedtls_sha256_context sha;
  mbedtls_sha256_init(&sha);
  mbedtls_sha256_starts(&sha, 0);
  NetworkClient *in = http.getStreamPtr();
  uint32_t got = 0, movedAt = millis();
  int said = 0;
  Result r = DONE;
  while (got < o.bytes) {
    const int ready = in->available();
    if (ready <= 0) {
      if (!in->connected() || millis() - movedAt > STALL_MS) { r = CUT_OFF; break; }
      delay(5);
      continue;
    }
    const int n = in->read(buf, min(min((size_t)ready, ROOM), (size_t)(o.bytes - got)));
    if (n <= 0) { delay(5); if (millis() - movedAt > STALL_MS) { r = CUT_OFF; break; } continue; }
    mbedtls_sha256_update(&sha, buf, n);
    if (Update.write(buf, n) != (size_t)n) { r = BAD; break; }
    got += n;
    movedAt = millis();
    const int tenth = (int)((uint64_t)got * 10 / o.bytes);
    if (tenth != said) { said = tenth; face("Updating", "Leave it on, please", String(said * 10) + "%"); }
    delay(1);
  }
  uint8_t hash[32];
  mbedtls_sha256_finish(&sha, hash);
  mbedtls_sha256_free(&sha);
  free(buf);
  http.end();
  if (r == DONE) {
    char hex[65];
    for (int i = 0; i < 32; i++) snprintf(hex + i * 2, 3, "%02x", hash[i]);
    if (!o.sha256.equalsIgnoreCase(hex)) r = BAD;
  }
  if (r != DONE) { Update.abort(); return r; }
  kept.putString("tried", o.target + " " + o.version);   // before the switch, so a power cut between the two is still told
  if (!Update.end()) { kept.remove("tried"); return BAD; }
  return DONE;
}

bool serveUpdate(void (*installing)(bool)) {
  const uint32_t now = millis();
  if (!steady && now - startedAt >= STEADY_MS) { steady = true; crashes = 0; }
  if (phase == ANSWERED) { heard(); phase = REST; }
#if defined(NIMROD_TRY) && NIMROD_TRY == 4
  if (!onTrial && now - startedAt >= TRY_CRASH_MS) { face("Test program", "Crashing on purpose"); delay(1000); abort(); }
#endif
  if (phase != REST || !hasKey() || !online()) return false;
  if (offered.target.length() && !onTrial && (int32_t)(now - installAt) >= 0) {
    if (inside::lastPressAt() && now - inside::lastPressAt() < QUIET_MS) return false;
    const Offer o = offered;
    offered = Offer();
    if (installing) installing(true);
    face("Updating", "Leave it on, please", "0%");
    const Result r = download(o);
    Serial.printf("update: %s %s: %s; least free heap ever %lu\n", o.target.c_str(), o.version.c_str(),
                  r == DONE ? "installed" : r == BAD ? "not right" : "cut off", (unsigned long)ESP.getMinFreeHeap());
    if (r == DONE) {
      face("Updated", "Starting again");
      delay(1000);
      ESP.restart();
    }
    if (r == BAD) { failed = o.version; askAt = millis(); }
    else { installAt = millis() + installWait; installWait = min(installWait * 2, CHECK_MAX_MS); }   // asks again, then tries again
    face("Not updated", r == BAD ? "That one did not fit" : "The download stopped", "It works as before");
    delay(3000);
    if (installing) installing(false);
    return true;
  }
  if ((int32_t)(now - askAt) >= 0 && (onTrial || !inside::lastPressAt() || now - inside::lastPressAt() >= QUIET_MS)) {
    told = failed; refused = ""; answer = 0; offered = Offer();
    phase = ASKING;
    // 12 KB, as the Dial's sign gives its own asking: a TLS handshake wants a deep stack. Core 0, beside the Wi-Fi.
    if (xTaskCreatePinnedToCore(askTask, "update", 12288, nullptr, 1, nullptr, 0) != pdPASS) { phase = REST; askAt = now + askWait; }
  }
  return false;
}

}  // namespace nimrod

// The board package asks this before setup(). "true" keeps a new program on trial; its own answer (false) approves
// anything that gets this far. It is also the earliest place to count crashes, before a sketch can crash again.
extern "C" bool verifyRollbackLater() {
  const esp_reset_reason_t why = esp_reset_reason();
  const bool crash = why == ESP_RST_PANIC || why == ESP_RST_INT_WDT || why == ESP_RST_TASK_WDT || why == ESP_RST_WDT;
  if (nimrod::crashMark != nimrod::CRASH_MARK || !crash) { nimrod::crashMark = nimrod::CRASH_MARK; nimrod::crashes = 0; }
  if (crash && ++nimrod::crashes >= nimrod::CRASHES_MAX) {
    const uint32_t count = nimrod::crashes;
    nimrod::crashes = 0;   // for the program it goes back to
    esp_ota_mark_app_invalid_rollback_and_reboot();
    // Still here: there is nothing good to go back to, as after an install over the cable. The count goes on, so the
    // start's line says how bad it is (2026-12-31: 0.3.15's said 0 after every fifth crash).
    nimrod::crashes = count;
  }
  return true;
}

#else   // compiled by hand: no updates

namespace nimrod {
namespace inside { void updateBegin() {} }
bool serveUpdate(void (*)(bool)) { return false; }
}  // namespace nimrod

#endif
