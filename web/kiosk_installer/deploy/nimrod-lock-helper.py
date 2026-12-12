#!/usr/bin/env python3
"""nimrod-lock-helper.py - THE PI'S HALF OF "LOCK THIS SCREEN" (2026-10-05; web/client/screen_lock.js is the site's half).

Mike, 2026-10-05: lock a screen with Ctrl+Shift+L so people can use everything inside the dashboards but cannot get
out to the computer; "I'd like to be able to stay out of it though when I unlock, so we can watch Netflix and stuff."

The page cannot see the computer and the computer cannot see the page, so the page TELLS this helper (a POST from
`createLockReporter`, when the kiosk was launched with `?lockHelper=http://127.0.0.1:8765/screen-lock`) and the
launcher, the pause chord and the TV chord ASK it (`--check`). Three states, the page's own:
    never told       - today's screen, exactly: everything behaves as it did before this file existed
    locked           - the pause chord and the TV chord refuse; (optional) labwc's escape keys are switched off
    unlocked by a person (stayOut) - Chromium closed on purpose stays closed (the launcher exits 75, which the unit
                                     does not restart); the TV chord opens a separate browser window

WHAT IT KEEPS (atomically: written to a temporary file, then renamed over the old one):
    $XDG_RUNTIME_DIR/nimrod/lock.json   what the launcher reads. In RAM: GONE AT EVERY BOOT, ON PURPOSE, so a reboot
                                        always brings the kiosk up exactly as before, whatever was last said.
    ~/.local/state/nimrod/lock.json     a copy that survives a reboot, for a person reading what happened. Nothing
                                        decides anything from it.

WHO MAY TELL IT: only on 127.0.0.1 (never another computer), only a POST whose Origin is the kiosk site's
(`NIMROD_LOCK_ORIGINS`, else the origin of `NIMROD_KIOSK_URL`), only a small JSON body with true/false values.
A web page from any other site is refused, and a browser will not even send it (the preflight fails).

CHROMIUM MUST BE TOLD THE SITE MAY REACH THIS COMPUTER (seen on the bench 2026-10-05): otherwise the page's first
report puts "<site> wants to access other apps and services on this device - Block / Allow" on the screen until
somebody answers. install-linux.sh writes that policy only when asked (NIMROD_LOCK_POLICY=1), and kiosk-launch.sh
passes the page `lockHelper=off` until it exists - so without it nothing here is ever asked anything, and the kiosk
behaves exactly as before.

THE "AW, SNAP" WATCHDOG (2026-11-13; see "THE PAGE CRASHED" below). Mike: "Both Pis have been going to the aww snap
something went wrong page when I leave them on." Measured that day: the page's renderer crashed about once a day on both
(Crash Reports/pending, ptype=renderer), the kernel killed nothing, and the browser stayed up, so nothing brought the page back
until somebody pressed Reload. The earlier worry ("a page that never reports would be restarted forever") is why the beat ALONE
is not the trigger: the kiosk is restarted only when Chromium wrote a renderer crash report AND the page that had been reporting
has gone quiet.

HARD-CODED, each with its reason:
    port 8765      matches the launcher's default `?lockHelper=` address; free on both Pis (8080 is the old dashboard).
                   Moved with NIMROD_LOCK_PORT (and NIMROD_LOCK_HELPER_URL in the unit to match).
    300 s fresh    the page reports every 60 s (screen_lock.js HELPER_BEAT_MS). Five missed beats means the page was not
                   running normally, and then the safer reading is "nobody said stay out": the kiosk comes back.
    1024 bytes     the page sends three small fields; anything bigger is not the page.

Stdlib only (python3 on Raspberry Pi OS). Tested by test_lock_helper.py next to it.
"""
import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

PORT = int(os.environ.get('NIMROD_LOCK_PORT', '8765'))
PATH = '/screen-lock'
FRESH_S = 300
MAX_BODY = 1024
EXIT_STAY_OUT = 75      # = the unit's RestartPreventExitStatus / SuccessExitStatus


def runtime_file():
    base = os.environ.get('XDG_RUNTIME_DIR') or f'/run/user/{os.getuid()}'
    return os.path.join(base, 'nimrod', 'lock.json')


def state_file():
    base = os.environ.get('XDG_STATE_HOME') or os.path.join(os.path.expanduser('~'), '.local', 'state')
    return os.path.join(base, 'nimrod', 'lock.json')


def origin_of(url):
    try:
        u = urlsplit(url)
    except ValueError:
        return None
    if u.scheme not in ('http', 'https') or not u.hostname:
        return None
    default = {'http': 80, 'https': 443}[u.scheme]
    port = f':{u.port}' if u.port and u.port != default else ''
    return f'{u.scheme}://{u.hostname.lower()}{port}'


def allowed_origins():
    raw = os.environ.get('NIMROD_LOCK_ORIGINS', '').strip()
    if raw:
        return {o for o in (origin_of(x.strip()) for x in raw.split(',')) if o}
    o = origin_of(os.environ.get('NIMROD_KIOSK_URL', ''))
    return {o} if o else set()


def write_atomic(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix='.lock-', dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def read_state(path=None):
    """The last thing the page said, or None (never told, or unreadable: both mean 'as before')."""
    try:
        with open(path or runtime_file(), encoding='utf-8') as f:
            s = json.load(f)
        return s if isinstance(s, dict) else None
    except (OSError, ValueError):
        return None


def is_fresh(s, now=None):
    return bool(s) and isinstance(s.get('heard'), (int, float)) and ((now or time.time()) - s['heard']) <= FRESH_S


def check(what, now=None):
    """--check: 'stayout' -> fresh and unlocked by a person; 'locked' -> fresh and locked. Exit 0 = yes, 1 = no."""
    s = read_state()
    if not is_fresh(s, now):
        return False
    if what == 'stayout':
        return s.get('locked') is False and s.get('stayOut') is True
    if what == 'locked':
        return s.get('locked') is True
    return False


# ---- THE LOCKED / OPEN KEYBOARD (optional: NIMROD_LOCK_RC_SWAP=1) -------------------------------------------------
# labwc's own keys (Alt+F4 closes the kiosk, Alt+Tab, and this installer's Ctrl+Alt+Shift+Esc pause) are the window
# manager's, so no page can take them. While LOCKED, rc.xml is swapped for a copy whose <keyboard> keeps only the
# keybinds that run nimrod-kiosk-back.sh ("bring the kiosk back") and drops <default />; on unlock the open copy goes
# back. SAFETY, argued: it only ever writes rc.xml when rc.xml is byte-for-byte one of its two copies (a hand edit is
# never overwritten: it says so and leaves it), every copy is parsed as XML before it is written, and at the helper's
# own start the OPEN copy goes back - so a reboot always starts with the keys as before.
RC_DIR = os.path.join(os.path.expanduser('~'), '.config', 'labwc')
KEEP_MARK = 'nimrod-kiosk-back'   # a keybind whose command runs nimrod-kiosk-back.sh stays while locked


def rc_paths():
    d = os.environ.get('NIMROD_LABWC_DIR', RC_DIR)
    return os.path.join(d, 'rc.xml'), os.path.join(d, 'rc.open.xml'), os.path.join(d, 'rc.locked.xml')


def locked_variant(open_xml):
    """The locked copy of an rc.xml: <keyboard> loses <default /> and every keybind that does not run nimrod-kiosk-back.sh."""
    root = ET.fromstring(open_xml)
    for kb in root.iter('keyboard'):
        for child in list(kb):
            if child.tag == 'default':
                kb.remove(child)
            elif child.tag == 'keybind' and KEEP_MARK not in (child.get('key', '') + ' ' + ' '.join(
                    (a.get('command') or '') for a in child.iter('action'))):
                kb.remove(child)
    return '<?xml version="1.0"?>\n' + ET.tostring(root, encoding='unicode') + '\n'


def _read(p):
    try:
        with open(p, encoding='utf-8') as f:
            return f.read()
    except OSError:
        return None


def reconfigure_labwc():
    """labwc re-reads rc.xml on SIGHUP. Not `labwc --reconfigure`: that needs $LABWC_PID, which a service lacks."""
    try:
        subprocess.run(['pkill', '-HUP', '-U', str(os.getuid()), '-x', 'labwc'], check=False, timeout=5)
    except (OSError, subprocess.SubprocessError):
        pass


def swap_rc(locked, log=print):
    if os.environ.get('NIMROD_LOCK_RC_SWAP') != '1':
        return 'off'
    rc, open_p, locked_p = rc_paths()
    open_xml = _read(open_p)
    if open_xml is None:
        return 'no-open-copy'
    try:
        want = locked_variant(open_xml) if locked else open_xml
        ET.fromstring(want)
    except ET.ParseError as err:
        log(f'lock helper: the open rc.xml copy does not parse, keys left alone ({err})')
        return 'bad-xml'
    if locked:
        if _read(locked_p) != want:
            write_atomic(locked_p, want)
    now = _read(rc)
    if now == want:
        return 'same'
    if now is not None and now not in (open_xml, _read(locked_p)):
        log(f'lock helper: {rc} was edited by hand, so it is left alone (the keys do not follow the lock)')
        return 'hand-edited'
    write_atomic(rc, want)
    reconfigure_labwc()
    return 'swapped'


# ---- THE COMPUTER'S OWN DEFAULT SPEAKER (row 2.232, Mike's answer 2026-11-09, row 2.259; proposal_audio_output, gated) ------------------------
# "All sound plays on" under Devices. The default speaker is the one thing that moves EVERYTHING, YouTube's and Spotify's frames and the local voice
# included, because they all use it, and no page can reach it. So the page asks here. PipeWire keeps the choice across a restart, on the computer: it
# never syncs, so nobody elsewhere can move or silence this room.
# NODE NAMES, NEVER wpctl's NUMBERS: those change on a restart or a replug, so the number is looked up fresh, and only a name in the current list is
# accepted. `now` is the speaker playing NOW, not the one chosen: unplugged, WirePlumber falls back and returns to it later.
AUDIO_PATH = '/audio'
AUDIO_DEFAULT_PATH = '/audio/default'
DESKTOP_PATH = '/desktop'
PATHS = (PATH, AUDIO_PATH, AUDIO_DEFAULT_PATH, DESKTOP_PATH, '/fullscreen')   # the last: FULLSCREEN_PATH, below


def run_tool(args, timeout=5):
    """(returncode, stdout), or (None, '') when the tool is not there or hangs. A seam for the tests."""
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=False)
        return r.returncode, r.stdout
    except (OSError, subprocess.SubprocessError):
        return None, ''


def sinks_from_dump(dump):
    """pw-dump's objects -> { sinks: [{ id, name, description }], now: name or None }. PURE."""
    sinks, now = [], None
    for o in dump if isinstance(dump, list) else []:
        if not isinstance(o, dict):
            continue
        if o.get('type') == 'PipeWire:Interface:Node':
            props = ((o.get('info') or {}).get('props') or {})
            if props.get('media.class') == 'Audio/Sink' and props.get('node.name'):
                sinks.append({'id': o.get('id'), 'name': str(props['node.name']),
                              'description': str(props.get('node.description') or props.get('node.nick') or props['node.name'])})
        elif o.get('type') == 'PipeWire:Interface:Metadata' and (o.get('props') or {}).get('metadata.name') == 'default':
            for m in o.get('metadata') or []:
                if isinstance(m, dict) and m.get('key') == 'default.audio.sink':
                    v = m.get('value')
                    if isinstance(v, str):
                        try:
                            v = json.loads(v)
                        except ValueError:
                            v = None
                    now = v.get('name') if isinstance(v, dict) else None
    return {'sinks': sinks, 'now': now}


def read_audio():
    code, out = run_tool(['pw-dump'])
    if code != 0:
        return None
    try:
        return sinks_from_dump(json.loads(out))
    except ValueError:
        return None


def public_audio(a):
    """What the page sees: names and words, no numbers."""
    return {'ok': True, 'sinks': [{'name': s['name'], 'description': s['description']} for s in a['sinks']], 'now': a['now']}


def set_default_sink(name):
    """-> (ok, reason). Only a name PipeWire lists right now."""
    a = read_audio()
    if a is None:
        return False, 'no-pipewire'
    hit = next((s for s in a['sinks'] if s['name'] == name), None)
    if not hit or not isinstance(hit['id'], int):
        return False, 'unknown'
    code, _ = run_tool(['wpctl', 'set-default', str(hit['id'])])
    return (True, None) if code == 0 else (False, 'wpctl')


# ---- "GO TO THE DESKTOP" (Mike, 2026-11-10: "It's supposed to operate just like a regular Pi, not be locked into Nimrod";
# then, the chord known, "I still can't get out of full screen to sign into spotify") -----------------------------------------
# The settings menu's button asks here, and this runs the SAME script the Ctrl+Alt+Shift+Esc chord runs (one way out, two doors):
# it stops the kiosk's service, which Restart= never undoes. Refused while locked, like the chord. No terminal from the button
# (NIMROD_PAUSE_TERMINAL=0): the person asked for the desktop. "Nimrod full screen" in the computer's menu brings it back.
PAUSE_SCRIPT = os.environ.get('NIMROD_KIOSK_PAUSE') or os.path.join(os.path.expanduser('~'), '.local', 'bin', 'nimrod-kiosk-pause.sh')


def spawn(args, env):
    """Start and forget: stopping the kiosk ends the page that asked, so nothing here waits on it. A seam for the tests."""
    subprocess.Popen(args, env=env, start_new_session=True,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def kiosk_running():
    """Is the kiosk's service running? A seam for the tests."""
    return unit_facts()[0]


def can_leave():
    # (2026-11-20, row 2.273) Only while the KIOSK is what is on the screen. In an ordinary browser window
    # (nimrod-login-mode.sh window) the desktop is already there, and the button would stop nothing.
    return os.path.isfile(PAUSE_SCRIPT) and os.access(PAUSE_SCRIPT, os.X_OK) and kiosk_running()


def go_to_desktop():
    """-> (ok, reason)."""
    if check('locked'):
        return False, 'locked'
    if not can_leave():
        return False, 'no-pause'
    try:
        spawn([PAUSE_SCRIPT], dict(os.environ, NIMROD_PAUSE_TERMINAL='0'))
    except OSError:
        return False, 'spawn'
    return True, None


# ---- "LEAVE FULL SCREEN" (Mike, 2026-12-11: "The button on the transport bar & option in the settings menu to exit
# fullscreen should do it.") ------------------------------------------------------------------------------------------------
# A full screen the LAUNCHER started (kiosk-launch.sh: --kiosk, or --start-fullscreen in the "fullscreen" login mode) is the
# browser's own, and no page may leave it; the site's fullscreen.js asks here. Two ways, by what this computer is running:
#   'desktop'  the kiosk: the same door as "Go to the desktop" (its pause script; the kiosk has no window to shrink to).
#   'window'   an ordinary window started full screen: a flag in the runtime directory, then the window's service is
#              started again, and kiosk-launch.sh leaves --start-fullscreen out while the flag is there. The runtime
#              directory is emptied at logout, so the next login is full screen again, as the login mode says.
# ARGUED, restarting the browser. FOR: it needs nothing installed and no sudo (no tool on Raspberry Pi OS can un-full-screen
# another program's window under labwc: wtype, wlrctl and ydotool are all absent). AGAINST: the page reloads (a second or
# two) and any other tab in that window is closed. In this mode the window holds Nimrod's page for a screen nobody at it
# uses a mouse on, so that is the right trade; somebody who keeps other tabs uses the "window" mode, where F11 is theirs.
# Refused while locked, like the chord. GET says which way (null: nothing here to leave), so the page knows it is in one.
FULLSCREEN_PATH = '/fullscreen'
BROWSER_UNIT = os.environ.get('NIMROD_BROWSER_UNIT', 'nimrod-browser.service')


def windowed_flag():
    base = os.environ.get('XDG_RUNTIME_DIR') or f'/run/user/{os.getuid()}'
    return os.path.join(base, 'nimrod', 'windowed')


def browser_mode():
    """The ordinary window's launch mode ('window' / 'fullscreen'), or None when its service is not running. A seam."""
    code, _ = run_tool(['systemctl', '--user', 'is-active', '--quiet', BROWSER_UNIT])
    if code != 0:
        return None
    code, out = run_tool(['systemctl', '--user', 'show', '-p', 'Environment', '--value', BROWSER_UNIT])
    for word in (out or '').replace('"', ' ').split():
        if word.startswith('NIMROD_LAUNCH_MODE='):
            return word.split('=', 1)[1] or None
    return None


def full_screen_way():
    # THE LOGIN MODE FIRST (found on the bench 2026-12-11): an installer started in "window" mode points this helper's
    # kiosk unit at the browser's own service (NIMROD_KIOSK_UNIT=nimrod-browser.service), so `can_leave` is true there too,
    # and the desktop door was chosen: its pause script stops a kiosk that is not running, and the full screen stayed.
    mode = browser_mode()
    if mode == 'fullscreen':
        return None if os.path.exists(windowed_flag()) else 'window'
    if mode == 'window':
        return None          # an ordinary window: only the page's own full screen, which the page leaves itself
    if can_leave():
        return 'desktop'
    return None


def leave_full_screen():
    """-> (ok, reason, way)."""
    if check('locked'):
        return False, 'locked', None
    way = full_screen_way()
    if way == 'desktop':
        ok, reason = go_to_desktop()
        return ok, reason, way
    if way != 'window':
        return False, 'nothing', None
    try:
        write_atomic(windowed_flag(), '1')
        spawn(['systemctl', '--user', 'restart', BROWSER_UNIT], dict(os.environ))
    except OSError:
        return False, 'spawn', way
    return True, None, way


# ---- THE PAGE CRASHED: "AW, SNAP" (2026-11-13) --------------------------------------------------------------------------------
# A crashed page shows Chromium's "Aw, Snap! Something went wrong" until somebody presses Reload. On a screen whose person cannot
# press anything that is a screen in a state only an input can leave (CLAUDE.md's invariant), all night. So this restarts the
# kiosk's service (the launcher brings the page back on "After a restart, open", boot=1) when ALL of these hold:
#   1. the kiosk's service is running (a pause, "Go to the desktop" or "stay out" stopped it on purpose: never undone here);
#   2. the page reported during THIS run of the service (a page that never reports - no policy, an old site - is never touched);
#   3. it has not reported for WATCH_STALE_S (it reports every 60 s);
#   4. Chromium wrote a RENDERER crash report after that last report. Leaving the page for another (Home, a sign-in) writes no
#      crash report, and a crashed video frame inside the page does not stop the page's reports, so neither restarts anything;
#   5. not more than once in WATCH_GAP_S, nor more than WATCH_MAX_PER_HOUR an hour: a page that crashes as it loads is not
#      restarted in a loop (it says so in the journal and waits).
# NOT covered, said here: a page that hangs without crashing (no report is written), and a renderer the kernel kills for memory
# (none seen; it writes no report either).
# ON BY DEFAULT, argued. FOR off: the computer restarting its own browser surprises a person using it. AGAINST, and it decides:
# it acts only after the page has already crashed, so there is nothing left to interrupt; NIMROD_WATCHDOG=0 turns it off.
# THE NUMBERS: 180 s = three missed reports, so a slow minute is not a crash; at most once in 10 minutes and 3 an hour, so a
# page that cannot load is tried three times, not forever. Each is an environment setting.
WATCH_ON = os.environ.get('NIMROD_WATCHDOG', '1') != '0'
WATCH_UNIT = os.environ.get('NIMROD_KIOSK_UNIT', 'nimrod-kiosk.service')
WATCH_STALE_S = int(os.environ.get('NIMROD_WATCHDOG_STALE_S', '180'))
WATCH_GAP_S = int(os.environ.get('NIMROD_WATCHDOG_GAP_S', '600'))
WATCH_MAX_PER_HOUR = int(os.environ.get('NIMROD_WATCHDOG_MAX_PER_HOUR', '3'))
WATCH_EVERY_S = 30
CRASH_DIR = os.path.join(os.environ.get('NIMROD_KIOSK_PROFILE') or os.path.join(os.path.expanduser('~'), '.config', 'chromium'),
                         'Crash Reports')


def is_renderer_dump(path):
    """A crashpad minidump whose process type annotation says renderer. Unreadable: no."""
    try:
        with open(path, 'rb') as f:
            data = f.read(4 * 1024 * 1024)
    except OSError:
        return False
    at = data.find(b'ptype')
    while at >= 0:
        if b'renderer' in data[at:at + 64]:
            return True
        at = data.find(b'ptype', at + 5)
    return False


def newest_renderer_crash(crash_dir=None):
    """The wall-clock time of the newest renderer crash report, or None."""
    best = None
    for sub in ('pending', 'new', 'completed'):
        d = os.path.join(crash_dir or CRASH_DIR, sub)
        try:
            names = os.listdir(d)
        except OSError:
            continue
        for n in names:
            if not n.endswith('.dmp'):
                continue
            p = os.path.join(d, n)
            try:
                t = os.path.getmtime(p)
            except OSError:
                continue
            if (best is None or t > best) and is_renderer_dump(p):
                best = t
    return best


def watchdog_says(s, *, now_mono, unit_active, unit_since_mono, crash_at, restarts, stale_s=None):
    """-> (restart, why). PURE: every fact is handed in."""
    stale_s = WATCH_STALE_S if stale_s is None else stale_s
    if not unit_active:
        return False, 'kiosk-not-running'
    if not s or not isinstance(s.get('heardMono'), (int, float)) or not isinstance(s.get('heard'), (int, float)):
        return False, 'never-reported'
    if unit_since_mono is not None and s['heardMono'] < unit_since_mono:
        return False, 'not-reported-this-run'
    if now_mono - s['heardMono'] <= stale_s:
        return False, 'reporting'
    if crash_at is None or crash_at <= s['heard']:
        return False, 'quiet-but-no-crash'
    recent = [t for t in restarts if now_mono - t < 3600]
    if recent and now_mono - max(recent) < WATCH_GAP_S:
        return False, 'just-restarted'
    if len(recent) >= WATCH_MAX_PER_HOUR:
        return False, 'too-many-this-hour'
    return True, 'page-crashed'


def unit_facts():
    """(active, since) for the kiosk's service: since = when it last started, on the monotonic clock in seconds, or None."""
    code, _ = run_tool(['systemctl', '--user', 'is-active', '--quiet', WATCH_UNIT])
    if code != 0:
        return False, None
    code, out = run_tool(['systemctl', '--user', 'show', '-p', 'ActiveEnterTimestampMonotonic', '--value', WATCH_UNIT])
    try:
        us = int((out or '').strip())
    except ValueError:
        return True, None
    return True, (us / 1e6 if us > 0 else None)


def watchdog_tick(restarts, log=print):
    """One look. Restarts the kiosk when `watchdog_says` does; appends to `restarts` (monotonic seconds). -> why."""
    active, since = unit_facts()
    now = time.monotonic()
    go, why = watchdog_says(read_state(), now_mono=now, unit_active=active, unit_since_mono=since,
                            crash_at=newest_renderer_crash() if active else None, restarts=restarts)
    if why in ('just-restarted', 'too-many-this-hour'):
        log(f'lock helper: the page crashed again and was not restarted ({why}); press Reload, or restart the computer')
    if go:
        restarts.append(now)
        log('lock helper: the page crashed ("Aw, Snap") and stopped reporting; restarting the kiosk')
        run_tool(['systemctl', '--user', 'restart', WATCH_UNIT], timeout=60)
    return why


def watch_forever(stop_event):
    restarts = []
    last_said = None
    def log(m):
        nonlocal last_said
        if m != last_said:            # the same refusal every 30 s is said once
            sys.stderr.write(m + '\n')
            last_said = m
    while not stop_event.wait(WATCH_EVERY_S):
        try:
            watchdog_tick(restarts, log)
        except Exception as err:     # the watchdog never takes the helper down
            log(f'lock helper: watchdog: {err}')


class Handler(BaseHTTPRequestHandler):
    server_version = 'nimrod-lock-helper'

    def log_message(self, fmt, *args):     # one line per request in the journal, never the body
        sys.stderr.write('lock helper: ' + (fmt % args) + '\n')

    def _origin_ok(self):
        o = self.headers.get('Origin')
        return o if o and origin_of(o) in self.server.origins else None

    def _cors(self, origin):
        self.send_header('Access-Control-Allow-Origin', origin)
        self.send_header('Vary', 'Origin')
        self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        # Chromium's Private Network Access preflight (a public site asking a loopback address).
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Access-Control-Max-Age', '600')

    def _reply(self, code, obj=None, origin=None):
        body = b'' if obj is None else json.dumps(obj).encode('utf-8')
        self.send_response(code)
        if origin:
            self._cors(origin)
        if obj is not None:
            self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if body:
            self.wfile.write(body)

    def do_OPTIONS(self):
        origin = self._origin_ok()
        if urlsplit(self.path).path not in PATHS or not origin:
            return self._reply(403, {'ok': False, 'reason': 'origin'})
        self._reply(204, origin=origin)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == AUDIO_PATH:          # unlike the lock's state, what speakers a room has is the site's business only
            origin = self._origin_ok()
            if not origin:
                return self._reply(403, {'ok': False, 'reason': 'origin'})
            a = read_audio()
            if a is None:
                return self._reply(503, {'ok': False, 'reason': 'no-pipewire'}, origin)
            return self._reply(200, public_audio(a), origin)
        if path == DESKTOP_PATH:        # the page asks once whether to show the button: an older helper says 404, so no button
            origin = self._origin_ok()
            if not origin:
                return self._reply(403, {'ok': False, 'reason': 'origin'})
            return self._reply(200, {'ok': can_leave()}, origin)
        if path == FULLSCREEN_PATH:     # which way this computer leaves the launcher's full screen; null = none here
            origin = self._origin_ok()
            if not origin:
                return self._reply(403, {'ok': False, 'reason': 'origin'})
            return self._reply(200, {'ok': True, 'way': full_screen_way()}, origin)
        if path != PATH:
            return self._reply(404, {'ok': False})
        s = read_state()
        self._reply(200, {'state': s, 'fresh': is_fresh(s)}, origin=self._origin_ok())

    def do_POST(self):
        path = urlsplit(self.path).path
        if path not in (PATH, AUDIO_DEFAULT_PATH, DESKTOP_PATH, FULLSCREEN_PATH):
            return self._reply(404, {'ok': False})
        origin = self._origin_ok()
        if not origin:
            return self._reply(403, {'ok': False, 'reason': 'origin'})
        try:
            n = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            n = -1
        if n <= 0 or n > MAX_BODY:
            return self._reply(413 if n > MAX_BODY else 400, {'ok': False, 'reason': 'size'}, origin)
        try:
            body = json.loads(self.rfile.read(n).decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            return self._reply(400, {'ok': False, 'reason': 'json'}, origin)
        if path == FULLSCREEN_PATH:
            if not isinstance(body, dict) or body.get('leave') is not True:
                return self._reply(400, {'ok': False, 'reason': 'shape'}, origin)
            ok, reason, way = leave_full_screen()
            code = 200 if ok else (409 if reason == 'locked' else 503)
            return self._reply(code, {'ok': ok, 'reason': reason, 'way': way}, origin)
        if path == DESKTOP_PATH:
            if not isinstance(body, dict) or body.get('go') is not True:
                return self._reply(400, {'ok': False, 'reason': 'shape'}, origin)
            ok, reason = go_to_desktop()
            return self._reply(200 if ok else (409 if reason == 'locked' else 503), {'ok': ok, 'reason': reason}, origin)
        if path == AUDIO_DEFAULT_PATH:
            if not isinstance(body, dict) or not isinstance(body.get('name'), str) or not body['name']:
                return self._reply(400, {'ok': False, 'reason': 'shape'}, origin)
            ok, reason = set_default_sink(body['name'])
            if not ok:
                return self._reply(409 if reason == 'unknown' else 503, {'ok': False, 'reason': reason}, origin)
            a = read_audio()
            return self._reply(200, public_audio(a) if a else {'ok': True}, origin)
        if not isinstance(body, dict) or not isinstance(body.get('locked'), bool) or not isinstance(body.get('stayOut', False), bool):
            return self._reply(400, {'ok': False, 'reason': 'shape'}, origin)
        locked = body['locked']
        prev = read_state()
        s = {'v': 1, 'locked': locked, 'stayOut': (not locked) and body.get('stayOut', False) is True,
             'at': body.get('at') if isinstance(body.get('at'), (int, float)) else None,
             'heard': time.time(), 'heardMono': time.monotonic(), 'origin': origin_of(origin)}
        data = json.dumps(s)
        write_atomic(runtime_file(), data)
        try:
            write_atomic(state_file(), data)
        except OSError as err:
            self.log_message('could not keep the copy: %s', err)
        keys = None
        if not prev or prev.get('locked') != locked:
            try:
                keys = swap_rc(locked, log=lambda m: sys.stderr.write(m + '\n'))
            except OSError as err:
                keys = f'error: {err}'
                self.log_message('keys: %s', err)
        self._reply(200, {'ok': True, 'locked': s['locked'], 'stayOut': s['stayOut'], 'keys': keys}, origin)


def serve():
    origins = allowed_origins()
    if not origins:
        sys.stderr.write('lock helper: no site origin (set NIMROD_KIOSK_URL or NIMROD_LOCK_ORIGINS); refusing every POST\n')
    # At the helper's own start: the keys as before (see THE LOCKED / OPEN KEYBOARD).
    try:
        swap_rc(False)
    except OSError as err:
        sys.stderr.write(f'lock helper: keys: {err}\n')
    httpd = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    httpd.origins = origins
    def stop(*_):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, stop)
    sys.stderr.write(f'lock helper: on 127.0.0.1:{PORT}{PATH} for {", ".join(sorted(origins)) or "nobody"}\n')
    stop_watch = threading.Event()
    if WATCH_ON:
        threading.Thread(target=watch_forever, args=(stop_watch,), daemon=True).start()
        sys.stderr.write(f'lock helper: "Aw, Snap" watchdog on ({WATCH_UNIT}, {WATCH_STALE_S} s quiet + a renderer crash report)\n')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        stop_watch.set()
        httpd.server_close()


def main(argv):
    if len(argv) >= 2 and argv[0] == '--check' and argv[1] in ('stayout', 'locked'):
        return 0 if check(argv[1]) else 1
    if argv and argv[0] == '--state':
        s = read_state()
        print(json.dumps({'state': s, 'fresh': is_fresh(s)}))
        return 0
    if argv and argv[0] == '--locked-variant' and len(argv) == 2:     # for the installer: print rc.locked.xml
        sys.stdout.write(locked_variant(_read(argv[1]) or ''))
        return 0
    if argv:
        sys.stderr.write('usage: nimrod-lock-helper.py [--check stayout|locked | --state | --locked-variant RC]\n')
        return 2
    serve()
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
