#!/usr/bin/env python3
"""pretend_home_assistant.py - A PRETEND HOME ASSISTANT, so Home Assistant control is tested with no hub (row 2.125).

docs/home-assistant-plan.md, "Testing without a hub": the bridge (web/kiosk_installer/deploy/nimrod-ha-bridge.py) and
the page are tested against this. It answers the parts of Home Assistant's REST API the bridge uses, in Home Assistant's
own shapes (checked against its documentation, 2026-10-25):
    GET  /api/                              {"message": "API running."}
    GET  /api/states                        [{entity_id, state, attributes, last_changed, last_updated, ...}]
    GET  /api/states/<entity_id>            one, or 404
    POST /api/services/<domain>/<service>   {"entity_id": ...} -> the changed states; an unknown service is 400
Every request needs `Authorization: Bearer <token>` (401 otherwise). The things in it: two lights, a fan, a TV, a scene,
a front door lock (for "Allow doors and locks"), and two thermostats (one target; a low and a high). It keeps every call it was asked, for a test to read (`calls`).

Run by hand:  py -3.13 web/tools/pretend_home_assistant.py --port 8123 --token pretend-token
"""
import argparse
import copy
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

DEVICES = {
    'light.lamp': {'state': 'off', 'attributes': {'friendly_name': 'Lamp', 'brightness': 0}},
    'light.big_light': {'state': 'on', 'attributes': {'friendly_name': 'Big light', 'brightness': 255}},
    # (2026-12-17, the status light) a colour bulb, as a WiZ one reports itself.
    'light.colour_bulb': {'state': 'on', 'attributes': {'friendly_name': 'Colour bulb', 'brightness': 128, 'rgb_color': [255, 200, 150],
                                                        'supported_color_modes': ['color_temp', 'rgbw']}},
    'fan.ceiling_fan':{'state': 'off', 'attributes': {'friendly_name': 'Ceiling fan'}},
    'media_player.tv': {'state': 'off', 'attributes': {'friendly_name': 'TV', 'volume_level': 0.3}},
    'scene.evening': {'state': 'scening', 'attributes': {'friendly_name': 'Evening'}},
    'lock.front_door': {'state': 'locked', 'attributes': {'friendly_name': 'Front door'}},
    # (2026-12-17, note KD) a camera's "siren on every detection" switch, as the Reolink integration names it.
    'switch.camera_siren_on_event': {'state': 'off', 'attributes': {'friendly_name': 'Camera Siren on event'}},
    'sensor.temperature': {'state': '21', 'attributes': {'friendly_name': 'Temperature', 'unit_of_measurement': '°C'}},
    # (2026-11-29) A thermostat, in the attribute names of Home Assistant's climate page: one target in heat mode.
    'climate.hall': {'state': 'heat', 'attributes': {'friendly_name': 'Hall thermostat', 'hvac_modes': ['off', 'heat', 'cool', 'heat_cool'],
                                                     'current_temperature': 19.5, 'temperature': 20.0, 'min_temp': 7, 'max_temp': 35,
                                                     'target_temp_step': 0.5, 'hvac_action': 'heating'}},
    # and one in heat-and-cool mode, a low and a high target, giving no step of its own.
    'climate.upstairs': {'state': 'heat_cool', 'attributes': {'friendly_name': 'Upstairs', 'hvac_modes': ['off', 'heat_cool'],
                                                              'current_temperature': 22, 'target_temp_low': 19, 'target_temp_high': 24,
                                                              'min_temp': 10, 'max_temp': 30, 'hvac_action': 'idle'}},
}


def now():
    return time.strftime('%Y-%m-%dT%H:%M:%S+00:00', time.gmtime())


class Pretend:
    def __init__(self, token='pretend-token'):
        self.token = token
        self.devices = copy.deepcopy(DEVICES)
        self.calls = []
        self.snapshots = {}
        self.lock = threading.Lock()

    def state(self, eid):
        d = self.devices[eid]
        return {'entity_id': eid, 'state': d['state'], 'attributes': d['attributes'], 'last_changed': now(),
                'last_reported': now(), 'last_updated': now(), 'context': {'id': 'x', 'parent_id': None, 'user_id': None}}

    def service(self, domain, service, data):
        # (2026-12-17, the status light) scene.create with snapshot_entities keeps those things as they are now, as
        # scene.<scene_id>; turning that scene on puts them back (Home Assistant's scene page).
        if domain == 'scene' and service == 'create':
            sid = str(data.get('scene_id') or '')
            if not sid or not isinstance(data.get('snapshot_entities'), list):
                return False
            self.snapshots[sid] = {e: copy.deepcopy(self.devices[e]) for e in data['snapshot_entities'] if e in self.devices}
            self.devices[f'scene.{sid}'] = {'state': 'scening', 'attributes': {'friendly_name': sid}}
            return []
        if domain == 'scene' and service == 'turn_on' and str(data.get('entity_id', '')).split('.', 1)[-1] in self.snapshots:
            for e, d in self.snapshots[data['entity_id'].split('.', 1)[1]].items():
                self.devices[e] = copy.deepcopy(d)
            return []
        eid = data.get('entity_id')
        if eid not in self.devices or not eid.startswith(domain + '.'):
            return None
        d = self.devices[eid]
        a = d['attributes']
        if service == 'turn_on':
            d['state'] = 'on' if domain != 'scene' else 'scening'
            if domain == 'light':
                step = data.get('brightness_step_pct')
                a['brightness'] = max(0, min(255, (a.get('brightness') or 0) + round(255 * step / 100))) if step else 255
                if 'brightness_pct' in data:
                    a['brightness'] = round(255 * data['brightness_pct'] / 100)
                if 'rgb_color' in data:
                    a['rgb_color'] = list(data['rgb_color'])
                if a['brightness'] == 0:
                    d['state'] = 'off'
        elif service == 'turn_off':
            d['state'] = 'off'
            if domain == 'light':
                a['brightness'] = 0
        elif service == 'toggle':
            return self.service(domain, 'turn_off' if d['state'] == 'on' else 'turn_on', data)
        elif service in ('volume_up', 'volume_down'):
            a['volume_level'] = round(max(0, min(1, a.get('volume_level', 0) + (0.1 if service == 'volume_up' else -0.1))), 2)
        elif service == 'media_play_pause':
            d['state'] = 'paused' if d['state'] == 'playing' else 'playing'
        elif service in ('lock', 'unlock'):
            d['state'] = 'locked' if service == 'lock' else 'unlocked'
        elif service == 'set_temperature' and domain == 'climate':
            keys = [k for k in ('temperature', 'target_temp_low', 'target_temp_high') if k in data]
            if not keys or (('target_temp_low' in data) != ('target_temp_high' in data)):
                return False
            for k in keys:
                a[k] = data[k]
        else:
            return False
        return [self.state(eid)]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, obj):
        body = json.dumps(obj).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _auth(self):
        if self.headers.get('Authorization') != f'Bearer {self.server.ha.token}':
            self._send(401, {'message': 'Unauthorized'})
            return False
        return True

    def do_GET(self):
        if not self._auth():
            return
        p = urlsplit(self.path).path
        ha = self.server.ha
        with ha.lock:
            if p == '/api/':
                return self._send(200, {'message': 'API running.'})
            if p == '/api/states':
                return self._send(200, [ha.state(e) for e in ha.devices])
            if p.startswith('/api/states/'):
                eid = p[len('/api/states/'):]
                return self._send(200, ha.state(eid)) if eid in ha.devices else self._send(404, {'message': 'Entity not found.'})
        self._send(404, {'message': 'Not found'})

    def do_POST(self):
        if not self._auth():
            return
        parts = urlsplit(self.path).path.strip('/').split('/')
        n = int(self.headers.get('Content-Length') or 0)
        try:
            data = json.loads(self.rfile.read(n).decode('utf-8') or '{}')
        except ValueError:
            return self._send(400, {'message': 'Invalid JSON'})
        if len(parts) == 4 and parts[:2] == ['api', 'services']:
            ha = self.server.ha
            with ha.lock:
                ha.calls.append((parts[2], parts[3], data))
                out = ha.service(parts[2], parts[3], data)
            if out is False:
                return self._send(400, {'message': f'Service {parts[2]}.{parts[3]} not found.'})
            return self._send(200, out or [])
        self._send(404, {'message': 'Not found'})


def start(port=0, token='pretend-token'):
    """Start one in a thread. Returns (server, pretend, base url)."""
    httpd = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    httpd.ha = Pretend(token)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.ha, f'http://127.0.0.1:{httpd.server_address[1]}'


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--port', type=int, default=8123)
    ap.add_argument('--token', default='pretend-token')
    a = ap.parse_args()
    httpd = ThreadingHTTPServer(('127.0.0.1', a.port), Handler)
    httpd.ha = Pretend(a.token)
    print(f'pretend Home Assistant on http://127.0.0.1:{a.port} (token: the one given with --token)')
    httpd.serve_forever()
