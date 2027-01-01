"""The controller's own check of an update ticket (NimrodTicket.h), against tickets signed by sign_firmware.py (2026-12-27).

    python firmware/tools/test_ticket.py        needs g++ and mbedTLS's headers (Ubuntu: apt install libmbedtls-dev)

The C++ is the file the controllers compile, not a copy. The keys are made here and dropped, except the two public ones in
NimrodUpdateKeys.h, which have to be keys the controller can read.
"""
import os, subprocess, sys, tempfile

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(os.path.dirname(HERE), 'nimrod_device', 'src')
sys.path.insert(0, HERE)
import sign_firmware as sf  # noqa: E402

MAIN = r'''
#include <stdlib.h>
#include "NimrodTicket.h"
#include "NimrodUpdateKeys.h"
#include "test_keys.h"
using namespace nimrod;
int main(int c, char **v) {
  if (!strcmp(v[1], "text")) { char t[320]; size_t n = ticket::text(t, sizeof t, v[2], v[3], v[4], strtoul(v[5], 0, 10), v[6]); fwrite(t, 1, n, stdout); return 0; }
  if (!strcmp(v[1], "cmp")) { printf("%d", ticket::versionCompare(v[2], v[3])); return 0; }
  if (!strcmp(v[1], "ok")) { printf("%d", ticket::versionOk(v[2])); return 0; }
  if (!strcmp(v[1], "read")) {
    int good = 0;
    for (int i = 0; i < UPDATE_KEY_COUNT; i++) {
      mbedtls_pk_context pk; mbedtls_pk_init(&pk);
      good += mbedtls_pk_parse_public_key(&pk, (const unsigned char *)UPDATE_KEYS[i], strlen(UPDATE_KEYS[i]) + 1) == 0;
      mbedtls_pk_free(&pk);
    }
    printf("%d of %d", good, UPDATE_KEY_COUNT); return 0;
  }
  const char *const *keys = !strcmp(v[1], "real") ? UPDATE_KEYS : TEST_KEYS;
  printf("%d", ticket::signedBy(keys, 2, v[2], v[3], v[4], strtoul(v[5], 0, 10), v[6], v[7]));
}
'''
passed = failed = 0


def check(name, ok):
    global passed, failed
    if ok:
        passed += 1
    else:
        failed += 1
    print(('ok   ' if ok else 'FAIL ') + name)


def pem(key):
    return key.public_key().public_bytes(serialization.Encoding.PEM,
                                         serialization.PublicFormat.SubjectPublicKeyInfo).decode('ascii')


main_key, spare, stranger = (ec.generate_private_key(ec.SECP256R1()) for _ in range(3))
with tempfile.TemporaryDirectory() as d:
    with open(os.path.join(d, 'test_keys.h'), 'w') as f:
        f.write('static const char *const TEST_KEYS[] = {%s};\n' % ', '.join(
            '"' + pem(k).replace('\n', '\\n') + '"' for k in (main_key, spare)))
    with open(os.path.join(d, 'main.cpp'), 'w') as f:
        f.write(MAIN)
    exe = os.path.join(d, 'ticket')
    subprocess.run(['g++', '-std=c++17', '-Wall', '-I', SRC, '-I', d, os.path.join(d, 'main.cpp'), '-o', exe,
                    '-lmbedtls', '-lmbedx509', '-lmbedcrypto'], check=True)

    def run(*a):
        return subprocess.run([exe, *map(str, a)], capture_output=True, check=True).stdout

    TARGET = {'id': 'dial_wifi', 'board': 'dial', 'parts': [{'path': 'dial_wifi/app.bin', 'bytes': 1500000, 'sha256': 'ab' * 32}]}
    u = sf.sign_target(main_key, TARGET, '0.4.0')

    def accepts(up, who='test'):
        return run(who, up['board'], up['target'], up['version'], up['bytes'], up['sha256'], up['sig']) == b'1'

    check('both halves build the same text',
          run('text', 'dial', 'dial_wifi', '0.4.0', 1500000, 'ab' * 32) == sf.ticket_text('dial', 'dial_wifi', '0.4.0', 1500000, 'ab' * 32))
    check('a line break in a field: no text', run('text', 'dial', 'dial\nwifi', '0.4.0', 1, 'ab') == b'')
    check('the release key is accepted', accepts(u))
    check('the spare is accepted', accepts(sf.sign_target(spare, TARGET, '0.4.0')))
    check('*** a stranger\'s key is refused ***', not accepts(sf.sign_target(stranger, TARGET, '0.4.0')))
    check('*** a test key is refused by the real keys ***', not accepts(u, 'real'))
    for field, other in (('board', 'atoms3r'), ('target', 'dial_buttons'), ('version', '0.4.1'), ('bytes', 1500001), ('sha256', 'ac' * 32)):
        check(f'*** another {field} on the same signature is refused ***', not accepts({**u, field: other}))
    for name, sig in (('empty', ''), ('not base64', '!!!!'), ('cut short', u['sig'][:40]), ('far too long', 'A' * 400)):
        check(f'a signature that is {name} is refused', not accepts({**u, 'sig': sig}))
    check('the two keys in the firmware can be read', run('read') == b'2 of 2')
    cmp = lambda a, b: int(run('cmp', a, b))  # noqa: E731
    check('0.3.10 is newer than 0.3.9', cmp('0.3.10', '0.3.9') > 0 and cmp('0.3.9', '0.3.10') < 0)
    check('the same, and a missing number is 0', cmp('0.4.0', '0.4.0') == 0 and cmp('0.4', '0.4.0') == 0 and cmp('1.0', '0.9.9') > 0)
    check('versions read as the site reads them', all(run('ok', v) == b'1' for v in ('0.4.0', '1.2', '1.2.3.4')) and
          all(run('ok', v) == b'0' for v in ('', '1', '1.', '.1', '1.2.3.4.5', '12345.1', '1.x', '1.2 ')))
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
