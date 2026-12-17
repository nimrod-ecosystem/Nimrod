#!/usr/bin/env python3
"""nimrod-ha-bridge.py - THE SCREEN'S BRIDGE TO HOME ASSISTANT (row 2.125; the plan is docs/home-assistant-plan.md).

Mike, 2026-10-25: "Home Assistant control - This is something we should really do."

WHY A BRIDGE: the screen loads the site over HTTPS, and most Home Assistant installs answer on plain
http://homeassistant.local:8123, which a browser will not call from an HTTPS page. A page MAY call this computer's own
127.0.0.1 (the lock helper beside this file proves it, with the same Chromium policy). So the page asks this bridge, and
the bridge, on the home network, asks Home Assistant. THE TOKEN LIVES HERE, in a file only this user can read: never in
the web page, never on the platform's server, and never sent back to anybody (the page sees its first and last four
characters, the way the site shows any pass phrase).

WHAT THE PAGE MAY ASK (JSON; every request from the kiosk site's Origin only, like the lock helper's POSTs; nothing at
all from another site, which a browser will not even send - the preflight fails):
    GET  /ha/status                     connected or not, the address, the token's ends, what is ticked
    POST /ha/connect  {url, token}      checks GET <url>/api/ answers "API running." with that token, then keeps both
    POST /ha/forget                     forgets the address, the token and the ticks
    GET  /ha/entities                   the things Home Assistant has that this screen could control (by domain, below)
    POST /ha/choose   {entity_id, on, label?}   tick (with the person's own name for it) or untick a thing
    POST /ha/settings {allowDoors, allowSirens, climateMin, climateMax, climateStep}   "Allow doors and locks" (off),
                                        "Allow sirens" (off; SIRENS below); the thermostat's
                                        range and step on this screen (null: the thermostat's own; see THERMOSTATS)
    GET  /ha/states                     the ticked things, as they are now
    POST /ha/call     {entity_id, action}       one of that thing's actions (ACTIONS); ticked things only

HOME ASSISTANT'S REST API (checked against its documentation, 2026-10-25): `Authorization: Bearer <token>`;
`GET /api/` -> {"message": "API running."}; `GET /api/states` -> [{entity_id, state, attributes, ...}];
`POST /api/services/<domain>/<service>` with {"entity_id": ...} waits for the action and returns the changed states.
The WebSocket API (live state) is the next step; until then the page asks /ha/states every few seconds.

WHAT IT WILL NOT DO, each a default argued in the plan, not a rule: control a thing nobody ticked; control a door, a
lock or a cover unless "Allow doors and locks" is on; anything but the listed actions (no arbitrary service calls);
listen anywhere but 127.0.0.1.

HARD-CODED, each with its reason:
    port 8766     beside the lock helper's 8765; free on both Pis (8080 is the old dashboard). NIMROD_HA_PORT moves it.
    5 s           how long a call to Home Assistant may take before the page is told it did not answer: a lamp that
                  has not changed in five seconds is not going to.
    4096 bytes    the page sends an address and a token at most; anything bigger is not the page.

THERMOSTATS (2026-11-29, Code note HH: the Dial already has a thermostat screen and nothing could set one). A thermostat
(`climate`) has two actions, `warmer` and `cooler`: one step from the target it has now, sent as Home Assistant's
`climate.set_temperature` (checked against its climate pages 2026-11-29: `temperature` for one target, or
`target_temp_low` with `target_temp_high` in heat-and-cool mode, both moved together). Neither can be a fixed (service,
data) pair like the others, because the new target depends on the old one, so /ha/call reads the thermostat first.
  THE RANGE AND THE STEP ARE SETTINGS, NOT NUMBERS HERE (Rule 1). Unset (null), they are the thermostat's own: its
  `min_temp` and `max_temp`, and its `target_temp_step`. Argued: a narrower range protects somebody who cannot undo a
  mistaken press, and the household can set one (climateMin, climateMax); but a range Code picked would be wrong in half the
  homes (Celsius or Fahrenheit, a cold house or a hot one), and the thermostat's own limits are what every other remote allows.
  The ONE number here: a step of 1 degree when the thermostat gives none (Home Assistant's pages give no default step):
  a whole degree is a change a person can see on any thermostat. climateStep changes it.
  A press past the range does not call Home Assistant and says "as warm as this screen may set" (or cool).
  ON AND OFF ARE LEFT OUT, as a default. Which mode `climate.turn_on` comes back in is the integration's choice (Home
  Assistant's developer page), so "Off" from a screen could leave the heating off with no sure way back from the same
  screen; in a room where the person cannot fix it, that costs more than a lamp left on. Adding them is one entry.

Stdlib only (python3 on Raspberry Pi OS). Tested by test_ha_bridge.py next to it, against web/tools/pretend_home_assistant.py.
"""
import json
import os
import signal
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

PORT = int(os.environ.get('NIMROD_HA_PORT', '8766'))
TIMEOUT_S = 5
MAX_BODY = 4096

# The things a screen may control, and what each may do: action -> (service, extra data). The first version's set
# (docs/home-assistant-plan.md "The first actions"); DOORS only with "Allow doors and locks".
ACTIONS = {
    'light': {'on': ('turn_on', {}), 'off': ('turn_off', {}), 'toggle': ('toggle', {}),
              'brighter': ('turn_on', {'brightness_step_pct': 20}), 'dimmer': ('turn_on', {'brightness_step_pct': -20})},
    'fan': {'on': ('turn_on', {}), 'off': ('turn_off', {}), 'toggle': ('toggle', {})},
    'switch': {'on': ('turn_on', {}), 'off': ('turn_off', {}), 'toggle': ('toggle', {})},
    # (row 2.143, 2026-11-02: Music Assistant's speakers are ordinary media players here) the next and previous track too.
    'media_player': {'on': ('turn_on', {}), 'off': ('turn_off', {}), 'louder': ('volume_up', {}), 'quieter': ('volume_down', {}),
                     'pause': ('media_play_pause', {}), 'next': ('media_next_track', {}), 'previous': ('media_previous_track', {})},
    'scene': {'on': ('turn_on', {})},
    # A thermostat's actions are worked out from its target now (THERMOSTATS above): `climate_target` does it.
    'climate': {'warmer': ('set_temperature', {'step': 1}), 'cooler': ('set_temperature', {'step': -1})},
}
CLIMATE_STEP_IF_NONE = 1
# SIRENS (2026-12-17, notes KD and KE, Mike's rulings rows 2.640 and 2.642: no siren or loud alarm by default, above all
# when somebody in the house cannot get away from the noise). A siren is not a domain this bridge controls at all; but a
# camera's "Siren on event" is an ordinary switch, and switching it on makes the camera sound its siren at every
# detection. So any thing whose id has "siren" in it is treated like a door: it can be ticked and called only with
# "Allow sirens" on (allowSirens, off). Who wants it: a household using its cameras as a burglar alarm. Why only
# "siren" and not "alarm": "alarm" is also a lamp called "alarm clock"; a siren is never anything else.
LOUD_WORDS = ('siren',)


def loud(eid):
    """True for a thing that makes a camera's or an alarm's siren sound (by its id). PURE."""
    obj = str(eid or '').split('.', 1)[-1].lower()
    return any(w in obj for w in LOUD_WORDS)


DOORS = {
    'lock': {'lock': ('lock', {}), 'unlock': ('unlock', {})},
    'cover': {'open': ('open_cover', {}), 'close': ('close_cover', {}), 'stop': ('stop_cover', {})},
}


def config_path():
    p = os.environ.get('NIMROD_HA_CONFIG')
    if p:
        return p
    base = os.environ.get('XDG_CONFIG_HOME') or os.path.join(os.path.expanduser('~'), '.config')
    return os.path.join(base, 'nimrod', 'home-assistant.json')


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
    raw = os.environ.get('NIMROD_HA_ORIGINS', '').strip()
    if raw:
        return {o for o in (origin_of(x.strip()) for x in raw.split(',')) if o}
    o = origin_of(os.environ.get('NIMROD_KIOSK_URL', ''))
    return {o} if o else set()


def read_config():
    try:
        with open(config_path(), encoding='utf-8') as f:
            c = json.load(f)
        return c if isinstance(c, dict) else {}
    except (OSError, ValueError):
        return {}


def write_config(c):
    path = config_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix='.ha-', dir=os.path.dirname(path))
    try:
        try:
            os.chmod(tmp, 0o600)      # the token: this user only
        except OSError:
            pass
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(c, f, indent=1)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def token_hint(token):
    t = str(token or '')
    return f'{t[:4]}…{t[-4:]}' if len(t) > 12 else ('set' if t else '')


def clean_url(url):
    """The Home Assistant address, as scheme://host[:port] with no path. None: not an http(s) address."""
    try:
        u = urlsplit(str(url or '').strip())
    except ValueError:
        return None
    if u.scheme not in ('http', 'https') or not u.hostname:
        return None
    return f'{u.scheme}://{u.netloc}'


def actions_for(domain, allow_doors=False):
    if domain in ACTIONS:
        return ACTIONS[domain]
    if allow_doors and domain in DOORS:
        return DOORS[domain]
    return None


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v else None


def climate_setting(v):
    """A thermostat setting as kept: a number, or None for "the thermostat's own"."""
    n = _num(v)
    return None if n is None or abs(n) > 1000 else n


def kept_settings(cfg):
    """The screen's own settings, carried over when it connects again (the address and token are replaced, these are not)."""
    return {'allowDoors': bool(cfg.get('allowDoors')), 'allowSirens': bool(cfg.get('allowSirens')),
            **{k: climate_setting(cfg.get(k)) for k in ('climateMin', 'climateMax', 'climateStep')}}


def climate_target(attrs, direction, cfg):
    """The data for climate.set_temperature one step warmer (+1) or cooler (-1), or (None, why). PURE (THERMOSTATS)."""
    a = attrs or {}
    step = climate_setting(cfg.get('climateStep')) or _num(a.get('target_temp_step')) or CLIMATE_STEP_IF_NONE
    step = abs(step)
    lo, hi = _num(a.get('min_temp')), _num(a.get('max_temp'))
    mine_lo, mine_hi = climate_setting(cfg.get('climateMin')), climate_setting(cfg.get('climateMax'))
    if mine_lo is not None:
        lo = mine_lo if lo is None else max(lo, mine_lo)
    if mine_hi is not None:
        hi = mine_hi if hi is None else min(hi, mine_hi)
    limit = 'as warm as this screen may set' if direction > 0 else 'as cool as this screen may set'

    def moved(t):
        n = round(t + direction * step, 2)
        if direction > 0 and hi is not None and n > hi:
            n = max(t, hi)
        if direction < 0 and lo is not None and n < lo:
            n = min(t, lo)
        return n

    t = _num(a.get('temperature'))
    if t is not None:
        n = moved(t)
        return ({'temperature': n}, '') if n != t else (None, limit)
    low, high = _num(a.get('target_temp_low')), _num(a.get('target_temp_high'))
    if low is not None and high is not None:
        # Heat and cool: both ends move together, by the same amount, so the gap between them stays.
        edge = high if direction > 0 else low
        d = moved(edge) - edge
        if not d:
            return None, limit
        return {'target_temp_low': round(low + d, 2), 'target_temp_high': round(high + d, 2)}, ''
    return None, 'this thermostat has no temperature to set'


class HAError(Exception):
    def __init__(self, reason, status=502):
        super().__init__(reason)
        self.reason, self.status = reason, status


def ha(url, token, method, path, body=None):
    """One request to Home Assistant. Returns the parsed JSON; raises HAError with words a person can read."""
    data = json.dumps(body).encode('utf-8') if body is not None else None
    req = urllib.request.Request(url + path, data=data, method=method,
                                 headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
            raw = r.read()
    except urllib.error.HTTPError as e:
        if e.code == 401:
            raise HAError('Home Assistant refused the token', 401)
        if e.code == 404:
            raise HAError('Home Assistant does not have that', 404)
        raise HAError(f'Home Assistant answered {e.code}', 502)
    except (urllib.error.URLError, OSError, ValueError):
        raise HAError('Home Assistant did not answer at that address', 504)
    try:
        return json.loads(raw.decode('utf-8') or 'null')
    except ValueError:
        raise HAError('Home Assistant answered with something that is not JSON', 502)


def entity_row(s, cfg):
    eid = s.get('entity_id', '')
    domain = eid.split('.', 1)[0]
    chosen = (cfg.get('chosen') or {}).get(eid)
    attrs = s.get('attributes') or {}
    acts = actions_for(domain, cfg.get('allowDoors'))
    if acts and loud(eid) and not cfg.get('allowSirens'):
        acts = None                     # (SIRENS) not offered, and not callable, until "Allow sirens" is on
    row = {'entity_id': eid, 'domain': domain, 'name': attrs.get('friendly_name') or eid, 'state': s.get('state'),
           'ticked': bool(chosen), 'label': (chosen or {}).get('label') or '', 'actions': sorted(acts) if acts else []}
    if 'brightness' in attrs:
        row['brightness'] = attrs.get('brightness')
    # (row 2.143) What a speaker is playing, for the screen to say (a Music Assistant player or any media player). Only
    # the title and the artist, as short text: nothing else from Home Assistant reaches the page.
    if domain == 'media_player':
        for k, out in (('media_title', 'title'), ('media_artist', 'artist')):
            v = attrs.get(k)
            if isinstance(v, str) and v.strip():
                row[out] = v.strip()[:120]
    # (THERMOSTATS) What a thermostat is set to and what the room is, as numbers only.
    if domain == 'climate':
        for k, out in (('current_temperature', 'now'), ('temperature', 'target'), ('target_temp_low', 'low'),
                       ('target_temp_high', 'high'), ('min_temp', 'min'), ('max_temp', 'max')):
            n = _num(attrs.get(k))
            if n is not None:
                row[out] = n
        act = attrs.get('hvac_action')
        if isinstance(act, str) and act.isascii() and len(act) <= 20:
            row['doing'] = act
    return row


class Handler(BaseHTTPRequestHandler):
    server_version = 'nimrod-ha-bridge'

    def log_message(self, fmt, *args):      # one line per request, never a body (it may hold the token)
        sys.stderr.write('ha bridge: %s %s\n' % (self.command, urlsplit(self.path).path))

    def _origin_ok(self):
        o = self.headers.get('Origin')
        return o if o and origin_of(o) in self.server.origins else None

    def _reply(self, code, obj=None, origin=None):
        body = json.dumps(obj if obj is not None else {}).encode('utf-8')
        self.send_response(code)
        if origin:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
            self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.send_header('Access-Control-Max-Age', '600')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self, origin):
        n = int(self.headers.get('Content-Length') or 0)
        if n > MAX_BODY:
            self._reply(413, {'ok': False, 'reason': 'too big'}, origin)
            return None
        try:
            b = json.loads(self.rfile.read(n).decode('utf-8') or '{}')
        except ValueError:
            self._reply(400, {'ok': False, 'reason': 'not JSON'}, origin)
            return None
        if not isinstance(b, dict):
            self._reply(400, {'ok': False, 'reason': 'not an object'}, origin)
            return None
        return b

    def do_OPTIONS(self):
        origin = self._origin_ok()
        if not origin or not urlsplit(self.path).path.startswith('/ha/'):
            return self._reply(403, {'ok': False, 'reason': 'origin'})
        self._reply(204, origin=origin)

    def do_GET(self):
        origin = self._origin_ok()
        if not origin:
            return self._reply(403, {'ok': False, 'reason': 'origin'})
        path = urlsplit(self.path).path
        cfg = read_config()
        try:
            if path == '/ha/status':
                return self._reply(200, {'ok': True, 'connected': bool(cfg.get('url') and cfg.get('token')),
                                         'url': cfg.get('url') or '', 'token': token_hint(cfg.get('token')),
                                         'allowDoors': bool(cfg.get('allowDoors')), 'allowSirens': bool(cfg.get('allowSirens')),
                                         'chosen': {k: v.get('label', '') for k, v in (cfg.get('chosen') or {}).items()}}, origin)
            if not (cfg.get('url') and cfg.get('token')):
                return self._reply(409, {'ok': False, 'reason': 'not connected'}, origin)
            if path == '/ha/entities':
                states = ha(cfg['url'], cfg['token'], 'GET', '/api/states') or []
                rows = [entity_row(s, cfg) for s in states if isinstance(s, dict)]
                return self._reply(200, {'ok': True, 'entities': [r for r in rows if r['actions']]}, origin)
            if path == '/ha/states':
                chosen = cfg.get('chosen') or {}
                states = ha(cfg['url'], cfg['token'], 'GET', '/api/states') or []
                rows = [entity_row(s, cfg) for s in states if isinstance(s, dict) and s.get('entity_id') in chosen]
                return self._reply(200, {'ok': True, 'states': rows}, origin)
        except HAError as e:
            return self._reply(e.status, {'ok': False, 'reason': e.reason}, origin)
        self._reply(404, {'ok': False, 'reason': 'no such thing'}, origin)

    def do_POST(self):
        origin = self._origin_ok()
        if not origin:
            return self._reply(403, {'ok': False, 'reason': 'origin'})
        path = urlsplit(self.path).path
        b = self._body(origin)
        if b is None:
            return
        with self.server.lock:
            cfg = read_config()
            try:
                if path == '/ha/connect':
                    url, token = clean_url(b.get('url')), str(b.get('token') or '').strip()
                    if not url or not token:
                        return self._reply(400, {'ok': False, 'reason': 'an address (http:// or https://) and a token, please'}, origin)
                    got = ha(url, token, 'GET', '/api/')
                    if not (isinstance(got, dict) and got.get('message') == 'API running.'):
                        return self._reply(502, {'ok': False, 'reason': 'that address answered, but not as Home Assistant'}, origin)
                    keep = {'url': url, 'token': token, 'chosen': cfg.get('chosen') if cfg.get('url') == url else {},
                            **kept_settings(cfg)}
                    write_config(keep)
                    return self._reply(200, {'ok': True, 'url': url, 'token': token_hint(token)}, origin)
                if path == '/ha/forget':
                    try:
                        os.unlink(config_path())
                    except OSError:
                        pass
                    return self._reply(200, {'ok': True}, origin)
                if path == '/ha/settings':
                    if 'allowDoors' in b:
                        # Turned off, a door ticked before stays named but cannot be called (/ha/call checks it).
                        cfg['allowDoors'] = b.get('allowDoors') is True
                    if 'allowSirens' in b:
                        cfg['allowSirens'] = b.get('allowSirens') is True   # (SIRENS) on only for a real true
                    for k in ('climateMin', 'climateMax', 'climateStep'):
                        if k in b:
                            cfg[k] = climate_setting(b.get(k))
                            if k == 'climateStep' and cfg[k] is not None and cfg[k] <= 0:
                                cfg[k] = None
                    if any(k in b for k in ('allowDoors', 'allowSirens', 'climateMin', 'climateMax', 'climateStep')):
                        write_config(cfg)
                    return self._reply(200, {'ok': True, 'allowDoors': bool(cfg.get('allowDoors')),
                                             'allowSirens': bool(cfg.get('allowSirens')),
                                             **{k: cfg.get(k) for k in ('climateMin', 'climateMax', 'climateStep')}}, origin)
                if not (cfg.get('url') and cfg.get('token')):
                    return self._reply(409, {'ok': False, 'reason': 'not connected'}, origin)
                if path == '/ha/choose':
                    eid = str(b.get('entity_id') or '')
                    domain = eid.split('.', 1)[0]
                    if '.' not in eid or not actions_for(domain, True):
                        return self._reply(400, {'ok': False, 'reason': 'not a thing this screen can control'}, origin)
                    if loud(eid) and b.get('on') is not False and not cfg.get('allowSirens'):
                        return self._reply(403, {'ok': False, 'reason': 'sirens are off on this screen'}, origin)
                    chosen = dict(cfg.get('chosen') or {})
                    if b.get('on') is False:
                        chosen.pop(eid, None)
                    else:
                        chosen[eid] = {'label': str(b.get('label') or '').strip()[:60]}
                    cfg['chosen'] = chosen
                    write_config(cfg)
                    return self._reply(200, {'ok': True, 'chosen': {k: v.get('label', '') for k, v in chosen.items()}}, origin)
                if path == '/ha/call':
                    eid, action = str(b.get('entity_id') or ''), str(b.get('action') or '')
                    if eid not in (cfg.get('chosen') or {}):
                        return self._reply(403, {'ok': False, 'reason': 'that thing is not ticked for this screen'}, origin)
                    domain = eid.split('.', 1)[0]
                    acts = actions_for(domain, cfg.get('allowDoors'))
                    if not acts:
                        return self._reply(403, {'ok': False, 'reason': 'doors and locks are off on this screen'}, origin)
                    if loud(eid) and not cfg.get('allowSirens'):
                        # Ticked before the setting was turned off: still named, never called (like a door).
                        return self._reply(403, {'ok': False, 'reason': 'sirens are off on this screen'}, origin)
                    if action not in acts:
                        return self._reply(400, {'ok': False, 'reason': f'{domain} cannot "{action}"'}, origin)
                    service, extra = acts[action]
                    if domain == 'climate':
                        now = ha(cfg['url'], cfg['token'], 'GET', f'/api/states/{eid}') or {}
                        extra, why = climate_target(now.get('attributes') if isinstance(now, dict) else {},
                                                    extra.get('step', 0), cfg)
                        if extra is None:
                            return self._reply(200, {'ok': True, 'entity_id': eid, 'action': action, 'unchanged': why}, origin)
                    ha(cfg['url'], cfg['token'], 'POST', f'/api/services/{domain}/{service}', {'entity_id': eid, **extra})
                    return self._reply(200, {'ok': True, 'entity_id': eid, 'action': action}, origin)
            except HAError as e:
                return self._reply(e.status, {'ok': False, 'reason': e.reason}, origin)
        self._reply(404, {'ok': False, 'reason': 'no such thing'}, origin)


def make_server(port=PORT, origins=None):
    httpd = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    httpd.origins = allowed_origins() if origins is None else set(origins)
    httpd.lock = threading.Lock()
    return httpd


# ---- SETTING IT UP FROM A TERMINAL (over ssh). The bridge is on the screen's own 127.0.0.1, so a page on another
# computer cannot reach it; the first version is set up here, and the page only reads and calls. ----
CLI_HELP = """nimrod-ha-bridge.py                      run the bridge (what the user unit does)
nimrod-ha-bridge.py --connect URL        connect to Home Assistant at URL; the token is read from NIMROD_HA_TOKEN,
                                         else asked for (never on the command line, where it would be in the history)
nimrod-ha-bridge.py --status             connected or not, the address, the token's ends, what is ticked
nimrod-ha-bridge.py --list               the things there are to control, ticked ones marked *
nimrod-ha-bridge.py --tick ENTITY [NAME...]   let this screen control it, under that name
nimrod-ha-bridge.py --untick ENTITY
nimrod-ha-bridge.py --allow-doors on|off "Allow doors and locks" (off)
nimrod-ha-bridge.py --allow-sirens on|off "Allow sirens" (off): a camera's siren switch, ticked and called only with it on
nimrod-ha-bridge.py --thermostat LOW HIGH [STEP]   the lowest and highest a thermostat may be set from this screen, and
                                         the step; "-" for the thermostat's own (the starting value of all three)
nimrod-ha-bridge.py --forget             forget the address, the token and the ticks"""


def cli(argv, out=print, read_token=None):
    """The terminal commands. Returns an exit status; `out` and `read_token` are for the tests."""
    cmd, args = argv[0], argv[1:]
    cfg = read_config()
    try:
        if cmd == '--connect':
            url = clean_url(args[0] if args else '')
            if not url:
                out('an address, please: --connect http://homeassistant.local:8123')
                return 2
            token = os.environ.get('NIMROD_HA_TOKEN') or (read_token or (lambda: __import__('getpass').getpass('Long-lived access token: ')))()
            token = str(token or '').strip()
            got = ha(url, token, 'GET', '/api/')
            if not (isinstance(got, dict) and got.get('message') == 'API running.'):
                out('that address answered, but not as Home Assistant')
                return 1
            write_config({'url': url, 'token': token, 'chosen': cfg.get('chosen') if cfg.get('url') == url else {},
                          **kept_settings(cfg)})
            out(f'connected to {url} (token {token_hint(token)})')
            return 0
        if cmd == '--status':
            out(f'connected: {"yes" if cfg.get("url") and cfg.get("token") else "no"}  address: {cfg.get("url") or "-"}  '
                f'token: {token_hint(cfg.get("token")) or "-"}  doors and locks: {"on" if cfg.get("allowDoors") else "off"}')
            for eid, v in (cfg.get('chosen') or {}).items():
                out(f'  * {eid}  "{v.get("label", "")}"')
            return 0
        if cmd == '--forget':
            try:
                os.unlink(config_path())
            except OSError:
                pass
            out('forgotten')
            return 0
        if cmd == '--allow-doors':
            cfg['allowDoors'] = (args[:1] == ['on'])
            write_config(cfg)
            out(f'doors and locks: {"on" if cfg["allowDoors"] else "off"}')
            return 0
        if cmd == '--allow-sirens':
            cfg['allowSirens'] = (args[:1] == ['on'])
            write_config(cfg)
            out(f'sirens: {"on" if cfg["allowSirens"] else "off"}')
            return 0
        if cmd == '--thermostat':
            if len(args) not in (2, 3):
                out('--thermostat LOW HIGH [STEP], each a number or "-" for the thermostat\'s own')
                return 2
            vals = []
            for a in args + ['-'] * (3 - len(args)):
                try:
                    vals.append(None if a == '-' else climate_setting(float(a)))
                except ValueError:
                    out(f'not a number: {a}')
                    return 2
            if vals[2] is not None and vals[2] <= 0:
                vals[2] = None
            cfg.update(dict(zip(('climateMin', 'climateMax', 'climateStep'), vals)))
            write_config(cfg)
            out('thermostat: ' + '  '.join(f'{n} {v:g}' if v is not None else f'{n}: the thermostat\'s own'
                                           for n, v in zip(('low', 'high', 'step'), vals)))
            return 0
        if not (cfg.get('url') and cfg.get('token')):
            out('not connected: --connect URL first')
            return 1
        if cmd == '--list':
            for s in ha(cfg['url'], cfg['token'], 'GET', '/api/states') or []:
                r = entity_row(s, cfg) if isinstance(s, dict) else None
                if r and actions_for(r['domain'], True):
                    need = '   (needs --allow-sirens on)' if loud(r['entity_id']) and not cfg.get('allowSirens') else '   (needs --allow-doors on)'
                    out(f'{"*" if r["ticked"] else " "} {r["entity_id"]:<34} {r["name"]:<24} {r["state"]}'
                        + ('' if r['actions'] else need))
            return 0
        if cmd in ('--tick', '--untick'):
            eid = args[0] if args else ''
            if '.' not in eid or not actions_for(eid.split('.', 1)[0], True):
                out('not a thing this screen can control (see --list)')
                return 2
            if cmd == '--tick' and loud(eid) and not cfg.get('allowSirens'):
                out('a siren: --allow-sirens on first (it is off, so nothing sounds one by accident)')
                return 2
            chosen = dict(cfg.get('chosen') or {})
            if cmd == '--untick':
                chosen.pop(eid, None)
            else:
                chosen[eid] = {'label': ' '.join(args[1:]).strip()[:60]}
            cfg['chosen'] = chosen
            write_config(cfg)
            out(f'{"ticked" if cmd == "--tick" else "unticked"}: {eid}')
            return 0
    except HAError as e:
        out(e.reason)
        return 1
    out(CLI_HELP)
    return 2


def main(argv):
    if argv:
        return cli(argv)
    httpd = make_server()
    if not httpd.origins:
        sys.stderr.write('ha bridge: no site origin (set NIMROD_KIOSK_URL or NIMROD_HA_ORIGINS); refusing every request\n')

    def stop(*_):
        threading.Thread(target=httpd.shutdown, daemon=True).start()
    signal.signal(signal.SIGTERM, stop)
    sys.stderr.write(f'ha bridge: on 127.0.0.1:{httpd.server_address[1]} for {", ".join(sorted(httpd.origins)) or "nobody"}\n')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
