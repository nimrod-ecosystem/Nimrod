"""worker.py - ONE DEVICE OF THE TEAM: join, say what it is like, wait for a ping, do the job, hand it in (note GX step 2).

It does only the kinds it has a handler for (HANDLERS) AND the coordinator allows it (its caps). Version 1's kinds:
    kiwix-dates          find a date for a research item in Kiwix (kiwix_dates.propose)
    check:kiwix-dates    check another device's date against the same article (kiwix_dates.check)
    tone-clips           one board phrase recorded in one tone, with --tone-clips DIR (team/tone_clips.py)

Run, from web/:
    py -3.13 -m team.worker --coordinator http://127.0.0.1:8799 --key-file ~/.nimrod_team/team_key.txt --device desk \\
        --kiwix http://127.0.0.1:8095
The key file is the coordinator's own team_key.txt, copied onto this device by a person.

WHAT IT SAYS ABOUT ITSELF: free disk, and `idle` with `since`: nobody has used this computer for a few minutes (local_ai.py). Where that
cannot be told (a Pi) it is "idle" while it runs, so only run one on a machine that may work (the run rules are still the
coordinator's: hours, heat, charging, private data).

A LOCAL AI AS THE WORKER: --model qwen2.5:3b --model-kind <kind> does that kind's stages with it, and nothing else. It takes a job only
when local_ai.py says there is room, and says it is busy until then.
"""
from __future__ import annotations

import argparse
import json
import shutil
import socket
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

from team import kiwix_dates, local_ai

# How often a held job's lease is renewed. A minute: well inside the coordinator's ten-minute lease.
HEARTBEAT_S = 60


def facts_here(path: str = '.') -> dict:
    f = {**local_ai.idle_sign(local_ai.settings()['away_min'] * 60), 'host': socket.gethostname()}
    try:
        f['disk_free_gb'] = round(shutil.disk_usage(path).free / 1e9, 1)
    except OSError:
        pass
    return f


class Client:
    def __init__(self, base: str, key: str, device: str):
        self.base = base.rstrip('/')
        self.key = key
        self.device = device

    def call(self, method: str, path: str, body=None, timeout: float = 70):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method)
        req.add_header('X-Team-Key', self.key)
        req.add_header('X-Team-Device', self.device)
        if data:
            req.add_header('Content-Type', 'application/json')
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read() or b'{}')


def handlers(kiwix: kiwix_dates.Kiwix):
    return {
        'kiwix-dates': lambda p: kiwix_dates.propose(p.get('item') or {}, kiwix),
        'check:kiwix-dates': lambda p: kiwix_dates.check_verdict(p.get('item') or {}, p.get('proposal') or {}, kiwix),
    }


def work_once(c: Client, hs: dict, wait_s: float = 25, heartbeat_s: float = HEARTBEAT_S, gate=None) -> str | None:
    """Wait for one ping (or take an open job), do it, hand it in. Returns the job id done, or None."""
    room = gate is None or gate.ready()
    c.call('POST', '/report', {'facts': {**facts_here(), **({} if gate is None else {'idle': room})}})
    pinged = c.call('GET', f'/wait?timeout={wait_s}', timeout=wait_s + 15).get('job')
    if gate is not None and not (room and gate.ready()):      # asked again: the wait was up to `wait_s` long
        gate.ais.say(gate.model, 'room' if pinged else None)
        return None
    job = c.call('POST', '/claim', {'job': pinged} if pinged else {})
    if not job or not job.get('id'):
        return None
    h = hs.get(job['kind'])
    if not h:
        # Allowed a kind it cannot do: hand nothing in; the lease runs out and another device gets it.
        return None
    # (2026-11-28) THE LEASE IS RENEWED WHILE THE JOB RUNS, every HEARTBEAT_S, not only after it: a tone clip's first job
    # loads a model for nearly three minutes, and a job longer than the lease would lose it to another device midway.
    done = threading.Event()

    def beat():
        while not done.wait(heartbeat_s):
            try:
                c.call('POST', '/heartbeat', {'job': job['id']})
            except (urllib.error.URLError, OSError):
                pass   # the coordinator is away for a moment; the next beat tries again
    t = threading.Thread(target=beat, daemon=True)
    t.start()
    if gate is not None:
        gate.ais.say(gate.model, 'working')
    try:
        out = h(job.get('payload') or {})
    finally:
        done.set()
        t.join(2)
        if gate is not None:
            gate.ais.say(gate.model, None)
    sources = out.get('sources', []) if isinstance(out, dict) else []
    c.call('POST', '/finish', {'job': job['id'], 'result': out, 'sources': sources})
    return job['id']


def main(argv=None):
    ap = argparse.ArgumentParser(description='A Nimrod device team worker.')
    ap.add_argument('--coordinator', default='http://127.0.0.1:8799')
    ap.add_argument('--key-file', default=str(Path.home() / '.nimrod_team' / 'team_key.txt'))
    ap.add_argument('--device', default=socket.gethostname())
    ap.add_argument('--kind', default='computer')
    ap.add_argument('--kiwix', default='http://127.0.0.1:8095')
    ap.add_argument('--book', default='wikipedia_en-simple_all_maxi_2026-09')
    ap.add_argument('--tone-clips', default=None, help='do tone-clips jobs, writing the clips into this folder (needs Chatterbox)')
    ap.add_argument('--reference', default='', help='with --tone-clips: the voice to speak in (none: the model’s own)')
    ap.add_argument('--model', default='', help='a local AI (Ollama) does the work, when there is room for it (local_ai.py)')
    ap.add_argument('--model-kind', action='append', default=[], help='with --model: a kind of task it does (repeatable)')
    a = ap.parse_args(argv)
    key = Path(a.key_file).expanduser().read_text(encoding='utf-8').strip()
    c = Client(a.coordinator, key, a.device)
    c.call('POST', '/device', {'name': a.device, 'kind': a.kind})
    hs = handlers(kiwix_dates.Kiwix(a.kiwix, a.book))
    if a.tone_clips:
        from team.tone_clips import ToneClips, KIND
        hs[KIND] = ToneClips(a.tone_clips, a.reference)
    gate = None
    if a.model:
        from team import model_worker
        gate, hs = local_ai.Gate(a.model, local_ai.LocalAIs()), {}
        for k in a.model_kind:
            hs.update(model_worker.handlers(k, a.model))
    print(f'worker {a.device}: waiting for jobs ({", ".join(hs)})')
    while True:
        try:
            jid = work_once(c, hs, gate=gate)
            if jid:
                print(f'worker {a.device}: did {jid}')
        except (urllib.error.URLError, OSError) as err:
            print(f'worker {a.device}: coordinator not reachable ({err}); trying again in 30 s')
            time.sleep(30)


if __name__ == '__main__':
    main()
