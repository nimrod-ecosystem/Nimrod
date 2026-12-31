#!/usr/bin/env python3
"""test_ha_bridge.py - nimrod-ha-bridge.py against a pretend Home Assistant (web/tools/pretend_home_assistant.py).

The bridge and the pretend hub each run in a thread on 127.0.0.1; the page is played by requests carrying the kiosk
site's Origin. Covers: another site refused (every route, and the preflight); connect checks the address really is Home
Assistant and the token works, and the token is never sent back; list, tick, name; a ticked thing's actions reach Home
Assistant as its services; an unticked thing, an unknown action and a door with "Allow doors and locks" off are refused;
forget forgets. Run from web/:  py -3.13 kiosk_installer/deploy/test_ha_bridge.py
"""
import importlib.util
import json
import os
import shutil
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'tools'))
import pretend_home_assistant as P  # noqa: E402

spec = importlib.util.spec_from_file_location('ha_bridge', HERE / 'nimrod-ha-bridge.py')
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)

passed = failed = 0


def check(name, cond, detail=''):
    global passed, failed
    if cond:
        passed += 1
        print(f'PASS  {name}')
    else:
        failed += 1
        print(f'FAIL  {name}   {detail}')


SITE = 'https://nimrodecosystem.com'
tmp = Path(tempfile.mkdtemp(prefix='nimrod_ha_test_'))
os.environ['NIMROD_HA_CONFIG'] = str(tmp / 'home-assistant.json')
hub, pretend, hub_url = P.start(token='pretend-token-123456')
bridge = B.make_server(port=0, origins={SITE})
threading.Thread(target=bridge.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{bridge.server_address[1]}'


def ask(method, path, body=None, origin=SITE):
    data = json.dumps(body).encode('utf-8') if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={'Content-Type': 'application/json'})
    if origin:
        req.add_header('Origin', origin)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read() or b'{}'), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b'{}'), dict(e.headers)


try:
    # ---- who may ask
    for m, p in (('GET', '/ha/status'), ('GET', '/ha/entities'), ('POST', '/ha/call')):
        code, _, _ = ask(m, p, {} if m == 'POST' else None, origin='https://evil.example')
        check(f'*** another site is refused: {m} {p} ***', code == 403, code)
    code, _, _ = ask('GET', '/ha/status', origin=None)
    check('no Origin at all is refused too (the states are private)', code == 403, code)
    code, _, h = ask('OPTIONS', '/ha/call')
    check('the kiosk site\'s preflight is allowed, private-network header included',
          code == 204 and h.get('Access-Control-Allow-Origin') == SITE and h.get('Access-Control-Allow-Private-Network') == 'true', (code, h))

    # ---- connecting
    code, s, _ = ask('GET', '/ha/status')
    check('before connecting: not connected', code == 200 and s['connected'] is False)
    code, s, _ = ask('GET', '/ha/entities')
    check('nothing to list before connecting (409, said so)', code == 409 and s['reason'] == 'not connected', (code, s))
    code, s, _ = ask('POST', '/ha/connect', {'url': hub_url, 'token': 'wrong-token-000000'})
    check('*** a wrong token: refused, in words, and nothing kept ***', code == 401 and 'token' in s['reason'] and not (tmp / 'home-assistant.json').exists(), (code, s))
    code, s, _ = ask('POST', '/ha/connect', {'url': 'ftp://nope', 'token': 'x'})
    check('an address that is not http(s): refused', code == 400, (code, s))
    code, s, _ = ask('POST', '/ha/connect', {'url': 'http://127.0.0.1:9/', 'token': 'pretend-token-123456'})
    check('an address where nothing answers: said so (504)', code == 504 and 'did not answer' in s['reason'], (code, s))
    code, s, _ = ask('POST', '/ha/connect', {'url': hub_url + '/some/path', 'token': ' pretend-token-123456 '})
    check('*** connected: the address kept without its path, the token only by its ends ***', code == 200 and s['url'] == hub_url
          and s['token'] == 'pret…3456' and 'pretend-token-123456' not in json.dumps(s), (code, s))
    code, s, _ = ask('GET', '/ha/status')
    check('*** status never carries the token ***', s['connected'] is True and 'pretend-token-123456' not in json.dumps(s) and s['token'] == 'pret…3456', s)
    if os.name != 'nt':
        check('the kept file is this user\'s only (0600)', (os.stat(tmp / 'home-assistant.json').st_mode & 0o777) == 0o600)

    # ---- listing and ticking
    code, s, _ = ask('GET', '/ha/entities')
    ids = {e['entity_id']: e for e in s.get('entities', [])}
    check('*** the list: lights, the fan, the TV, the scene - with their names and actions ***',
          {'light.lamp', 'light.big_light', 'fan.ceiling_fan', 'media_player.tv', 'scene.evening'} <= set(ids)
          and ids['light.lamp']['name'] == 'Lamp' and 'dimmer' in ids['light.lamp']['actions'], json.dumps(s)[:300])
    check('a sensor (nothing to control) and, with doors off, the lock are not offered', 'sensor.temperature' not in ids and 'lock.front_door' not in ids)
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'light.lamp', 'action': 'on'})
    check('*** an unticked thing cannot be called ***', code == 403 and 'ticked' in s['reason'] and not pretend.calls, (code, s))
    code, s, _ = ask('POST', '/ha/choose', {'entity_id': 'light.lamp', 'label': 'the lamp by the bed'})
    check('tick the lamp, in the person\'s own words', code == 200 and s['chosen'] == {'light.lamp': 'the lamp by the bed'}, s)
    ask('POST', '/ha/choose', {'entity_id': 'media_player.tv', 'label': 'TV'})
    code, s, _ = ask('POST', '/ha/choose', {'entity_id': 'sensor.temperature'})
    check('a thing with nothing to do cannot be ticked', code == 400, (code, s))

    # ---- calling
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'light.lamp', 'action': 'on'})
    check('*** "on": Home Assistant is asked light.turn_on for the lamp, and the lamp is on ***',
          code == 200 and pretend.calls[-1] == ('light', 'turn_on', {'entity_id': 'light.lamp'}) and pretend.devices['light.lamp']['state'] == 'on', (code, s, pretend.calls))
    ask('POST', '/ha/call', {'entity_id': 'light.lamp', 'action': 'dimmer'})
    check('"dimmer": turn_on with brightness_step_pct -20', pretend.calls[-1] == ('light', 'turn_on', {'entity_id': 'light.lamp', 'brightness_step_pct': -20})
          and pretend.devices['light.lamp']['attributes']['brightness'] == 204, pretend.calls[-1])
    ask('POST', '/ha/call', {'entity_id': 'media_player.tv', 'action': 'louder'})
    check('the TV "louder": media_player.volume_up', pretend.calls[-1][:2] == ('media_player', 'volume_up') and pretend.devices['media_player.tv']['attributes']['volume_level'] == 0.4)
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'light.lamp', 'action': 'explode'})
    check('*** an action not on the list is refused (no arbitrary service calls) ***', code == 400 and len(pretend.calls) == 3, (code, s))
    code, s, _ = ask('GET', '/ha/states')
    st = {e['entity_id']: e for e in s['states']}
    check('*** the ticked things as they are now: the lamp on, dimmed; nothing unticked ***', set(st) == {'light.lamp', 'media_player.tv'}
          and st['light.lamp']['state'] == 'on' and st['light.lamp']['label'] == 'the lamp by the bed' and st['light.lamp']['brightness'] == 204, s)

    # ---- (row 2.143, 2026-11-02) a speaker (Music Assistant's are media players): next and previous, and what it is playing
    check('a speaker offers next and previous', {'next', 'previous'} <= set(st['media_player.tv'].get('actions') or []), st['media_player.tv'])
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'media_player.tv', 'action': 'next'})
    check('*** "next": media_player.media_next_track ***', pretend.calls[-1][:2] == ('media_player', 'media_next_track'), (code, s, pretend.calls[-1:]))
    pretend.devices['media_player.tv']['state'] = 'playing'
    pretend.devices['media_player.tv']['attributes'].update({'media_title': 'Clair de Lune', 'media_artist': 'Debussy', 'entity_picture': '/secret'})
    code, s, _ = ask('GET', '/ha/states')
    tv = {e['entity_id']: e for e in s['states']}['media_player.tv']
    check('*** what it is playing reaches the page: the title and the artist, and nothing else of Home Assistant\'s ***',
          tv.get('title') == 'Clair de Lune' and tv.get('artist') == 'Debussy' and 'secret' not in json.dumps(tv), tv)

    # ---- doors and locks, a setting (off)
    code, s, _ = ask('POST', '/ha/choose', {'entity_id': 'lock.front_door', 'label': 'front door'})
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'lock.front_door', 'action': 'unlock'})
    check('*** a lock, ticked, with "Allow doors and locks" off: refused, and Home Assistant never asked ***',
          code == 403 and 'doors' in s['reason'] and pretend.devices['lock.front_door']['state'] == 'locked', (code, s))
    ask('POST', '/ha/settings', {'allowDoors': True})
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'lock.front_door', 'action': 'unlock'})
    check('...turned on by the person: the lock answers', code == 200 and pretend.devices['lock.front_door']['state'] == 'unlocked', (code, s))
    ask('POST', '/ha/settings', {'allowDoors': 'yes'})
    code, s, _ = ask('GET', '/ha/status')
    check('the setting is on only for a real true (anything else turns it off)', s['allowDoors'] is False)

    # ---- (2026-12-17, notes KD/KE) a camera's siren switch: off unless "Allow sirens" is on
    code, s, _ = ask('GET', '/ha/entities')
    check('*** a siren switch is not offered to tick while "Allow sirens" is off ***',
          code == 200 and not any(e['entity_id'] == 'switch.camera_siren_on_event' for e in s['entities'])
          and any(e['entity_id'] == 'light.lamp' for e in s['entities']), [e['entity_id'] for e in s.get('entities', [])])
    n = len(pretend.calls)
    code, s, _ = ask('POST', '/ha/choose', {'entity_id': 'switch.camera_siren_on_event', 'label': 'siren'})
    check('...and ticking it is refused, in words', code == 403 and 'sirens' in s['reason'], (code, s))
    ask('POST', '/ha/settings', {'allowSirens': True})
    code, s, _ = ask('POST', '/ha/choose', {'entity_id': 'switch.camera_siren_on_event', 'label': 'siren'})
    code2, s2, _ = ask('POST', '/ha/call', {'entity_id': 'switch.camera_siren_on_event', 'action': 'on'})
    check('...turned on by the person: it can be ticked and called', code == 200 and code2 == 200
          and pretend.devices['switch.camera_siren_on_event']['state'] == 'on', (code, s, code2, s2))
    ask('POST', '/ha/call', {'entity_id': 'switch.camera_siren_on_event', 'action': 'off'})
    ask('POST', '/ha/settings', {'allowSirens': False})
    n = len(pretend.calls)
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'switch.camera_siren_on_event', 'action': 'on'})
    check('*** turned off again: the one still ticked is refused and Home Assistant is never asked ***',
          code == 403 and 'sirens' in s['reason'] and len(pretend.calls) == n
          and pretend.devices['switch.camera_siren_on_event']['state'] == 'off', (code, s))
    code, s, _ = ask('GET', '/ha/status')
    check('the status says the setting', s.get('allowSirens') is False, s)
    ask('POST', '/ha/choose', {'entity_id': 'switch.camera_siren_on_event', 'on': False})

    # ---- (2026-11-29, note HH) thermostats: warmer and cooler, one step, inside the range
    hall = pretend.devices['climate.hall']['attributes']
    ask('POST', '/ha/choose', {'entity_id': 'climate.hall', 'label': 'the heating'})
    ask('POST', '/ha/choose', {'entity_id': 'climate.upstairs'})
    code, s, _ = ask('GET', '/ha/states')
    th = {e['entity_id']: e for e in s['states']}
    check('*** a thermostat reaches the page: room now, set to, its range, what it is doing, warmer and cooler ***',
          th['climate.hall'].get('now') == 19.5 and th['climate.hall'].get('target') == 20.0 and th['climate.hall'].get('min') == 7
          and th['climate.hall'].get('max') == 35 and th['climate.hall'].get('doing') == 'heating'
          and th['climate.hall'].get('actions') == ['cooler', 'warmer'] and 'hvac_modes' not in json.dumps(th['climate.hall']), th.get('climate.hall'))
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'climate.hall', 'action': 'warmer'})
    check('*** "warmer": climate.set_temperature, one of its own steps (0.5) up ***', code == 200
          and pretend.calls[-1] == ('climate', 'set_temperature', {'entity_id': 'climate.hall', 'temperature': 20.5}) and hall['temperature'] == 20.5, (code, s, pretend.calls[-1:]))
    ask('POST', '/ha/call', {'entity_id': 'climate.hall', 'action': 'cooler'})
    ask('POST', '/ha/call', {'entity_id': 'climate.hall', 'action': 'cooler'})
    check('"cooler" twice: 19.5', hall['temperature'] == 19.5, hall)
    code, s, _ = ask('POST', '/ha/settings', {'climateMax': 20, 'climateMin': 18, 'climateStep': 1})
    check('the range and step are settings, kept', code == 200 and s['climateMax'] == 20 and s['climateMin'] == 18 and s['climateStep'] == 1, s)
    ask('POST', '/ha/call', {'entity_id': 'climate.hall', 'action': 'warmer'})
    check('*** a step that would pass the screen\'s top stops AT the top (19.5 -> 20, not 20.5) ***', hall['temperature'] == 20, hall)
    n = len(pretend.calls)
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'climate.hall', 'action': 'warmer'})
    check('*** at the top: Home Assistant is not asked, and the page is told in words ***', code == 200 and len(pretend.calls) == n
          and s.get('unchanged') == 'as warm as this screen may set' and hall['temperature'] == 20, (code, s))
    for _ in range(4):
        ask('POST', '/ha/call', {'entity_id': 'climate.hall', 'action': 'cooler'})
    check('...and the bottom holds the same way (18)', hall['temperature'] == 18, hall)
    ask('POST', '/ha/settings', {'climateMax': None, 'climateMin': 'cold', 'climateStep': -3})
    code, s, _ = ask('POST', '/ha/settings', {})
    check('null, a word or a step below zero: back to the thermostat\'s own', s['climateMax'] is None and s['climateMin'] is None and s['climateStep'] is None, s)
    up = pretend.devices['climate.upstairs']['attributes']
    ask('POST', '/ha/call', {'entity_id': 'climate.upstairs', 'action': 'warmer'})
    check('*** heat and cool: both ends move together, 1 degree when the thermostat gives no step (19-24 -> 20-25) ***',
          pretend.calls[-1] == ('climate', 'set_temperature', {'entity_id': 'climate.upstairs', 'target_temp_low': 20, 'target_temp_high': 25})
          and (up['target_temp_low'], up['target_temp_high']) == (20, 25), pretend.calls[-1:])
    up['target_temp_high'] = 29.5
    ask('POST', '/ha/call', {'entity_id': 'climate.upstairs', 'action': 'warmer'})
    check('...near its top (30) the pair moves only as far as the top allows, keeping the gap', (up['target_temp_low'], up['target_temp_high']) == (20.5, 30), up)
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'climate.hall', 'action': 'off'})
    check('a thermostat has no "off" from a screen (a default, argued in the bridge)', code == 400, (code, s))
    check('pure: a thermostat with no target says so', B.climate_target({'min_temp': 7}, 1, {}) == (None, 'this thermostat has no temperature to set'))
    check('pure: a target already above the screen\'s top can still go cooler', B.climate_target({'temperature': 25}, -1, {'climateMax': 20})[0] == {'temperature': 24})

    # ---- set up from a terminal (over ssh): the same file, the same rules
    said = []
    out = said.append
    check('cli: --connect with a wrong token says so and keeps the old setup', B.cli(['--connect', hub_url], out, lambda: 'nope-nope-nope') == 1
          and 'token' in said[-1] and B.read_config().get('token') == 'pretend-token-123456', said)
    os.environ['NIMROD_HA_TOKEN'] = 'pretend-token-123456'
    check('*** cli: --connect reads the token from NIMROD_HA_TOKEN (never the command line), keeps the ticks for the same address ***',
          B.cli(['--connect', hub_url], out) == 0 and 'pret…3456' in said[-1] and 'light.lamp' in B.read_config()['chosen'], said[-1])
    del os.environ['NIMROD_HA_TOKEN']
    said.clear()
    B.cli(['--list'], out)
    check('*** cli: --list shows the things, ticked ones marked, a lock flagged when doors are off ***',
          any(l.startswith('* light.lamp') for l in said) and any('lock.front_door' in l and 'allow-doors' in l for l in said)
          and not any('sensor.temperature' in l for l in said), said)
    check('cli: --tick with a name, --untick', B.cli(['--tick', 'fan.ceiling_fan', 'the', 'fan'], out) == 0
          and B.read_config()['chosen']['fan.ceiling_fan'] == {'label': 'the fan'} and B.cli(['--untick', 'fan.ceiling_fan'], out) == 0
          and 'fan.ceiling_fan' not in B.read_config()['chosen'])
    check('cli: a thing with nothing to do cannot be ticked', B.cli(['--tick', 'sensor.temperature'], out) == 2)
    said.clear()
    B.cli(['--status'], out)
    check('cli: --status never prints the token', 'pretend-token-123456' not in ' '.join(said) and 'pret…3456' in said[0], said)
    B.write_config({**B.read_config(), 'climateMax': 22})
    os.environ['NIMROD_HA_TOKEN'] = 'pretend-token-123456'
    B.cli(['--connect', hub_url], out)
    del os.environ['NIMROD_HA_TOKEN']
    check('*** connecting again keeps the thermostat\'s range (and the doors setting) ***', B.read_config().get('climateMax') == 22, B.read_config())
    check('cli: --thermostat 16 24 1 sets the range and step', B.cli(['--thermostat', '16', '24', '1'], out) == 0
          and (B.read_config()['climateMin'], B.read_config()['climateMax'], B.read_config()['climateStep']) == (16, 24, 1), said[-1])
    check('cli: --thermostat - - : the thermostat\'s own again', B.cli(['--thermostat', '-', '-'], out) == 0
          and B.read_config()['climateMin'] is None and B.read_config()['climateStep'] is None and 'own' in said[-1], said[-1])
    check('cli: --thermostat warm cold is refused', B.cli(['--thermostat', 'warm', 'cold'], out) == 2)
    check('cli: an unknown command prints the help', B.cli(['--what'], out) == 2 and '--connect URL' in said[-1])

    # ---- THE STATUS LIGHT (2026-12-17)
    code, s, _ = ask('POST', '/ha/show', {'status': 'dnd'}, origin='https://evil.example')
    check('*** another site cannot set the status light ***', code == 403, code)
    pretend.calls.clear()
    code, s, _ = ask('POST', '/ha/show', {'status': 'dnd'})
    check('*** no status light picked: nothing is called, and it says so ***', code == 200 and s.get('shown') is None
          and 'no status light' in s.get('why', '') and not pretend.calls, (code, s, pretend.calls))
    check('--status-light needs a light', B.cli(['--status-light', 'fan.ceiling_fan'], out) == 2)
    check('--status-light light.colour_bulb (60 % unless said)', B.cli(['--status-light', 'light.colour_bulb'], out) == 0
          and 'light.colour_bulb at 60%' in said[-1], said[-1])
    code, s, _ = ask('GET', '/ha/status')
    check('status names the status light', s.get('statusLight') == 'light.colour_bulb', s)
    code, s, _ = ask('POST', '/ha/show', {'status': 'dnd'})
    bulb = pretend.devices['light.colour_bulb']['attributes']
    check('*** Do not disturb: the light kept first (scene.create with the light), then amber at 60 % ***',
          code == 200 and s['shown'] == 'dnd'
          and pretend.calls[0] == ('scene', 'create', {'scene_id': 'nimrod_status_colour_bulb', 'snapshot_entities': ['light.colour_bulb']})
          and pretend.calls[-1] == ('light', 'turn_on', {'entity_id': 'light.colour_bulb', 'brightness_pct': 60, 'rgb_color': [255, 150, 0]})
          and bulb['rgb_color'] == [255, 150, 0], (code, s, pretend.calls))
    n = len(pretend.calls)
    code, s, _ = ask('POST', '/ha/show', {'status': 'dnd'})
    check('the same status again: nothing sent (the page may repeat itself)', s.get('unchanged') is True and len(pretend.calls) == n, pretend.calls[n:])
    code, s, _ = ask('POST', '/ha/show', {'status': 'emergency'})
    check('*** an emergency over it: red, and the light is NOT kept again (that would keep the amber) ***',
          s['shown'] == 'emergency' and bulb['rgb_color'] == [255, 0, 0] and not any(c[:2] == ('scene', 'create') for c in pretend.calls[n:]),
          pretend.calls[n:])
    check('which status shows is kept, so a restarted bridge still puts the light back', B.read_config().get('statusShowing') == 'emergency')
    code, s, _ = ask('POST', '/ha/show', {'status': None})
    bulb = pretend.devices['light.colour_bulb']['attributes']
    check('*** nothing: the light goes back exactly as it was (its colour and brightness) ***', code == 200 and s['shown'] is None
          and pretend.calls[-1] == ('scene', 'turn_on', {'entity_id': 'scene.nimrod_status_colour_bulb'})
          and bulb['rgb_color'] == [255, 200, 150] and bulb['brightness'] == 128 and not B.read_config().get('statusShowing'),
          (pretend.calls[-1], bulb))
    code, s, _ = ask('POST', '/ha/show', {'status': 'party'})
    check('a status it does not know is refused', code == 400, (code, s))
    check('--status-colour dnd 10 20 30', B.cli(['--status-colour', 'dnd', '10', '20', '30'], out) == 0 and said[-1] == 'dnd: 10 20 30', said[-1])
    ask('POST', '/ha/show', {'status': 'dnd'})
    check('*** the person\'s own colour is the one shown ***', pretend.devices['light.colour_bulb']['attributes']['rgb_color'] == [10, 20, 30])
    check('--status-colour dnd 300 0 0 is refused', B.cli(['--status-colour', 'dnd', '300', '0', '0'], out) == 2)
    check('--status-colour dnd default: amber again', B.cli(['--status-colour', 'dnd', 'default'], out) == 0 and said[-1] == 'dnd: 255 150 0', said[-1])
    pretend.calls.clear()
    check('*** picking another light while one shows: the old one goes back first ***',
          B.cli(['--status-light', 'light.lamp', '40'], out) == 0 and ('scene', 'turn_on', {'entity_id': 'scene.nimrod_status_colour_bulb'}) in pretend.calls
          and pretend.devices['light.colour_bulb']['attributes']['rgb_color'] == [255, 200, 150], pretend.calls)
    code, s, _ = ask('POST', '/ha/show', {'status': 'call'})
    check('*** a light with no colour just comes on, at its brightness (no colour sent) ***',
          pretend.calls[-1] == ('light', 'turn_on', {'entity_id': 'light.lamp', 'brightness_pct': 40}), pretend.calls[-1])
    ask('POST', '/ha/show', {'status': None})
    real = pretend.service
    pretend.service = lambda d, sv, data: False if (d, sv) == ('scene', 'create') else real(d, sv, data)
    try:
        code, s, _ = ask('POST', '/ha/show', {'status': 'emergency'})
        check('*** the light could not be kept: the status still shows (an emergency matters more) ***', code == 200 and s['shown'] == 'emergency', (code, s))
        code, s, _ = ask('POST', '/ha/show', {'status': None})
        check('...and "nothing" then turns it off', pretend.calls[-1] == ('light', 'turn_off', {'entity_id': 'light.lamp'}), pretend.calls[-1])
    finally:
        pretend.service = real
    os.environ['NIMROD_HA_TOKEN'] = 'pretend-token-123456'
    B.cli(['--connect', hub_url], out)
    del os.environ['NIMROD_HA_TOKEN']
    check('connecting again keeps the status light', (B.read_config().get('statusLight') or {}).get('entity_id') == 'light.lamp', B.read_config())
    check('--show by hand, and off', B.cli(['--show', 'dnd'], out) == 0 and 'showing: dnd' in said[-1]
          and B.cli(['--show', 'off'], out) == 0 and 'back as it was' in said[-1], said[-2:])
    # ---- LIGHTS THAT FOLLOW (2026-12-27)
    bulb_id = 'light.colour_bulb'
    asis = json.loads(json.dumps(pretend.devices[bulb_id]))
    red, blue = {'color': '#ff0000', 'brightness': 50}, {'color': '#0000ff', 'brightness': 50}

    def light(look, eid=bulb_id, rest=True, mind=False):
        if rest:
            bridge.lit_at.clear()      # as if the last change was long ago
        return ask('POST', '/ha/light', {'entity_id': eid, 'look': look, **({'mind': True} if mind else {})})

    B.cli(['--untick', bulb_id], out)
    code, s, _ = light(red)
    check('*** a light nobody ticked is refused ***', code == 403 and pretend.devices[bulb_id] == asis, (code, s))
    B.cli(['--tick', bulb_id, 'the', 'floodlight'], out)
    for bad in ({'color': 'red', 'brightness': 50}, {'color': '#ff0000', 'brightness': 0}, {'color': '#ff0000'}, 'red'):
        check(f'not a look: {bad}', light(bad)[0] == 400)
    check('a fan is not a light', light(red, 'fan.ceiling_fan')[0] == 400)
    code, s, _ = light(red)
    check('*** a color reaches the light, at its brightness ***', code == 200 and pretend.calls[-1] == ('light', 'turn_on', {
        'entity_id': bulb_id, 'brightness_pct': 50, 'rgb_color': [255, 0, 0]}), pretend.calls[-1])
    check('the light is listed as colored', ask('GET', '/ha/status')[1].get('lit') == [bulb_id])
    n = len(pretend.calls)
    code, s, _ = light(blue, rest=False)
    check('*** another color at once is refused, with how long to wait, and nothing is sent ***', s.get('shown') is False
          and 0 < s.get('waitMs', 0) <= 501 and len(pretend.calls) == n, (s, pretend.calls[n:]))
    light(blue)
    check('...later it goes, and the light is not kept a second time', pretend.devices[bulb_id]['attributes']['rgb_color'] == [0, 0, 255]
          and not any(c[:2] == ('scene', 'create') for c in pretend.calls[n:]), pretend.calls[n:])
    began = B.time.monotonic()
    code, s, _ = light(None, rest=False)
    check('*** let go: exactly as it was, after waiting its turn ***', s['ok'] and pretend.devices[bulb_id] == asis
          and B.time.monotonic() - began > 0.3, (pretend.devices[bulb_id], B.time.monotonic() - began))
    check('nothing is listed as colored', ask('GET', '/ha/status')[1].get('lit') == [])
    light({'off': True})
    check('off turns it off, and letting go brings it back', pretend.devices[bulb_id]['state'] == 'off'
          and light(None)[1]['ok'] and pretend.devices[bulb_id] == asis, pretend.devices[bulb_id])
    # *** A PERSON'S HAND WINS (2026-12-29) ***
    def hand(service, **data):         # somebody at the wall, or in another app
        pretend.service('light', service, {'entity_id': bulb_id, **data})

    def later():                       # past the moment a light may still report the look before
        for t in bridge.told.values():
            t['at'] -= B.LAG_S + 1

    on50, on20 = {'look': {'color': '#ff0000', 'brightness': 50}}, {'look': {'color': '#ff0000', 'brightness': 20}}
    st = lambda s, pct=None: {'state': s, 'attributes': {} if pct is None else {'brightness': round(255 * pct / 100)}}
    old = {'before': None, 'at': 0}
    for name, state, told, now, want in (
            ('as it was told', st('on', 50), {**on50, **old}, 99, False), ('a little off what it was told', st('on', 58), {**on50, **old}, 99, False),
            ('turned up', st('on', 100), {**on50, **old}, 99, True), ('turned off', st('off'), {**on50, **old}, 99, True),
            ('turned on', st('on', 100), {'look': {'off': True}, **old}, 99, True), ('still off', st('off'), {'look': {'off': True}, **old}, 99, False),
            ('still reporting the look before', st('on', 50), {**on20, 'before': on50['look'], 'at': 98}, 99, False),
            ('...but not for long', st('on', 50), {**on20, 'before': on50['look'], 'at': 0}, 99, True),
            ('on its way to off', st('on', 10), {'look': {'off': True}, 'before': on50['look'], 'at': 98}, 99, False),
            ('a light that cannot dim', st('on'), {**on50, **old}, 99, False), ('not answering', st('unavailable'), {**on50, **old}, 99, False),
            ('never told', st('on', 100), None, 99, False)):
        check(f'a hand on the light? {name}: {want}', B.by_hand(state, told, now) is want)

    light(red, mind=True)
    light(blue, mind=True)
    check('nobody touched it: the next color goes', pretend.devices[bulb_id]['attributes']['rgb_color'] == [0, 0, 255])
    light({'off': True}, mind=True)
    later()
    hand('turn_on')
    mine, n = json.loads(json.dumps(pretend.devices[bulb_id])), len(pretend.calls)
    code, s, _ = light(red, mind=True)
    check('*** somebody turned it on themselves: it is left as they have it ***', s.get('shown') is False and s.get('why') == 'person'
          and pretend.devices[bulb_id] == mine and len(pretend.calls) == n, (s, pretend.devices[bulb_id]))
    light(None)
    check('*** ...and nothing puts it back later either ***', pretend.devices[bulb_id] == mine and ask('GET', '/ha/status')[1].get('lit') == [])
    light(red, mind=True)
    later()
    hand('turn_off')
    off = json.loads(json.dumps(pretend.devices[bulb_id]))
    code, s, _ = light(None, mind=True)
    check('*** letting go of a light somebody turned off leaves it off ***', s.get('why') == 'person' and pretend.devices[bulb_id] == off, s)
    pretend.devices[bulb_id] = json.loads(json.dumps(asis))
    light(red, mind=True)
    light({'off': True, 'keep': True}, mind=True)
    check('*** off for good: it goes off, and nothing brings it back ***', pretend.devices[bulb_id]['state'] == 'off'
          and ask('GET', '/ha/status')[1].get('lit') == [] and light(None)[1].get('unchanged') and pretend.devices[bulb_id]['state'] == 'off')
    pretend.devices[bulb_id] = json.loads(json.dumps(asis))
    light(red)
    later()
    hand('turn_on')
    light(blue)
    check('a light not asked to mind goes on as before', pretend.devices[bulb_id]['attributes']['rgb_color'] == [0, 0, 255])
    light(None)
    check('...and goes back as it was', pretend.devices[bulb_id] == asis, pretend.devices[bulb_id])

    B.cli(['--status-light', bulb_id], out)
    light(red)
    ask('POST', '/ha/show', {'status': 'emergency'})
    status_bright = round(255 * B.status_light(B.read_config())['brightness'] / 100)   # the person's own, set further up
    code, s, _ = light(blue)
    check('*** the status light wins over a cue ***', s.get('shown') is False and s.get('why') == 'status' and s.get('waitMs')
          and pretend.devices[bulb_id]['attributes']['brightness'] == status_bright, (s, pretend.devices[bulb_id]))
    light(None)
    check('letting go under a status leaves the status showing', pretend.devices[bulb_id]['attributes']['brightness'] == status_bright)
    ask('POST', '/ha/show', {'status': None})
    check('*** ...and when the status ends the light goes back to before both ***', pretend.devices[bulb_id] == asis
          and not B.read_config().get('cueLit') and not B.read_config().get('cueOwed'), (pretend.devices[bulb_id], B.read_config().get('cueLit')))
    check('--status-light off: none', B.cli(['--status-light', 'off'], out) == 0 and said[-1] == 'status light: none', said[-1])

    # ---- the hub going away, and forgetting
    hub.shutdown()
    hub.server_close()
    code, s, _ = ask('POST', '/ha/call', {'entity_id': 'light.lamp', 'action': 'off'})
    check('*** Home Assistant gone: the page is told it did not answer, in words ***', code == 504 and 'did not answer' in s['reason'], (code, s))
    code, s, _ = ask('POST', '/ha/forget', {})
    code2, s2, _ = ask('GET', '/ha/status')
    check('*** forget: the address, the token and the ticks are gone ***', code == 200 and s2['connected'] is False and s2['chosen'] == {}
          and not (tmp / 'home-assistant.json').exists(), s2)
    code, s, _ = ask('POST', '/ha/connect', {'url': hub_url, 'token': 'y' * 5000})
    check('a body bigger than the page ever sends is refused (413)', code == 413, code)
    src = (HERE / 'nimrod-ha-bridge.py').read_text(encoding='utf-8')
    check('it listens on 127.0.0.1 only', "('127.0.0.1', port)" in src and '0.0.0.0' not in src)
finally:
    bridge.shutdown()
    shutil.rmtree(tmp, ignore_errors=True)

print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
