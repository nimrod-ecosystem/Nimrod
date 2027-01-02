#!/usr/bin/env python3
"""The helper package, tested with no download and no real registry: a dictionary stands in for the
registry, temporary folders for the program, data and Start menu folders, and the speech program runs
with its fake backend (no model). One section starts the REAL supervisor, which starts the REAL speech
program as a child process, on free ports, and stops it again.

Run, from web/:
    py -3.13 nimrod_helper/test_helper.py
"""
from __future__ import annotations

import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(WEB))
from nimrod_helper import settings as S  # noqa: E402
from nimrod_helper import supervisor as SV  # noqa: E402
from nimrod_helper import install_windows as W  # noqa: E402
from nimrod_helper import build_windows as B  # noqa: E402
from nimrod_helper import nimrod_mcp as M  # noqa: E402
from nimrod_helper import todo_md as T  # noqa: E402

passed = 0
failed = 0


def check(name: str, cond, detail=''):
    global passed, failed
    if cond:
        passed += 1
        print(f'PASS  {name}')
    else:
        failed += 1
        print(f'FAIL  {name}   {detail}')


def free_port() -> int:
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


# ------------------------------------------------------------------------------- settings ----
def settings_tests(tmp: Path):
    st, problem = S.load(tmp / 'none.json')
    check('settings: no file -> the defaults, and no problem', st == S.DEFAULTS and problem == '')
    check('settings: speech is on by default, media is off until a folder is chosen',
          st['speech']['on'] is True and st['media']['on'] is False and st['media']['folder'] == '')
    check('settings: the speech port is the one the site looks at (speech_engines.js LOCAL_URL 8797)',
          st['speech']['port'] == 8797
          and "LOCAL_URL = 'ws://127.0.0.1:8797/speech'" in (WEB / 'client' / 'speech_engines.js').read_text(encoding='utf-8'))
    (tmp / 'broken.json').write_text('{not json', encoding='utf-8')
    st2, problem2 = S.load(tmp / 'broken.json')
    check('settings: a broken file -> still the defaults, and it says why', st2 == S.DEFAULTS and 'could not be read' in problem2)
    S.save(tmp / 's.json', {'media': {'on': True, 'folder': 'D:/Pics'}, 'extra': 1})
    st3, _ = S.load(tmp / 's.json')
    check('settings: a file lays over the defaults one level deep (media.port kept, extra kept)',
          st3['media'] == {**S.DEFAULTS['media'], 'on': True, 'folder': 'D:/Pics'} and st3['extra'] == 1
          and st3['speech'] == S.DEFAULTS['speech'])
    check('settings: the model lives in the data folder unless a place is named',
          S.models_dir(S.DEFAULTS, tmp) == tmp / 'models'
          and S.models_dir({'speech': {'modelsDir': str(tmp / 'cache')}}, tmp) == tmp / 'cache')
    check('settings: the speech program answers to no other name by default (allowHosts empty)',
          st['speech']['allowHosts'] == [])
    sd = tmp / 'sec'
    check('secret: no file -> no pass phrase', S.read_secret(sd) is None)
    S.write_secret('a pass phrase', sd)
    check('secret: kept in its own file in the data folder, NOT in settings.json',
          S.secret_path(sd) == sd / 'speech_secret.txt' and S.read_secret(sd) == 'a pass phrase'
          and not S.settings_path(sd).exists())
    S.secret_path(sd).write_bytes('﻿  spaced phrase \r\n'.encode('utf-8'))
    check('secret: an editor\'s line ending and BOM are dropped, its own spaces are kept',
          S.read_secret(sd) == '  spaced phrase ', repr(S.read_secret(sd)))
    S.secret_path(sd).write_text('\n', encoding='utf-8')
    check('secret: an empty file -> no pass phrase', S.read_secret(sd) is None)
    check('secret: cleared -> gone, and clearing again says there was none',
          S.clear_secret(sd) and not S.secret_path(sd).exists() and not S.clear_secret(sd))
    old = os.environ.get('NIMROD_HELPER_DATA')
    os.environ['NIMROD_HELPER_DATA'] = str(tmp / 'dd')
    check('settings: NIMROD_HELPER_DATA moves the data folder (the tests use it)', S.data_dir() == tmp / 'dd')
    if old is None:
        del os.environ['NIMROD_HELPER_DATA']
    else:
        os.environ['NIMROD_HELPER_DATA'] = old
    if sys.platform == 'win32':
        check('settings: on Windows, per user: the program under %LOCALAPPDATA%\\Programs, the data under %LOCALAPPDATA%',
              str(S.install_dir()).lower().endswith('\\programs\\nimrod helper') and str(S.data_dir()).lower().endswith('\\nimrod helper'),
              f'{S.install_dir()} {S.data_dir()}')


# ------------------------------------------------------------------------------- the plan ----
def plan_tests(tmp: Path):
    app, data = tmp / 'app', tmp / 'data'
    p = SV.plan(S.DEFAULTS, app, 'PY', data)
    check('plan: the defaults run the speech program alone', [x['name'] for x in p] == ['speech'])
    sp = p[0]
    check('plan: speech is `-m speech_service --port 8797`, from the app folder (whisper, small.en: its own defaults), '
          'allowing the sites the status page allows',
          sp['argv'] == ['PY', '-m', 'speech_service', '--port', '8797',
                         '--allow-origin', 'https://nimrodecosystem.com,https://nimrod.onrender.com',
                         '--voiceprints', str(data / 'voiceprints')]
          and sp['cwd'] == str(app), sp['argv'])
    check('*** plan: voiceprints (row 2.56) are kept in the helper\'s DATA folder - never inside app\\, which an '
          'update replaces wholesale ***', sp['argv'][sp['argv'].index('--voiceprints') + 1] == str(data / 'voiceprints')
          and str(app) not in sp['argv'][sp['argv'].index('--voiceprints') + 1], sp['argv'])
    check('*** the installer never copies voiceprints made beside the speech program into the app ***',
          W.skipped('voiceprints'))
    s1 = S.merged(S.DEFAULTS, {'platform': 'https://self.example/', 'alsoAllow': ['https://self.example', 'http://box:8000']})
    a1 = SV.plan(s1, app, 'PY', data)[0]['argv']
    check('plan: a self-hosted Nimrod is what the speech program allows (no repeats, no trailing slash)',
          a1[a1.index('--allow-origin') + 1] == 'https://self.example,http://box:8000', a1)
    check('plan: the model is kept in the data folder (HF_HOME), so uninstalling removes it',
          sp['env']['HF_HOME'] == str(data / 'models'))
    s2 = S.merged(S.DEFAULTS, {'speech': {'modelsDir': str(tmp / 'hf'), 'model': 'base.en'}})
    p2 = SV.plan(s2, app, 'PY', data)[0]
    check('plan: a named model place and another model are passed on',
          p2['env']['HF_HOME'] == str(tmp / 'hf') and p2['argv'][5:7] == ['--model', 'base.en'], p2['argv'])
    (tmp / 'models').mkdir(exist_ok=True)
    p3 = SV.plan(S.DEFAULTS, app, 'PY', data)[0]
    check('plan: a model that came in the package (beside app/) is used when no place is named',
          p3['env']['HF_HOME'] == str(tmp / 'models'))
    check('plan: no pass phrase and no other names -> no --allow-host, no --secret, no NIMROD_SPEECH_SECRET set',
          '--allow-host' not in sp['argv'] and '--secret' not in sp['argv'] and 'NIMROD_SPEECH_SECRET' not in sp['env'])
    s7 = S.merged(S.DEFAULTS, {'speech': {'allowHosts': [' desk.tail.ts.net ', '', 'other.example']}})
    p7 = SV.plan(s7, app, 'PY', data, secret='the phrase')[0]
    check('plan: allowHosts are passed as one --allow-host (blanks dropped)',
          p7['argv'][p7['argv'].index('--allow-host') + 1] == 'desk.tail.ts.net,other.example', p7['argv'])
    check('*** plan: the pass phrase goes in the speech program\'s environment, NEVER on its command line ***',
          p7['env'].get('NIMROD_SPEECH_SECRET') == 'the phrase' and 'the phrase' not in ' '.join(p7['argv'])
          and '--secret' not in p7['argv'], p7['argv'])
    check('plan: the backend and model are still whisper small.en (the speech program\'s defaults)',
          '--backend' not in p7['argv'] and '--model' not in p7['argv'])
    p4 = SV.plan(S.merged(S.DEFAULTS, {'speech': {'backend': 'fake'}}), app, 'PY', data)[0]
    check('plan: another backend is passed on, with no model', p4['argv'][5:7] == ['--backend', 'fake']
          and '--model' not in p4['argv'], p4['argv'])
    s5 = S.merged(S.DEFAULTS, {'speech': {'on': False}, 'media': {'on': True}})
    p5 = SV.plan(s5, app, 'PY', data)
    check('plan: media on with no folder is listed, not started, and says why',
          len(p5) == 1 and p5[0]['argv'] is None and 'no folder' in p5[0]['why'])
    s6 = S.merged(S.DEFAULTS, {'speech': {'on': False}, 'media': {'on': True, 'folder': 'D:/Pics', 'name': 'Den'}})
    a6 = SV.plan(s6, app, 'PY', data)[0]['argv']
    check('plan: media with a folder runs the agent on it, allowing the sites the status page allows, on 8770',
          a6 == ['PY', str(app / 'media_agent' / 'agent.py'), '--root', 'D:/Pics', '--port', '8770',
                 '--platform', 'https://nimrodecosystem.com',
                 '--origin', 'https://nimrodecosystem.com,https://nimrod.onrender.com', '--name', 'Den'], a6)
    check('plan: nothing on -> nothing runs', SV.plan(S.merged(S.DEFAULTS, {'speech': {'on': False}}), app, 'PY', data) == [])
    # note JZ 1: somebody's records for their other screens (a records agent).
    check('*** records are off by default, with no folder and nobody allowed ***',
          S.DEFAULTS['records']['on'] is False and S.DEFAULTS['records']['folder'] == '' and S.DEFAULTS['records']['allowLogins'] == [])
    off = {'speech': {'on': False}}
    pr1 = SV.plan(S.merged(S.DEFAULTS, {**off, 'records': {'on': True, 'folder': 'E:/Rec'}}), app, 'PY', data)
    check('*** records on with nobody allowed: listed, not started, and says why ***',
          len(pr1) == 1 and pr1[0]['argv'] is None and 'nobody' in pr1[0]['why'])
    pr2 = SV.plan(S.merged(S.DEFAULTS, {**off, 'records': {'on': True, 'allowLogins': ['me@example.com']}}), app, 'PY', data)
    check('records on with no folder: not started', pr2[0]['argv'] is None and 'no folder' in pr2[0]['why'])
    pr3 = SV.plan(S.merged(S.DEFAULTS, {**off, 'records': {'on': True, 'folder': 'E:/Rec', 'allowLogins': ['me@example.com']}}),
                  app, 'PY', data)[0]['argv']
    check('records with a folder and a login: a records agent on 8771, that login only',
          pr3[:7] == ['PY', str(app / 'media_agent' / 'agent.py'), '--root', 'E:/Rec', '--port', '8771', '--records']
          and pr3[pr3.index('--allow-login') + 1] == 'me@example.com' and '--lan' not in pr3, pr3)
    # row 2.49 (the folder tree, step 4): the person's Nimrod folder, when the settings name one.
    check('the Nimrod folder is empty by default: nothing changes for anybody who never sets it',
          S.DEFAULTS['nimrodFolder'] == '' and '--root' not in SV.plan(S.DEFAULTS, app, 'PY', data)[0]['argv'])
    sr = S.merged(S.DEFAULTS, {'nimrodFolder': 'D:/Nimrod', 'media': {'on': True}})
    pr = SV.plan(sr, app, 'PY', data)
    sargv = [x for x in pr if x['name'] == 'speech'][0]['argv']
    margv = [x for x in pr if x['name'] == 'media'][0]['argv']
    check('*** set: speech finds its Voice model there (--root) ***', sargv[sargv.index('--root') + 1] == 'D:/Nimrod', sargv)
    check('*** media turned on with no folder of its own serves the Nimrod folder\'s Pictures, and keeps history in its Data ***',
          margv[margv.index('--root') + 1] == str(Path('D:/Nimrod') / 'Pictures')
          and margv[margv.index('--data-dir') + 1] == str(Path('D:/Nimrod') / 'Data'), margv)
    check('...a media folder of its own still wins', SV.plan(S.merged(sr, {'media': {'folder': 'E:/Photos'}}), app, 'PY', data)[1]['argv'][3] == 'E:/Photos')
    check('...and the Nimrod folder never turns media on by itself',
          [x['name'] for x in SV.plan(S.merged(S.DEFAULTS, {'nimrodFolder': 'D:/Nimrod'}), app, 'PY', data)] == ['speech'])
    # row 2.231: the AI relay (this computer's Ollama for the house's other screens).
    check('*** the AI relay is OFF by default: nothing of this computer\'s AI is offered to other devices ***',
          S.DEFAULTS['ai']['on'] is False and 'ai' not in [x['name'] for x in SV.plan(S.DEFAULTS, app, 'PY', data)])
    pa = [x for x in SV.plan(S.merged(S.DEFAULTS, {'ai': {'on': True}}), app, 'PY', data) if x['name'] == 'ai']
    check('*** on: the relay runs from the program folder, 11435 -> Ollama on 127.0.0.1:11434 ***',
          len(pa) == 1 and pa[0]['argv'] == ['PY', str(app / 'tools' / 'ollama_tailnet_proxy.py'), '--port', '11435',
                                             '--upstream', '127.0.0.1:11434'] and pa[0]['port'] == 11435, pa)
    pb = [x for x in SV.plan(S.merged(S.DEFAULTS, {'ai': {'on': True, 'port': 11500, 'upstream': '127.0.0.1:11999'}}),
                             app, 'PY', data) if x['name'] == 'ai'][0]['argv']
    check('...its port and Ollama\'s address are settings', pb[-4:] == ['--port', '11500', '--upstream', '127.0.0.1:11999'], pb)
    # note GX: the device team's coordinator.
    check('*** the device team is OFF by default: no work is handed to other machines ***',
          S.DEFAULTS['team']['on'] is False and 'team' not in [x['name'] for x in SV.plan(S.DEFAULTS, app, 'PY', data)])
    pt = [x for x in SV.plan(S.merged(S.DEFAULTS, {'team': {'on': True}}), app, 'PY', data) if x['name'] == 'team']
    check('*** on: the coordinator on 8799, this computer only, its records in the helper\'s data folder ***',
          len(pt) == 1 and pt[0]['argv'] == ['PY', '-m', 'team.coordinator', '--port', '8799', '--data', str(Path(data) / 'team')]
          and pt[0]['env']['PYTHONPATH'] == str(app), pt)
    pl = [x for x in SV.plan(S.merged(S.DEFAULTS, {'team': {'on': True, 'lan': True, 'port': 8800}}), app, 'PY', data) if x['name'] == 'team'][0]['argv']
    check('...the house network only when asked, and the port a setting', pl[-1] == '--lan' and pl[pl.index('--port') + 1] == '8800', pl)
    check('the team ships in the package', 'team' in W.APP_PARTS)
    # (row 2.125) the Home Assistant bridge.
    check('*** the Home Assistant bridge is OFF by default: nothing reaches the house\'s lights ***',
          S.DEFAULTS['homeAssistant']['on'] is False and 'homeAssistant' not in [x['name'] for x in SV.plan(S.DEFAULTS, app, 'PY', data)])
    ph = [x for x in SV.plan(S.merged(S.DEFAULTS, {'homeAssistant': {'on': True}}), app, 'PY', data) if x['name'] == 'homeAssistant']
    check('*** on: the Pis\' own bridge file, on 8766, asked only by the same sites as every other part ***',
          len(ph) == 1 and ph[0]['argv'] == ['PY', str(app / 'kiosk_installer' / 'deploy' / 'nimrod-ha-bridge.py')]
          and ph[0]['port'] == 8766 and ph[0]['env']['NIMROD_HA_PORT'] == '8766'
          and ph[0]['env']['NIMROD_HA_ORIGINS'] == ','.join(SV.allowed_sites(S.DEFAULTS)), ph)
    check('...its port a setting', [x for x in SV.plan(S.merged(S.DEFAULTS, {'homeAssistant': {'on': True, 'port': 8767}}), app, 'PY', data)
                                    if x['name'] == 'homeAssistant'][0]['env']['NIMROD_HA_PORT'] == '8767')
    check('the bridge ships in the package, and the file it names exists', 'kiosk_installer/deploy/nimrod-ha-bridge.py' in W.APP_PARTS
          and (Path(__file__).resolve().parents[1] / 'kiosk_installer' / 'deploy' / 'nimrod-ha-bridge.py').is_file())
    pyw = tmp / 'pythonw.exe'
    pyw.write_text('')
    (tmp / 'python.exe').write_text('')
    check('plan: the parts run under python.exe (logs, no window), even when the helper runs under pythonw',
          SV.child_python(str(pyw)) == str(tmp / 'python.exe'))


def origin_tests():
    st = S.DEFAULTS
    ok = SV.allowed_origin
    check('status page: the person\'s Nimrod may read it', ok('https://nimrodecosystem.com', st) and ok('https://nimrodecosystem.com/', st))
    check('status page: the older address too', ok('https://nimrod.onrender.com', st))
    check('status page: a page on this computer may (the dev server)', ok('http://127.0.0.1:8680', st) and ok('http://localhost:8000', st))
    check('*** status page: any other site may not ***',
          not ok('https://evil.example', st) and not ok('http://127.0.0.1.evil.example', st) and not ok('', st)
          and not ok('null', st) and not ok('https://nimrodecosystem.com.evil.example', st))
    # The speech program runs on its own too (a Pi has no helper), so it keeps its own copy of the default
    # sites and its own check. These fail if either drifts from the helper's.
    from speech_service import service as SP
    check('*** speech program: its default sites are the helper\'s platform + alsoAllow ***',
          tuple(SV.allowed_sites(st)) == SP.DEFAULT_SITES, (SV.allowed_sites(st), SP.DEFAULT_SITES))
    cases = ['https://nimrodecosystem.com', 'https://nimrodecosystem.com/', 'https://nimrod.onrender.com',
             'http://127.0.0.1:8680', 'http://localhost:8000', 'http://[::1]:9', 'https://evil.example', 'null',
             'http://127.0.0.1.evil.example', 'https://nimrodecosystem.com.evil.example', 'https://localhost:8000']
    differ = [o for o in cases if ok(o, st) != SP.origin_allowed(o, SP.DEFAULT_SITES)]
    check('*** speech program and status page agree on every site (a page with an Origin) ***', not differ, differ)
    check('status page: "on this computer" and the Host check are the speech program\'s own, not a copy',
          SV.LOCAL_ORIGIN is SP.LOCAL_ORIGIN and SV.host_refusal is SP.host_refusal)

# ---------------------------------------------------------------------- one part, restarted ----
class FakeProc:
    n = 0

    def __init__(self):
        FakeProc.n += 1
        self.pid = 1000 + FakeProc.n
        self.code = None
        self.killed = False

    def poll(self):
        return self.code

    def terminate(self):
        self.code = 0

    def wait(self, timeout=None):
        return self.code

    def kill(self):
        self.killed = True


def part_tests(tmp: Path):
    t = [0.0]
    procs = []
    up = [False]

    def popen(argv, **kw):
        procs.append((argv, kw))
        return FakeProc()

    spec = SV.plan(S.DEFAULTS, tmp / 'app', 'PY', tmp / 'pdata')[0]
    part = SV.Part(spec, tmp / 'logs', popen=popen, clock=lambda: t[0], probe=lambda port: up[0])
    part.start()
    check('part: started, and "starting" says the model is being fetched (none in the cache yet)',
          part.state == 'starting' and 'downloaded once' in part.note and len(procs) == 1, part.note)
    check('part: its output goes to its own log, with no window', procs[0][1]['stdout'] is not None
          and (tmp / 'logs' / 'speech.log').exists()
          and procs[0][1]['creationflags'] == (SV.CREATE_NO_WINDOW if sys.platform == 'win32' else 0))
    up[0] = True
    part.poll()
    check('part: the port answers -> running, note cleared', part.state == 'running' and part.note == '')
    up[0] = False           # it stops, and its port goes quiet with it
    part.proc.code = 1
    t[0] = 10
    part.poll()
    check('part: it stopped -> "starting again", after a 2 s wait', part.state == 'restarting' and part.next_at == 12)
    t[0] = 11
    part.poll()
    check('part: ...not before the wait', len(procs) == 1)
    t[0] = 12
    part.poll()
    check('part: ...then started again, counted', len(procs) == 2 and part.restarts == 1 and part.state == 'starting')
    waits = []
    for _ in range(5):
        part.proc.code = 1
        part.poll()
        waits.append(part.next_at - t[0])
        t[0] = part.next_at
        part.poll()
    check('part: stopping again and again waits longer each time, up to a minute', waits == [5, 15, 60, 60, 60], waits)
    t[0] += SV.STABLE_S + 1
    part.proc.code = 1
    part.poll()
    check('part: after staying up five minutes, a stop is a fresh one (2 s again)', part.next_at - t[0] == 2)
    t[0] = part.next_at
    part.poll()
    part.stop()
    check('part: stop ends it', part.state == 'stopped' and part.proc is None)
    md = SV.Part({'name': 'media', 'label': 'Media agent', 'argv': None, 'port': 8770, 'why': 'no folder chosen yet'},
                 tmp / 'logs', popen=popen)
    md.start()
    md.poll()
    check('part: media with no folder never starts, and says why', md.state == 'waiting' and len(procs) == 8
          and md.status()['note'] == 'no folder chosen yet', (md.state, len(procs)))

    # ONE COPY PER PORT: something already answers on the part's port (a copy started by hand).
    busy = [True]
    bprocs = []
    mspec = SV.plan(S.merged(S.DEFAULTS, {'speech': {'on': False}, 'media': {'on': True, 'folder': str(tmp)}}),
                    tmp / 'app', 'PY', tmp / 'pdata')[0]
    bp = SV.Part(mspec, tmp / 'logs', popen=lambda argv, **kw: (bprocs.append(argv), FakeProc())[1],
                 clock=lambda: t[0], probe=lambda port: busy[0])
    bp.start()
    check('*** part: its port already answers -> no second copy is started; it waits and says why ***',
          bprocs == [] and bp.proc is None and bp.state == 'waiting' and 'already in use' in bp.note
          and 'second copy' in bp.note, (bprocs, bp.state, bp.note))
    mlog = (tmp / 'logs' / 'media.log').read_text(encoding='utf-8')
    check('part: ...with one line in its log', mlog.count('not starting: port 8770 is already in use') == 1, mlog[-300:])
    t[0] += SV.PORT_BUSY_RECHECK_S
    bp.poll()
    check('part: still in use when it looks again -> still not started, and the log line is not repeated',
          bprocs == [] and bp.state == 'waiting' and bp.restarts == 0
          and (tmp / 'logs' / 'media.log').read_text(encoding='utf-8').count('not starting') == 1)
    busy[0] = False
    t[0] += SV.PORT_BUSY_RECHECK_S - 1
    bp.poll()
    check('part: ...not before the next look', bprocs == [])
    t[0] += 1
    bp.poll()
    check('*** part: the other copy is gone -> the helper starts its own ***',
          len(bprocs) == 1 and bp.state == 'starting' and bp.note == '', (bprocs, bp.state, bp.note))

    # A part that STOPPED, whose port is then taken by a copy started by hand: the helper's look finds the port
    # busy, and nothing restarted - so nothing is counted until the helper really starts its own again.
    rbusy = [False]
    rprocs = []
    rp = SV.Part(mspec, tmp / 'logs', popen=lambda argv, **kw: (rprocs.append(argv), FakeProc())[1],
                 clock=lambda: t[0], probe=lambda port: rbusy[0])
    rp.start()
    rp.proc.code = 1
    rp.poll()
    rbusy[0] = True
    t[0] = rp.next_at
    rp.poll()
    check('*** part: stopped, then its port is busy when it would start again -> no restart counted ***',
          rp.state == 'waiting' and rp.restarts == 0 and len(rprocs) == 1, (rp.state, rp.restarts, len(rprocs)))
    rbusy[0] = False
    t[0] = rp.next_at
    rp.poll()
    check('part: ...and counted once when the helper does start it again', rp.restarts == 1 and len(rprocs) == 2
          and rp.state == 'starting', (rp.restarts, len(rprocs), rp.state))

    def bad_popen(argv, **kw):
        raise OSError('no such program')
    b = SV.Part(spec, tmp / 'logs', popen=bad_popen, clock=lambda: t[0], probe=lambda port: False)
    b.start()
    check('part: a part that cannot even start says so and tries again later', b.state == 'failed' and 'could not start' in b.note
          and b.next_at > t[0])


def status_privacy_tests(tmp: Path):
    secret = 'D:/Family/Very private folder'
    s = S.merged(S.DEFAULTS, {'media': {'on': True, 'folder': secret}})
    data = tmp / 'sdata'
    S.save(S.settings_path(data), s)
    sup = SV.Supervisor(tmp / 'app', data, 'PY', popen=lambda argv, **kw: FakeProc(), probe=lambda p: False)
    sup.start()
    st = sup.status()
    check('*** status: never says the media folder, never a command line ***',
          secret not in json.dumps(st) and 'argv' not in json.dumps(st), json.dumps(st))
    check('status: both parts listed, with their ports', [p['name'] for p in st['parts']] == ['speech', 'media']
          and st['parts'][1]['port'] == 8770)
    pids = json.loads((data / 'helper.pids').read_text())
    check('status: the process ids are written for uninstall (the helper and each part)',
          pids.get('helper') == os.getpid() and isinstance(pids.get('speech'), int) and isinstance(pids.get('media'), int))
    html = SV.status_html(st)
    check('status page: plain words, how to stop it starting, how to remove it', 'Startup apps' in html and 'Uninstall' in html
          and secret not in html)
    sup.stop()


def todo_route_tests(tmp: Path):
    """/todo: one list, read only, to the person's own site and to nobody else."""
    import threading
    from http.server import ThreadingHTTPServer
    root = tmp / 'folder'
    (root / 'To-do').mkdir(parents=True)
    (root / 'To-do' / 'To-do.md').write_bytes('- [ ] Water the plants é\r\n'.encode())
    (root / 'secret.md').write_text('not a list', encoding='utf-8')
    ask = lambda name, **st: SV.todo_answer(S.merged(S.DEFAULTS, {'nimrodFolder': str(root), **st}), name)  # noqa: E731
    check('to-do: the default list, as it is in the file', ask('') == {'ok': True, 'state': 'ok', 'text': '- [ ] Water the plants é\r\n'}, ask(''))
    check('to-do: a list that is not there is empty, and is not made', ask('Shopping')['state'] == 'empty' and not (root / 'To-do' / 'Shopping.md').exists())
    check('*** to-do: no name reaches a file outside the To-do folder ***', all(ask(n)['state'] == 'empty' for n in ('../secret', '..\\secret', str(root / 'secret'), '....//secret')))
    check('to-do: no Nimrod folder set, so nothing', ask('', nimrodFolder='') == {'ok': False, 'state': 'none'})
    data = tmp / 'data'
    S.save(S.settings_path(data), S.merged(S.DEFAULTS, {'nimrodFolder': str(root), 'speech': {'on': False}}))
    sup = SV.Supervisor(tmp / 'app', data, 'PY', popen=lambda argv, **kw: FakeProc(), probe=lambda p: False)
    srv = ThreadingHTTPServer(('127.0.0.1', 0), SV.make_handler(sup))
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    # Whose page it is (pass_is_ours): the site is asked with the helper's own key, and only a plain yes will do.
    from nimrod_helper import nimrod_mcp as NM
    asked = []

    def site(status, answer):
        return lambda m, u, b, h: asked.append((m, u, b, h)) or (status, answer)
    check('to-do: a helper that belongs to nobody yet reads out nothing', SV.pass_is_ours('p1', data, http=site(200, {'ok': True})) is False and not asked)
    NM.write_key('https://nimrodecosystem.com', 'k-not-real', data)
    check('*** to-do: the site says the pass is from this account: yes ***', SV.pass_is_ours('p1', data, http=site(200, {'ok': True})) is True
          and asked[-1] == ('POST', 'https://nimrodecosystem.com/api/helper/list-pass/check', {'helper_pass': 'p1'}, {'X-Device-Key': 'k-not-real'}), asked)

    def down(*a):
        raise OSError('no internet')
    check('*** to-do: another account, a key taken away, an error, odd words, or no answer: no ***', not any(SV.pass_is_ours('p1', data, http=h) for h in (
        site(200, {'ok': False}), site(401, None), site(500, None), site(200, None), site(200, {'ok': 'yes'}), down)))
    n = len(asked)
    check('to-do: a page with no pass is refused without asking', not SV.pass_is_ours('', data, http=site(200, {'ok': True})) and len(asked) == n)
    real, SV.pass_is_ours = SV.pass_is_ours, lambda given, d: given == 'good' and d == data

    def get(origin, given='good'):
        req = urllib.request.Request(f'http://127.0.0.1:{srv.server_port}/todo?list=To-do', headers={**({'Origin': origin} if origin else {}), SV.PASS_HEADER: given})
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, r.read().decode(), r.headers.get('Access-Control-Allow-Origin')
        except urllib.error.HTTPError as err:
            return err.code, err.read().decode(), None
    try:
        code, body, acao = get('https://nimrodecosystem.com')
        check('to-do: the person\'s own site reads it', code == 200 and 'Water the plants' in json.loads(body)['text'] and acao == 'https://nimrodecosystem.com', (code, body))
        check('to-do: the answer never says where the folder is', str(root) not in body and root.name not in body)
        check('*** to-do: another site, or a page that does not say, gets 403 and no tasks ***',
              all(get(o)[0] == 403 and 'plants' not in get(o)[1] for o in ('https://evil.example', 'null', '')))
        check('*** to-do: the right site, but signed out or another account: 403 and no tasks ***',
              all(get('https://nimrodecosystem.com', g)[0] == 403 and 'plants' not in get('https://nimrodecosystem.com', g)[1] for g in ('', 'bad')))
        req = urllib.request.Request(f'http://127.0.0.1:{srv.server_port}/todo', method='OPTIONS', headers={'Origin': 'https://nimrodecosystem.com'})
        with urllib.request.urlopen(req, timeout=5) as r:
            check('to-do: the browser may send the pass', r.headers.get('Access-Control-Allow-Headers') == SV.PASS_HEADER)
        js = (Path(__file__).resolve().parents[1] / 'client' / 'todo_folder.js').read_text(encoding='utf-8')
        check('to-do: the page sends it under the same name', f"'{SV.PASS_HEADER}'" in js)
    finally:
        SV.pass_is_ours = real
        srv.shutdown()
        srv.server_close()


# --------------------------------------------- the pass phrase and the secure name (inbox BV) ----
PHRASE = 'test-phrase-not-real-7Qz'


def secret_tests(tmp: Path):
    import contextlib
    import io
    from nimrod_helper import __main__ as M
    data = tmp / 'sdata'
    S.save(S.settings_path(data), S.merged(S.DEFAULTS, {'speech': {'allowHosts': ['desk.tail.ts.net']}}))
    S.write_secret(PHRASE, data)
    popened = []
    sup = SV.Supervisor(tmp / 'app', data, 'PY', popen=lambda argv, **kw: (popened.append((argv, kw)), FakeProc())[1],
                        probe=lambda p: False)
    sup.start()
    argv, kw = popened[-1]
    check('*** supervisor: the speech program gets the pass phrase in its environment, not its command line ***',
          kw['env'].get('NIMROD_SPEECH_SECRET') == PHRASE and PHRASE not in ' '.join(argv)
          and argv[argv.index('--allow-host') + 1] == 'desk.tail.ts.net', argv)
    log = (data / 'logs' / 'speech.log').read_text(encoding='utf-8')
    check('*** the pass phrase is not in the part\'s log, /status, the status page or helper.pids ***',
          PHRASE not in log and '--allow-host desk.tail.ts.net' in log and PHRASE not in json.dumps(sup.status())
          and PHRASE not in SV.status_html(sup.status()) and PHRASE not in (data / 'helper.pids').read_text())
    S.write_secret('a new phrase', data)
    st = S.secret_path(data).stat()
    os.utime(S.secret_path(data), ns=(st.st_atime_ns, st.st_mtime_ns + 2_000_000_000))
    n = len(popened)
    sup.poll()
    check('supervisor: a changed pass phrase restarts the speech program with the new one',
          len(popened) == n + 1 and popened[-1][1]['env'].get('NIMROD_SPEECH_SECRET') == 'a new phrase')
    S.clear_secret(data)
    sup.poll()
    check('supervisor: a removed pass phrase restarts it without one (unless this computer\'s own environment has one)',
          len(popened) == n + 2 and popened[-1][1]['env'].get('NIMROD_SPEECH_SECRET') == os.environ.get('NIMROD_SPEECH_SECRET'))
    sup.stop()

    # The `secret` command: asked twice, never shown, never printed.
    answers = []
    check('secret command: two matching answers -> the phrase', M.ask_secret(lambda q: answers.pop(0) if answers else PHRASE)
          == (PHRASE, ''))
    seq = iter(['one', 'two'])
    v, why = M.ask_secret(lambda q: next(seq))
    check('secret command: two that differ -> nothing, and it says so', v is None and 'did not match' in why)
    v, why = M.ask_secret(lambda q: '')
    check('secret command: empty -> nothing', v is None and 'empty' in why)
    old_env, old_gp = os.environ.get('NIMROD_HELPER_DATA'), M.getpass.getpass
    os.environ['NIMROD_HELPER_DATA'] = str(tmp / 'cmd')
    try:
        M.getpass.getpass = lambda prompt='': PHRASE
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = M.main(['secret'])
        check('*** secret command: saved in the data folder, and the phrase is never printed ***',
              code == 0 and S.read_secret(tmp / 'cmd') == PHRASE and PHRASE not in out.getvalue() + err.getvalue()
              and 'speech_secret.txt' in out.getvalue(), out.getvalue())
        seq2 = iter(['x', 'y'])
        M.getpass.getpass = lambda prompt='': next(seq2)
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            code = M.main(['secret'])
        check('secret command: a mismatch exits 2 and keeps the old phrase', code == 2 and S.read_secret(tmp / 'cmd') == PHRASE)
        with contextlib.redirect_stdout(io.StringIO()):
            code = M.main(['secret', '--clear'])
        check('secret command: --clear removes it', code == 0 and S.read_secret(tmp / 'cmd') is None)
    finally:
        M.getpass.getpass = old_gp
        if old_env is None:
            del os.environ['NIMROD_HELPER_DATA']
        else:
            os.environ['NIMROD_HELPER_DATA'] = old_env

    # `install --allow-host`: what it lays over the settings.
    import argparse
    ns = lambda **k: argparse.Namespace(**{'models_dir': None, 'allow_host': None, **k})  # noqa: E731
    check('install flags: nothing given -> the settings are left as they are', M.install_settings(ns()) is None)
    check('install --home-assistant on / off', M.install_settings(ns(home_assistant='on')) == {'homeAssistant': {'on': True}}
          and M.install_settings(ns(home_assistant='off')) == {'homeAssistant': {'on': False}})
    check('install flags: --allow-host (repeated or comma-separated, no repeats) -> speech.allowHosts',
          M.install_settings(ns(allow_host=['a.ts.net,b.ts.net', 'a.ts.net'])) == {'speech': {'allowHosts': ['a.ts.net', 'b.ts.net']}})
    check('install flags: --allow-host "" empties the list', M.install_settings(ns(allow_host=[''])) == {'speech': {'allowHosts': []}})
    over = M.install_settings(ns(allow_host=['desk.tail.ts.net'], models_dir=str(tmp / 'hf')))
    check('install flags: with --models-dir, both are laid over (and the pass phrase is not a flag at all)',
          over == {'speech': {'allowHosts': ['desk.tail.ts.net'], 'modelsDir': str(tmp / 'hf')}}, over)
    check('install flags: --share-ai on / off -> ai.on, and nothing else changes',
          M.install_settings(ns(share_ai='on')) == {'ai': {'on': True}} and M.install_settings(ns(share_ai='off')) == {'ai': {'on': False}})


def live_secret_tests(tmp: Path):
    """The REAL supervisor and speech program, with a pass phrase file and a secure name, as on a desktop that is
    another screen's second pass (DESKTOP_SECOND_PASS.md)."""
    data = tmp / 'livesec'
    sport, hport = free_port(), free_port()
    S.save(S.settings_path(data), S.merged(S.DEFAULTS, {'statusPort': hport, 'speech': {
        'backend': 'fake', 'port': sport, 'allowHosts': ['desk.tail.example.ts.net']}}))
    S.write_secret(PHRASE, data)
    env = {k: v for k, v in os.environ.items() if k != 'NIMROD_SPEECH_SECRET'}
    env['NIMROD_HELPER_DATA'] = str(data)
    proc = subprocess.Popen([sys.executable, '-m', 'nimrod_helper', 'run'], cwd=str(WEB), env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=0x00000200 if sys.platform == 'win32' else 0)

    def health(host):
        req = urllib.request.Request(f'http://127.0.0.1:{sport}/health', headers={'Host': host})
        try:
            with urllib.request.urlopen(req, timeout=2) as r:
                return r.status, json.loads(r.read().decode())
        except urllib.error.HTTPError as err:
            return err.code, None
        except OSError:
            return None, None

    try:
        end = time.time() + 40
        code, body = None, None
        while time.time() < end:
            code, body = health(f'127.0.0.1:{sport}')
            if code == 200:
                break
            time.sleep(0.5)
        check('*** live: the helper\'s speech program says "secret": true in /health ***',
              code == 200 and body.get('secret') is True, (code, body))
        code, body = health('desk.tail.example.ts.net')
        check('*** live: it answers to the secure name the settings give it (what tailscale serve passes on) ***',
              code == 200 and body.get('ok') is True, (code, body))
        code, _ = health('evil.example')
        check('live: ...and still refuses any other name (403)', code == 403, code)
        from websockets.sync.client import connect

        # A SCREEN ELSEWHERE arrives through the secure name (tailscale serve keeps it in Host), so it is asked for the
        # pass phrase. A page on THIS computer (Host 127.0.0.1) is not: service.py secret_for, HL 3a, 2026-12-01. These
        # checks used to connect as 127.0.0.1 and expect a refusal, and failed from the day that waiver landed.
        def hello(secret, host='desk.tail.example.ts.net'):
            msg = {'type': 'hello', 'rate': 16000}
            if secret is not None:
                msg['secret'] = secret
            try:
                sock = socket.create_connection(('127.0.0.1', sport), timeout=5)
                with connect(f'ws://{host}:{sport}/speech', sock=sock, open_timeout=5) as ws:
                    ws.send(json.dumps(msg))
                    got = json.loads(ws.recv(timeout=5))
                return got.get('kind'), got.get('error')
            except Exception as err:  # noqa: BLE001
                return 'exception', repr(err)
        check('*** live: a screen elsewhere with no pass phrase is refused ***', hello(None) == ('error', 'secret'), hello(None))
        check('live: a screen elsewhere with the wrong one is refused', hello('wrong') == ('error', 'secret'))
        check('*** live: a screen elsewhere with the pass phrase from the helper\'s file gets its hello ***',
              hello(PHRASE)[0] == 'hello', hello(PHRASE))
        check('live: a page on this computer needs none (HL 3a)', hello(None, host='127.0.0.1')[0] == 'hello',
              hello(None, host='127.0.0.1'))
        logs = ''.join(p.read_text(encoding='utf-8', errors='replace') for p in (data / 'logs').glob('*.log*'))
        with urllib.request.urlopen(f'http://127.0.0.1:{hport}/status', timeout=2) as r:
            status = r.read().decode()
        check('*** live: the pass phrase is in no log and not in /status ***', PHRASE not in logs and PHRASE not in status
              and 'also answers to desk.tail.example.ts.net' in logs, logs[-400:])
    finally:
        if sys.platform == 'win32':
            subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], capture_output=True)
        else:
            proc.kill()
        try:
            proc.wait(timeout=20)
        except subprocess.TimeoutExpired:
            pass
        for pid in W.read_pids(data).values():
            if pid != os.getpid() and sys.platform == 'win32' and W.image_name(pid).startswith('python'):
                subprocess.run(['taskkill', '/PID', str(pid), '/T', '/F'], capture_output=True)


# ----------------------------------------------- the real supervisor, the real speech program ----
def live_tests(tmp: Path):
    data = tmp / 'live'
    sport, hport = free_port(), free_port()
    S.save(S.settings_path(data), S.merged(S.DEFAULTS, {'statusPort': hport,
                                                       'speech': {'backend': 'fake', 'port': sport}}))
    env = {**os.environ, 'NIMROD_HELPER_DATA': str(data)}
    proc = subprocess.Popen([sys.executable, '-m', 'nimrod_helper', 'run'], cwd=str(WEB), env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=0x00000200 if sys.platform == 'win32' else 0)
    try:
        st = None
        end = time.time() + 40
        while time.time() < end:
            try:
                req = urllib.request.Request(f'http://127.0.0.1:{hport}/status', headers={'Origin': 'https://nimrodecosystem.com'})
                with urllib.request.urlopen(req, timeout=2) as r:
                    st = json.loads(r.read().decode())
                    acao = r.headers.get('Access-Control-Allow-Origin')
                if st['parts'] and st['parts'][0]['state'] == 'running':
                    break
            except OSError:
                pass
            time.sleep(0.5)
        check('*** live: the supervisor started the speech program, and it answers on its port ***',
              bool(st) and st['parts'][0]['state'] == 'running' and SV.port_open(sport), json.dumps(st))
        check('live: /status answers the person\'s Nimrod with a CORS header', acao == 'https://nimrodecosystem.com')
        req = urllib.request.Request(f'http://127.0.0.1:{hport}/status', headers={'Origin': 'https://evil.example'})
        with urllib.request.urlopen(req, timeout=2) as r:
            check('live: ...and another site with none', r.headers.get('Access-Control-Allow-Origin') is None)
        req = urllib.request.Request(f'http://127.0.0.1:{hport}/status', method='OPTIONS',
                                     headers={'Origin': 'https://nimrodecosystem.com',
                                              'Access-Control-Request-Private-Network': 'true'})
        with urllib.request.urlopen(req, timeout=2) as r:
            check('live: the private-network preflight is answered', r.headers.get('Access-Control-Allow-Private-Network') == 'true')

        # DNS rebinding: a site whose name points at 127.0.0.1 sends ITS name as Host (and no Origin).
        def status_with_host(host, method='GET'):
            req = urllib.request.Request(f'http://127.0.0.1:{hport}/status', method=method, headers={'Host': host})
            try:
                with urllib.request.urlopen(req, timeout=2) as r:
                    return r.status, r.read()
            except urllib.error.HTTPError as err:
                return err.code, err.read()
        code, body = status_with_host('evil.example')
        check('*** live: /status with a Host that is not this computer -> 403, and nothing about the parts ***',
              code == 403 and b'parts' not in body, (code, body[:200]))
        code, _ = status_with_host('evil.example', 'OPTIONS')
        check('live: ...its preflight too', code == 403, code)
        code, _ = status_with_host(f'localhost:{hport}')
        check('live: a Host naming this computer goes on', code == 200, code)
        # The speech program speaks its protocol (a real WebSocket hello).
        try:
            from websockets.sync.client import connect
            with connect(f'ws://127.0.0.1:{sport}/speech', open_timeout=5) as ws:
                ws.send(json.dumps({'type': 'hello', 'rate': 16000}))
                hello = json.loads(ws.recv(timeout=5))
            check('live: the speech program says hello the way the site expects', hello.get('kind') == 'hello'
                  and hello.get('engine') == 'fake', hello)
        except Exception as err:  # noqa: BLE001
            check('live: the speech program says hello the way the site expects', False, repr(err))

        # Which pages may use it: the real program, as the helper started it (FastAPI/uvicorn where installed).
        def from_site(origin):
            from websockets.sync.client import connect
            from websockets.exceptions import InvalidStatus
            try:
                with connect(f'ws://127.0.0.1:{sport}/speech', origin=origin, open_timeout=5) as ws:
                    ws.send(json.dumps({'type': 'hello', 'rate': 16000}))
                    return json.loads(ws.recv(timeout=5)).get('kind')
            except InvalidStatus as err:
                return err.response.status_code
            except Exception as err:  # noqa: BLE001
                return repr(err)
        got = from_site('https://evil.example')
        check('*** live: a page from another site gets 403 from the speech program, and no socket ***', got == 403, got)
        got = from_site('https://nimrodecosystem.com')
        check('live: a page from the person\'s Nimrod gets its hello', got == 'hello', got)
        second = subprocess.Popen([sys.executable, '-m', 'nimrod_helper', 'run'], cwd=str(WEB), env=env,
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            code = second.wait(timeout=20)
        except subprocess.TimeoutExpired:
            code = None
            subprocess.run(['taskkill', '/PID', str(second.pid), '/T', '/F'], capture_output=True)
        check('*** live: a second copy finds the first running and leaves quietly (exit 0), starting nothing ***',
              code == 0, code)
        pids = json.loads((data / 'helper.pids').read_text())
        kid = pids.get('speech')
        # The speech program is killed from outside: the supervisor starts it again.
        if sys.platform == 'win32' and kid:
            subprocess.run(['taskkill', '/PID', str(kid), '/T', '/F'], capture_output=True)
            end = time.time() + 30
            again = None
            while time.time() < end:
                try:
                    with urllib.request.urlopen(f'http://127.0.0.1:{hport}/status', timeout=2) as r:
                        again = json.loads(r.read().decode())['parts'][0]
                    if again['restarts'] >= 1 and again['state'] == 'running':
                        break
                except OSError:
                    pass
                time.sleep(0.5)
            check('*** live: the speech program was stopped from outside, and the supervisor started it again ***',
                  bool(again) and again['restarts'] >= 1 and again['state'] == 'running', again)
        # The supervisor ALONE is killed (End task, a crash): its part must end with it, not hold the port.
        if sys.platform == 'win32':
            subprocess.run(['taskkill', '/PID', str(proc.pid), '/F'], capture_output=True)
        else:
            proc.kill()
        proc.wait(timeout=20)
        end = time.time() + 15
        while time.time() < end and SV.port_open(sport):
            time.sleep(0.5)
        check('*** live: the supervisor killed on its own -> the speech program ends with it (no orphan holding 8797) ***',
              not SV.port_open(sport) and not SV.port_open(hport))
    finally:
        if proc.poll() is None:
            proc.kill()
        # Nothing this test started may outlive it, whatever failed above.
        for pid in W.read_pids(data).values():
            if pid != os.getpid() and sys.platform == 'win32' and W.image_name(pid).startswith('python'):
                subprocess.run(['taskkill', '/PID', str(pid), '/T', '/F'], capture_output=True)


# ------------------------------------------------------------------ install and uninstall ----
def install_tests(tmp: Path):
    home, data, menu = tmp / 'home', tmp / 'data', tmp / 'menu'
    lay = W.layout(home=home, data=data, python=Path(sys.executable))
    reg = W.MemoryRegistry()
    spawned = []
    S.write_secret(PHRASE, data)
    done = W.install(lay, reg, web_dir=WEB, menu=menu, settings_over={'speech': {'modelsDir': str(tmp / 'hfcache')}},
                     spawn=lambda argv, cwd=None: spawned.append((argv, cwd)))
    files = {p.relative_to(lay.app).as_posix() for p in lay.app.rglob('*') if p.is_file()}
    check('install: the program is copied - the helper, the speech program, the media agent, the launcher',
          {'nimrod_helper/__main__.py', 'nimrod_helper/supervisor.py', 'speech_service/service.py',
           'speech_service/__main__.py', 'media_agent/agent.py', 'tools/ollama_tailnet_proxy.py', W.LAUNCHER} <= files,
          sorted(files)[:20])
    check('install: ...the AI relay alone from tools/, none of the other tools',
          [f for f in files if f.startswith('tools/')] == ['tools/ollama_tailnet_proxy.py'], [f for f in files if f.startswith('tools/')])
    check('install: ...and not the tests, the build tools or caches',
          not any(f.split('/')[-1].startswith('test_') or '__pycache__' in f or 'build_windows' in f
                  or f.endswith('.iss') for f in files), [f for f in files if 'test_' in f or 'build' in f])
    cmd = reg.get(W.RUN_KEY, W.RUN_VALUE)
    check('install: starts with Windows: one Run value, the helper\'s launcher with `run`',
          cmd == f'"{lay.pythonw}" "{lay.launcher}" run', cmd)
    check('*** install: a link starts the helper again, and carries nothing from the page that opened it ***',
          reg.get(W.LINK_KEY + r'\shell\open\command', '') == cmd and '%' not in cmd and reg.get(W.LINK_KEY, 'URL Protocol') == ''
          and W.LINK_START in (menu / 'Start the Nimrod helper.url').read_text())
    entry = reg.keys.get(W.UNINSTALL_KEY, {})
    check('install: in the Apps list, its Uninstall runs the helper\'s own uninstall',
          entry.get('DisplayName') == 'Nimrod helper' and entry.get('UninstallString') == f'"{lay.pythonw}" "{lay.launcher}" uninstall'
          and entry.get('NoModify') == 1 and isinstance(entry.get('EstimatedSize'), int), entry)
    check('install: Start menu: the site, and this computer\'s status page',
          (menu / 'Nimrod.url').read_text().strip().endswith('URL=https://nimrodecosystem.com/')
          and 'URL=http://127.0.0.1:8790/' in (menu / 'Nimrod helper status.url').read_text())
    st, _ = S.load(S.settings_path(data))
    check('install: the settings are written, with the named model place', st['speech']['modelsDir'] == str(tmp / 'hfcache'))
    check('install: it is started now, hidden, from its own folder',
          spawned == [([str(lay.pythonw), str(lay.launcher), 'run'], str(lay.app))], spawned)
    check('install: both folders carry the marker that lets uninstall delete them',
          (home / W.MARKER).exists() and (data / W.MARKER).exists())
    check('install: what it did is listed (and kept beside the program)', len(done) >= 5
          and json.loads((home / 'install_record.json').read_text())['did'] == done)
    # The copied launcher really runs the copied code, from anywhere.
    r = subprocess.run([sys.executable, str(lay.launcher), '--help'], capture_output=True, text=True, cwd=str(tmp), timeout=30)
    check('install: the copied launcher runs the copied helper', r.returncode == 0 and 'nimrod_helper' in r.stdout, r.stderr[-300:])

    # ---- installing again over a helper that is running (row 2.636: Windows would not delete its folder) ----
    order = []
    real_copy = W.copy_app
    W.copy_app = lambda web, app: (order.append('copy'), real_copy(web, app))[1]
    try:
        again = W.install(lay, reg, web_dir=WEB, menu=menu, spawn=lambda argv, cwd=None: order.append('start'),
                          stop=lambda d: (order.append('stop'), ['helper (16836)', 'speech (9388)'])[1])
    finally:
        W.copy_app = real_copy
    check('*** install over a running helper: it is stopped BEFORE its folder is replaced, then started again ***',
          order == ['stop', 'copy', 'start'], order)
    check('install over a running helper: the stop is listed in what it did',
          again and again[0] == 'stopped helper (16836), speech (9388)', again[:2])
    held = tmp / 'held'
    (held / 'x').mkdir(parents=True)
    tries = []
    real_rm = W.shutil.rmtree
    def flaky(p, *a, **k):
        tries.append(1)
        if len(tries) < 3:
            raise PermissionError(32, 'being used by another process')
        return real_rm(p, *a, **k)
    W.shutil.rmtree = flaky
    try:
        W.clear_dir(held, wait=5)
        waited = not held.exists() and len(tries) == 3
        (held / 'x').mkdir(parents=True)
        tries.clear()
        W.shutil.rmtree = lambda p, *a, **k: (_ for _ in ()).throw(PermissionError(32, 'held'))
        try:
            W.clear_dir(held, wait=0.6)
            gave_up = False
        except PermissionError:
            gave_up = True
    finally:
        W.shutil.rmtree = real_rm
    check('install: a folder still held for a moment after the stop is retried until it lets go', waited, len(tries))
    check('install: ...and a folder that stays held still fails loudly, not silently half-installed', gave_up)
    real_rm(held, ignore_errors=True)

    # ---- uninstall ----
    (tmp / 'hfcache').mkdir(exist_ok=True)
    (tmp / 'hfcache' / 'keep.txt').write_text('a model cache somebody already had')
    (data / 'logs').mkdir(exist_ok=True)
    check('install: a pass phrase already set (re-installing over one) is kept, and is in no record install keeps',
          S.read_secret(data) == PHRASE and PHRASE not in (home / 'install_record.json').read_text()
          and PHRASE not in json.dumps(st))
    removed_home = []
    out = W.uninstall(lay, reg, menu=menu, stop=lambda d: ['helper (1)'],
                      remove_home=lambda l: (removed_home.append(l.home), 'removing home')[1])
    check('*** uninstall: start-with-Windows gone, the Apps entry gone, the Start menu folder gone ***',
          reg.get(W.RUN_KEY, W.RUN_VALUE) is None and W.UNINSTALL_KEY not in reg.keys and not menu.exists(), reg.keys)
    check('uninstall: the link is gone, and every key under it', not [k for k in reg.keys if k.startswith(W.LINK_KEY)], list(reg.keys))
    check('uninstall: the data folder (settings, logs, the pass phrase) is gone', not data.exists()
          and not S.secret_path(data).exists())
    check('*** uninstall: a model place OUTSIDE the data folder is left alone ***', (tmp / 'hfcache' / 'keep.txt').exists())
    check('uninstall: it stopped the helper first, and removes the program folder after', out[0].startswith('stopped')
          and removed_home == [home])
    # The real removal of the program folder: a separate process, once the uninstalling one has ended. A child
    # Python plays the uninstaller here (the first version of this used DETACHED_PROCESS and silently left the
    # folder behind - found by the 2026-10-07 install proof).
    if sys.platform == 'win32':
        gone_dir = tmp / 'home_to_remove'
        W.mark(gone_dir)
        (gone_dir / 'app').mkdir()
        (gone_dir / 'app' / 'x.py').write_text('x')
        code = ('import sys; from pathlib import Path; sys.path.insert(0, sys.argv[1]); '
                'from nimrod_helper import install_windows as W; h = Path(sys.argv[2]); '
                'print(W.remove_home_later(W.Layout(home=h, app=h / "app", python=Path(sys.executable), '
                'pythonw=Path(sys.executable), data=h / "data")))')
        r = subprocess.run([sys.executable, '-c', code, str(WEB), str(gone_dir)], capture_output=True, text=True, timeout=30)
        end = time.time() + 20
        while time.time() < end and gone_dir.exists():
            time.sleep(0.5)
        check('*** uninstall: the program folder is really removed, after the uninstaller has exited ***',
              not gone_dir.exists() and 'removing' in r.stdout, (r.stdout, r.stderr[-300:]))

    # ---- the marker guard ----
    stranger = tmp / 'Documents'
    stranger.mkdir()
    (stranger / 'thesis.docx').write_text('years of work')
    lay2 = W.layout(home=tmp / 'home2', data=stranger, python=Path(sys.executable))
    out2 = W.unregister(lay2, W.MemoryRegistry(), menu=tmp / 'menu2', stop=lambda d: [])
    check('*** uninstall never deletes a folder that is not ours (no marker), and says it left it ***',
          (stranger / 'thesis.docx').exists() and any('not ours' in x for x in out2), out2)
    check('uninstall: removing the program folder is refused without the marker too',
          'no .nimrod-helper marker' in W.remove_home_later(lay2))


def stop_tests(tmp: Path):
    data = tmp / 'pids'
    data.mkdir()
    (data / 'helper.pids').write_text(json.dumps({'helper': 11, 'speech': 12, 'media': 13}))
    killed = []
    names = {11: 'pythonw.exe', 12: 'python.exe', 13: 'notepad.exe'}
    out = W.stop_running(data, image=lambda pid: names.get(pid, ''), kill=killed.append)
    check('*** stop: only ids that are still Python processes are stopped (a reused id is left alone) ***',
          killed == [11, 12] and out == ['helper (11)', 'speech (12)'], (killed, out))
    check('stop: no ids file, nothing stopped', W.stop_running(tmp / 'nothing', image=lambda p: 'python.exe', kill=killed.append) == [])


def build_tests(tmp: Path):
    shipped = 'python313.zip\n.\n\n# Uncomment to run site.main() automatically\n#import site\n'
    fixed = B.fixed_pth(shipped)
    check('build: the ._pth gains the libraries, the helper\'s code and `import site`, keeping python.org\'s lines',
          fixed.splitlines() == ['python313.zip', '.', '# Uncomment to run site.main() automatically',
                                 'Lib\\site-packages', '..\\app', 'import site'], fixed)
    check('build: ...and doing it twice changes nothing', B.fixed_pth(fixed) == fixed)
    cmd = B.pip_command(tmp / 'sp')
    check('build: libraries are Windows wheels for that exact Python, nothing compiled here',
          '--only-binary=:all:' in cmd and 'win_amd64' in cmd and '3.13' in cmd and str(B.REQUIREMENTS) in cmd)
    req = B.REQUIREMENTS.read_text()
    check('build: the requirements are pinned (the package is what was tested)',
          all('==' in ln for ln in req.splitlines() if ln.strip() and not ln.startswith('#')))
    check('build: the embeddable Python comes from python.org', B.embed_url('3.13.13')
          == 'https://www.python.org/ftp/python/3.13.13/python-3.13.13-embed-amd64.zip')
    iss = B.ISS.read_text()
    check('build: the setup.exe is per user (no administrator) and runs the helper\'s own register / unregister',
          'PrivilegesRequired=lowest' in iss and 'register --quiet' in iss and 'unregister --quiet' in iss
          and '{localappdata}\\Programs\\Nimrod Helper' in iss)


class FakeSite:
    """The site's few routes the MCP uses, in memory: people, screens, profiles, person state with versions."""

    def __init__(self, record=None, key='k1'):
        self.key = key
        self.state = {'data': {M.INPUTS_KEY: record} if record else {}, 'version': 3}
        self.calls = []
        self.conflicts = 0          # how many PUTs answer 409 first (somebody saved in between)
        self.pair = {'claimed': False}

    def __call__(self, method, url, body=None, headers=None, timeout=20):
        path = url.split('://', 1)[1].split('/', 1)[1]
        path = '/' + path
        self.calls.append((method, path, body))
        if path == '/api/screen-pair/request':
            return 200, {'code': 'ABC123', 'poll_token': 'tok', 'label': body.get('label')}
        if path == '/api/screen-pair/status':
            ok = body == {'code': 'ABC123', 'poll_token': 'tok'} and self.pair['claimed']
            return 200, ({'state': 'claimed', 'device_key': 'secret-key'} if ok else {'state': 'waiting'})
        if (headers or {}).get('X-Device-Key') != self.key:
            return 401, {'detail': 'no'}
        if path == '/api/people':
            return 200, {'people': [{'id': 'p1', 'name': 'Sam'}]}
        if path == '/api/screens':
            return 200, {'screens': [{'id': 's1', 'label': 'Bedroom'}]}
        if path == '/api/profiles?person=p1':
            return 200, [{'id': 'd1'}]
        if path == '/api/profiles/d1':
            return 200, {'modules': [{'type': 'photos'}, {'type': 'music'}, {'type': 'photos'}]}
        if path == f'/api/people/p1/state/{M.INPUTS_KEY}':
            if method == 'GET':
                return 200, json.loads(json.dumps(self.state))
            if self.conflicts:
                self.conflicts -= 1
                self.state['version'] += 1
                return 409, {'error': 'version_conflict'}
            if body.get('base_version') != self.state['version']:
                return 409, {'error': 'version_conflict'}
            self.state = {'data': body['data'], 'version': self.state['version'] + 1}
            return 200, {'version': self.state['version']}
        return 404, {'detail': 'no such route'}


def mcp_tests(tmp: Path):
    # The mirrored lists: the same words as the site's own files, or a binding made here means nothing there.
    client = WEB / 'client'
    actions_js = (client / 'actions.js').read_text(encoding='utf-8')
    check('mcp: every action offered is a verb the site defines (actions.js)',
          all(f"id: '{a}'" in actions_js for a in M.ACTIONS), [a for a in M.ACTIONS if f"id: '{a}'" not in actions_js])
    runtime_js = (client / 'input_runtime.js').read_text(encoding='utf-8')
    check('mcp: the bindings key and record version are the site\'s',
          f"INPUTS_KEY = '{M.INPUTS_KEY}'" in runtime_js and f'RECORD_VERSION = {M.RECORD_VERSION};' in runtime_js)
    inputs_js = (client / 'inputs.js').read_text(encoding='utf-8')
    buttons_js = (client / 'buttons_host.js').read_text(encoding='utf-8')
    check('mcp: the buttons device and its words are the site\'s',
          f"NIMROD_BUTTONS_DEVICE = '{M.BUTTONS_DEVICE}'" in inputs_js
          and "BUTTON_WORDS = Object.freeze([" + ", ".join(f"'{w}'" for w in M.BUTTON_WORDS) + "])" in buttons_js
          and M.BUTTON_WORDS[:3] == ('yes', 'no', 'other')
          and all(f"{w}: '{label}'" in inputs_js for w, label in M.WORD_LABEL.items()), M.BUTTON_WORDS)

    # The protocol.
    t = M.Tools(lambda: M.Site('https://example.test', 'k1', http=FakeSite()))
    init = M.handle({'jsonrpc': '2.0', 'id': 1, 'method': 'initialize',
                     'params': {'protocolVersion': '2025-03-26', 'capabilities': {}, 'clientInfo': {'name': 't'}}}, t)
    check('mcp: initialize echoes a protocol it knows and offers tools',
          init['result']['protocolVersion'] == '2025-03-26' and 'tools' in init['result']['capabilities'], init)
    odd = M.handle({'jsonrpc': '2.0', 'id': 2, 'method': 'initialize', 'params': {'protocolVersion': '1999-01-01'}}, t)
    check('mcp: ...and its own newest for one it does not', odd['result']['protocolVersion'] == M.PROTOCOLS[0])
    check('mcp: a notification gets no reply', M.handle({'jsonrpc': '2.0', 'method': 'notifications/initialized'}, t) is None)
    listed = M.handle({'jsonrpc': '2.0', 'id': 3, 'method': 'tools/list'}, t)['result']['tools']
    names = {x['name'] for x in listed}
    check('mcp: the tools listed', names == {'list_people', 'list_screens', 'list_module_kinds', 'list_actions',
                                            'list_bindings', 'bind_button', 'remove_binding', 'open_add_device_page',
                                            'list_todo', 'add_todo', 'change_todo',
                                            'team_join', 'team_read', 'team_post'}, names)
    add_schema = next(x for x in listed if x['name'] == 'add_todo')['inputSchema']
    check('mcp: add_todo needs only the words; nothing "optional" leaks into the schema',
          add_schema['required'] == ['text'] and 'optional' not in json.dumps(add_schema), add_schema)
    bind = next(x for x in listed if x['name'] == 'bind_button')['inputSchema']
    check('mcp: bind_button offers only the button words and the mirrored actions; where is optional',
          bind['properties']['word']['enum'] == list(M.BUTTON_WORDS) and 'where' not in bind['required']
          and set(bind['properties']['action']['enum']) == set(M.ACTIONS))
    check('mcp: an unknown method is an error, not silence',
          M.handle({'jsonrpc': '2.0', 'id': 4, 'method': 'resources/list'}, t)['error']['code'] == -32601)

    # The stdio loop: one line in, one line out; garbage does not end it.
    import io
    out = io.StringIO()
    M.serve(io.StringIO('{"jsonrpc":"2.0","id":7,"method":"ping"}\nnot json\n\n'), out, t)
    lines = [json.loads(x) for x in out.getvalue().splitlines()]
    check('mcp: serve answers each line, and a bad one with a parse error', len(lines) == 2
          and lines[0] == {'jsonrpc': '2.0', 'id': 7, 'result': {}} and lines[1]['error']['code'] == -32700, lines)

    def call(tools, name, **args):
        r = M.handle({'jsonrpc': '2.0', 'id': 9, 'method': 'tools/call', 'params': {'name': name, 'arguments': args}}, tools)
        return r['result']['content'][0]['text'], r['result']['isError']

    # Not connected: every account tool says how to connect, and nothing crashes.
    lone = M.Tools(lambda: M.site_from_key(tmp))
    text, err = call(lone, 'list_people')
    check('mcp: not connected says to run connect', err and 'nimrod_helper connect' in text, text)

    # The tools, against the fake site.
    saved = {'v': 2, 'gate': 'both', 'speak': False, 'devices': [],
             'bindings': [{'id': 'k', 'actionId': 'verb/next', 'device': 'keyboard', 'control': 'key:arrowright'},
                          {'id': 'old', 'actionId': 'verb/prev', 'device': 'buttons', 'control': 'no'}]}
    site = FakeSite(saved)
    tools = M.Tools(lambda: M.Site('https://example.test/', 'k1', http=site), open_page=lambda u: site.calls.append(('OPEN', u, None)),
                    make_id=lambda w, m: f'new-{w}-{m or "all"}')
    check('mcp: list_people', call(tools, 'list_people') == ('Sam: p1', False))
    check('mcp: list_screens', call(tools, 'list_screens') == ('Bedroom', False))
    check('mcp: list_module_kinds, each kind once', call(tools, 'list_module_kinds', person_id='p1') == ('photos, music', False))
    text, _ = call(tools, 'list_bindings', person_id='p1')
    check('mcp: list_bindings says each in words', 'Nimrod button No -> Previous, everywhere (id old)' in text, text)
    text, err = call(tools, 'bind_button', person_id='p1', word='no', action='next')
    rec = site.state['data'][M.INPUTS_KEY]
    check('*** mcp: bind_button replaces what was on that word in that place, and keeps everything else ***',
          not err and [b['id'] for b in rec['bindings']] == ['k', 'new-no-all'] and 'Replaced' in text, (text, rec))
    check('mcp: ...an everywhere binding carries no module (the site\'s own default)', 'module' not in rec['bindings'][-1])
    text, err = call(tools, 'bind_button', person_id='p1', word='no', action='select', where='photos')
    rec = site.state['data'][M.INPUTS_KEY]
    check('mcp: a binding for one module sits beside the everywhere one', not err and len(rec['bindings']) == 3
          and rec['bindings'][-1] == {'id': 'new-no-photos', 'actionId': 'verb/select', 'device': 'buttons',
                                      'control': 'no', 'module': 'photos'} and 'Replaced' not in text, rec)
    check('mcp: the rest of the record is left as it was', rec['gate'] == 'both' and rec['v'] == 2)
    site.conflicts = 1
    text, err = call(tools, 'remove_binding', person_id='p1', binding_id='new-no-all')
    check('mcp: a version conflict is read again and retried once', not err and
          [b['id'] for b in site.state['data'][M.INPUTS_KEY]['bindings']] == ['k', 'new-no-photos'], text)
    site.conflicts = 5
    text, err = call(tools, 'remove_binding', person_id='p1', binding_id='k')
    check('mcp: ...and gives up, changing nothing, if it keeps happening', err and
          any(b['id'] == 'k' for b in site.state['data'][M.INPUTS_KEY]['bindings']), text)
    site.conflicts = 0
    for bad, why in ((dict(word='maybe', action='next'), 'word'), (dict(word='yes', action='format-disk'), 'action'),
                     (dict(word='yes', action='next', where='../x'), 'where')):
        text, err = call(tools, 'bind_button', person_id='p1', **bad)
        check(f'mcp: a bad {why} is refused in words', err and text.startswith(why), text)
    text, err = call(tools, 'bind_button', person_id='../p1', word='yes', action='next')
    check('mcp: a person id that is not an id is refused before anything is sent', err and 'person_id' in text)
    text, err = call(tools, 'remove_binding', person_id='p1', binding_id='nope')
    check('mcp: removing what is not there says so', err and 'nope' in text)
    # Nothing saved yet: the screens run defaults this helper cannot see, so it must not write a record of one binding.
    empty = FakeSite(None)
    fresh = M.Tools(lambda: M.Site('https://example.test', 'k1', http=empty))
    puts = len([c for c in empty.calls if c[0] == 'PUT'])
    text, err = call(fresh, 'bind_button', person_id='p1', word='yes', action='next')
    check('*** mcp: with no saved setup it writes NOTHING (that would take the keyboard defaults away) ***',
          err and 'Devices page' in text and len([c for c in empty.calls if c[0] == 'PUT']) == puts, text)
    text, err = call(tools, 'open_add_device_page')
    check('mcp: open_add_device_page opens the site\'s own page', not err and ('OPEN', 'https://example.test/add_device.html', None) in site.calls)
    wrong = M.Tools(lambda: M.Site('https://example.test', 'stale', http=site))
    text, err = call(wrong, 'list_people')
    check('mcp: a removed key says to connect again', err and 'connect' in text, text)

    # connect: a code, the link, the wait, the key; and the key file.
    pair_site = FakeSite()
    said, opened, sleeps = [], [], []

    def sleep(s):
        sleeps.append(s)
        if len(sleeps) == 2:
            pair_site.pair['claimed'] = True
    key = M.connect('https://example.test/', http=pair_site, sleep=sleep, say=said.append, open_page=opened.append)
    check('mcp: connect asks as "Nimrod Helper", shows the approve link, and returns the key once approved',
          key == 'secret-key' and opened == ['https://example.test/pair?code=ABC123']
          and any('pair?code=ABC123' in s for s in said)
          and pair_site.calls[0] == ('POST', '/api/screen-pair/request', {'label': 'Nimrod Helper'}), (key, said))
    check('mcp: ...the key is never printed', not any('secret-key' in s for s in said))
    gave_up = M.connect('https://example.test', http=FakeSite(), sleep=lambda s: None, say=lambda s: None,
                        open_page=lambda u: None, wait_s=6, every_s=3)
    check('mcp: nobody approving it gives up, with no key', gave_up is None)
    M.write_key('https://example.test', 'secret-key', tmp)
    check('mcp: the key file round-trips', M.read_key(tmp) == {'site': 'https://example.test', 'key': 'secret-key'})
    check('mcp: and disconnect removes it', M.clear_key(tmp) and M.read_key(tmp) is None and not M.clear_key(tmp))

    todo_tests(tmp, client)

    # What connect hands an AI app, run the way an app runs it: from some other folder, with only that entry.
    entry = M.mcp_entry(sys.executable, WEB)
    env = {**os.environ, **entry['env']}
    r = subprocess.run([entry['command'], *entry['args']], cwd=str(tmp), env=env, capture_output=True, text=True,
                       timeout=30, input=json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'ping'}) + '\n')
    check('mcp: the entry connect prints starts the server from any folder', r.returncode == 0
          and json.loads(r.stdout.splitlines()[0]) == {'jsonrpc': '2.0', 'id': 1, 'result': {}}, (r.stdout, r.stderr[-300:]))


def todo_tests(tmp: Path, client: Path):
    """The to-do list (row 2.515): the helper's port of todo_md.js, and the three MCP tools on a real file."""
    from datetime import date
    md_js = (client / 'todo_md.js').read_text(encoding='utf-8')
    folder_js = (client / 'todo_folder.js').read_text(encoding='utf-8')
    check('todo: the signs are the site\'s (todo_md.js)',
          all(f"{k}: '{v}'" in md_js for k, v in T.PRIORITY_SIGNS.items())
          and f"DUE_SIGN = '{T.DUE_SIGN}'" in md_js and f"DONE_SIGN = '{T.DONE_SIGN}'" in md_js)
    check('todo: the folder, the default list and the bound are the site\'s (todo_folder.js)',
          f"TODO_FOLDER = '{M.TODO_FOLDER}'" in folder_js and f"TODO_DEFAULT_LIST = '{M.TODO_DEFAULT_LIST}'" in folder_js
          and 'TODO_FILE_MAX = 1024 * 1024' in folder_js and M.TODO_FILE_MAX == 1024 * 1024)
    check('todo: list file names as the site makes them',
          [M.list_file_name(x) for x in ('Shopping', '', 'a/b:c', '..x')] == ['Shopping.md', 'To-do.md', 'abc.md', 'x.md'])

    # The format: the same cases as dev/todo_md_test.html.
    t = T.read_task_line('- [ ] Call the pharmacy #by/mike ⏫ 📅 2026-12-12 ^t7f3a')
    check('todo: a task line reads', t and t['text'] == 'Call the pharmacy' and t['by'] == 'mike' and t['priority'] == 'high'
          and t['due'] == '2026-12-12' and t['id'] == 't7f3a' and not t['done'], t)
    check('todo: ...and draws back the same', T.draw_task_line(t) == '- [ ] Call the pharmacy #by/mike ⏫ 📅 2026-12-12 ^t7f3a')
    src = '# Mine\r\n- [ ] One ^ta001\r\n    - [ ] Sub\r\n    - A step\r\nA paragraph\r\n- [x] Two ✅ 2026-12-01\r\n'
    doc = T.parse_todo(src)
    one = doc['tasks'][0]
    check('todo: the tree: a sub-task and a step under their task; the paragraph ends it',
          [x['text'] for x in doc['tasks']] == ['One', 'Two'] and [c['text'] for c in one['children']] == ['Sub']
          and one['notes'] == ['A step'], doc['tasks'])
    up = T.update_task(src, 'ta001', {'done': True}, now=date(2026, 12, 10))
    check('todo: *** ticking one task changes that one line; CRLF and everything else kept ***',
          up['text'] == src.replace('- [ ] One ^ta001', '- [x] One ✅ 2026-12-10 ^ta001'), up)
    up2 = T.update_task(src, 5, {'done': False}, now=date(2026, 12, 10), rand=lambda: 0.5)
    check('todo: a task with no id, by its line: changed and given an id', up2
          and '- [ ] Two ^t8000' in up2['text'] and up2['id'] == 't8000', up2)
    add = T.add_task(src, {'text': 'Under one', 'by': 'chat'}, under='ta001', rand=lambda: 0.25)
    check('todo: a sub-task goes after its parent\'s last line, indented one more',
          add['text'].split('\r\n')[4] == '        - [ ] Under one #by/chat ^t4000'
          or add['text'].split('\r\n')[4] == '    - [ ] Under one #by/chat ^t4000', add['text'].split('\r\n'))
    end = T.add_task('- [ ] A\n', {'text': 'B'}, rand=lambda: 0.0)
    check('todo: added at the end, the file keeps its last newline', end['text'] == '- [ ] A\n- [ ] B ^t0000\n', end)

    # The tools, on a real folder.
    root = tmp / 'nimrod_folder'
    today = date(2026, 12, 10)
    tt = M.Tools(lambda: None, folder_fn=lambda: root, today_fn=lambda: today)
    none = M.Tools(lambda: None, folder_fn=lambda: None)
    txt, err = none.call('list_todo', {})
    check('todo: no Nimrod folder set: says where to set it', err and 'nimrodFolder' in txt, txt)
    txt, err = tt.call('list_todo', {})
    check('todo: no list yet: says so, makes nothing', not err and 'No tasks yet' in txt and not (root / 'To-do').exists(), txt)
    txt, err = tt.call('add_todo', {'text': 'Ring the bank', 'due': '2026-12-01', 'priority': 'high'})
    path = root / 'To-do' / 'To-do.md'
    check('todo: *** add_todo makes To-do/To-do.md in the Obsidian format ***', not err and path.exists()
          and path.read_text(encoding='utf-8').startswith('- [ ] Ring the bank #by/ai ⏫ 📅 2026-12-01 ^t'), (txt, err))
    with open(path, 'a', encoding='utf-8', newline='') as f:
        f.write('- [ ] Typed in Obsidian\n')
    txt, err = tt.call('list_todo', {})
    check('todo: list_todo shows both, overdue marked, the one without an id said so',
          not err and 'OVERDUE 2026-12-01' in txt and 'Typed in Obsidian (no id yet)' in txt and '2 not done of 2' in txt, txt)
    txt, err = tt.call('change_todo', {'task': 'typed in obsidian', 'done': True})
    body = path.read_text(encoding='utf-8')
    check('todo: change_todo by its words ticks it, gives it an id, keeps the other line',
          not err and '- [x] Typed in Obsidian ✅ 2026-12-10 ^t' in body and 'Ring the bank #by/ai' in body, (txt, body))
    rid = T.parse_todo(body)['tasks'][0]['id']
    txt, err = tt.call('add_todo', {'text': 'Find the account number', 'under': rid, 'by': 'chat'})
    check('todo: a sub-task under a task', not err and T.parse_todo(path.read_text(encoding='utf-8'))['tasks'][0]['children'][0]['text']
          == 'Find the account number', txt)
    txt, err = tt.call('add_todo', {'text': 'x', 'under': 'tzzzz'})
    check('todo: under a task that is not there: an error, nothing written', err and 'tzzzz' in txt)
    txt, err = tt.call('change_todo', {'task': rid, 'due': ''})
    check('todo: a due date cleared', not err and '📅' not in path.read_text(encoding='utf-8').splitlines()[0], txt)
    txt, err = tt.call('add_todo', {'text': 'x', 'due': 'tomorrow'})
    check('todo: a due date that is not YYYY-MM-DD is refused', err and 'YYYY-MM-DD' in txt)
    txt, err = tt.call('add_todo', {'text': 'Milk', 'list': 'Shopping'})
    check('todo: another list is another file', not err and (root / 'To-do' / 'Shopping.md').exists())
    check('todo: no temporary file left behind', not any(p.name.endswith('.nimrod-tmp') for p in (root / 'To-do').iterdir()))

    # The list open in another program (safe_write.py). A made-up list, and a program of this test's own that holds it.
    from nimrod_helper import safe_write as SW
    todo = root / 'To-do'
    beside = lambda: sorted(p.name for p in todo.iterdir() if '.nimrod-' in p.name)      # noqa: E731
    line = '- [ ] Kept \u00e9 ^tk001\r\n'
    (todo / 'Held.md').write_bytes(line.encode('utf-8'))
    hold = ('import ctypes,sys\n'
            'k=ctypes.WinDLL("kernel32"); k.CreateFileW.restype=ctypes.c_void_p\n'
            'h=k.CreateFileW(sys.argv[1],0x80000000,int(sys.argv[2]),None,3,0,None)\n'
            'print("held" if h not in (None,ctypes.c_void_p(-1).value) else "no",flush=True); sys.stdin.read()\n')

    def held(share, run):
        """`run()` while another program has the list open, letting others read (1), and write (2), and not swap it (4)."""
        p = subprocess.Popen([sys.executable, '-c', hold, str(todo / 'Held.md'), str(share)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
                             creationflags=0x08000000)
        try:
            assert p.stdout.readline().strip() == 'held'
            return run()
        finally:
            p.stdin.close()
            p.wait(timeout=10)

    if sys.platform == 'win32':
        txt, err = held(3, lambda: tt.call('add_todo', {'text': 'Added while open', 'list': 'Held'}))
        now = (todo / 'Held.md').read_bytes().decode('utf-8')
        check('todo: *** a list open in another program is still added to, and every old line is as it was ***',
              not err and now.startswith(line) and 'Added while open' in now and beside() == [], (txt, now, beside()))
        txt, err = held(3, lambda: tt.call('change_todo', {'task': 'tk001', 'done': True, 'list': 'Held'}))
        check('todo: ...and ticked', not err and '- [x] Kept \u00e9' in (todo / 'Held.md').read_bytes().decode('utf-8') and beside() == [], txt)
        was = (todo / 'Held.md').read_bytes()
        txt, err = held(1, lambda: tt.call('add_todo', {'text': 'Not now', 'list': 'Held'}))
        check('todo: *** open in one that lets nobody write: nothing changes, and it says why ***',
              err and 'another program has it open' in txt and (todo / 'Held.md').read_bytes() == was and beside() == [], (txt, beside()))

    def no_swap(*_a):
        raise PermissionError(13, 'Access is denied')
    f, waits = todo / 'Swap.md', []
    f.write_bytes(b'old\n')
    tries = []

    def second(a, b):
        tries.append(1)
        if len(tries) < 2:
            no_swap()
        os.replace(a, b)
    check('todo: refused once: tried again, and swapped', SW.save(f, 'new\n', 'old\n', replace=second, sleep=waits.append) == '' and f.read_bytes() == b'new\n' and waits == [SW.WAITS[0]], waits)
    check('todo: refused each time: written where it is, shorter too, and nothing is left beside it',
          SW.save(f, 'ab', 'new\n', replace=no_swap, sleep=waits.append) == '' and f.read_bytes() == b'ab' and sum(waits) < 2 and beside() == [], (f.read_bytes(), beside()))

    def raises(run):
        try:
            return run() and ''
        except SW.NotSaved as e:
            return str(e)

    def theirs(_s):
        f.write_bytes(b'theirs')
    said = raises(lambda: SW.save(f, 'mine', 'ab', replace=no_swap, sleep=theirs))
    check('todo: *** changed by something else while it waited: theirs stays, and it says so ***', 'changed by something else' in said and f.read_bytes() == b'theirs' and beside() == [], said)

    def cut(path, data, mode):
        if mode == 'r+b':
            path.write_bytes(data[:3])
            raise OSError(28, 'No space left on device')
        SW._put(path, data, mode)
    said = raises(lambda: SW.save(f, 'mine and more', 'theirs', replace=no_swap, put=cut, sleep=lambda _s: None))
    check('todo: *** a write that is cut off: the old list is whole beside it, and the error says where ***',
          f.read_bytes() == b'min' and 'Swap.md.nimrod-before' in said and (todo / 'Swap.md.nimrod-before').read_bytes() == b'theirs', said)
    txt, err = tt.call('add_todo', {'text': 'Later', 'list': 'Swap'})
    check('todo: ...the next save leaves that copy alone, and says it is there', not err and 'Swap.md.nimrod-before' in txt and (todo / 'Swap.md.nimrod-before').read_bytes() == b'theirs', txt)
    SW.save(f, 'again', replace=no_swap, sleep=lambda _s: None)
    check('todo: ...also when that save has to make a copy of its own', beside() == ['Swap.md.nimrod-before'] and (todo / 'Swap.md.nimrod-before').read_bytes() == b'theirs', beside())
    for p in ('Held.md', 'Swap.md', 'Swap.md.nimrod-before'):
        (todo / p).unlink()

    # Work handed from one to another (row 2.743): who does it, who checks it, who to tell.
    own = '- [ ] Port the clock ~15m #by/mike #owner/code #kind/code #check/chat #tell/relay #status/check ⏫ ➕ 2026-12-01 ^t3b0e'
    o = T.read_task_line(own)
    check('todo: *** owner, kind, checker, who to tell, status and the day made: read, and drawn back the same ***',
          (o['owner'], o['kind'], o['checker'], o['tell'], o['status'], o['created'])
          == ('code', 'code', 'chat', 'relay', 'check', '2026-12-01')
          and o['text'] == 'Port the clock ~15m' and T.draw_task_line(o) == own, T.draw_task_line(o))
    check('todo: the tags are the site\'s (todo_md.js)', all(f"tagRe('{tag}')" in md_js for _f, tag in T.TAGS))
    check('todo: [/] is a task being done, and stays [/]', T.read_task_line('- [/] A')['status'] == 'doing'
          and T.draw_task_line(T.read_task_line('- [/] A')) == '- [/] A')
    check('todo: a status this file does not know stays in the words',
          T.read_task_line('- [ ] A #status/later')['text'] == 'A #status/later')
    check('todo: who to tell: #tell, else who added it, nobody when that is the doer',
          [T.tell_who(x) for x in ({'tell': 'mike', 'by': 'relay'}, {'by': 'relay', 'owner': 'smudge'},
                                   {'by': 'Mike', 'owner': 'mike'}, {})] == ['mike', 'relay', None, None])
    txt, err = tt.call('add_todo', {'text': 'Draw a track', 'by': 'relay', 'owner': 'smudge', 'check': 'splice', 'list': 'Team'})
    team = root / 'To-do' / 'Team.md'
    line = team.read_text(encoding='utf-8')
    tid = T.parse_todo(line)['tasks'][0]['id']
    check('todo: *** handed over: its owner, checker and day are written, and the asker is told to tell them ***', not err
          and line.strip() == f'- [ ] Draw a track #by/relay #owner/smudge #check/splice ➕ 2026-12-10 ^{tid}'
          and 'tell smudge it is there' in txt, (txt, line))
    txt, _ = tt.call('list_todo', {'who': 'Smudge'})
    check('todo: who: their own work, from every list, and nobody else\'s',
          'To do:' in txt and 'Draw a track' in txt and 'list=Team' in txt and 'Ring the bank' not in txt, txt)
    txt, _ = tt.call('change_todo', {'task': tid, 'done': True, 'list': 'Team'})
    now = team.read_text(encoding='utf-8')
    check('todo: *** ticked by the doer: it waits for its check, and says who to tell ***',
          '- [ ] Draw a track' in now and '#status/check' in now and 'tell splice it is ready to check' in txt, (txt, now))
    check('todo: who: the checker sees it, the doer does not',
          'Waiting for your check' in tt.call('list_todo', {'who': 'splice'})[0]
          and 'Nothing on the lists' in tt.call('list_todo', {'who': 'smudge'})[0])
    txt, _ = tt.call('change_todo', {'task': tid, 'status': 'todo', 'note': 'the lanes are missing', 'list': 'Team'})
    now = team.read_text(encoding='utf-8')
    check('todo: sent back with a note under it, and the doer is to be told',
          '#status' not in now and '\n    - the lanes are missing' in now and 'tell smudge' in txt, (txt, now))
    tt.call('change_todo', {'task': tid, 'done': True, 'list': 'Team'})
    txt, _ = tt.call('change_todo', {'task': tid, 'done': True, 'list': 'Team'})
    check('todo: *** the checker ticks it: done, and says to tell whoever asked ***',
          '- [x] Draw a track' in team.read_text(encoding='utf-8') and 'tell relay it is done' in txt, txt)
    check('todo: who: the asker sees what was done for them', 'that you asked for' in tt.call('list_todo', {'who': 'relay'})[0])
    later = M.Tools(lambda: None, folder_fn=lambda: root, today_fn=lambda: date(2026, 12, 18))
    check('todo: who: ...for a week', 'Nothing on the lists' in later.call('list_todo', {'who': 'relay'})[0])
    # (row 2.803) A thing for the person to try: the kind is written, shown, and can be taken off again.
    txt, err = tt.call('add_todo', {'text': 'Try the bell', 'by': 'claude', 'kind': 'try', 'list': 'Tries'})
    tries = path.parent / 'Tries.md'
    check('todo: add_todo writes the kind', not err and '- [ ] Try the bell #by/claude #kind/try ^t' in tries.read_text(encoding='utf-8'), txt)
    check('todo: list_todo says the kind', 'kind try' in tt.call('list_todo', {'list': 'Tries'})[0])
    txt, err = tt.call('change_todo', {'task': 'Try the bell', 'kind': '', 'list': 'Tries'})
    check('todo: change_todo takes the kind off', not err and '#kind/' not in tries.read_text(encoding='utf-8'), txt)
    txt, err = tt.call('add_todo', {'text': 'x', 'owner': 'two words'})
    check('todo: an owner the list cannot write is refused', err and 'owner' in txt, txt)

    # `folder`: setting the Nimrod folder from a terminal, in a data folder of the test's own.
    from nimrod_helper import __main__ as CLI
    data = tmp / 'helper_data'
    data.mkdir()
    old = os.environ.get('NIMROD_HELPER_DATA')
    os.environ['NIMROD_HELPER_DATA'] = str(data)
    try:
        bad = CLI.main(['folder', str(tmp / 'not-there'), '--quiet'])
        check('folder: a folder that is not there is refused, nothing saved', bad == 2 and M.nimrod_folder() is None)
        ok = CLI.main(['folder', str(root), '--quiet'])
        check('folder: *** set from a terminal, and the to-do tools find it ***', ok == 0
              and M.nimrod_folder() == root.resolve()
              and 'Ring the bank' in M.Tools(lambda: None).call('list_todo', {})[0])
        CLI.main(['folder', '--clear', '--quiet'])
        check('folder: --clear forgets it', M.nimrod_folder() is None)
    finally:
        if old is None:
            os.environ.pop('NIMROD_HELPER_DATA', None)
        else:
            os.environ['NIMROD_HELPER_DATA'] = old


def team_tests(tmp: Path):
    # The team room (row 2.731): the header is the site's, a key per name, and nothing unchecked leaves this computer.
    from nimrod_helper import team_talk as TT
    room_py = (WEB / 'server' / 'team_room.py').read_text(encoding='utf-8')
    app_py = (WEB / 'server' / 'app.py').read_text(encoding='utf-8')
    check('team: the header and the address are the site\'s own',
          f'KEY_HEADER = "{TT.KEY_HEADER}"' in room_py and f'TEAM_PATH = "{TT.TEAM_PATH}"' in app_py
          and f'NAME_HEADER = "{TT.NAME_HEADER}"' in (WEB / 'server' / 'team_connections.py').read_text(encoding='utf-8'))
    sent, state = [], {'read': 403}

    def http(method, url, body=None, headers=None, timeout=20):
        sent.append((method, url, body, headers))
        if url.endswith('/ask'):
            return 200, {'name': body['name'], 'key': 'nt_one'}
        if method == 'GET':
            return state['read'], ({'posts': [{'id': 1, 'from': '', 'kind': 'owner', 'mine': False, 'text': 'Hello', 'at': '2026-12-23T05:00:00+00:00'}],
                                    'more': False} if state['read'] == 200 else {'detail': 'not yet'})
        return 200, {'id': 2, 'from': 'Pip', 'kind': 'ai', 'mine': True, 'text': body['text'], 'at': '2026-12-23T05:01:00+00:00'}
    t = M.Tools(lambda: M.Site('https://example.test', 'helper-key', http=http), team_dir=tmp, team_http=http,
                team_words=lambda: ['Zebedee'])
    check('team: posting before joining says to join', t.call('team_post', {'name': 'Pip', 'text': 'x'})[1] and not sent)
    real_name, TT.computer_name = TT.computer_name, lambda: 'Desk'
    said, err = t.call('team_join', {'name': 'Pip'})
    check('team: *** one yes for the computer: it asks as the computer, with the helper\'s key ***', not err and 'Let Desk in' in said
          and sent[-1][3] == {'X-Device-Key': 'helper-key'} and sent[-1][2] == {'name': 'Desk', 'many': True}, said)
    check('team: *** the key is kept, and never said ***', TT.read_keys(tmp)['Desk']['key'] == 'nt_one' and 'nt_one' not in said)
    check('team: asking twice, or another AI asking, does not ask the site again', t.call('team_join', {'name': 'Kit'})[0] == 'not yet'
          and sent[-1][0] == 'GET' and sent[-1][3] == {TT.KEY_HEADER: 'nt_one', TT.NAME_HEADER: 'Kit'})
    state['read'] = 200
    check('team: once let in, every AI on the computer is in, each saying its own name', 'Kit is already in' in t.call('team_join', {'name': 'Kit'})[0]
          and not t.call('team_post', {'name': 'Kit', 'text': 'Done.'})[1] and sent[-1][3][TT.NAME_HEADER] == 'Kit')
    state['read'] = 401
    check('team: *** a key that was taken away goes, and it asks again ***', 'Asked' in t.call('team_join', {'name': 'Kit'})[0] and list(TT.read_keys(tmp)) == ['Desk'])
    TT.computer_name = real_name
    check('team: a computer\'s name is one the room takes', re.fullmatch(r"[A-Za-z][A-Za-z0-9 '\-]{0,23}", TT.computer_name()), TT.computer_name())
    # From here: an AI with a key of its own, as those let in before this have.
    TT.write_keys({'Pip': {'site': 'https://example.test', 'key': 'nt_one'}}, tmp)
    state['read'] = 403
    check('team: not let in yet, in the site\'s words', t.call('team_read', {'name': 'Pip'}) == ('not yet', True))
    state['read'] = 200
    said, err = t.call('team_read', {'name': 'PIP'})
    check('team: *** the room is read with the AI\'s own key only ***', not err and 'The owner: Hello' in said
          and sent[-1][3] == {TT.KEY_HEADER: 'nt_one'}, said)
    check('team: a post goes', t.call('team_post', {'name': 'Pip', 'text': 'Done.'})[0].endswith('Pip (you): Done.'))
    n = len(sent)
    said, err = t.call('team_post', {'name': 'Pip', 'text': 'About ZEBEDEE today'})
    check('team: *** a word on the list is not sent, and is not repeated back ***', err and len(sent) == n and 'zebedee' not in said.lower(), said)
    t.team_words = lambda: None
    check('team: *** no list on this computer: not sent ***', t.call('team_post', {'name': 'Pip', 'text': 'Done.'})[1] and len(sent) == n)
    # The posts are kept on this computer (team_keep.py).
    from nimrod_helper import team_keep as TK
    folder = tmp / 'Nimrod'
    waiting = [{'id': i, 'from': 'Pip', 'kind': 'ai', 'text': f'post {i}', 'at': f'2026-{11 + (i > 2)}-05T10:0{i}:00+00:00'} for i in (1, 2, 3)]
    marked, asked = [], []

    def site(method, url, body=None, headers=None, timeout=20):
        asked.append((url, headers))
        if method == 'POST':
            marked.extend(body['ids'])
            return 200, {'saved': len(body['ids'])}
        rows = [{**p, 'saved': p['id'] in marked} for p in waiting if 'before=' not in url or p['id'] < int(url.split('before=')[1])]
        return 200, {'posts': rows[-2:], 'more': len(rows) > 2}
    M.write_key('https://example.test', 'helper-key', tmp)
    check('team: *** no such folder (a drive unplugged): nothing written, nothing called saved ***',
          M.keep_team_room(tmp, folder, site) == '' and not marked and not folder.exists())
    folder.mkdir()
    check('team: *** every page is saved, then the site is told ***', M.keep_team_room(tmp, folder, site) == '' and sorted(marked) == [1, 2, 3], str(marked))
    nov = folder / TK.FOLDER / '2026-11.md'
    check('team: one Markdown file a month', 'post 2 ^post-2' in nov.read_text('utf-8') and 'post 3' in (folder / TK.FOLDER / '2026-12.md').read_text('utf-8'))
    check('team: both keys go with it, and only to the site', all(u.startswith('https://example.test/') and h == {TT.KEY_HEADER: 'nt_one', 'X-Device-Key': 'helper-key'} for u, h in asked))
    nov.write_text(nov.read_text('utf-8') + 'My own note.\n', 'utf-8')
    marked.clear()
    M.keep_team_room(tmp, folder, site)
    check('team: again adds nothing twice, and leaves what somebody wrote', nov.read_text('utf-8').count('post 2') == 1 and 'My own note.' in nov.read_text('utf-8') and len(marked) == 3)
    marked.clear()
    real, TK._read = TK._read, lambda f: ''
    M.keep_team_room(tmp, folder, site)
    TK._read = real
    check('team: *** not found when read back: never called saved ***', not marked)
    check('team: a site that says no is said, not raised', 'said 500' in M.keep_team_room(tmp, folder, lambda *a, **k: (500, None)))
    check('team: nothing is left locked', not (tmp / 'team_room.lock').exists())
    M.clear_key(tmp)
    old = os.environ.pop('NIMROD_BLOCKED_NAMES', None)
    try:
        none = tmp / 'nowhere'
        check('team: no list anywhere is None, not an empty list', TT.blocked_words(tmp, repo_list=none) is None)
        repo = tmp / 'repo-list'
        repo.write_text('# a note\nblock: Zebedee\nblock-new: Dougal\nallow: the .* roundabout\nhistory-until: abc\n', encoding='utf-8')
        check('team: the clone\'s list is read, both kinds of word', TT.blocked_words(tmp, repo_list=repo) == ['Zebedee', 'Dougal'])
        (tmp / TT.LIST_FILE).write_text('block: Florence\n', encoding='utf-8')
        check('team: the data folder\'s own list comes first', TT.blocked_words(tmp, repo_list=repo) == ['Florence'])
    finally:
        if old is not None:
            os.environ['NIMROD_BLOCKED_NAMES'] = old


def main() -> int:
    with tempfile.TemporaryDirectory(prefix='nimrod_helper_test_', ignore_cleanup_errors=True) as d:
        tmp = Path(d)
        for sub in ('s', 'p', 'pt', 'sp', 'sec', 'b', 'st', 'i', 'l', 'ls', 'mcp', 'team'):
            (tmp / sub).mkdir()
        mcp_tests(tmp / 'mcp')
        team_tests(tmp / 'team')
        settings_tests(tmp / 's')
        plan_tests(tmp / 'p')
        origin_tests()
        part_tests(tmp / 'pt')
        status_privacy_tests(tmp / 'sp')
        todo_route_tests(tmp / 'td')
        secret_tests(tmp / 'sec')
        build_tests(tmp / 'b')
        stop_tests(tmp / 'st')
        install_tests(tmp / 'i')
        live_tests(tmp / 'l')
        live_secret_tests(tmp / 'ls')
    print(f'\n{passed} passed, {failed} failed')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
