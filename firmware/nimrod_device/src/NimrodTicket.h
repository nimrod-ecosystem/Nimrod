// NimrodTicket.h - IS THIS UPDATE ONE NIMROD SIGNED, AND IS IT FOR THIS CONTROLLER? (2026-12-27)
//
// The controller's half of firmware/tools/sign_firmware.py, which says what is signed and why. No Arduino in here, so a
// computer can compile it too: firmware/tools/test_ticket.py signs tickets with the Python half and has this check them.
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <mbedtls/base64.h>
#include <mbedtls/pk.h>
#include <mbedtls/sha256.h>

namespace nimrod {
namespace ticket {

// "0.3.10" against "0.3.9": below zero, zero, above zero. Number by number, as the site's version_key. A missing number
// counts as 0. Only for versions that passed versionOk.
inline int versionCompare(const char *a, const char *b) {
  while (*a || *b) {
    uint32_t x = 0, y = 0;
    while (*a >= '0' && *a <= '9') x = x * 10 + (uint32_t)(*a++ - '0');
    while (*b >= '0' && *b <= '9') y = y * 10 + (uint32_t)(*b++ - '0');
    if (x != y) return x < y ? -1 : 1;
    if (*a) a++;
    if (*b) b++;
  }
  return 0;
}

// Two to four numbers of up to four digits, with dots between: the site's VERSION_RE.
inline bool versionOk(const char *v) {
  int parts = 0, digits = 0;
  for (;; v++) {
    if (*v >= '0' && *v <= '9') { if (++digits > 4) return false; continue; }
    if (!digits) return false;
    parts++;
    digits = 0;
    if (!*v) break;
    if (*v != '.') return false;
  }
  return parts >= 2 && parts <= 4;
}

// The bytes that are signed (sign_firmware.py ticket_text). Their count, or 0 when they do not fit or a field is empty or
// has a line break in it.
inline size_t text(char *out, size_t room, const char *board, const char *target, const char *version, uint32_t bytes,
                   const char *sha256) {
  const char *fields[] = {board, target, version, sha256};
  for (const char *f : fields) if (!f || !*f || strpbrk(f, "\r\n")) return 0;
  const int n = snprintf(out, room, "nimrod.update.v1\n%s\n%s\n%s\n%lu\n%s\n", board, target, version, (unsigned long)bytes, sha256);
  return n > 0 && (size_t)n < room ? (size_t)n : 0;
}

// True when `sigB64` signs that text with any of the `n` public keys (PEM).
inline bool signedBy(const char *const *keys, int n, const char *board, const char *target, const char *version,
                     uint32_t bytes, const char *sha256, const char *sigB64) {
  char t[320];   // the longest the site allows: ids of 40, a version of 19, a SHA-256 of 64
  const size_t len = text(t, sizeof t, board, target, version, bytes, sha256);
  uint8_t sig[96], hash[32];   // a P-256 signature in DER is at most 72 bytes
  size_t sigLen = 0;
  if (!len || mbedtls_base64_decode(sig, sizeof sig, &sigLen, (const uint8_t *)sigB64, strlen(sigB64)) != 0 || !sigLen) return false;
  if (mbedtls_sha256((const uint8_t *)t, len, hash, 0) != 0) return false;
  bool ok = false;
  for (int i = 0; i < n && !ok; i++) {
    mbedtls_pk_context pk;
    mbedtls_pk_init(&pk);
    ok = mbedtls_pk_parse_public_key(&pk, (const uint8_t *)keys[i], strlen(keys[i]) + 1) == 0 &&
         mbedtls_pk_verify(&pk, MBEDTLS_MD_SHA256, hash, sizeof hash, sig, sigLen) == 0;
    mbedtls_pk_free(&pk);
  }
  return ok;
}

}  // namespace ticket
}  // namespace nimrod
