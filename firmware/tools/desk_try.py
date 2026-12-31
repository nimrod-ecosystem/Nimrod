"""desk_try.py - TRY THE WI-FI UPDATER ON ONE DEVICE, WITH PROGRAMS THAT FAIL ON PURPOSE (2026-12-27).

The programs here crash or hang (NimrodUpdate.cpp, NIMROD_TRY). They are never published: this makes a copy of the site in
a folder outside every repository, puts them there, and builds them to talk to that copy only. The folder can be deleted
afterwards.

  py -3.13 firmware/tools/desk_try.py --cli <arduino-cli.exe> --config <its yaml> --sign-key <release key> \\
      --address <this computer's address on the home network> --folder <an empty folder>

It prints how to start the copy. The device's Wi-Fi settings are used as they are; its pairing with the real site is kept
apart and not touched. Nothing here changes a setting on this computer: letting the device in through the firewall is a
person's choice, for one port, and only while the tests run.

HOW THE DEVICE TRUSTS THE COPY: with a certificate made here for this one folder, which only these programs know
(nimrod_try_site.h). Checked exactly as the real site's is, so the same code is tried. NO REAL CONTROLLER can take one of
these programs, though the release key signs them: `board` is no real board's name.
"""
import argparse, datetime, ipaddress, os, shutil, sys

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

import release_firmware as rf
from sign_firmware import load_key

PORT = 8443          # the copy, for the device
PAGE_PORT = 8444     # the same copy for this computer's own browser, on 127.0.0.1, without the made-up certificate
BOARD = 'core2try'
CORE2 = {'chip': 'try', 'board': BOARD, 'fqbn': 'm5stack:esp32:m5stack_core2', 'options': '', 'sketch': 'dual_buttons',
         'updates': True}
START = CORE2 | {'id': 'try_start', 'label': 'Test: the start', 'version': '0.0.1', 'try': 1}
TRIES = [
    CORE2 | {'id': 'try_good', 'label': 'Test 1: a program that works', 'version': '0.0.2', 'try': 1},
    CORE2 | {'id': 'try_crash', 'label': 'Test 2: crashes as it starts', 'version': '0.0.3', 'try': 2},
    CORE2 | {'id': 'try_stuck', 'label': 'Test 3: gets stuck as it starts', 'version': '0.0.4', 'try': 3},
    CORE2 | {'id': 'try_later', 'label': 'Test 4: works, then keeps crashing', 'version': '0.0.5', 'try': 4},
]


def inside_repo(folder):
    """True when `folder`, or any folder above it, is a git checkout."""
    at = os.path.abspath(folder)
    while True:
        if os.path.exists(os.path.join(at, '.git')):
            return True
        up = os.path.dirname(at)
        if up == at:
            return False
        at = up


def broken(entry):
    """The same program under another name, with the first one's signature: what a controller has to refuse. Pure."""
    return entry | {'id': 'try_forged', 'label': 'Test 5: a signature that does not match',
                    'update': entry['update'] | {'target': 'try_forged', 'version': '0.0.6'}}


def make_certificate(folder, address):
    """A certificate for `address`, good for a week. -> its text (public)."""
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, address)])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now - datetime.timedelta(days=1))
            .not_valid_after(now + datetime.timedelta(days=7))
            .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(address))]), critical=False)
            .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True).sign(key, hashes.SHA256()))
    pem = cert.public_bytes(serialization.Encoding.PEM)
    with open(os.path.join(folder, 'copy.pem'), 'wb') as f:
        f.write(pem)
    with open(os.path.join(folder, 'copy.key'), 'wb') as f:
        f.write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                  serialization.NoEncryption()))
    return pem.decode('ascii')


def named(t, folder):
    """A test target with the flags that make it one."""
    return t | {'flags': f' -DNIMROD_TRY={t["try"]} "-I{os.path.join(folder, "include")}"'}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    for name in ('cli', 'config', 'sign-key', 'address', 'folder'):
        ap.add_argument('--' + name, required=True)
    a = ap.parse_args(argv)
    folder = os.path.abspath(a.folder)
    if inside_repo(folder):
        raise SystemExit('that folder is inside a repository; these programs stay out of it')
    if os.path.isdir(folder) and os.listdir(folder):
        raise SystemExit('that folder is not empty')
    key = load_key(a.sign_key)
    os.makedirs(os.path.join(folder, 'include'))
    pem = make_certificate(folder, a.address)
    with open(os.path.join(folder, 'include', 'nimrod_try_site.h'), 'w', newline='\n') as f:
        f.write(f'#define TRY_SITE "https://{a.address}:{PORT}"\nstatic const char TRY_CA[] =\n' +
                ''.join(f'  "{line}\\n"\n' for line in pem.splitlines()) + '  ;\n')
    skip = shutil.ignore_patterns('*.db', '*.db-*', '__pycache__', '.env*', 'node_modules')   # no records, no settings
    for part in ('client', 'server'):
        shutil.copytree(os.path.join(rf.ROOT, 'web', part), os.path.join(folder, 'web', part), ignore=skip)
    rf.OUT = os.path.join(folder, 'web', 'client', 'firmware')
    a.work = os.path.join(folder, 'build')
    # The board the release tool would name is the real one (it reads the fqbn); these carry the made-up one instead.
    rf.board_of = lambda t: t.get('board') or t['fqbn'].split(':')[2].removeprefix('m5stack_')
    start = rf.build(a.cli, a.config, named(START, folder), a.work, START['version'])[0]
    made = [rf.put(named(t, folder), t['version'], key, a) for t in TRIES]
    rf.write_manifest({'format': 'nimrod.firmware.v1', 'version': '0.0.1', 'targets': made + [broken(made[0])]})
    print(f"""
The program to put on over USB is in {start}
Start the copy twice, from {os.path.join(folder, 'web', 'server')}, with NIMROD_DB={os.path.join(folder, 'try.db')}.
One at a time: both at once lock the new database, and one stops. Wait for "Application startup complete" before the second:
  for the device:   py -3.13 -m uvicorn app:app --host {a.address} --port {PORT} --ssl-certfile {folder}\\copy.pem --ssl-keyfile {folder}\\copy.key
  for the browser:  py -3.13 -m uvicorn app:app --host 127.0.0.1 --port {PAGE_PORT}""")
    return 0


if __name__ == '__main__':
    sys.exit(main())
