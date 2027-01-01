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
# (2027-01-01) --try-first: a program no device has run is offered over Wi-Fi only, where the device keeps its old one to go back
# to. Its files wait here, and the page goes on installing the version before it, until --promote (0.3.15 passed every test and
# restarted 25 times in its first hour on a Dial).
TRYING = 'trying'
UNITS = os.path.join(ROOT, 'firmware', 'nimrod_units')
# The Puzzle sign (a row of Puzzle units on a Dial's Port B; 2026-12-26), offered the same way.
SIGN = os.path.join(ROOT, 'firmware', 'nimrod_sign')
TILE_GAMES = os.path.join(ROOT, 'firmware', 'nimrod_tilegames')
S3 = 'FlashSize=8M,PartitionScheme=default_8MB'
# (2026-12-27) `updates: True` marks a program that carries the Wi-Fi updater (its loop calls nimrod::serveUpdate): only those are
# signed, so only those are ever offered over Wi-Fi. `board` is the end of its fqbn (board_of), part of what is signed.
# (2026-12-31) Only the Dial on Wi-Fi, for now: the updater has run on that one alone. The dual button programs have it in
# their code too and passed GitHub's compile with it; each gets its `updates: True` once it has been tried on its board.
# `says`: the name the program gives over the cable (nimrod::Config's label), so the page can compare a device with the version
# of its own program. Programs may be at different versions since 2026-12-31 (--only): one is not offered before a try on its device.
# What the page can install. `chip`: esptool-js's own name for the chip (ESPLoader chip.CHIP_NAME), which the page
# reads from the device to offer only what fits it.
TARGETS = [
    {'id': 'core2_buttons', 'label': 'Dual Button on a Core2', 'chip': 'ESP32', 'fqbn': 'm5stack:esp32:m5stack_core2',
     'options': '', 'sketch': 'dual_buttons', 'says': 'Nimrod buttons'},
    {'id': 'atoms3r_buttons', 'label': 'Dual Button on an AtomS3R', 'chip': 'ESP32-S3',
     'fqbn': 'm5stack:esp32:m5stack_atoms3r', 'options': S3, 'sketch': 'dual_buttons', 'says': 'Nimrod buttons'},
    {'id': 'dial_buttons', 'label': 'Dual Button on a Dial', 'chip': 'ESP32-S3', 'fqbn': 'm5stack:esp32:m5stack_dial',
     'options': S3, 'sketch': 'dual_buttons', 'says': 'Nimrod buttons'},
    {'id': 'dial_wifi', 'label': 'Dial on Wi-Fi (turn, press, hold)', 'chip': 'ESP32-S3',
     'fqbn': 'm5stack:esp32:m5stack_dial', 'options': S3, 'sketch': 'dial_wifi', 'updates': True,
     'says': 'Nimrod Dial',
     # `about`: a few words under its button on the page.
     'about': 'It can also run a scrolling sign and small games on M5Stack Puzzle units in a row on Port B. Plug only '
     'Puzzle units into Port B. For its menu, hold the knob in for 3 seconds, then let go.'},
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
     'fqbn': 'm5stack:esp32:m5stack_coreink', 'options': 'PartitionScheme=huge_app', 'sketch': 'core_ink',
     'says': 'Nimrod Core Ink'},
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
    return t['fqbn'].split(':')[2].removeprefix('m5stack_')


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
    return f' -DNIMROD_BOARD={board_of(t)} -DNIMROD_TARGET={t["id"]} -DNIMROD_VERSION={version}'


def build(cli, config, t, work, version):
    bp = os.path.join(work, t['id'])
    flags = prefix_map_flags() + own_name_flags(t, version) + t.get('flags', '')
    cmd = [cli, '--config-file', config, 'compile', '-b', t['fqbn'], '--library', LIB, '--library', UNITS, '--library', SIGN,
           '--library', TILE_GAMES,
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
    """Build one target, write its files into OUT (under TRYING with --try-first), and return its manifest entry."""
    bp, parts = build(a.cli, a.config, t, a.work, version)
    place = f'{TRYING}/{t["id"]}' if a.try_first else t['id']
    dest = os.path.join(OUT, *place.split('/'))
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
        with open(os.path.join(dest, fname), 'wb') as f:
            f.write(data)
        out_parts.append({'path': f'{place}/{fname}', 'offset': offset, 'bytes': len(data),
                          'sha256': hashlib.sha256(data).hexdigest()})
    extra = {k: t[k] for k in ('wifi', 'after', 'about', 'says') if k in t}
    entry = {k: t[k] for k in ('id', 'label', 'chip')} | {'version': version, 'board': board_of(t)} | extra | {'parts': out_parts}
    if t.get('updates'):
        entry['update'] = sign_target(key, entry, version)
        if not verify_update(key.public_key(), entry['update']):
            raise SystemExit(f'{t["id"]}: its own signature does not check out; NOT written')
    print(t['id'], ', '.join(f'{p["path"]}@{hex(p["offset"])}' for p in out_parts), flush=True)
    return entry


def chosen(only):
    """--only's text -> the targets to build: all of them when it is empty. Pure."""
    ids = [x.strip() for x in only.split(',') if x.strip()]
    unknown = [x for x in ids if x not in [t['id'] for t in TARGETS]]
    if unknown:
        raise SystemExit(f'--only: no program called {", ".join(unknown)}')
    return [t for t in TARGETS if not ids or t['id'] in ids]


def with_new(manifest, entries):
    """The list with these programs' new entries, and every other program as it was (its files are not touched either). The
    list's own `version` stays: it speaks for the entries that have none of their own. Pure."""
    new = {e['id']: e for e in entries}
    kept = [new.pop(t['id'], t) for t in manifest['targets']]
    return manifest | {'targets': kept + list(new.values())}


def waiting(manifest, entries):
    """The list with these programs offered over Wi-Fi only: each keeps what the page installs, and gets the new `update`, with
    the whole new entry beside it (`trying`) for --promote. Pure."""
    new = {e['id']: e for e in entries}
    return manifest | {'targets': [t | {'update': new[t['id']]['update'], 'trying': new[t['id']]} if t['id'] in new else t
                                   for t in manifest['targets']]}


def promoted(manifest, ids):
    """The list with these tried programs as what the page installs too. The signature still holds: where the file is, is not
    part of what is signed (ticket_text). Pure."""
    def moved(path):
        return path.removeprefix(TRYING + '/')
    out = []
    for t in manifest['targets']:
        if t['id'] in ids:
            if 'trying' not in t:
                raise SystemExit(f'--promote: {t["id"]} has nothing being tried')
            e = t['trying']
            t = e | {'parts': [p | {'path': moved(p['path'])} for p in e['parts']],
                     'update': e['update'] | {'path': moved(e['update']['path'])}}
        out.append(t)
    return manifest | {'targets': out}


def promote(ids):
    with open(os.path.join(OUT, 'manifest.json'), encoding='utf-8') as f:
        new = promoted(json.load(f), ids)   # refuses before any file moves
    for i in ids:
        shutil.rmtree(os.path.join(OUT, i), ignore_errors=True)
        shutil.move(os.path.join(OUT, TRYING, i), os.path.join(OUT, i))
    write_manifest(new)


def write_manifest(manifest):
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(manifest, f, indent=2)
        f.write('\n')
    print('wrote', os.path.join(OUT, 'manifest.json'))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--cli', default='', help='arduino-cli.exe (needed to build)')
    ap.add_argument('--config', default='', help='arduino-cli --config-file')
    ap.add_argument('--version', default='', help='this release\'s version, e.g. 0.2.0 (what the device reports)')
    ap.add_argument('--work', default=os.path.join(os.environ.get('TEMP', '.'), 'nimrod_fw_release'))
    ap.add_argument('--sign-key', default='', help='the release key (a PEM file kept off this repository), for updates '
                    'over Wi-Fi; needed once a target has updates: True')
    ap.add_argument('--only', default='', help='build only these programs (ids, with commas), and leave the others as they '
                    'are, at the versions they have')
    ap.add_argument('--try-first', action='store_true', help='with --only: offer them over Wi-Fi, and leave the page\'s own as it is')
    ap.add_argument('--promote', default='', help='no build: the page installs these tried programs (ids, with commas) from now on')
    a = ap.parse_args(argv)
    if a.promote:
        promote([t['id'] for t in chosen(a.promote)])
        return 0
    if not a.cli or not a.version:
        raise SystemExit('a build needs --cli and --version')
    todo = chosen(a.only)
    if a.try_first and (not a.only or not all(t.get('updates') for t in todo)):
        raise SystemExit('--try-first is for programs named with --only that update over Wi-Fi')
    key = load_key(a.sign_key) if a.sign_key else None
    if not key and any(t.get('updates') for t in todo):
        raise SystemExit('a controller that updates over Wi-Fi needs --sign-key')   # before the builds, not after
    os.makedirs(OUT, exist_ok=True)
    old = {'format': 'nimrod.firmware.v1', 'version': a.version, 'targets': []}
    if a.only:
        with open(os.path.join(OUT, 'manifest.json'), encoding='utf-8') as f:
            old = json.load(f)
    new = [put(t, a.version, key, a) for t in todo]
    write_manifest(waiting(old, new) if a.try_first else with_new(old, new))
    return 0


if __name__ == '__main__':
    sys.exit(main())
