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
    POST /ha/light    {entity_id, look}         a ticked light's color, or back as it was (LIGHTS THAT FOLLOW)
    POST /ha/show     {status}                  the status light: 'emergency' | 'call' | 'dnd' | null (THE STATUS LIGHT)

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
import time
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

# THE STATUS LIGHT (2026-12-17; Mike: "I could use one of those to show statuses ... as well as his screen", then "build the
# status light"; it supersedes note KE 3's emergency light). One Home Assistant light beside this screen shows what the
# screen's person is in, in a steady colour, so it reads from across the room without the screen:
#   POST /ha/show {status}   'emergency' | 'call' | 'dnd' | null (nothing). The page sends it when its state changes.
# OFF UNTIL SOMEBODY PICKS THE LIGHT (`--status-light`), because a light that changes colour by itself, unexplained, startles
# and puzzles; the person or the household who picks it knows what the colours mean.
# BACK AS IT WAS: before the first colour, the light's own state is kept as a Home Assistant scene (scene.create with
# snapshot_entities, checked against Home Assistant's scene page 2026-12-17), and "nothing" turns that scene on again.
# If the snapshot fails, the colour is still shown (an emergency matters more than the lamp's old colour) and "nothing"
# turns the light off. Which status is showing is kept in the config file, so a restarted bridge still puts it back.
# STEADY, NEVER BLINKING: the flash settings protect people a flashing light can hurt; a blink is not offered here.
# THE NUMBERS, each a setting with its reason:
#   order         emergency, then a call, then Do not disturb: the light can show one, so the one that needs somebody most.
#   colours       red for an emergency (what every alarm uses), blue for a call (the colour most phones give a call), amber
#                 for Do not disturb (a "wait" that is not an alarm). `--status-colour` changes each.
#   brightness    60 %: the colour reads across a room by day, without lighting a dark bedroom like a floodlight.
STATUSES = ('emergency', 'call', 'dnd')
STATUS_COLOURS = {'emergency': [255, 0, 0], 'call': [0, 90, 255], 'dnd': [255, 150, 0]}
STATUS_BRIGHTNESS = 60
COLOUR_MODES = {'hs', 'rgb', 'rgbw', 'rgbww', 'xy'}


def clean_rgb(v):
    """[r, g, b] with each 0-255, or None. PURE."""
    if isinstance(v, (list, tuple)) and len(v) == 3 and all(isinstance(x, int) and not isinstance(x, bool) and 0 <= x <= 255 for x in v):
        return [int(x) for x in v]
    return None


def status_light(cfg):
    """This screen's status light as used: {entity_id, brightness, colours}, or None when none is picked. PURE."""
    sl = cfg.get('statusLight') if isinstance(cfg.get('statusLight'), dict) else None
    eid = str((sl or {}).get('entity_id') or '')
    if not eid.startswith('light.'):
        return None
    b = sl.get('brightness')
    b = int(b) if isinstance(b, (int, float)) and not isinstance(b, bool) and 1 <= b <= 100 else STATUS_BRIGHTNESS
    mine = sl.get('colours') if isinstance(sl.get('colours'), dict) else {}
    return {'entity_id': eid, 'brightness': b,
            'colours': {k: clean_rgb(mine.get(k)) or list(STATUS_COLOURS[k]) for k in STATUSES}}


def status_scene(eid):
    """The scene the light's own state is kept in: scene.nimrod_status_<the light's name>. PURE."""
    obj = ''.join(c if c.isascii() and (c.isalnum() or c == '_') else '_' for c in eid.split('.', 1)[-1].lower())
    return 'nimrod_status_' + obj


def show_status(cfg, status):
    """Show `status` on the status light (or put it back for None). Changes and writes cfg. Returns the reply. Raises HAError."""
    sl = status_light(cfg)
    if not sl:
        return {'ok': True, 'shown': None, 'why': 'no status light on this screen'}
    showing = cfg.get('statusShowing') if cfg.get('statusShowing') in STATUSES else None
    if status == showing:
        return {'ok': True, 'shown': status, 'unchanged': True}
    eid, sid = sl['entity_id'], status_scene(sl['entity_id'])
    if status is None:
        owed = eid in (cfg.get('cueOwed') or [])
        if cfg.get('statusSnapped'):
            ha(cfg['url'], cfg['token'], 'POST', '/api/services/scene/turn_on', {'entity_id': f'scene.{sid}'})
        else:
            ha(cfg['url'], cfg['token'], 'POST', '/api/services/light/turn_off', {'entity_id': eid})
        cfg['statusShowing'], cfg['statusSnapped'] = None, False
        write_config(cfg)
        if owed:                       # its cue let go while the status showed: now it can go back as well
            show_light(cfg, eid, None)
        return {'ok': True, 'shown': None}
    if showing is None:
        try:
            ha(cfg['url'], cfg['token'], 'POST', '/api/services/scene/create', {'scene_id': sid, 'snapshot_entities': [eid]})
            cfg['statusSnapped'] = True
        except HAError:
            cfg['statusSnapped'] = False
    now = ha(cfg['url'], cfg['token'], 'GET', f'/api/states/{eid}') or {}
    modes = set(((now.get('attributes') or {}) if isinstance(now, dict) else {}).get('supported_color_modes') or [])
    data = {'entity_id': eid, 'brightness_pct': sl['brightness']}
    if modes & COLOUR_MODES:
        data['rgb_color'] = sl['colours'][status]     # a light with no colour just comes on: "something is going on"
    ha(cfg['url'], cfg['token'], 'POST', '/api/services/light/turn_on', data)
    cfg['statusShowing'] = status
    write_config(cfg)
    return {'ok': True, 'shown': status}


# LIGHTS THAT FOLLOW (2026-12-27, row 2.850; web/client/light_cues.js decides what each light shows and argues how often).
#   POST /ha/light {entity_id, look, mind}   look: {color: "#rrggbb", brightness: 1-100} | {off: true} | null (back as it was)
# TICKED LIGHTS ONLY, like every other action. BACK AS IT WAS: kept as a scene before the first color, as the status light is,
# under its own name, so a status shown over a cue goes back to the cue. Which lights are colored is in the config file
# (`cueLit`: light -> was it kept), so a restarted page or bridge still puts them back; written only when that changes.
# THE STATUS LIGHT WINS on a light both use: the answer is shown: false, and when to ask again.
# LIGHT_GAP_S, NOT A SETTING: a light changes at most every half second whatever a page asks, which is the fastest choice the
# page offers. A flash is two opposing changes, so this is one flash a second; the published ceiling (WCAG) is three. It is
# here as well because two tabs, or a page gone wrong, would otherwise add up. "Back as it was" waits its turn instead of
# being refused, because the page that asked may be gone.
#
# *** A PERSON'S HAND WINS (2026-12-29, for a bedtime song: a light somebody turns on themselves stays on). *** With `mind: true` the
# bridge first looks whether the light is still as it was last told. If somebody turned it on or off, or clearly up or down, at the
# wall, in an app or on a screen, nothing is sent, the light is no longer ours (so nothing puts it back later either), and the
# answer says why: 'person'. Not seen: a new color at the same brightness, and a change of HAND_PCT or less.
#   HAND_PCT 12   what a light reports is a point or so off what it was told, and a cheap one more. Less would take that for a hand;
#                 more would miss somebody turning a dim light up a little.
#   LAG_S 5       a light may still report the look before this one for a moment, or be on its way between the two.
# {off: true, keep: true}: turn it off, and that is how it stays: it is not ours afterwards.
LIGHT_GAP_S = 0.5
HAND_PCT = 12
LAG_S = 5.0
STATUS_WAIT_MS = 5000      # how soon a cue the status light is holding back is asked again: a glance, not a queue


def cue_data(look):
    """The data for light.turn_on, {} for off, or None when `look` is not one. PURE."""
    if not isinstance(look, dict):
        return None
    if look.get('off') is True:
        return {}
    c, b = look.get('color'), look.get('brightness')
    if not (isinstance(c, str) and len(c) == 7 and c[0] == '#' and all(x in '0123456789abcdefABCDEF' for x in c[1:])):
        return None
    if isinstance(b, bool) or not isinstance(b, int) or not 1 <= b <= 100:
        return None
    return {'brightness_pct': b, 'rgb_color': [int(c[i:i + 2], 16) for i in (1, 3, 5)]}


def let_go(cfg, eid, told):
    """The light is not ours any more, and stays as it is. Changes and writes cfg. Returns the reply for "a person has it"."""
    cfg['cueLit'] = {k: v for k, v in (cfg.get('cueLit') or {}).items() if k != eid}
    cfg['cueOwed'] = [e for e in (cfg.get('cueOwed') or []) if e != eid]
    told.pop(eid, None)
    write_config(cfg)
    return {'ok': True, 'shown': False, 'why': 'person'}


def by_hand(state, told, now):
    """Did a person change this light since it was told? `state`: Home Assistant's; `told`: {'look', 'before', 'at'}. PURE."""
    s = state.get('state') if isinstance(state, dict) else None
    if not told or s not in ('on', 'off'):
        return False                   # never told by this bridge, or not answering: nothing to compare
    looks = [told['look']] + ([told['before']] if told.get('before') and now - told['at'] < LAG_S else [])
    if s == 'off':
        return not any(x.get('off') for x in looks)
    lit = [x['brightness'] for x in looks if not x.get('off')]
    if not lit:
        return True
    b = (state.get('attributes') or {}).get('brightness')
    if isinstance(b, bool) or not isinstance(b, (int, float)):
        return False                   # a light that cannot dim: on is on
    if len(lit) < len(looks):
        lit.append(0)                  # on its way to or from off
    return not min(lit) - HAND_PCT <= b * 100 / 255 <= max(lit) + HAND_PCT


def show_light(cfg, eid, look, told=None, mind=False):
    """Show `look` on light `eid`, or put it back for None. Changes and writes cfg. Returns the reply. Raises HAError.
    `told`: light -> what it was last told (this server's memory); `mind`: leave it alone if a person has changed it since."""
    told = {} if told is None else told
    lit = dict(cfg.get('cueLit') or {})
    busy = cfg.get('statusShowing') in STATUSES and (status_light(cfg) or {}).get('entity_id') == eid
    owed = [e for e in (cfg.get('cueOwed') or []) if e != eid]
    sid = status_scene(eid).replace('nimrod_status_', 'nimrod_cue_', 1)
    if look is None:
        if eid not in lit:
            return {'ok': True, 'shown': None, 'unchanged': True}
        if busy:                       # the status is over it; show_status(None) finishes this
            cfg['cueOwed'] = owed + [eid]
            write_config(cfg)
            return {'ok': True, 'shown': None, 'why': 'status'}
        if mind and by_hand(ha(cfg['url'], cfg['token'], 'GET', f'/api/states/{eid}'), told.get(eid), time.monotonic()):
            return let_go(cfg, eid, told)
        if lit[eid]:
            ha(cfg['url'], cfg['token'], 'POST', '/api/services/scene/turn_on', {'entity_id': f'scene.{sid}'})
        else:
            ha(cfg['url'], cfg['token'], 'POST', '/api/services/light/turn_off', {'entity_id': eid})
        let_go(cfg, eid, told)
        return {'ok': True, 'shown': None}
    if busy:
        return {'ok': True, 'shown': False, 'why': 'status', 'waitMs': STATUS_WAIT_MS}
    if mind and eid in lit and by_hand(ha(cfg['url'], cfg['token'], 'GET', f'/api/states/{eid}'), told.get(eid), time.monotonic()):
        return let_go(cfg, eid, told)
    if eid not in lit:
        try:
            ha(cfg['url'], cfg['token'], 'POST', '/api/services/scene/create', {'scene_id': sid, 'snapshot_entities': [eid]})
            lit[eid] = True
        except HAError:
            lit[eid] = False
    if cfg.get('cueLit') != lit or cfg.get('cueOwed'):
        cfg['cueLit'], cfg['cueOwed'] = lit, owed
        write_config(cfg)
    data = cue_data(look)
    if data and 'rgb_color' in data:
        now = ha(cfg['url'], cfg['token'], 'GET', f'/api/states/{eid}') or {}
        modes = set(((now.get('attributes') or {}) if isinstance(now, dict) else {}).get('supported_color_modes') or [])
        if not modes & COLOUR_MODES:
            data.pop('rgb_color')
    ha(cfg['url'], cfg['token'], 'POST', f'/api/services/light/{"turn_on" if data else "turn_off"}', {'entity_id': eid, **data})
    if look.get('keep') is True and not data:
        let_go(cfg, eid, told)
    else:
        told[eid] = {'look': look, 'before': (told.get(eid) or {}).get('look'), 'at': time.monotonic()}
    return {'ok': True, 'shown': look}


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
    kept = {'allowDoors': bool(cfg.get('allowDoors')), 'allowSirens': bool(cfg.get('allowSirens')),
            **{k: climate_setting(cfg.get(k)) for k in ('climateMin', 'climateMax', 'climateStep')}}
    for k in ('statusLight', 'statusShowing', 'statusSnapped', 'cueLit', 'cueOwed'):      # kept, so lights still go back
        if k in cfg:
            kept[k] = cfg[k]
    return kept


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
                                         'statusLight': (status_light(cfg) or {}).get('entity_id') or '',
                                         'lit': sorted(cfg.get('cueLit') or {}),
                                         'chosen':{k: v.get('label', '') for k, v in (cfg.get('chosen') or {}).items()}}, origin)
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
        if path == '/ha/light' and b.get('look') is None:
            for _ in range(3):         # (LIGHT_GAP_S) "back as it was" waits its turn, outside the lock
                left = self.server.lit_at.get(str(b.get('entity_id')), -LIGHT_GAP_S) + LIGHT_GAP_S - time.monotonic()
                if left <= 0:
                    break
                time.sleep(min(left, LIGHT_GAP_S))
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
                if path == '/ha/show':
                    status = b.get('status')
                    if status is not None and status not in STATUSES:
                        return self._reply(400, {'ok': False, 'reason': f'not a status: {status!s:.20}'}, origin)
                    return self._reply(200, show_status(cfg, status), origin)
                if path == '/ha/light':
                    eid, look = str(b.get('entity_id') or ''), b.get('look')
                    if not eid.startswith('light.') or (look is not None and cue_data(look) is None):
                        return self._reply(400, {'ok': False, 'reason': 'a light, and a color with a brightness from 1 to 100'}, origin)
                    # A light unticked while colored can still be put back.
                    if eid not in (cfg.get('chosen') or {}) and not (look is None and eid in (cfg.get('cueLit') or {})):
                        return self._reply(403, {'ok': False, 'reason': 'that thing is not ticked for this screen'}, origin)
                    left = self.server.lit_at.get(eid, -LIGHT_GAP_S) + LIGHT_GAP_S - time.monotonic()
                    if look is not None and left > 0:
                        return self._reply(200, {'ok': True, 'shown': False, 'why': 'too soon', 'waitMs': int(left * 1000) + 1}, origin)
                    r = show_light(cfg, eid, look, self.server.told, b.get('mind') is True)
                    if r.get('shown') is not False and not r.get('unchanged'):
                        self.server.lit_at[eid] = time.monotonic()
                    return self._reply(200, r, origin)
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
    httpd.lit_at = {}                 # (LIGHT_GAP_S) light -> when it last changed
    httpd.told = {}                   # (A PERSON'S HAND WINS) light -> what it was last told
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
nimrod-ha-bridge.py --status-light ENTITY [BRIGHTNESS]   the light that shows this screen's person's status, at that
                                         brightness in % (60); "off" for none (the starting value)
nimrod-ha-bridge.py --status-colour emergency|call|dnd R G B   that status's colour, 0-255 each; "default" for the usual
nimrod-ha-bridge.py --show emergency|call|dnd|off   show one by hand, to see the light works (off puts it back)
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
            sl = status_light(cfg)
            out(f'status light: {sl["entity_id"]} at {sl["brightness"]}%, showing {cfg.get("statusShowing") or "nothing"}'
                if sl else 'status light: none')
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
        if cmd == '--status-colour':
            kind = args[0] if args else ''
            if kind not in STATUSES or not (args[1:] == ['default'] or len(args) == 4):
                out('--status-colour emergency|call|dnd R G B (0-255 each), or "default"')
                return 2
            rgb = None if args[1:] == ['default'] else clean_rgb([int(x) if x.isdigit() else -1 for x in args[1:]])
            if args[1:] != ['default'] and rgb is None:
                out('each of R G B is a whole number from 0 to 255')
                return 2
            sl = dict(cfg.get('statusLight') or {})
            colours = dict(sl.get('colours') or {})
            if rgb is None:
                colours.pop(kind, None)
            else:
                colours[kind] = rgb
            sl['colours'] = colours
            cfg['statusLight'] = sl
            write_config(cfg)
            out(f'{kind}: {" ".join(map(str, status_light({"statusLight": {**sl, "entity_id": "light.x"}})["colours"][kind]))}')
            return 0
        if not (cfg.get('url') and cfg.get('token')):
            out('not connected: --connect URL first')
            return 1
        if cmd == '--status-light':
            eid = args[0] if args else ''
            if eid != 'off' and not eid.startswith('light.'):
                out('--status-light light.SOMETHING [BRIGHTNESS], or off (see --list for the lights)')
                return 2
            if cfg.get('statusShowing'):
                show_status(cfg, None)         # the old light goes back as it was before another is picked
            sl = dict(cfg.get('statusLight') or {})
            if eid == 'off':
                sl.pop('entity_id', None)
            else:
                sl['entity_id'] = eid
                if len(args) > 1:
                    if not (args[1].isdigit() and 1 <= int(args[1]) <= 100):
                        out('the brightness is a whole number from 1 to 100 (%)')
                        return 2
                    sl['brightness'] = int(args[1])
            cfg['statusLight'] = sl
            write_config(cfg)
            now = status_light(cfg)
            out(f'status light: {now["entity_id"]} at {now["brightness"]}%' if now else 'status light: none')
            return 0
        if cmd == '--show':
            kind = args[0] if args else ''
            if kind not in STATUSES + ('off',):
                out('--show emergency|call|dnd|off')
                return 2
            r = show_status(cfg, None if kind == 'off' else kind)
            out(r.get('why') or f'showing: {r.get("shown") or "nothing (back as it was)"}')
            return 0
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
