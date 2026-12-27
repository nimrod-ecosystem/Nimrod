// NimrodUpdateKeys.h - WHOSE UPDATES A CONTROLLER ACCEPTS (2026-12-27).
//
// PUBLIC keys: they can check a signature, not make one, so they are meant to be read by anybody. The private halves are
// not in this repository and not on the site. Two, made separately: the one releases are signed with, and a spare kept
// somewhere else, so a lost key does not mean a USB cable for every controller, and a stolen one can be dropped by a
// release the spare signs.
//
// ANOTHER BUILDER (this is open source): put your own public key here and sign with yours (firmware/tools/sign_firmware.py).
#pragma once

namespace nimrod {
static const char *const UPDATE_KEYS[] = {
    // the release key
    "-----BEGIN PUBLIC KEY-----\n"
    "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE9JJrJIziNNspJzimgy+l4I4+109g\n"
    "kYSJrAWKisbHL1Y2wQSfAIN4GQTLc+I3BfS8ef5w/W6zQRofDq1ChRwZmQ==\n"
    "-----END PUBLIC KEY-----\n",
    // the spare
    "-----BEGIN PUBLIC KEY-----\n"
    "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE2p23jm5hBsiREJH2Y1jSdqSgYEXN\n"
    "EKe0SfWdAbicP2+kEW4Tt+ERABx13wfCOWp0zescGu47G0M9A/XkYK3e3A==\n"
    "-----END PUBLIC KEY-----\n",
};
static const int UPDATE_KEY_COUNT = sizeof(UPDATE_KEYS) / sizeof(UPDATE_KEYS[0]);
}  // namespace nimrod
