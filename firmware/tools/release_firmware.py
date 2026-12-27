"""release_firmware.py - BUILD THE CONTROLLERS' FIRMWARE FOR THE "ADD A DEVICE" PAGE TO INSTALL (row 2.443).

The page (web/client/add_device.html) puts Nimrod's firmware onto a controller over its USB cable with esptool-js
(web/client/vendor/esptool-js). This builds each controller's firmware with arduino-cli and writes what the page needs
into web/client/firmware/: for each one, its parts (bootloader, partition table, boot selector, the program) and
manifest.json saying which part goes where.

WHERE EACH PART GOES IS THE BUILD'S OWN ANSWER, not written here: arduino-cli writes `flash_args` into the build folder
(the board package's own recipe: "--flash-mode dio ... / 0x1000 x.bootloader.bin / 0x8000 x.partitions.bin ..."), and
this reads it. So an ESP32's bootloader at 0x1000 and an ESP32-S3's at 0x0 come from the boards, not from a table here.

Run it only for a release, deliberately: every run puts about 1.5 MB per controller into the repository's history
(six controllers since 2026-12-04, so about 7 MB a release). (Rule 1, argued: the alternative is hosting the files
somewhere else, a release page or a bucket, which is one more place to sign in to and keep in step. For a handful of
controllers updated rarely, the repository is the simpler place; move them when they are updated often.)

  py -3.13 firmware/tools/release_firmware.py --cli "<path to arduino-cli.exe>" --config E:\\arduino\\arduino-cli.yaml
"""
import argparse, hashlib, json, os, shutil, subprocess, sys

from sign_firmware import load_key, sign_target, verify_update

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'web', 'client', 'firmware')
LIB = os.path.join(ROOT, 'firmware', 'nimrod_device')
# The shared driver for the units on a Dial's port (keyboard, joystick, Byte Button; 2026-12-21). Offered to every
# build; a sketch that does not include it does not compile it.
UNITS = os.path.join(ROOT, 'firmware', 'nimrod_units')
# The Puzzle sign (a row of Puzzle units on a Dial's Port B; 2026-12-26), offered the same way.
SIGN = os.path.join(ROOT, 'firmware', 'nimrod_sign')
S3 = 'FlashSize=8M,PartitionScheme=default_8MB'
# (2026-12-27) `updates: True` marks a program that carries the Wi-Fi updater (its loop calls nimrod::serveUpdate): only those are
# signed, so only those are ever offered over Wi-Fi. `board` is the end of its fqbn (board_of), part of what is signed.
# What the page can install. `chip`: esptool-js's own name for the chip (ESPLoader chip.CHIP_NAME), which the page
# reads from the device to offer only what fits it.
TARGETS = [
    {'id': 'core2_buttons', 'label': 'Dual Button on a Core2', 'chip': 'ESP32', 'fqbn': 'm5stack:esp32:m5stack_core2',
     'options': '', 'sketch': 'dual_buttons', 'updates': True},
    {'id': 'atoms3r_buttons', 'label': 'Dual Button on an AtomS3R', 'chip': 'ESP32-S3',
     'fqbn': 'm5stack:esp32:m5stack_atoms3r', 'options': S3, 'sketch': 'dual_buttons', 'updates': True},
    {'id': 'dial_buttons', 'label': 'Dual Button on a Dial', 'chip': 'ESP32-S3', 'fqbn': 'm5stack:esp32:m5stack_dial',
     'options': S3, 'sketch': 'dual_buttons', 'updates': True},
    {'id': 'dial_wifi', 'label': 'Dial on Wi-Fi (turn, press, hold)', 'chip': 'ESP32-S3',
     'fqbn': 'm5stack:esp32:m5stack_dial', 'options': S3, 'sketch': 'dial_wifi', 'updates': True},
    # `wifi: False`: a USB keyboard or mouse. It has no Improv, so the page does not ask it for Wi-Fi; `after` is what
    # the page says instead. Built with the board's own flash size (their sketches' notes), not S3's 8 MB scheme.
    {'id': 'dial_keyboard', 'label': 'Dial as a USB keyboard (no Wi-Fi)', 'chip': 'ESP32-S3',
     'fqbn': 'm5stack:esp32:m5stack_dial', 'options': 'USBMode=default,CDCOnBoot=cdc', 'sketch': 'dial_keyboard',
     'wifi': False, 'after': 'Installed. Unplug the Dial and plug it in again: it then works as a keyboard on this '
     'computer (turn for next and previous, press to choose, hold for the menu).'},
    {'id': 'atoms3r_mouse', 'label': 'Joystick mouse on an AtomS3R (USB, no Wi-Fi)', 'chip': 'ESP32-S3',
     'fqbn': 'm5stack:esp32:m5stack_atoms3r', 'options': 'USBMode=default,CDCOnBoot=cdc', 'sketch': 'joystick_mouse',
     'wifi': False, 'after': 'Installed. Unplug it and plug it in again, with the joystick on its port: it then '
     'works as a mouse on this computer.'},
    # The Core Ink (2026-12-10): a small e-ink screen that asks the site what to show (Did you know, Brick breaker).
    # (2026-12-11) Huge APP (3 MB, no over-the-air slot): with the Bluetooth mouse its program is about 2.1 MB, over Minimal
    # SPIFFS's 1.9 MB. Nothing here updates over the air (the site's installer writes it over the cable), and the saved
    # settings (nvs, 0x9000) sit in the same place in both layouts, so Wi-Fi and pairing survive the change.
    {'id': 'coreink', 'label': 'Core Ink: Did you know, Brick breaker and a Bluetooth mouse', 'chip': 'ESP32',
     'fqbn': 'm5stack:esp32:m5stack_coreink', 'options': 'PartitionScheme=huge_app', 'sketch': 'core_ink'},
]
# FOR TRYING THE UPDATER ITSELF at the desk (--tries; NimrodUpdate.cpp NIMROD_TRY), on one Core2 that --try-start put the
# first of these on over USB. Nobody else is offered them: `chip` is no chip's name, so the "Add a device" page lists none,
# and `try_board` is no board's name, so only that Core2 is told of them. The last is a good program with a broken signature.
TRY = {'chip': 'try', 'try_board': 'core2try', 'fqbn': 'm5stack:esp32:m5stack_core2', 'options': '', 'sketch': 'dual_buttons',
       'updates': True}
TRY_START = TRY | {'id': 'try_start', 'label': 'Test: the start', 'version': '0.0.1', 'try': 1}
TRIES = [
    TRY | {'id': 'try_good', 'label': 'Test 1: a program that works', 'version': '0.0.2', 'try': 1},
    TRY | {'id': 'try_crash', 'label': 'Test 2: crashes as it starts', 'version': '0.0.3', 'try': 2},
    TRY | {'id': 'try_stuck', 'label': 'Test 3: gets stuck as it starts', 'version': '0.0.4', 'try': 3},
    TRY | {'id': 'try_later', 'label': 'Test 4: works, then keeps crashing', 'version': '0.0.5', 'try': 4},
]
# Not on the page: firmware/nano_link (an Arduino Nano, not an ESP; the page's installer, esptool-js, writes ESPs only).


def parse_flash_args(text):
    """The build's flash_args -> [(offset, filename)]. The first line is the flash settings; each other line is
    '<offset> <file>'. Pure."""
    parts = []
    for line in text.splitlines()[1:]:
        bits = line.strip().split(None, 1)
        if len(bits) == 2 and bits[0].lower().startswith('0x'):
            parts.append((int(bits[0], 16), bits[1].strip()))
    return parts


def board_of(t):
    """'m5stack:esp32:m5stack_dial' -> 'dial': the board a program was built for. Pure."""
    return t.get('try_board') or t['fqbn'].split(':')[2].removeprefix('m5stack_')


def home_forms():
    """This computer's home folder, every way a build might write it. Read from the environment, so no folder name is
    written in this file (2026-12-04: the first build carried it, from M5Unified's and M5GFX's own file names in their
    log messages, and was caught before it was committed; the repository is public)."""
    h = os.path.expanduser('~')
    return sorted({h, h.replace('\\', '/'), h.replace('/', '\\')}, key=len, reverse=True)


def prefix_map_flags():
    """-fmacro-prefix-map for each form of the home folder: __FILE__ inside it becomes "~"."""
    return ' '.join(f'"-fmacro-prefix-map={h}=~"' for h in home_forms())


def leaks(data):
    """The home folder's name, if any form of it is in `data` (case ignored). -> the form found, or ''. Pure but for
    the environment it reads."""
    low = data.lower()
    for h in home_forms():
        if h.lower().encode('utf-8', 'ignore') in low:
            return h
        tail = os.path.basename(h.rstrip('\\/'))   # the folder's own name, wherever it turns up
        if len(tail) >= 4 and tail.lower().encode('utf-8', 'ignore') in low:
            return tail
    return ''


def own_name_flags(t, version):
    """What the program is, told to the program itself (NimrodUpdate.cpp): without these it carries no updater. No quotes:
    the program makes the text. Pure."""
    if not t.get('updates'):
        return ''
    return f' -DNIMROD_BOARD={board_of(t)} -DNIMROD_TARGET={t["id"]} -DNIMROD_VERSION={version}' + (f' -DNIMROD_TRY={t["try"]}' if 'try' in t else '')


def build(cli, config, t, work, version):
    bp = os.path.join(work, t['id'])
    flags = prefix_map_flags() + own_name_flags(t, version)
    cmd = [cli, '--config-file', config, 'compile', '-b', t['fqbn'], '--library', LIB, '--library', UNITS, '--library', SIGN,
           '--build-path', bp,
           '--build-property', f'compiler.c.extra_flags={flags}', '--build-property', f'compiler.cpp.extra_flags={flags}']
    if t['options']:
        cmd += ['--board-options', t['options']]
    cmd.append(os.path.join(ROOT, 'firmware', t['sketch']))
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(f'{t["id"]}: the build failed\n{r.stdout[-2000:]}\n{r.stderr[-2000:]}')
    with open(os.path.join(bp, 'flash_args'), encoding='utf-8') as f:
        return bp, parse_flash_args(f.read())


def put(t, version, key, a):
    """Build one target, write its files into OUT, and return its manifest entry."""
    bp, parts = build(a.cli, a.config, t, a.work, version)
    dest = os.path.join(OUT, t['id'])
    if os.path.isdir(dest):
        shutil.rmtree(dest)
    os.makedirs(dest)
    out_parts = []
    for offset, name in parts:
        src = os.path.join(bp, name)
        data = open(src, 'rb').read()
        if leaks(data):
            raise SystemExit(f'{t["id"]}/{name}: carries this computer\'s home folder name; NOT written. '
                             'A library is putting a file name into the program; add its prefix to prefix_map_flags.')
        short = {'.bootloader.bin': 'bootloader.bin', '.partitions.bin': 'partitions.bin'}
        fname = next((v for k, v in short.items() if name.endswith(k)), None) or \
            ('boot_app0.bin' if name == 'boot_app0.bin' else 'app.bin')
        if 'try' in t and fname != 'app.bin':
            continue     # only ever sent over Wi-Fi, which is the program alone
        with open(os.path.join(dest, fname), 'wb') as f:
            f.write(data)
        out_parts.append({'path': f'{t["id"]}/{fname}', 'offset': offset, 'bytes': len(data),
                          'sha256': hashlib.sha256(data).hexdigest()})
    extra = {k: t[k] for k in ('wifi', 'after') if k in t}
    entry = {k: t[k] for k in ('id', 'label', 'chip')} | {'board': board_of(t)} | extra | {'parts': out_parts}
    if t.get('updates'):
        entry['update'] = sign_target(key, entry, version)
        if not verify_update(key.public_key(), entry['update']):
            raise SystemExit(f'{t["id"]}: its own signature does not check out; NOT written')
    print(t['id'], ', '.join(f'{p["path"]}@{hex(p["offset"])}' for p in out_parts), flush=True)
    return entry


def broken(entry):
    """The same program under another name, with the first one's signature: what a controller has to refuse. Pure."""
    return entry | {'id': 'try_forged', 'label': 'Test 5: a signature that does not match',
                    'update': entry['update'] | {'target': 'try_forged', 'version': '0.0.6'}}


def write_manifest(manifest):
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(manifest, f, indent=2)
        f.write('\n')
    print('wrote', os.path.join(OUT, 'manifest.json'))


def tries(a):
    """The test programs (TRIES): made and put beside the release, taken out again, or the desk Core2's first one."""
    if a.try_start:
        print('built in', build(a.cli, a.config, TRY_START, a.work, TRY_START['version'])[0])
        return 0
    with open(os.path.join(OUT, 'manifest.json'), encoding='utf-8') as f:
        manifest = json.load(f)
    manifest['targets'] = [t for t in manifest['targets'] if t.get('chip') != TRY['chip']]
    for t in TRIES:
        shutil.rmtree(os.path.join(OUT, t['id']), ignore_errors=True)
    if a.tries:
        if not a.sign_key:
            raise SystemExit('--tries needs --sign-key')
        key = load_key(a.sign_key)
        made = [put(t, t['version'], key, a) for t in TRIES]
        manifest['targets'] += made + [broken(made[0])]
    write_manifest(manifest)
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--cli', default='', help='arduino-cli.exe')
    ap.add_argument('--config', default='', help='arduino-cli --config-file')
    ap.add_argument('--tries', action='store_true', help='leave the release as it is and put the test programs beside it')
    ap.add_argument('--end-tries', action='store_true', help='take the test programs out again; builds nothing')
    ap.add_argument('--try-start', action='store_true', help='only build what the desk Core2 starts from, for its USB cable')
    ap.add_argument('--version', default='', help='this release\'s version, e.g. 0.2.0 (what the device reports)')
    ap.add_argument('--work', default=os.path.join(os.environ.get('TEMP', '.'), 'nimrod_fw_release'))
    ap.add_argument('--sign-key', default='', help='the release key (a PEM file kept off this repository), for updates '
                    'over Wi-Fi; needed once a target has updates: True')
    a = ap.parse_args(argv)
    if a.tries or a.end_tries or a.try_start:
        return tries(a)
    if not a.version:
        ap.error('--version is needed for a release')
    key = load_key(a.sign_key) if a.sign_key else None
    if not key and any(t.get('updates') for t in TARGETS):
        raise SystemExit('a controller that updates over Wi-Fi needs --sign-key')   # before the builds, not after
    os.makedirs(OUT, exist_ok=True)
    manifest = {'format': 'nimrod.firmware.v1', 'version': a.version, 'targets': []}
    for t in TARGETS:
        manifest['targets'].append(put(t, a.version, key, a))
    write_manifest(manifest)
    return 0


if __name__ == '__main__':
    sys.exit(main())
