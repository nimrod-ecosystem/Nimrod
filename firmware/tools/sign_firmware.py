"""sign_firmware.py - SIGN WHAT A CONTROLLER MAY INSTALL OVER WI-FI (2026-12-27).

A controller takes a new program over Wi-Fi only with a ticket signed by a key that stays on the computer that makes
the releases: not in this repository, not on the site. So neither somebody on the same Wi-Fi nor somebody who got into
the site can make a program it accepts.

WHAT IS SIGNED: a short text, not the program itself (ticket_text): the board, which program, its version, its size and
its SHA-256. The controller checks the signature, checks the board is its own (a Dial and an AtomS3R have the same
chip, so the chip alone would let the wrong program in), then checks the program's SHA-256 as it arrives. ARGUED against
the board package's own way (Update.installSignature, 512 bytes added to the end of the program): that covers the bytes
but not which board or version they are for, and needs a second copy of every program on the site.

ECDSA P-256 with SHA-256: small (a public key and a signature of about 70 bytes) and in the ESP32's own library
(mbedTLS). The signature in the manifest is DER, as base64.

THE KEY IS MADE BY A PERSON, ON PURPOSE: nothing here makes one. The board package's bin_signing.py does
(--generate-key ecdsa-p256). `release_firmware.py --sign-key <file.pem>` uses it.
"""
import base64

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

FORMAT = 'nimrod.update.v1'


def ticket_text(board, target, version, size, sha256):
    """The exact bytes signed. One field a line, so no field can run into the next; a field with a line break in it is
    refused. The controller builds the same text from what the site sent. Pure."""
    fields = [FORMAT, str(board), str(target), str(version), str(int(size)), str(sha256).lower()]
    if any(not f or '\n' in f or '\r' in f for f in fields):
        raise ValueError('a ticket field is empty or has a line break in it')
    return ('\n'.join(fields) + '\n').encode('ascii')


def load_key(path):
    with open(path, 'rb') as f:
        key = serialization.load_pem_private_key(f.read(), password=None)
    if not isinstance(key, ec.EllipticCurvePrivateKey) or key.curve.name != 'secp256r1':
        raise SystemExit('the signing key has to be ECDSA P-256')
    return key


def app_part(target):
    """The program itself, among a target's parts (release_firmware.py names it app.bin)."""
    return next((p for p in target.get('parts', []) if p['path'].endswith('/app.bin')), None)


def sign_target(key, target, version):
    """The manifest's `update` for one target: what the site hands a controller, signature included."""
    app = app_part(target)
    if not app:
        raise ValueError(f'{target.get("id")}: no app.bin')
    text = ticket_text(target['board'], target['id'], version, app['bytes'], app['sha256'])
    return {'board': target['board'], 'target': target['id'], 'version': version, 'path': app['path'],
            'bytes': app['bytes'], 'sha256': app['sha256'],
            'sig': base64.b64encode(key.sign(text, ec.ECDSA(hashes.SHA256()))).decode('ascii')}


def verify_update(public_key, update):
    """True when `update` is exactly what the key signed. What the controller does, for the tests and the release."""
    try:
        text = ticket_text(update['board'], update['target'], update['version'], update['bytes'], update['sha256'])
        public_key.verify(base64.b64decode(update['sig'], validate=True), text, ec.ECDSA(hashes.SHA256()))
        return True
    except (InvalidSignature, KeyError, TypeError, ValueError):
        return False
