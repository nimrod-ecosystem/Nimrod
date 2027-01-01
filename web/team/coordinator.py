"""coordinator.py - THE DEVICE TEAM'S COORDINATOR: store.py over HTTP, with the ping (note GX step 2, note HB 2).

Mike, 2026-11-27 (row 2.348): "send a ping to the best suited available AI when a new task for them is added to the queue."
So a worker does not ask over and over: it waits on GET /wait, and the coordinator answers that wait the moment a job it
may take is added, choosing the best-suited free device (store.best_workers). A pinged device that does not claim within
PING_S is passed over and the next one is pinged.

*** THE GUARDS ***
  * It listens on THIS COMPUTER ONLY unless started with --lan (the house network). There is no internet mode.
  * EVERY REQUEST CARRIES THE TEAM KEY (header X-Team-Key): a random key made the first time it runs, kept in its data
    folder, and copied by a person onto each device that joins. A device without it gets 403. The key is never logged.
  * A device can only act as itself: it names itself with X-Team-Device, and finish/heartbeat/check are refused for a job
    it does not hold (the store's own rules).
  * NOTHING IN A JOB'S PAYLOAD OR RESULT IS LOGGED: lengths and ids only, as the speech program logs.

Endpoints (JSON in, JSON out):
  GET  /office                     (HD 2) the AI office's numbers; the ONE answer without the key: this computer only,
                                   counts only, and readable in a browser only by the site's own pages (--origin). With
                                   --threads, also the AI sessions open here: a state and a kind each (threads.py), and the
                                   site is told the same for the account's other screens (report.py)
  GET  /status                     the cards, the jobs by status, the batons (no payloads)
  POST /device   {name, kind}      join (or re-join) as X-Team-Device; a new device is allowed no kinds
  POST /report   {facts}           what this device is like now; also its heartbeat
  POST /allow    {device, kind, largest}   the coordinator's own call, from this computer only
  POST /job      {kind, urgency, size, payload, needs_check, private}  -> {id, pinged}
  GET  /wait?timeout=25            a long wait: {job} when this device is pinged, {} when the time runs out
  POST /claim    {job?}            -> the job, or {}
  POST /heartbeat {job}  /finish {job, result, sources}  /check {job, agrees}
  POST /baton/ask {name, job}  /baton/release {name, job}

Run, from web/:  py -3.13 -m team.coordinator [--port 8799] [--lan] [--data DIR]
Its suite:        py -3.13 -m unittest team.test_coordinator
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from team.store import TeamStore
from team.flows import Flows
from team.office import office_view
from team.report import Reporter
from team.local_ai import LocalAIs
from team.threads import Threads

# 8799: free beside the ports already used here (8790 the helper, 8794 the voice, 8796 own voice model, 8797 speech,
# 8798 the wake example).
DEFAULT_PORT = 8799
# A pinged device has this long to claim before the next one is pinged. Thirty seconds, argued: a worker answers a ping
# in well under a second when it is awake; one that has not claimed in thirty is busy or gone, and the job should not
# wait for it. Short enough that "now" jobs start promptly.
PING_S = 30
# The longest a /wait is held open. Under a minute so a proxy or a sleeping laptop does not cut it first.
WAIT_MAX_S = 55
MAX_BODY = 256 * 1024     # a job's payload or result: research rows, not files (big files stay on drives)
LOCAL = ('127.0.0.1', '::1', 'localhost')
# (HD 2) The pages allowed to read GET /office from a browser: the site itself and the kiosk on this computer. A flag
# (--origin, repeatable) replaces the list. Any other page's browser is refused the answer, so a website visited on this
# computer cannot read even the team's job counts.
OFFICE_ORIGINS = ('https://nimrodecosystem.com', 'https://www.nimrodecosystem.com', 'https://nimrod.onrender.com',
                  'http://localhost:8080', 'http://127.0.0.1:8080', 'http://localhost:8000', 'http://127.0.0.1:8000')


class Coordinator:
    """The store, its lock, and the ping. HTTP-free, so the suite drives it directly too."""

    def __init__(self, store: TeamStore, *, now=time.time, ping_s: float = PING_S, threads=None, locals_=None):
        self.store = store
        self.threads = threads                    # a callable (threads.Threads), or None: not shown
        self.locals_ = locals_                    # the same for this computer's own AIs (local_ai.LocalAIs)
        self.now = now
        self.ping_s = ping_s
        self.lock = threading.RLock()
        self.cv = threading.Condition(self.lock)
        self.inbox: dict[str, list[str]] = {}     # device -> job ids it was pinged for
        self.pinged: dict[str, tuple[str, float, list[str]]] = {}   # job -> (device, when, devices already tried)
        self.flows = Flows(store)                 # (HC 1) consensus, then review

    def start_plan(self, kind: str, task, **kw) -> dict:
        """A plan flow (flows.py): drafts from different devices, a review, a run, an approval."""
        with self.lock:
            fid, ids = self.flows.start_plan(kind, task, **kw)
            for jid in ids:
                self._ping(jid, [])
            return {'flow': fid, 'jobs': ids}

    def start_known(self, kind: str, task, plan, **kw) -> dict:
        """A task with a plan already: run, then approve."""
        with self.lock:
            fid, jid = self.flows.start_known(kind, task, plan, **kw)
            self._ping(jid, [])
            return {'flow': fid, 'jobs': [jid]}

    def add_job(self, **kw) -> dict:
        with self.lock:
            jid = self.store.add_job(**kw)
            who = self._ping(jid, [])
            return {'id': jid, 'pinged': who}

    def _ping(self, jid, tried):
        order = [d for d in self.store.best_workers(jid) if d not in tried]
        if not order:
            self.pinged.pop(jid, None)
            return None
        dev = order[0]
        self.inbox.setdefault(dev, []).append(jid)
        self.pinged[jid] = (dev, self.now(), tried + [dev])
        self.cv.notify_all()
        return dev

    def sweep(self):
        """Pings not answered within ping_s move on to the next device; leases that ran out are re-issued and pinged."""
        look = getattr(self.threads, 'look', None)
        if look:
            look()                                     # who waited for an answer and works again (threads.py)
        with self.lock:
            for jid in self.store.expire():
                self.pinged.pop(jid, None)
                j = self.store.job(jid)
                if j and j['status'] == 'failed' and (j.get('payload') or {}).get('flow'):
                    self.flows.advance(j, None)         # a failed job fails its flow
                    continue
                self._ping(jid, [])
            for jid, (dev, at, tried) in list(self.pinged.items()):
                j = self.store.job(jid)
                if not j or j['status'] != 'open':
                    self.pinged.pop(jid, None)
                    continue
                if self.now() - at >= self.ping_s:
                    if jid in self.inbox.get(dev, []):
                        self.inbox[dev].remove(jid)
                    self._ping(jid, tried)
            # An open job nobody was pinged for (no device could take it then): try again, a device may be free now.
            for j in self.store.jobs('open'):
                if j['id'] not in self.pinged:
                    self._ping(j['id'], [])

    def wait(self, device: str, timeout: float) -> str | None:
        """Block until this device is pinged (or the time runs out). Returns a job id or None."""
        end = time.monotonic() + max(0.0, min(timeout, WAIT_MAX_S))
        with self.cv:
            while True:
                box = self.inbox.get(device) or []
                while box:
                    jid = box.pop(0)
                    j = self.store.job(jid)
                    if j and j['status'] == 'open':
                        return jid
                left = end - time.monotonic()
                if left <= 0:
                    return None
                self.cv.wait(left)

    def finish(self, device: str, job_id: str, result, sources=None) -> dict:
        """Hand in a result. A result that needs a check becomes a CHECK JOB (`check:<kind>`) for a different device,
        pinged like any job. A finished check job confirms or disputes the job it checked (result {"agrees": bool})."""
        with self.lock:
            j = self.store.job(job_id)
            # A result that says it found nothing ({"nothing": true}) is `empty`: no check job, no mark either way.
            nothing = isinstance(result, dict) and result.get('nothing') is True
            done = self.store.finish(device, job_id, result, sources, nothing=nothing)
            if j and j['kind'].startswith('check:'):
                of = (j['payload'] or {}).get('of')
                orig = self.store.job(of) if of else None
                if orig and orig['status'] == 'done':     # not already checked some other way
                    agrees = isinstance(result, dict) and result.get('agrees') is True
                    held = isinstance(result, dict) and result.get('held') is True
                    self.store.check(device, of, agrees, held=held)
            elif done['status'] == 'done':
                cid = self.store.add_job(f"check:{j['kind']}", urgency=j['urgency'], size=j['size'], needs_check=False,
                                         private=j['private'],
                                         payload={'of': job_id, 'avoid': device, 'item': (j['payload'] or {}).get('item'),
                                                  'proposal': result, 'sources': sources or []})
                self._ping(cid, [])
                done = {**done, 'check_job': cid}
            # (HC 1) a job of a flow moves its flow on: the next stage's jobs, pinged.
            if j and (j.get('payload') or {}).get('flow'):
                for nid in self.flows.advance(self.store.job(job_id), result):
                    self._ping(nid, [])
            return done

    def claim(self, device: str, job: str | None = None):
        with self.lock:
            j = self.store.claim(device, job)
            if j:
                self.pinged.pop(j['id'], None)
                for box in self.inbox.values():
                    if j['id'] in box:
                        box.remove(j['id'])
            return j

    def office(self, names: bool = False) -> dict:
        """(HD 2) The AI office's numbers: each station's batch progress and who holds a baton (team/office.py)."""
        with self.lock:
            jobs = [dict(r) for r in self.store.db.execute('SELECT id, kind, status, created_at, updated_at FROM jobs')]
            batons = [dict(r) for r in self.store.db.execute('SELECT name, holder_job FROM batons WHERE holder_job IS NOT NULL')]
            in_line = [r['job'] for r in self.store.db.execute('SELECT job FROM baton_wait')]
        view = office_view(jobs, batons, in_line)
        return {**view, 'threads': [*self.threads(names), *(self.locals_(names) if self.locals_ else ())]} if self.threads else view

    def status(self) -> dict:
        with self.lock:
            jobs = self.store.jobs()
            by = {}
            for j in jobs:
                by.setdefault(j['status'], []).append({'id': j['id'], 'kind': j['kind'], 'urgency': j['urgency'],
                                                       'holder': j['holder'], 'attempts': j['attempts']})
            return {'devices': [{k: d[k] for k in ('id', 'name', 'kind', 'caps', 'rules', 'facts', 'seen_at', 'record')}
                                for d in self.store.devices()],
                    'jobs': by, 'pinged': {k: v[0] for k, v in self.pinged.items()}}


def load_key(data: Path) -> str:
    """The team key: made once (32 random bytes, hex), kept in the data folder, readable by this user only where it can."""
    data.mkdir(parents=True, exist_ok=True)
    p = data / 'team_key.txt'
    if p.exists():
        k = p.read_text(encoding='utf-8').strip()
        if len(k) >= 32:
            return k
    k = secrets.token_hex(32)
    p.write_text(k + '\n', encoding='utf-8')
    try:
        os.chmod(p, 0o600)
    except OSError:
        pass
    return k


def make_handler(co: Coordinator, key: str, origins=OFFICE_ORIGINS):
    allowed = tuple(origins)

    class H(BaseHTTPRequestHandler):
        server_version = 'NimrodTeam/1'

        def log_message(self, fmt, *args):   # ids and codes only: never a payload, never the key
            pass

        def _send(self, code, obj, cors=False):
            body = json.dumps(obj).encode('utf-8')
            self.send_response(code)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            if cors:
                self._cors()
            self.end_headers()
            self.wfile.write(body)

        def _cors(self):
            o = self.headers.get('Origin') or ''
            if o in allowed:
                self.send_header('Access-Control-Allow-Origin', o)
                self.send_header('Vary', 'Origin')
                self.send_header('Access-Control-Allow-Private-Network', 'true')

        def _office(self):
            """*** GET /office: THE ONE ANSWER GIVEN WITHOUT THE TEAM KEY. *** Argued: a page cannot hold the key (it would sit
            in the person's saved settings, on the site's server), and this answer is counts only (each station's batch
            progress, which station has a baton), no ids, payloads or devices; with --threads, a state and a kind of work for
            each AI session, and its title when the page asks (`names=1`, which it does only for the site's owner; any program on
            this computer can read the same titles from the app's own files). Three guards keep it that way: it answers only a request from this computer, a browser hands it
            only to the pages in `origins`, and the request must be addressed to this computer by its own name (a website can
            point its own name here, and its page would then need no permission from the browser)."""
            host = (self.headers.get('Host') or '').strip().lower()
            name = host[1:].split(']')[0] if host.startswith('[') else host.rsplit(':', 1)[0]
            if self.client_address[0] not in LOCAL or name not in LOCAL:
                self._send(403, {'error': 'only from this computer'})
                return
            self._send(200, co.office(names=(parse_qs(urlparse(self.path).query).get('names') or [''])[0] == '1'), cors=True)

        def do_OPTIONS(self):
            # A browser's preflight for GET /office (Chrome asks before a page reaches this computer).
            if urlparse(self.path).path != '/office' or self.client_address[0] not in LOCAL:
                self.send_response(403)
                self.send_header('Content-Length', '0')
                self.end_headers()
                return
            self.send_response(204)
            self._cors()
            self.send_header('Access-Control-Allow-Methods', 'GET')
            self.send_header('Content-Length', '0')
            self.end_headers()

        def _auth(self):
            """(allowed, device or None). Refused requests have had their 403 sent already."""
            if not secrets.compare_digest(self.headers.get('X-Team-Key', '').encode('utf-8'), key.encode('utf-8')):
                self._send(403, {'error': 'team key'})
                return False, None
            dev = (self.headers.get('X-Team-Device') or '').strip()[:64]
            return True, (dev or None)

        def _body(self):
            n = int(self.headers.get('Content-Length') or 0)
            if n > MAX_BODY:
                raise ValueError('too big')
            raw = self.rfile.read(n) if n else b''
            return json.loads(raw.decode('utf-8')) if raw else {}

        def do_GET(self):
            if urlparse(self.path).path == '/office':
                return self._office()
            ok, dev = self._auth()
            if not ok:
                return
            u = urlparse(self.path)
            if u.path == '/status':
                return self._send(200, co.status())
            if u.path == '/wait':
                if not dev:
                    return self._send(400, {'error': 'X-Team-Device'})
                t = float((parse_qs(u.query).get('timeout') or ['25'])[0])
                jid = co.wait(dev, t)
                return self._send(200, {'job': jid} if jid else {})
            return self._send(404, {'error': 'no such path'})

        def do_POST(self):
            ok, dev = self._auth()
            if not ok:
                return
            try:
                b = self._body()
            except (ValueError, UnicodeDecodeError):
                return self._send(400, {'error': 'body'})
            p = urlparse(self.path).path
            s = co.store
            try:
                with co.lock:
                    if p == '/allow':
                        if self.client_address[0] not in LOCAL:
                            return self._send(403, {'error': 'only from the coordinator’s own computer'})
                        return self._send(200, s.allow(b['device'], b['kind'], int(b.get('largest', 1))))
                    if p == '/flow':
                        # (HC 1) {kind, task, plan?, drafts?, urgency?}: with a plan, run then approve; without, drafts first.
                        kw = {'urgency': b.get('urgency', 'whenever')}
                        if b.get('plan') is not None:
                            return self._send(200, co.start_known(b['kind'], b.get('task'), b['plan'], **kw))
                        return self._send(200, co.start_plan(b['kind'], b.get('task'), drafts=int(b.get('drafts', 2)), **kw))
                    if p == '/job':
                        return self._send(200, co.add_job(kind=b['kind'], urgency=b.get('urgency', 'whenever'),
                                                          size=int(b.get('size', 1)), payload=b.get('payload') or {},
                                                          budget=b.get('budget') or {}, needs_check=b.get('needs_check', True) is not False,
                                                          private=b.get('private') is True))
                    if not dev:
                        return self._send(400, {'error': 'X-Team-Device'})
                    if p == '/device':
                        return self._send(200, s.add_device(dev, b.get('name', ''), b.get('kind', '')))
                    if p == '/report':
                        return self._send(200, s.report(dev, b.get('facts') or {}))
                    if p == '/claim':
                        return self._send(200, co.claim(dev, b.get('job')) or {})
                    if p == '/heartbeat':
                        return self._send(200, {'ok': s.heartbeat(dev, b['job'])})
                    if p == '/finish':
                        return self._send(200, co.finish(dev, b['job'], b.get('result'), b.get('sources') or []))
                    if p == '/check':
                        return self._send(200, s.check(dev, b['job'], b.get('agrees') is True))
                    if p == '/baton/ask':
                        return self._send(200, {'held': s.ask_baton(b['name'], b['job'])})
                    if p == '/baton/release':
                        return self._send(200, {'next': s.release_baton(b['name'], b['job'])})
                return self._send(404, {'error': 'no such path'})
            except KeyError as e:
                return self._send(404, {'error': f'unknown: {e}'})
            except PermissionError as e:
                return self._send(403, {'error': str(e)})
            except ValueError as e:
                return self._send(400, {'error': str(e)})
    return H


def serve(co: Coordinator, key: str, host: str = '127.0.0.1', port: int = DEFAULT_PORT, sweep_s: float = 5.0,
          origins=OFFICE_ORIGINS):
    srv = ThreadingHTTPServer((host, port), make_handler(co, key, origins))
    srv.daemon_threads = True
    stop = threading.Event()

    def sweeper():
        while not stop.wait(sweep_s):
            try:
                co.sweep()
            except Exception as err:  # noqa: BLE001 - keep sweeping
                print('team: sweep', err)
    threading.Thread(target=sweeper, daemon=True).start()
    srv.stop_sweeper = stop
    return srv


def main(argv=None):
    ap = argparse.ArgumentParser(description='The Nimrod device team coordinator.')
    ap.add_argument('--port', type=int, default=DEFAULT_PORT)
    ap.add_argument('--lan', action='store_true', help='listen on the house network too (the team key is required either way)')
    ap.add_argument('--data', default=str(Path.home() / '.nimrod_team'))
    ap.add_argument('--origin', action='append', default=None,
                    help='a page allowed to read GET /office from a browser (repeatable; replaces the built-in list)')
    ap.add_argument('--threads', action='store_true',
                    help='also tell the AI office which AI sessions are open here: a state and a kind of work, no titles')
    ap.add_argument('--no-report', action='store_true',
                    help='keep that on this computer: without it, a helper paired with an account tells the site, for its other screens (report.py)')
    a = ap.parse_args(argv)
    data = Path(a.data)
    key = load_key(data)
    store = TeamStore(str(data / 'team.sqlite3'))
    co = Coordinator(store, threads=Threads() if a.threads else None, locals_=LocalAIs() if a.threads else None)
    srv = serve(co, key, '0.0.0.0' if a.lan else '127.0.0.1', a.port, origins=a.origin or OFFICE_ORIGINS)
    print(f'team coordinator on {"the house network" if a.lan else "this computer"}, port {a.port}; key in {data / "team_key.txt"}')
    if a.threads and not a.no_report:
        threading.Thread(target=Reporter(co.office).run, args=(srv.stop_sweeper,), daemon=True).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
