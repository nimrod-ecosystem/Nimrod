// SignAnswer.h - WHAT THE SITE SAYS A PERSON'S SIGN SHOWS (2026-12-30). A person has one saved message, shown by the signs on
// their screens' stage and by the light tiles: web/client/sign_words.js, web/server/sign_status.py. This reads the site's answer
//   {"status":"dnd","words":"Welcome home","colors":"still"}     words is null when nobody has chosen any; a site from before this
//                                                                 sends the status alone
// and writes what the Dial sends back. No Arduino in here: nimrod_tilegames/test tries it.
//
// The colors, by their saved names (sign_words.js SIGN_COLORS), with how far they go round the 256 of the color wheel in a second:
// with the letters as before, still in their places, or slowly the other way.
#pragma once
#include <string.h>

namespace nsign {

const int WORDS_MAX = 120;                       // sign_words.js SIGN_SAYS_MAX, argued there
static const char *const COLOR_IDS[] = {"", "still", "against"};
static const char *const COLOR_NAMES[] = {"Move with words", "Stay in place", "Drift other way"};
static const float COLOR_HUES[] = {40, 0, -12};
const int COLOR_COUNT = 3;

struct SignAnswer {
  bool dnd = false;
  bool hasWords = false;                         // somebody has chosen them ("" is chosen too: the sign's own word)
  char words[WORDS_MAX + 1] = "";
  int colors = -1;                               // -1: not said
};

// The start of a field's value, or null. Names are looked for as names only: a message may have any words in it, "dnd" too.
inline const char *signField(const char *json, const char *name) {
  bool in = false, value = false;
  const size_t n = strlen(name);
  for (const char *p = json; *p; p++) {
    if (in) { if (*p == '\\' && p[1]) p++; else if (*p == '"') in = false; continue; }
    if (*p == ':') value = true;
    else if (*p == ',' || *p == '{') value = false;
    else if (*p == '"') {
      if (!value && !strncmp(p + 1, name, n) && p[n + 1] == '"') {
        for (p += n + 2; *p == ' ' || *p == ':'; p++) {}
        return p;
      }
      in = true;
    }
  }
  return nullptr;
}
// A text value into `out`; false when it is not text. The site sends a sign ASCII only, so \u is a space.
inline bool signText(const char *v, char *out, size_t room) {
  if (!v || *v != '"') return false;
  size_t n = 0;
  for (v++; *v && *v != '"'; v++) {
    char c = *v;
    if (c == '\\') {
      if (!*++v) break;
      c = *v;
      if (c == 'u') { for (int k = 0; k < 4 && v[1]; k++) v++; c = ' '; }
      else if (c == 'n' || c == 't' || c == 'r' || c == 'b' || c == 'f') c = ' ';
    }
    if (n + 1 < room) out[n++] = c;
  }
  out[n] = 0;
  return true;
}
inline SignAnswer readSignAnswer(const char *json) {
  SignAnswer a;
  char b[12];
  a.dnd = signText(signField(json, "status"), b, sizeof b) && !strcmp(b, "dnd");
  a.hasWords = signText(signField(json, "words"), a.words, sizeof a.words);
  if (signText(signField(json, "colors"), b, sizeof b))
    for (int k = 0; k < COLOR_COUNT; k++) if (!strcmp(b, COLOR_IDS[k])) a.colors = k;
  return a;
}
// What to send: the words, the colors, or both (null, and -1, leave one out). `out` needs room for every letter escaped.
inline void writeSignSays(char *out, size_t room, const char *words, int colors) {
  size_t n = 0;
  auto put = [&](const char *s) { while (*s && n + 1 < room) out[n++] = *s++; };
  put("{");
  if (words) {
    put("\"words\":\"");
    for (; *words; words++) {
      const char c[3] = {(*words == '"' || *words == '\\') ? '\\' : *words, (*words == '"' || *words == '\\') ? *words : '\0', 0};
      put(c);
    }
    put("\"");
  }
  if (colors >= 0) { if (words) put(","); put("\"colors\":\""); put(COLOR_IDS[colors % COLOR_COUNT]); put("\""); }
  put("}");
  out[n] = 0;
}

}  // namespace nsign
